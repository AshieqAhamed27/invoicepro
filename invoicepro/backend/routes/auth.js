const express = require('express');
const jwt = require('jsonwebtoken');
const https = require('https');
const crypto = require('crypto');
const User = require('../models/User');
const Organization = require('../models/Organization');
const sendEmail = require('../utils/sendEmail');
const { sendMobileWelcome, normalizePhone, sendUserWelcomeEmail } = require('../utils/sendMobileWelcome');
const { getJwtSecret, normalizeUrl } = require('../utils/env');
const {
    hasPaidPlan,
    ensureFreeAccessWindow,
    getFreeAccessState,
    protect,
    syncAdminRole
} = require('../middleware/auth');

const router = express.Router();

const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

const getEmailDomain = (email) => {
    const parts = normalizeEmail(email).split('@');
    return parts.length === 2 ? parts[1] : '';
};

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || ''));

const safeReturnPath = (value) => {
    const path = String(value || '').trim();

    if (
        !path ||
        !path.startsWith('/') ||
        path.startsWith('//') ||
        path.includes('\\') ||
        path.length > 500
    ) {
        return '/client-flow';
    }

    return path;
};

const safeAuthMode = (value) => (
    String(value || '').toLowerCase() === 'signup'
        ? 'signup'
        : 'login'
);

const authError = (message, status = 400) => {
    const error = new Error(message);
    error.status = status;
    return error;
};

const verifyGoogleCredential = (credential) => {
    return new Promise((resolve, reject) => {
        const clientId = process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID;
        const token = String(credential || '').trim();

        if (!clientId) {
            return reject(authError('Google login is not configured on the backend.', 503));
        }

        if (!token) {
            return reject(authError('Missing Google credential.', 400));
        }

        const url = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`;
        const req = https.get(url, { timeout: 8000 }, (googleRes) => {
            let body = '';

            googleRes.on('data', (chunk) => {
                body += chunk;
            });

            googleRes.on('end', () => {
                let payload = {};
                try {
                    payload = body ? JSON.parse(body) : {};
                } catch {
                    return reject(new Error('Invalid Google verification response.'));
                }

                if (googleRes.statusCode < 200 || googleRes.statusCode >= 300) {
                    return reject(authError(payload.error_description || 'Google credential verification failed.', 401));
                }

                if (payload.aud !== clientId) {
                    return reject(authError('Google credential audience mismatch.', 401));
                }

                if (!payload.email || payload.email_verified !== 'true') {
                    return reject(authError('Google account email is not verified.', 401));
                }

                resolve({
                    name: payload.name || payload.email.split('@')[0],
                    email: normalizeEmail(payload.email)
                });
            });
        });

        req.on('timeout', () => {
            req.destroy(authError('Google verification timed out.', 504));
        });
        req.on('error', reject);
    });
};

const requestJson = ({ url, method = 'GET', headers = {}, body = '' }) => {
    return new Promise((resolve, reject) => {
        const parsedUrl = new URL(url);
        const req = https.request(
            parsedUrl,
            {
                method,
                timeout: 10000,
                headers: {
                    Accept: 'application/json',
                    ...headers
                }
            },
            (response) => {
                let responseBody = '';

                response.on('data', (chunk) => {
                    responseBody += chunk;
                });

                response.on('end', () => {
                    let payload = {};

                    try {
                        payload = responseBody ? JSON.parse(responseBody) : {};
                    } catch {
                        return reject(authError('OAuth provider returned an invalid response.', 502));
                    }

                    if (response.statusCode < 200 || response.statusCode >= 300) {
                        return reject(authError(
                            payload.error_description ||
                            payload.error ||
                            payload.message ||
                            'OAuth provider request failed.',
                            401
                        ));
                    }

                    resolve(payload);
                });
            }
        );

        req.on('timeout', () => {
            req.destroy(authError('OAuth provider request timed out.', 504));
        });
        req.on('error', reject);

        if (body) {
            req.write(body);
        }

        req.end();
    });
};

const getOAuthProviderConfig = (provider) => {
    const microsoftTenant = String(process.env.MICROSOFT_TENANT_ID || 'common').trim() || 'common';
    const providers = {
        github: {
            label: 'GitHub',
            clientId: process.env.GITHUB_CLIENT_ID,
            clientSecret: process.env.GITHUB_CLIENT_SECRET,
            authUrl: 'https://github.com/login/oauth/authorize',
            tokenUrl: 'https://github.com/login/oauth/access_token',
            scope: 'read:user user:email'
        },
        microsoft: {
            label: 'Microsoft',
            clientId: process.env.MICROSOFT_CLIENT_ID,
            clientSecret: process.env.MICROSOFT_CLIENT_SECRET,
            authUrl: `https://login.microsoftonline.com/${encodeURIComponent(microsoftTenant)}/oauth2/v2.0/authorize`,
            tokenUrl: `https://login.microsoftonline.com/${encodeURIComponent(microsoftTenant)}/oauth2/v2.0/token`,
            scope: 'openid profile email User.Read'
        }
    };

    return providers[provider] || null;
};

const getOAuthApiBaseUrl = (req) => normalizeUrl(
    process.env.OAUTH_API_BASE_URL ||
    `${req.protocol}://${req.get('host')}`
);

const getFrontendBaseUrl = () => normalizeUrl(
    process.env.FRONTEND_URL ||
    'http://localhost:5173'
);

const getOAuthCallbackUrl = (req, provider) =>
    `${getOAuthApiBaseUrl(req)}/api/auth/oauth/${provider}/callback`;

const buildOAuthErrorRedirect = (message, mode = 'login') => {
    const redirectUrl = new URL(`${getFrontendBaseUrl()}/${safeAuthMode(mode)}`);
    redirectUrl.searchParams.set('oauth_error', message || 'Social login failed. Please try again.');
    return redirectUrl.toString();
};

const exchangeOAuthCode = async({ provider, config, code, redirectUri }) => {
    const body = new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code'
    }).toString();

    const tokenResponse = await requestJson({
        url: config.tokenUrl,
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Content-Length': Buffer.byteLength(body),
            ...(provider === 'github' ? { Accept: 'application/json' } : {})
        },
        body
    });

    if (!tokenResponse.access_token) {
        throw authError('OAuth provider did not return an access token.', 401);
    }

    return tokenResponse.access_token;
};

const getGithubProfile = async(accessToken) => {
    const authHeaders = {
        Authorization: `Bearer ${accessToken}`,
        'User-Agent': 'ClientFlow-AI'
    };
    const profile = await requestJson({
        url: 'https://api.github.com/user',
        headers: authHeaders
    });
    const emails = await requestJson({
        url: 'https://api.github.com/user/emails',
        headers: authHeaders
    });
    const verifiedEmail = Array.isArray(emails)
        ? (
            emails.find((item) => item.primary && item.verified && item.email) ||
            emails.find((item) => item.verified && item.email)
        )
        : null;

    if (!verifiedEmail?.email) {
        throw authError('GitHub account does not expose a verified email address.', 401);
    }

    return {
        name: profile.name || profile.login || verifiedEmail.email.split('@')[0],
        email: normalizeEmail(verifiedEmail.email)
    };
};

const getMicrosoftProfile = async(accessToken) => {
    const profile = await requestJson({
        url: 'https://graph.microsoft.com/v1.0/me',
        headers: {
            Authorization: `Bearer ${accessToken}`
        }
    });
    const email = normalizeEmail(profile.mail || profile.userPrincipalName);

    if (!email) {
        throw authError('Microsoft account did not return an email address.', 401);
    }

    return {
        name: profile.displayName || email.split('@')[0],
        email
    };
};

const fetchOAuthProfile = async(provider, accessToken) => {
    if (provider === 'github') return getGithubProfile(accessToken);
    if (provider === 'microsoft') return getMicrosoftProfile(accessToken);

    throw authError('Unsupported OAuth provider.', 404);
};

const getOrganizationMemberRole = (organization, user) => {
    const userId = String(user?._id || '');
    const email = normalizeEmail(user?.email);

    if (String(organization.owner || '') === userId) return 'owner';

    const member = (organization.members || []).find((item) => {
        const sameUser = item.user && String(item.user) === userId;
        const sameEmail = normalizeEmail(item.email) === email;
        return sameUser || sameEmail;
    });

    return member?.role || 'member';
};

const addOrganizationAuthLog = (organization, user, provider, action) => {
    if (!organization) return;
    if (!Array.isArray(organization.auditLogs)) organization.auditLogs = [];

    organization.auditLogs.push({
        action,
        label: `${user.email} joined with ${provider}`,
        targetType: 'sso',
        targetId: provider,
        actor: {
            user: user._id,
            name: user.name || user.email,
            email: normalizeEmail(user.email),
            role: getOrganizationMemberRole(organization, user)
        },
        details: { provider, domain: getEmailDomain(user.email) },
        createdAt: new Date()
    });

    if (organization.auditLogs.length > 400) {
        organization.auditLogs = organization.auditLogs.slice(-400);
    }
};

const syncEnterpriseSsoMembership = async(user, provider) => {
    const providerMap = {
        google: 'google_workspace',
        microsoft: 'microsoft_entra'
    };
    const ssoProvider = providerMap[provider];
    const domain = getEmailDomain(user?.email);

    if (!user || !ssoProvider || !domain) return user;

    const organization = await Organization.findOne({
        'sso.enabled': true,
        'sso.allowedDomains': domain,
        $or: [
            { 'sso.provider': ssoProvider },
            { 'sso.provider': '' }
        ]
    });

    if (!organization) return user;

    const existingMember = (organization.members || []).find((member) =>
        normalizeEmail(member.email) === normalizeEmail(user.email) ||
        (member.user && String(member.user) === String(user._id))
    );

    if (existingMember) {
        existingMember.user = user._id;
        existingMember.name = user.name || existingMember.name;
        existingMember.status = 'active';
        existingMember.joinedAt = existingMember.joinedAt || new Date();
    } else {
        organization.members.push({
            user: user._id,
            name: user.name,
            email: user.email,
            role: 'member',
            status: 'active',
            joinedAt: new Date()
        });
    }

    const role = getOrganizationMemberRole(organization, user);
    user.enterpriseOrganization = organization._id;
    user.enterpriseRole = role;
    user.enterpriseJoinedAt = user.enterpriseJoinedAt || new Date();

    addOrganizationAuthLog(organization, user, provider, 'organization.sso_joined');

    await organization.save();
    await user.save();
    return user;
};

const getRequiredSsoOrganization = async(email) => {
    const domain = getEmailDomain(email);
    if (!domain) return null;

    return Organization.findOne({
        'sso.enabled': true,
        'security.requireSso': true,
        'sso.allowedDomains': domain
    }).select('name sso.provider');
};

const findOrCreateOAuthUser = async(profile, provider = '') => {
    let user = await User.findOne({ email: profile.email });

    if (!user) {
        user = await User.create({
            name: profile.name,
            email: profile.email,
            password: crypto.randomBytes(32).toString('hex')
        });
        if (user.email && !user.welcomeEmailSent) {
            try {
                await sendUserWelcomeEmail(user);
                user.welcomeEmailSent = true;
                user.welcomeEmailSentAt = new Date();
                await user.save();
            } catch (emailErr) {
                console.error('OAuth welcome email error:', emailErr.message);
            }
        }
    } else if (!user.name && profile.name) {
        user.name = profile.name;
        await user.save();
    }

    await syncAdminRole(user);
    await syncEnterpriseSsoMembership(user, provider);
    return user;
};

const isLocalNetworkHostname = (hostname) => {
    const host = String(hostname || '').toLowerCase();
    if (!host) return false;

    if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') return true;
    if (host.endsWith('.local')) return true;

    if (/^10\./.test(host)) return true;
    if (/^192\.168\./.test(host)) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return true;

    return false;
};

const normalizeLogoUrl = (value) => {
    const input = String(value ?? '').trim();
    if (!input) return '';

    if (/^data:image\//i.test(input)) return input;

    if (/^\/(?!\/).+\.(svg|png|jpe?g|webp|gif)([?#].*)?$/i.test(input)) {
        return input;
    }

    let parsed;
    try {
        parsed = new URL(input);
    } catch {
        throw new Error('Logo must be a valid URL.');
    }

    const protocol = String(parsed.protocol || '').toLowerCase();
    const isProd = process.env.NODE_ENV === 'production';

    if (protocol !== 'https:' && (isProd || protocol !== 'http:')) {
        throw new Error('Logo URL must start with https://');
    }

    if (isProd && isLocalNetworkHostname(parsed.hostname)) {
        throw new Error('Logo URL must be publicly accessible (not localhost/private IP).');
    }

    return parsed.toString();
};

// ==========================
// TOKEN
// ==========================
const generateToken = (id) => {
    return jwt.sign({ id },
        getJwtSecret(), {
            expiresIn: '30d'
        }
    );
};

const serializeUser = (user) => {
    const freeAccess = getFreeAccessState(user);

    return {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        linkedinUrl: user.linkedinUrl || '',
        plan: user.plan,
    planType: user.plan === 'pro' ? user.planType : undefined,
        planExpiresAt: user.planExpiresAt,
        subscriptionProvider: user.subscriptionProvider,
        subscriptionStatus: user.subscriptionStatus,
        razorpaySubscriptionId: user.razorpaySubscriptionId,
        planStartedAt: user.planStartedAt,
        lastPaymentAt: user.lastPaymentAt,
        trialStartedAt: user.trialStartedAt,
        trialUsedAt: user.trialUsedAt,
        freeForever: user.freeForever,
        freeAccessStartedAt: user.freeAccessStartedAt,
        freeAccessExpiresAt: user.freeAccessExpiresAt,
        freeAccess,
        persona: user.persona || "",
        freelanceExperience: user.freelanceExperience || "",
        onboardingCompleted: Boolean(user.onboardingCompleted),
        onboardingCompletedAt: user.onboardingCompletedAt || null,
        createdAt: user.createdAt,
        companyName: user.companyName,
        gstNumber: user.gstNumber,
        upiId: user.upiId,
        bankName: user.bankName || '',
        accountNumber: user.accountNumber || '',
        ifscCode: user.ifscCode || '',
        swiftCode: user.swiftCode || '',
        internationalPaymentLink: user.internationalPaymentLink || '',
        address: user.address,
        logo: user.logo,
        enterpriseOrganization: user.enterpriseOrganization,
        enterpriseRole: user.enterpriseRole,
        enterpriseJoinedAt: user.enterpriseJoinedAt,
        role: user.role,
        isDemo: Boolean(user.isDemo),
        agentConfig: user.agentConfig || { name: 'Flow', voiceEnabled: true, voiceName: '', monthlyGoal: 0 },
        isBirthday: (() => {
            if (!user.birthMonth || !user.birthDay) return false;
            const now = new Date();
            return (now.getMonth() + 1) === Number(user.birthMonth) && now.getDate() === Number(user.birthDay);
        })(),
        claimedBirthdayGiftYear: user.claimedBirthdayGiftYear || null,
        birthMonth: user.birthMonth || null,
        birthDay: user.birthDay || null
    };
};

// ==========================
// SIGNUP
// ==========================
router.post(
    '/signup',
    async(req, res) => {
        try {
            const {
                name,
                email,
                phone,
                countryCode,
                password,
                companyName,
                persona,
                freelanceExperience
            } = req.body;
            const cleanedPhone = normalizePhone(phone, countryCode);
            const normalizedEmail = normalizeEmail(email);

            const validPersonas = ['freelancer', 'agency', 'small_business', 'student', 'other'];
            const validExperiences = ['beginner', '1_to_3_years', '3_to_5_years', '5_plus_years'];
            const cleanPersona = String(persona || '').trim().toLowerCase();
            const selectedPersona = validPersonas.includes(cleanPersona) ? cleanPersona : '';
            let selectedExp = '';
            if (selectedPersona === 'freelancer') {
                const cleanExp = String(freelanceExperience || '').trim().toLowerCase();
                selectedExp = validExperiences.includes(cleanExp) ? cleanExp : 'beginner';
            }

            if (!name ||
                !normalizedEmail ||
                !password
            ) {
                return res
                    .status(400)
                    .json({
                        message: 'Please provide your name, email, and password.'
                    });
            }

            if (!isValidEmail(normalizedEmail)) {
                return res.status(400).json({
                    message: 'Please provide a valid email address.'
                });
            }

            if (cleanedPhone) {
                const digitsOnly = cleanedPhone.replace(/\D/g, '');
                if (digitsOnly.length < 10) {
                    return res.status(400).json({
                        message: 'Please provide a valid 10-digit mobile number.'
                    });
                }
            }

            if (String(password).length < 8) {
                return res.status(400).json({
                    message: 'Password must be at least 8 characters.'
                });
            }

            const requiredSsoOrganization = normalizedEmail ? await getRequiredSsoOrganization(normalizedEmail) : null;
            if (requiredSsoOrganization) {
                return res.status(403).json({
                    message: `${requiredSsoOrganization.name} requires company SSO. Please use Google Workspace or Microsoft login.`
                });
            }

            const existingUser =
                await User.findOne({
                    $or: [
                        { email: normalizedEmail },
                        ...(cleanedPhone ? [{ phone: cleanedPhone }] : [])
                    ]
                });

            if (existingUser) {
                return res
                    .status(400)
                    .json({
                        message: existingUser.email === normalizedEmail
                            ? 'Email already registered.'
                            : 'Mobile number already registered.'
                    });
            }

            const user =
                await User.create({
                    name,
                    email: normalizedEmail,
                    phone: cleanedPhone,
                    linkedinUrl: String(req.body?.linkedinUrl || '').trim(),
                    password,
                    companyName,
                    persona: selectedPersona,
                    freelanceExperience: selectedExp,
                    onboardingCompleted: Boolean(selectedPersona),
                    onboardingCompletedAt: selectedPersona ? new Date() : null
                });

            await syncAdminRole(user);
            await ensureFreeAccessWindow(user);

            // Send welcome communications asynchronously so SMTP or network timeouts never fail signup
            setImmediate(async () => {
                if (user.email && !user.welcomeEmailSent) {
                    try {
                        await sendUserWelcomeEmail(user);
                        user.welcomeEmailSent = true;
                        user.welcomeEmailSentAt = new Date();
                        await user.save();
                    } catch (emailErr) {
                        console.error('Signup welcome email async error:', emailErr.message);
                    }
                }

                if (cleanedPhone) {
                    try {
                        await sendMobileWelcome(user, cleanedPhone);
                    } catch (welcomeErr) {
                        console.error('Async mobile welcome dispatch error:', welcomeErr.message);
                    }
                }
            });

            return res.status(201).json({
                message: 'Account created successfully!',
                token: generateToken(
                    user._id
                ),
                user: serializeUser(user)
            });

        } catch (err) {
            console.error(
                'SIGNUP ERROR:',
                err
            );

            res.status(500).json({
                message: 'Server error. Please try again.'
            });
        }
    }
);

// ==========================
// LOGIN
// ==========================
router.post(
    '/login',
    async(req, res) => {
        try {
            const {
                email,
                password
            } = req.body;

            const identifier = String(email || '').trim();
            const isPhone = /^[0-9+() -]{7,15}$/.test(identifier);
            const cleanedPhone = isPhone ? normalizePhone(identifier) : '';
            const normalizedEmail = normalizeEmail(identifier);
            const digitsOnly = identifier.replace(/\D/g, '');
            const tenDigit = digitsOnly.slice(-10);
            const phoneCandidates = [
                ...(cleanedPhone ? [{ phone: cleanedPhone }, { email: `${cleanedPhone}@clientflow.user` }] : []),
                ...(tenDigit && tenDigit.length === 10 ? [
                    { phone: tenDigit },
                    { phone: `91${tenDigit}` },
                    { phone: `+91${tenDigit}` },
                    { email: `91${tenDigit}@clientflow.user` }
                ] : [])
            ];

            if (!identifier ||
                !password
            ) {
                return res
                    .status(400)
                    .json({
                        message: 'Please provide email or mobile number, and password.'
                    });
            }

            const requiredSsoOrganization = !isPhone ? await getRequiredSsoOrganization(normalizedEmail) : null;
            if (requiredSsoOrganization) {
                return res.status(403).json({
                    message: `${requiredSsoOrganization.name} requires company SSO. Please use Google Workspace or Microsoft login.`
                });
            }

            const user =
                await User.findOne({
                    $or: [
                        { email: normalizedEmail },
                        ...phoneCandidates
                    ]
                });

            if (!user) {
                return res
                    .status(401)
                    .json({
                        message: 'Invalid email, mobile number, or password.'
                    });
            }

            if (user.isBanned) {
                return res
                    .status(403)
                    .json({
                        message: 'Your account has been suspended by an administrator.'
                    });
            }

            const isMatch =
                await user.comparePassword(
                    password
                );

            if (!isMatch) {
                return res
                    .status(401)
                    .json({
                        message: 'Invalid email, mobile number, or password.'
                    });
            }

            await syncAdminRole(user);
            await ensureFreeAccessWindow(user);

            // If user has a mobile number and hasn't received welcome message yet, send it
            if (user.phone && !user.welcomeMessageSent) {
                setImmediate(async () => {
                    try {
                        await sendMobileWelcome(user, user.phone);
                    } catch (e) {
                        console.error('Welcome message on login error:', e);
                    }
                });
            }

            res.json({
                message: 'Login successful!',
                token: generateToken(
                    user._id
                ),
                user: serializeUser(user)
            });

        } catch (err) {
            console.error(
                'LOGIN ERROR:',
                err
            );
            return res.status(500).json({ message: 'Unable to sign in. Please try again.' });

        }
    }
);

// ==========================
// DEMO LOGIN
// ==========================
router.post(
    '/demo-login',
    async(req, res) => {
        try {
            const demoEmail = 'demo@clientflowai.in';
            let user = await User.findOne({ email: demoEmail });

            if (!user) {
                user = await User.create({
                    name: 'Demo Freelancer',
                    email: demoEmail,
                    companyName: 'Apex Design & Dev Studio',
                    plan: 'pro',
                    isDemo: true,
                    googleId: 'demo_google_id_12345'
                });
            } else if (!user.isDemo) {
                user.isDemo = true;
                user.plan = 'pro';
                await user.save();
            }

            // Seed sample data if none exists for demo user
            const Invoice = require('../models/Invoice');
            const Lead = require('../models/Lead');

            const existingInvoicesCount = await Invoice.countDocuments({ user: user._id });
            if (existingInvoicesCount === 0) {
                await Invoice.create([
                    {
                        user: user._id,
                        invoiceNumber: 'INV-2025-001',
                        documentType: 'invoice',
                        clientName: 'Acme Software Pvt Ltd',
                        clientEmail: 'billing@acmesoftware.in',
                        amount: 45000,
                        currency: 'INR',
                        status: 'paid',
                        dueDate: new Date(Date.now() - 7 * 86400000),
                        serviceDescription: 'Web Application UI/UX Redesign - Deposit'
                    },
                    {
                        user: user._id,
                        invoiceNumber: 'INV-2025-002',
                        documentType: 'invoice',
                        clientName: 'TechStart India',
                        clientEmail: 'finance@techstart.io',
                        amount: 60000,
                        currency: 'INR',
                        status: 'pending',
                        dueDate: new Date(Date.now() + 5 * 86400000),
                        serviceDescription: 'Mobile App Development - Milestone 1'
                    }
                ]);
            }

            const existingLeadsCount = await Lead.countDocuments({ user: user._id });
            if (existingLeadsCount === 0) {
                await Lead.create([
                    {
                        user: user._id,
                        clientName: 'Rahul Verma',
                        companyName: 'UrbanCart E-commerce',
                        email: 'rahul@urbancart.in',
                        estimatedValue: 85000,
                        status: 'proposal_sent',
                        notes: 'Requires full Next.js storefront + Razorpay integration.'
                    },
                    {
                        user: user._id,
                        clientName: 'Priya Sundaram',
                        companyName: 'GreenLeaf Organics',
                        email: 'priya@greenleaf.co',
                        estimatedValue: 35000,
                        status: 'lead',
                        notes: 'Looking for brand strategy & Shopify setup.'
                    }
                ]);
            }

            res.json({
                message: 'Welcome to ClientFlow AI Demo Mode!',
                token: generateToken(user._id),
                user: serializeUser(user)
            });
        } catch (err) {
            console.error('DEMO LOGIN ERROR:', err);
            res.status(500).json({ message: 'Failed to start demo session. Please try again.' });
        }
    }
);

// ==========================
// GOOGLE LOGIN
// ==========================
router.post(
    '/google',
    async(req, res) => {
        try {
            const { credential } = req.body;
            const verifiedProfile = await verifyGoogleCredential(credential);

            let user =
                await User.findOne({
                    email: verifiedProfile.email
                });

            if (!user) {
                user =
                    await User.create({
                        name: verifiedProfile.name,
                        email: verifiedProfile.email,
                        password: Math.random()
                            .toString(36)
                    });
            }

            await syncAdminRole(user);
            await ensureFreeAccessWindow(user);

            res.json({
                token: generateToken(
                    user._id
                ),
                user: serializeUser(user)
            });

        } catch (err) {
            console.error('GOOGLE LOGIN ERROR:', err.message);
            const status = err.status || 500;
            res.status(status).json({
                message: status >= 500
                    ? 'Google login is temporarily unavailable. Please use email login or try again later.'
                    : err.message
            });
        }
    }
);

// ==========================
// GITHUB OAUTH
// ==========================
router.get(
    '/oauth/:provider/start',
    (req, res) => {
        const provider = String(req.params.provider || '').toLowerCase();
        const config = getOAuthProviderConfig(provider);

        if (!config) {
            return res.status(404).json({ message: 'Unsupported login provider.' });
        }

        if (!config.clientId || !config.clientSecret) {
            return res.status(503).json({
                message: `${config.label} login is not configured on the backend.`
            });
        }

        const returnTo = safeReturnPath(req.query.returnTo);
        const mode = safeAuthMode(req.query.mode);
        const state = jwt.sign(
            {
                provider,
                returnTo,
                mode
            },
            getJwtSecret(),
            {
                expiresIn: '10m'
            }
        );
        const authUrl = new URL(config.authUrl);

        authUrl.searchParams.set('client_id', config.clientId);
        authUrl.searchParams.set('redirect_uri', getOAuthCallbackUrl(req, provider));
        authUrl.searchParams.set('response_type', 'code');
        authUrl.searchParams.set('scope', config.scope);
        authUrl.searchParams.set('state', state);

        res.redirect(authUrl.toString());
    }
);

router.get(
    '/oauth/:provider/callback',
    async(req, res) => {
        const provider = String(req.params.provider || '').toLowerCase();
        const config = getOAuthProviderConfig(provider);
        let redirectMode = 'login';

        try {
            if (!config) {
                throw authError('Unsupported login provider.', 404);
            }

            if (req.query.error) {
                throw authError(req.query.error_description || req.query.error, 401);
            }

            if (!config.clientId || !config.clientSecret) {
                throw authError(`${config.label} login is not configured on the backend.`, 503);
            }

            const statePayload = jwt.verify(String(req.query.state || ''), getJwtSecret());
            if (statePayload.provider !== provider) {
                throw authError('OAuth state mismatch.', 401);
            }
            redirectMode = safeAuthMode(statePayload.mode);

            const code = String(req.query.code || '').trim();
            if (!code) {
                throw authError('Missing OAuth code.', 400);
            }

            const accessToken = await exchangeOAuthCode({
                provider,
                config,
                code,
                redirectUri: getOAuthCallbackUrl(req, provider)
            });
            const profile = await fetchOAuthProfile(provider, accessToken);
            const user = await findOrCreateOAuthUser(profile, provider);
            const appToken = generateToken(user._id);
            const redirectUrl = new URL(`${getFrontendBaseUrl()}/${safeAuthMode(statePayload.mode)}`);

            redirectUrl.hash = new URLSearchParams({
                oauth_token: appToken,
                oauth_provider: provider,
                oauth_return: safeReturnPath(statePayload.returnTo)
            }).toString();

            res.redirect(redirectUrl.toString());
        } catch (err) {
            console.error(`${provider.toUpperCase()} OAUTH ERROR:`, err.message);
            res.redirect(buildOAuthErrorRedirect(
                err.status >= 500
                    ? `${config?.label || 'Social'} login is temporarily unavailable. Please use email login or try again later.`
                    : err.message,
                redirectMode
            ));
        }
    }
);

// ==========================
// GET CURRENT USER
// ==========================
router.get(
    '/me',
    protect,
    (req, res) => {
        res.json({
            user: serializeUser(req.user)
        });
    }
);

// ==========================
// SEND TEST EMAIL
// ==========================
router.post(
    '/email-test',
    protect,
    async(req, res) => {
        try {
            await sendEmail(req.user.email, 'ClientFlow AI email test', {
                html: `
                    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#111827;">
                        <h2>ClientFlow AI email is working</h2>
                        <p>This test confirms your backend email settings can send mail.</p>
                    </div>
                `,
                text: 'ClientFlow AI email is working. This test confirms your backend email settings can send mail.'
            });

            res.json({ message: `Test email sent to ${req.user.email}` });
        } catch (err) {
            console.error('EMAIL TEST ERROR:', err.message);
            res.status(err.status || 500).json({
                message: err.message || 'Email test failed'
            });
        }
    }
);

// ==========================
// ROLE ONBOARDING (NEW & OLD USERS)
// ==========================
router.put(
    '/onboarding',
    protect,
    async(req, res) => {
        try {
            const { persona, freelanceExperience } = req.body || {};
            const validPersonas = ['freelancer', 'agency', 'small_business', 'student', 'other'];
            const validExperiences = ['beginner', '1_to_3_years', '3_to_5_years', '5_plus_years'];

            const cleanPersona = String(persona || '').trim().toLowerCase();
            if (!validPersonas.includes(cleanPersona)) {
                return res.status(400).json({ message: 'Invalid role selection.' });
            }

            req.user.persona = cleanPersona;
            if (cleanPersona === 'freelancer') {
                const cleanExp = String(freelanceExperience || '').trim().toLowerCase();
                req.user.freelanceExperience = validExperiences.includes(cleanExp) ? cleanExp : 'beginner';
            } else {
                req.user.freelanceExperience = '';
            }

            req.user.onboardingCompleted = true;
            req.user.onboardingCompletedAt = new Date();

            await req.user.save();

            res.json({
                message: 'Onboarding completed successfully',
                user: serializeUser(req.user)
            });
        } catch (err) {
            console.error('ONBOARDING UPDATE ERROR:', err);
            res.status(500).json({ message: 'Server error saving role onboarding.' });
        }
    }
);

// ==========================
// UPDATE PROFILE / SETTINGS
// ==========================
router.put(
    '/profile',
    protect,
    async(req, res) => {
        try {
            const {
                companyName,
                gstNumber,
                upiId,
                bankName,
                accountNumber,
                ifscCode,
                swiftCode,
                internationalPaymentLink,
                address,
                logo,
                phone,
                name
            } = req.body;

            if (name) req.user.name = name;
            req.user.companyName =
                companyName ||
                req.user.companyName;

            req.user.gstNumber =
                gstNumber ||
                req.user.gstNumber;

            req.user.upiId =
                upiId ||
                req.user.upiId;

            if (bankName !== undefined) req.user.bankName = String(bankName).trim();
            if (accountNumber !== undefined) req.user.accountNumber = String(accountNumber).trim();
            if (ifscCode !== undefined) req.user.ifscCode = String(ifscCode).trim().toUpperCase();
            if (swiftCode !== undefined) req.user.swiftCode = String(swiftCode).trim().toUpperCase();
            if (internationalPaymentLink !== undefined) req.user.internationalPaymentLink = String(internationalPaymentLink).trim();

            req.user.address =
                address ||
                req.user.address;

            if (logo !== undefined && (!req.user.freeForever || hasPaidPlan(req.user))) {
                req.user.logo = normalizeLogoUrl(logo);
            }

            if (req.body.persona !== undefined) {
                const cleanPersona = String(req.body.persona || '').trim().toLowerCase();
                const validPersonas = ['', 'freelancer', 'agency', 'small_business', 'student', 'other'];
                if (validPersonas.includes(cleanPersona)) {
                    req.user.persona = cleanPersona;
                    if (cleanPersona !== 'freelancer') {
                        req.user.freelanceExperience = '';
                    }
                }
            }
            if (req.body.freelanceExperience !== undefined) {
                const cleanExp = String(req.body.freelanceExperience || '').trim().toLowerCase();
                const validExperiences = ['', 'beginner', '1_to_3_years', '3_to_5_years', '5_plus_years'];
                if (validExperiences.includes(cleanExp)) {
                    req.user.freelanceExperience = cleanExp;
                }
            }

            if (phone !== undefined) {
                const cleanedPhone = normalizePhone(phone, req.body.countryCode);
                if (cleanedPhone) {
                    const isNewPhone = req.user.phone !== cleanedPhone;
                    req.user.phone = cleanedPhone;
                    if (isNewPhone) {
                        setImmediate(async () => {
                            try {
                                await sendMobileWelcome(req.user, cleanedPhone);
                            } catch (e) {
                                console.error('Phone update welcome error:', e);
                            }
                        });
                    }
                }
            }

            if (req.body.agentConfig && typeof req.body.agentConfig === 'object') {
                if (!req.user.agentConfig) req.user.agentConfig = {};
                if (req.body.agentConfig.name !== undefined) {
                    req.user.agentConfig.name = String(req.body.agentConfig.name).trim().slice(0, 30) || 'Flow';
                }
                if (req.body.agentConfig.voiceEnabled !== undefined) {
                    req.user.agentConfig.voiceEnabled = Boolean(req.body.agentConfig.voiceEnabled);
                }
                if (req.body.agentConfig.voiceName !== undefined) {
                    req.user.agentConfig.voiceName = String(req.body.agentConfig.voiceName).trim().slice(0, 100);
                }
                if (req.body.agentConfig.monthlyGoal !== undefined) {
                    req.user.agentConfig.monthlyGoal = Math.max(0, Number(req.body.agentConfig.monthlyGoal) || 0);
                }
            }

            if (req.body.birthMonth !== undefined) {
                const bm = Number(req.body.birthMonth);
                req.user.birthMonth = (bm >= 1 && bm <= 12) ? bm : null;
            }
            if (req.body.birthDay !== undefined) {
                const bd = Number(req.body.birthDay);
                req.user.birthDay = (bd >= 1 && bd <= 31) ? bd : null;
            }

            await req.user.save();

            res.json({
                message: 'Profile updated',
                user: serializeUser(req.user)
            });

        } catch (err) {
            console.error(
                'PROFILE UPDATE ERROR:',
                err
            );

            if (err?.message && String(err.message).toLowerCase().includes('logo')) {
                return res.status(400).json({ message: err.message });
            }

            res.status(500).json({ message: 'Server error.' });
        }
    }
);

router.post('/claim-birthday-gift', protect, async (req, res) => {
    try {
        const user = req.user;
        const now = new Date();
        const currentYear = now.getFullYear();

        const isBirthday = user.birthMonth && user.birthDay &&
            (now.getMonth() + 1) === Number(user.birthMonth) &&
            now.getDate() === Number(user.birthDay);

        if (!isBirthday) {
            return res.status(400).json({ message: 'Birthday gift can only be claimed on your birthday.' });
        }

        if (user.claimedBirthdayGiftYear === currentYear) {
            return res.status(400).json({ message: 'You have already claimed your birthday gift for this year!' });
        }

        user.claimedBirthdayGiftYear = currentYear;
        const fourteenDays = 14 * 24 * 60 * 60 * 1000;
        const currentExpiry = user.planExpiresAt && new Date(user.planExpiresAt) > now ? new Date(user.planExpiresAt).getTime() : now.getTime();
        user.plan = user.plan && user.plan !== 'free' ? user.plan : 'starter';
        user.planExpiresAt = new Date(currentExpiry + fourteenDays);
        await user.save();

        res.json({
            success: true,
            message: `🎉 Happy Birthday ${user.name || 'there'}! Your 14 Days of Pro Access is active!`,
            user: serializeUser(user)
        });
    } catch (err) {
        console.error('CLAIM BIRTHDAY GIFT ERROR:', err);
        res.status(500).json({ message: 'Failed to claim birthday gift' });
    }
});

router.get('/public-profile/:id', async(req, res) => {
    try {
        const id = String(req.params.id || '').trim();

        if (!/^[a-f0-9]{24}$/i.test(id)) {
            return res.status(400).json({ message: 'Invalid profile link.' });
        }

        const user = await User.findById(id)
            .select('name email companyName address logo gstNumber createdAt')
            .lean();

        if (!user) {
            return res.status(404).json({ message: 'Profile not found.' });
        }

        const displayName = user.companyName || user.name || 'Freelancer';

        res.json({
            profile: {
                id: user._id,
                displayName,
                name: user.name || '',
                companyName: user.companyName || '',
                email: user.email || '',
                address: user.address || '',
                logo: user.logo || '',
                gstReady: Boolean(user.gstNumber),
                memberSince: user.createdAt,
                services: [
                    'Lead follow-up and client workflow',
                    'Proposal, scope, and approval handling',
                    'Invoice, payment link, and collection tracking'
                ]
            }
        });
    } catch (err) {
        console.error('PUBLIC PROFILE ERROR:', err.message);
        res.status(500).json({ message: 'Unable to load profile.' });
    }
});

// Insecure direct upgrade route removed. 
// Use /payment/razorpay or /payment/request for verified upgrades.

module.exports = router;
