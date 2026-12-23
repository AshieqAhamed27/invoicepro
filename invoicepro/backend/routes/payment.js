const { record: recordTeamReceipt } = require('../utils/teamReceipts');
const invoiceBalance = require('../utils/invoiceBalance');
const express = require('express');
const router = express.Router();
const multer = require('multer');
const crypto = require('crypto');
const https = require('https');

const { protect } = require('../middleware/auth');
const User = require('../models/User');
const PaymentRequest = require('../models/PaymentRequest');
const Invoice = require('../models/Invoice');
const BillingSubscription = require('../models/BillingSubscription');
const AgencySetup = require('../models/AgencySetup');
const sendEmail = require('../utils/sendEmail');
const { paymentConfirmed } = require('../utils/emailTemplates');
const { getPublicInvoiceUrl } = require('../utils/recurrence');
const { isValidObjectId, rejectInvalidObjectId } = require('../utils/objectId');
const { PRICING_VERSION } = require('../utils/runtimeDiagnostics');

const DEFAULT_COMPANY_NAME = 'ClientFlow AI';

const allowedScreenshotTypes = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif'
]);

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024
    },
    fileFilter: function(req, file, cb) {
        if (!allowedScreenshotTypes.has(file.mimetype)) {
            return cb(new Error('Screenshot must be an image file'));
        }

        cb(null, true);
    }
});

const getConfiguredAmount = (envName, fallback) => {
    const amount = Number(process.env[envName]);
    return Number.isFinite(amount) && amount > 0 ? amount : fallback;
};

const getConfiguredPositiveInt = (envName, fallback) => {
    const value = Number(process.env[envName]);
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
};

const EARLY_ACCESS_DAYS = getConfiguredPositiveInt('EARLY_ACCESS_DAYS', 30);
const EARLY_ACCESS_SEAT_LIMIT = getConfiguredPositiveInt('EARLY_ACCESS_SEAT_LIMIT', 50);
const DEFAULT_GLOBAL_CURRENCY = 'USD';

const normalizeMarket = (market) => {
    const safeMarket = String(market || '').trim().toLowerCase();
    return safeMarket === 'global' || safeMarket === 'international' ? 'global' : 'india';
};

const planDetails = {
    monthly: {
        amount: getConfiguredAmount('PRO_MONTHLY_AMOUNT', 299),
        globalAmount: getConfiguredAmount('PRO_MONTHLY_USD_AMOUNT', 9),
        globalCurrency: DEFAULT_GLOBAL_CURRENCY,
        label: 'Pro Monthly',
        durationDays: 30,
        subscriptionCycles: 120,
        planEnv: 'RAZORPAY_MONTHLY_PLAN_ID',
        globalPlanEnv: 'RAZORPAY_MONTHLY_USD_PLAN_ID',
        amountEnv: 'PRO_MONTHLY_AMOUNT',
        globalAmountEnv: 'PRO_MONTHLY_USD_AMOUNT'
    },
    yearly: {
        amount: getConfiguredAmount('PRO_YEARLY_AMOUNT', 1999),
        globalAmount: getConfiguredAmount('PRO_YEARLY_USD_AMOUNT', 29),
        globalCurrency: DEFAULT_GLOBAL_CURRENCY,
        label: 'Pro Annual Pass',
        durationDays: 365,
        subscriptionCycles: 10,
        planEnv: 'RAZORPAY_YEARLY_PLAN_ID',
        globalPlanEnv: 'RAZORPAY_YEARLY_USD_PLAN_ID',
        amountEnv: 'PRO_YEARLY_AMOUNT',
        globalAmountEnv: 'PRO_YEARLY_USD_AMOUNT'
    },
    founder90: {
        amount: getConfiguredAmount('FOUNDER_90_AMOUNT', 899),
        globalAmount: getConfiguredAmount('FOUNDER_90_USD_AMOUNT', 16),
        globalCurrency: DEFAULT_GLOBAL_CURRENCY,
        label: 'Founder 90 Days',
        durationDays: 90,
        subscriptionCycles: 1,
        planEnv: '',
        globalPlanEnv: '',
        amountEnv: 'FOUNDER_90_AMOUNT',
        globalAmountEnv: 'FOUNDER_90_USD_AMOUNT',
        checkoutType: 'one_time'
    }
};

const normalizePlan = (plan) => {
    const safePlan = String(plan || '').toLowerCase();
    return Object.hasOwn(planDetails, safePlan) ? safePlan : null;
};

const getPlanAmount = (plan, fallbackAmount = 0, market = 'india') => {
    const normalizedPlan = normalizePlan(plan);
    const amount = Number(fallbackAmount || 0);
    if (Number.isFinite(amount) && amount > 0) return amount;
    if (!normalizedPlan) return 0;
    const details = planDetails[normalizedPlan];
    return normalizeMarket(market) === 'global'
        ? Number(details?.globalAmount || details?.amount || 0)
        : Number(details?.amount || 0);
};

const toInr = (amount, currency = 'INR') => {
    const numeric = Number(amount || 0);
    const code = String(currency || 'INR').toUpperCase();
    if (code === 'USD') return numeric * 85;
    if (code === 'EUR') return numeric * 92;
    if (code === 'GBP') return numeric * 108;
    if (code === 'AED') return numeric * 23;
    if (code === 'SGD') return numeric * 64;
    return numeric;
};

const getSubscriptionPaidCycles = (subscription = {}) => {
    const paidCount = Number(subscription.paidCount || 0);
    if (Number.isFinite(paidCount) && paidCount > 0) return paidCount;
    if (subscription.lastPaymentId) return 1;
    return 0;
};

const getRazorpaySubscriptionPlanId = (plan, market = 'india') => {
    const normalizedPlan = normalizePlan(plan);
    if (!normalizedPlan) return '';
    const details = planDetails[normalizedPlan];
    const envName = normalizeMarket(market) === 'global' ? details.globalPlanEnv : details.planEnv;
    return envName ? (process.env[envName] || '') : '';
};

const serializePlan = (id, details, overrides = {}) => {
    const market = normalizeMarket(overrides.market);
    const providerPlanId = overrides.providerPlanId || getRazorpaySubscriptionPlanId(id, market) || '';
    const configuredCheckoutType = overrides.checkoutType || details.checkoutType || 'subscription';
    const shouldUseGlobalOneTimeFallback = market === 'global' &&
        configuredCheckoutType === 'subscription' &&
        !providerPlanId &&
        process.env.PAYMENT_SIMULATION !== 'true';
    const checkoutType = shouldUseGlobalOneTimeFallback ? 'one_time' : configuredCheckoutType;

    return {
        id,
        market,
        amount: overrides.amount ?? (market === 'global' ? details.globalAmount : details.amount),
        currency: overrides.currency || (market === 'global' ? (details.globalCurrency || DEFAULT_GLOBAL_CURRENCY) : 'INR'),
        label: overrides.label || details.label,
        durationDays: details.durationDays,
        period: overrides.period || (id === 'yearly' ? 'yearly' : id === 'founder90' ? '90_days' : 'monthly'),
        checkoutType,
        providerPlanId,
        amountSource: overrides.amountSource || 'configured',
        subscriptionReady: checkoutType === 'one_time' || process.env.PAYMENT_SIMULATION === 'true' || Boolean(providerPlanId),
        warning: overrides.warning || (shouldUseGlobalOneTimeFallback
            ? 'Global recurring plan ID is missing, so this plan will use one-time checkout for the selected access period.'
            : '')
    };
};

const serializeUser = (user) => ({
    id: user._id,
    name: user.name,
    email: user.email,
    plan: user.plan,
    planType: user.plan === 'pro' ? user.planType : undefined,
    planExpiresAt: user.planExpiresAt,
    subscriptionProvider: user.subscriptionProvider,
    subscriptionStatus: user.subscriptionStatus,
    razorpaySubscriptionId: user.razorpaySubscriptionId,
    planStartedAt: user.planStartedAt,
    lastPaymentAt: user.lastPaymentAt,
    freeForever: user.freeForever,
    freeAccessStartedAt: user.freeAccessStartedAt,
    freeAccessExpiresAt: user.freeAccessExpiresAt,
    trialStartedAt: user.trialStartedAt,
    trialUsedAt: user.trialUsedAt,
    earlyAccessStartedAt: user.earlyAccessStartedAt,
    earlyAccessUsedAt: user.earlyAccessUsedAt,
    companyName: user.companyName,
    gstNumber: user.gstNumber,
    upiId: user.upiId,
    address: user.address,
    logo: user.logo,
    enterpriseOrganization: user.enterpriseOrganization,
    enterpriseRole: user.enterpriseRole,
    enterpriseJoinedAt: user.enterpriseJoinedAt
});

const unixToDate = (value) => value ? new Date(Number(value) * 1000) : null;

const getFallbackExpiry = (plan) => {
    const normalizedPlan = normalizePlan(plan);
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + (planDetails[normalizedPlan]?.durationDays || 30));
    return expiresAt;
};

const getRazorpayAuthHeader = () => {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) return null;
    return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
};

const setUserPlan = async(user, plan, options = {}) => {
    const normalizedPlan = normalizePlan(plan);
    if (!normalizedPlan) {
        throw new Error('Invalid plan');
    }

    user.plan = normalizedPlan;
    user.planType = undefined;
    user.planExpiresAt = options.expiresAt || getFallbackExpiry(normalizedPlan);
    user.subscriptionProvider = options.subscriptionProvider ?? user.subscriptionProvider;
    user.subscriptionStatus = options.subscriptionStatus ?? user.subscriptionStatus;
    user.razorpaySubscriptionId = options.subscriptionId ?? user.razorpaySubscriptionId;
    user.planStartedAt = options.planStartedAt || user.planStartedAt || new Date();
    user.lastPaymentAt = options.lastPaymentAt || user.lastPaymentAt;
    await user.save();
    return user;
};

const setUserFree = async(user, status = 'cancelled') => {
    user.plan = 'free';
    user.planType = undefined;
    user.planExpiresAt = null;
    user.subscriptionStatus = status;
    user.subscriptionProvider = user.subscriptionProvider || 'razorpay';
    await user.save();
    return user;
};

const createRazorpayOrder = (payload, authHeader) => {
    return new Promise((resolve, reject) => {
        const data = JSON.stringify(payload);
        const req = https.request({
            hostname: 'api.razorpay.com',
            path: '/v1/orders',
            method: 'POST',
            headers: {
                Authorization: authHeader,
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(data)
            }
        }, (res) => {
            let body = '';
            res.on('data', (chunk) => { body += chunk; });
            res.on('end', () => {
                try {
                    resolve({
                        ok: res.statusCode >= 200 && res.statusCode < 300,
                        status: res.statusCode,
                        body: body ? JSON.parse(body) : {}
                    });
                } catch (err) {
                    resolve({
                        ok: false,
                        status: res.statusCode || 500,
                        body: { message: body || 'Invalid Razorpay response' }
                    });
                }
            });
        });
        req.on('error', reject);
        req.write(data);
        req.end();
    });
};

const requestRazorpay = ({ path, method = 'POST', payload = {}, authHeader }) => {
    return new Promise((resolve, reject) => {
        const hasBody = method !== 'GET' && payload && Object.keys(payload).length > 0;
        const data = hasBody ? JSON.stringify(payload) : '';
        const headers = {
            Authorization: authHeader
        };

        if (hasBody) {
            headers['Content-Type'] = 'application/json';
            headers['Content-Length'] = Buffer.byteLength(data);
        }

        const req = https.request({
            hostname: 'api.razorpay.com',
            path,
            method,
            headers
        }, (res) => {
            let body = '';
            res.on('data', (chunk) => { body += chunk; });
            res.on('end', () => {
                try {
                    resolve({
                        ok: res.statusCode >= 200 && res.statusCode < 300,
                        status: res.statusCode,
                        body: body ? JSON.parse(body) : {}
                    });
                } catch (err) {
                    resolve({
                        ok: false,
                        status: res.statusCode || 500,
                        body: { message: body || 'Invalid Razorpay response' }
                    });
                }
            });
        });
        req.on('error', reject);
        if (hasBody) req.write(data);
        req.end();
    });
};

const amountFromRazorpayItem = (item = {}) => {
    const paise = Number(item.amount ?? item.unit_amount);
    if (!Number.isFinite(paise) || paise <= 0) return null;
    return paise / 100;
};

const resolvePlanPricing = async(normalizedPlan, options = {}) => {
    const details = planDetails[normalizedPlan];
    const market = normalizeMarket(options.market);
    const providerPlanId = getRazorpaySubscriptionPlanId(normalizedPlan, market);
    const authHeader = getRazorpayAuthHeader();
    const fallback = serializePlan(normalizedPlan, details, { market });
    const shouldFetchLivePlan = details.checkoutType !== 'one_time' && process.env.PAYMENT_SIMULATION !== 'true' && providerPlanId && authHeader;

    if (!shouldFetchLivePlan) {
        return fallback;
    }

    const razorpayRes = await requestRazorpay({
        path: `/v1/plans/${encodeURIComponent(providerPlanId)}`,
        method: 'GET',
        authHeader
    });

    if (!razorpayRes.ok) {
        if (options.requireLive) {
            throw new Error(getRazorpayErrorMessage(razorpayRes.body) || 'Unable to verify Razorpay plan amount');
        }

        return serializePlan(normalizedPlan, details, {
            market,
            warning: 'Could not fetch live Razorpay plan amount. Showing configured fallback amount.'
        });
    }

    const liveAmount = amountFromRazorpayItem(razorpayRes.body?.item);
    if (!liveAmount) {
        if (options.requireLive) {
            throw new Error('Razorpay plan amount is missing or invalid');
        }

        return serializePlan(normalizedPlan, details, {
            market,
            warning: 'Razorpay plan amount is missing. Showing configured fallback amount.'
        });
    }

    return serializePlan(normalizedPlan, details, {
        market,
        amount: liveAmount,
        currency: razorpayRes.body?.item?.currency || fallback.currency,
        label: razorpayRes.body?.item?.name || details.label,
        period: razorpayRes.body?.period || fallback.period,
        providerPlanId,
        amountSource: 'razorpay'
    });
};

// Retain retired plan metadata for existing payments, webhooks and reports.
const availablePlans = ['monthly', 'yearly'];
const resolveAllPlanPricing = async(market = 'india') => Promise.all(
    availablePlans.map((id) => resolvePlanPricing(id, { market }))
);

const mapSubscriptionEntity = (entity = {}) => ({
    providerPlanId: entity.plan_id || '',
    status: entity.status || 'created',
    currentStart: unixToDate(entity.current_start),
    currentEnd: unixToDate(entity.current_end),
    chargeAt: unixToDate(entity.charge_at),
    endedAt: unixToDate(entity.ended_at),
    totalCount: entity.total_count ?? null,
    paidCount: entity.paid_count || 0,
    remainingCount: entity.remaining_count ?? null,
    customerId: entity.customer_id || '',
    shortUrl: entity.short_url || '',
    raw: entity
});

const normalizeNotes = (notes) => {
    if (!notes || Array.isArray(notes)) return {};
    return typeof notes === 'object' ? notes : {};
};

const getPaymentLinkPaymentId = (paymentLinkEntity = {}, paymentEntity = null) => {
    if (paymentEntity?.id) return paymentEntity.id;
    if (paymentLinkEntity.payment_id) return paymentLinkEntity.payment_id;

    const payments = Array.isArray(paymentLinkEntity.payments) ? paymentLinkEntity.payments : [];
    return payments.find((payment) => payment?.payment_id)?.payment_id || '';
};

const mapPaymentLinkEntity = (entity = {}, paymentEntity = null) => ({
    provider: 'razorpay',
    providerPaymentLinkId: entity.id || '',
    shortUrl: entity.short_url || '',
    status: entity.status || '',
    amount: Number(entity.amount || 0) / 100,
    currency: entity.currency || 'INR',
    createdAt: unixToDate(entity.created_at),
    paidAt: unixToDate(entity.paid_at) || (entity.status === 'paid' ? new Date() : null),
    paymentId: getPaymentLinkPaymentId(entity, paymentEntity),
    raw: entity
});

const isReusablePaymentLink = (paymentLink = {}) => {
    if (!paymentLink.shortUrl || !paymentLink.providerPaymentLinkId) return false;
    return !['paid', 'cancelled', 'expired'].includes(String(paymentLink.status || '').toLowerCase());
};

const appendInvoicePaymentEvent = (invoice, event = {}) => {
    invoice.paymentEvents = invoice.paymentEvents || [];

    const eventType = event.type || 'payment.event';
    const providerPaymentId = event.providerPaymentId || '';
    const providerPaymentLinkId = event.providerPaymentLinkId || '';
    const hasDuplicate = invoice.paymentEvents.some((existing) => (
        existing.type === eventType &&
        (
            (providerPaymentId && existing.providerPaymentId === providerPaymentId) ||
            (!providerPaymentId && providerPaymentLinkId && existing.providerPaymentLinkId === providerPaymentLinkId)
        )
    ));

    if (hasDuplicate) return;

    invoice.paymentEvents.push({
        type: eventType,
        provider: event.provider || 'razorpay',
        providerPaymentId,
        providerPaymentLinkId,
        status: event.status || '',
        amount: Number(event.amount || invoice.amount || 0),
        currency: event.currency || invoice.currency || 'INR',
        message: event.message || '',
        occurredAt: event.occurredAt || new Date()
    });
};

const sendInvoicePaymentConfirmation = (invoice) => {
    setImmediate(async() => {
        try {
            const publicUrl = getPublicInvoiceUrl(process.env.FRONTEND_URL, invoice._id);
            const senderName = invoice.user?.companyName || DEFAULT_COMPANY_NAME;
            const template = paymentConfirmed({ invoice, publicUrl, senderName });

            await sendEmail(invoice.clientEmail, template.subject, template);

            const ownerEmail = invoice.user?.email;
            if (ownerEmail && ownerEmail !== invoice.clientEmail) {
                await sendEmail(ownerEmail, template.subject, template);
            }
        } catch (e) {}
    });
};

const markInvoicePaidFromPayment = async(invoice, options = {}) => {
    const previousStatus = invoice.status;
    invoice.status = 'paid';
    invoice.paidAt = invoice.paidAt || new Date();
    const paymentId = options.paymentId || getPaymentLinkPaymentId(options.paymentLinkEntity || {}, options.paymentEntity);
    const paymentLinkId = options.paymentLinkEntity?.id || invoice.paymentLink?.providerPaymentLinkId || '';

    if (options.paymentLinkEntity) {
        invoice.paymentLink = {
            ...(invoice.paymentLink?.toObject ? invoice.paymentLink.toObject() : invoice.paymentLink || {}),
            ...mapPaymentLinkEntity(options.paymentLinkEntity, options.paymentEntity)
        };
    } else if (options.paymentId) {
        invoice.paymentLink = {
            ...(invoice.paymentLink?.toObject ? invoice.paymentLink.toObject() : invoice.paymentLink || {}),
            paymentId,
            paidAt: invoice.paidAt,
            status: 'paid'
        };
    }

    appendInvoicePaymentEvent(invoice, {
        type: options.eventType || (options.paymentLinkEntity ? 'payment_link.paid' : 'payment.captured'),
        providerPaymentId: paymentId,
        providerPaymentLinkId: paymentLinkId,
        status: 'paid',
        amount: Number(options.paymentEntity?.amount || options.paymentLinkEntity?.amount || 0) / 100 || invoice.amount,
        currency: options.paymentEntity?.currency || options.paymentLinkEntity?.currency || invoice.currency || 'INR',
        message: 'Verified Razorpay payment received.',
        occurredAt: invoice.paidAt
    });

    await invoice.save();

    if (previousStatus !== 'paid') {
        sendInvoicePaymentConfirmation(invoice);
    }

    return invoice;
};

const getRazorpayErrorMessage = (body) => {
    return body?.error?.description ||
        body?.error?.reason ||
        body?.message ||
        'Failed to create Razorpay order';
};

const { festiveOffer } = require('../utils/festiveOffer');
const optionalAccount = (req, res, next) => req.headers.authorization ? protect(req, res, next) : next();
router.get('/plans', optionalAccount, async(req, res) => {
    try {
        const market = normalizeMarket(req.query?.market);
        const plans = await resolveAllPlanPricing(market);
        res.set('Cache-Control', 'private, no-store');
        for (const plan of plans) {
            const offer = festiveOffer(plan, req.user);
            if (offer) plan.offer = offer.quote;
        }
        res.json({
            pricingVersion: PRICING_VERSION,
            market,
            plans,
            warnings: plans.map((plan) => plan.warning).filter(Boolean)
        });
    } catch (err) {
        console.error('Plan pricing error:', err.message);
        res.status(500).json({ message: 'Unable to load plan pricing' });
    }
});

router.get('/subscription/status', protect, async(req, res) => {
    try {
        const subscription = await BillingSubscription.findOne({
            user: req.user._id
        }).sort({ createdAt: -1 }).lean();

        res.json({
            user: serializeUser(req.user),
            subscription
        });
    } catch (err) {
        res.status(500).json({ message: 'Unable to load subscription status' });
    }
});

router.get('/early-access/status', protect, async(req, res) => {
    try {
        const now = new Date();
        const activeSeats = await User.countDocuments({
            plan: 'early_access',
            planExpiresAt: { $gt: now }
        });

        res.json({
            enabled: !req.user.freeForever && process.env.EARLY_ACCESS_ENABLED !== 'false',
            days: EARLY_ACCESS_DAYS,
            seatLimit: EARLY_ACCESS_SEAT_LIMIT,
            activeSeats,
            seatsRemaining: Math.max(0, EARLY_ACCESS_SEAT_LIMIT - activeSeats),
            user: serializeUser(req.user)
        });
    } catch (err) {
        console.error('Early access status error:', err.message);
        res.status(500).json({ message: 'Unable to load early access status' });
    }
});

router.post('/early-access/start', protect, async(req, res) => {
    if (req.user.freeForever) return res.status(403).json({ message: 'Free Forever is included. Choose Pro to unlock unlimited access.' });
    try {
        if (process.env.EARLY_ACCESS_ENABLED === 'false') {
            return res.status(403).json({ message: 'Early access is currently closed.' });
        }

        const now = new Date();
        const alreadyActive = req.user.plan && req.user.plan !== 'free' && (!req.user.planExpiresAt || req.user.planExpiresAt > now);
        if (alreadyActive) {
            return res.json({
                message: 'Your account already has active Pro access.',
                user: serializeUser(req.user)
            });
        }

        if (req.user.earlyAccessUsedAt) {
            return res.status(400).json({ message: 'Early access has already been used on this account.' });
        }

        const activeSeats = await User.countDocuments({
            plan: 'early_access',
            planExpiresAt: { $gt: now }
        });

        if (activeSeats >= EARLY_ACCESS_SEAT_LIMIT) {
            return res.status(400).json({ message: 'All early access seats are filled. Please choose a paid plan or contact support.' });
        }

        const expiresAt = new Date(now);
        expiresAt.setDate(expiresAt.getDate() + EARLY_ACCESS_DAYS);

        req.user.plan = 'early_access';
        req.user.planExpiresAt = expiresAt;
        req.user.subscriptionProvider = 'manual';
        req.user.subscriptionStatus = 'early_access';
        req.user.planStartedAt = now;
        req.user.earlyAccessStartedAt = now;
        req.user.earlyAccessUsedAt = now;
        await req.user.save();

        res.json({
            message: `${EARLY_ACCESS_DAYS}-day early access activated`,
            days: EARLY_ACCESS_DAYS,
            seatsRemaining: Math.max(0, EARLY_ACCESS_SEAT_LIMIT - activeSeats - 1),
            user: serializeUser(req.user)
        });
    } catch (err) {
        console.error('Early access activation error:', err.message);
        res.status(500).json({ message: 'Unable to activate early access' });
    }
});

router.post('/trial/start', protect, async(req, res) => {
    if (req.user.freeForever) return res.status(403).json({ message: 'Free Forever is included. Choose Pro to unlock unlimited access.' });
    try {
        if (req.user.trialUsedAt) {
            return res.status(400).json({ message: 'Your 7-day trial has already been used on this account.' });
        }

        const alreadyActive = req.user.plan && req.user.plan !== 'free' && (!req.user.planExpiresAt || req.user.planExpiresAt > new Date());
        if (alreadyActive) {
            return res.json({
                message: 'Your account already has active Pro access.',
                user: serializeUser(req.user)
            });
        }

        const now = new Date();
        const expiresAt = new Date(now);
        expiresAt.setDate(expiresAt.getDate() + 7);

        req.user.plan = 'trial';
        req.user.planExpiresAt = expiresAt;
        req.user.subscriptionProvider = 'manual';
        req.user.subscriptionStatus = 'trial';
        req.user.planStartedAt = now;
        req.user.trialStartedAt = now;
        req.user.trialUsedAt = now;
        await req.user.save();

        res.json({
            message: '7-day Pro trial activated',
            user: serializeUser(req.user)
        });
    } catch (err) {
        console.error('Trial activation error:', err.message);
        res.status(500).json({ message: 'Unable to activate trial' });
    }
});

router.post('/razorpay/subscription', protect, async(req, res) => {
    try {
        const { plan } = req.body;
        const market = normalizeMarket(req.body?.market);
        const normalizedPlan = normalizePlan(plan);
        if (normalizedPlan && !availablePlans.includes(normalizedPlan)) {
            return res.status(410).json({ message: 'This plan is no longer available. Choose Monthly or Yearly.' });
        }
        if (!normalizedPlan) return res.status(400).json({ message: 'Invalid plan' });
        if (planDetails[normalizedPlan].checkoutType === 'one_time') {
            return res.status(400).json({ message: 'This plan uses one-time checkout, not subscription checkout.' });
        }

        let selectedPlan;
        try {
            selectedPlan = await resolvePlanPricing(normalizedPlan, {
                market,
                requireLive: process.env.PAYMENT_SIMULATION !== 'true'
            });
        } catch (pricingErr) {
            return res.status(500).json({
                message: `Unable to verify Razorpay ${normalizedPlan} plan amount. Check the plan ID, key mode, and Razorpay amount. ${pricingErr.message}`
            });
        }

        // Explicit regular checkout never carries an offer or its UPI restriction.
        const standard = req.body.paymentChoice === 'standard';
        if (standard && (req.body.regularAmount !== selectedPlan.amount || req.body.offerCode || req.body.firstAmount != null)) {
            return res.status(409).json({ message: 'Refresh and confirm the regular price before paying.' });
        }
        const offer = standard ? null : festiveOffer(selectedPlan, req.user);
        if ((req.body.offerCode || null) !== (offer?.quote.code || null) ||
            (offer && req.body.firstAmount !== offer.quote.firstAmount)) {
            return res.status(409).json({ message: 'The offer changed. Refresh to review the current price before paying.' });
        }
        if (offer) selectedPlan.offer = offer.quote;
        const providerPlanId = getRazorpaySubscriptionPlanId(normalizedPlan, market);
        const authHeader = getRazorpayAuthHeader();

        if (process.env.PAYMENT_SIMULATION === 'true') {
            const subscriptionId = `sub_sim_${Date.now()}`;
            const expiresAt = getFallbackExpiry(normalizedPlan);
            const record = await BillingSubscription.create({
                user: req.user._id,
                plan: normalizedPlan,
                providerSubscriptionId: subscriptionId,
                providerPlanId: 'simulation',
                amount: selectedPlan.amount,
                ...(offer && { firstCycleAmount: offer.quote.firstAmount }),
                currency: selectedPlan.currency,
                status: 'active',
                currentStart: new Date(),
                currentEnd: expiresAt,
                totalCount: 1,
                paidCount: 1,
                remainingCount: 0,
                lastPaymentId: `pay_sim_${Date.now()}`,
                latestEvent: 'simulation.subscription.active',
                raw: { simulation: true }
            });

            const user = await User.findById(req.user._id);
            await setUserPlan(user, normalizedPlan, {
                expiresAt,
                subscriptionId,
                subscriptionProvider: 'razorpay',
                subscriptionStatus: 'active',
                lastPaymentAt: new Date()
            });

            return res.json({
                simulation: true,
                keyId: 'rzp_test_simulation',
                subscription: {
                    id: record.providerSubscriptionId,
                    status: record.status
                },
                plan: selectedPlan,
                market,
                user: serializeUser(user)
            });
        }

        if (!authHeader) return res.status(500).json({ message: 'Razorpay keys not configured' });
        if (!providerPlanId) {
            const planEnvName = market === 'global'
                ? planDetails[normalizedPlan].globalPlanEnv
                : planDetails[normalizedPlan].planEnv;
            return res.status(500).json({
                message: `${planEnvName} is not configured. Create a Razorpay ${selectedPlan.currency} subscription plan and add its ID to the backend environment.`
            });
        }

        const razorpayRes = await requestRazorpay({
            path: '/v1/subscriptions',
            authHeader,
            payload: {
                plan_id: providerPlanId,
                total_count: planDetails[normalizedPlan].subscriptionCycles,
                ...offer?.provider,
                quantity: 1,
                customer_notify: true,
                notes: {
                    userId: String(req.user._id),
                    plan: normalizedPlan,
                    market,
                    currency: selectedPlan.currency,
                    checkoutType: selectedPlan.checkoutType
                }
            }
        });

        if (!razorpayRes.ok) {
            return res.status(razorpayRes.status).json({
                message: getRazorpayErrorMessage(razorpayRes.body)
            });
        }

        if (offer && (razorpayRes.body.offer_id !== offer.provider.offer_id ||
            razorpayRes.body.plan_id !== providerPlanId)) {
            return res.status(502).json({ message: 'Razorpay did not confirm the festive offer. Checkout stopped. Please retry later.' });
        }
        await BillingSubscription.findOneAndUpdate({
            providerSubscriptionId: razorpayRes.body.id
        }, {
            user: req.user._id,
            plan: normalizedPlan,
            provider: 'razorpay',
            providerSubscriptionId: razorpayRes.body.id,
            amount: selectedPlan.amount,
            ...(offer && { firstCycleAmount: offer.quote.firstAmount }),
            currency: selectedPlan.currency,
            latestEvent: 'subscription.created',
            ...mapSubscriptionEntity(razorpayRes.body)
        }, {
            upsert: true,
            new: true,
            setDefaultsOnInsert: true
        });

        res.json({
            keyId: process.env.RAZORPAY_KEY_ID,
            subscription: razorpayRes.body,
            plan: selectedPlan,
            market,
            checkoutType: 'subscription',
            pricingVersion: PRICING_VERSION
        });
    } catch (err) {
        console.error('Razorpay subscription create error:', err.message);
        res.status(500).json({ message: 'Unable to create Razorpay subscription' });
    }
});

router.post('/razorpay/subscription/verify', protect, async(req, res) => {
    try {
        const {
            plan,
            razorpay_subscription_id,
            razorpay_payment_id,
            razorpay_signature
        } = req.body;

        const normalizedPlan = normalizePlan(plan);
        if (!normalizedPlan) return res.status(400).json({ message: 'Invalid plan' });
        if (!razorpay_subscription_id || !razorpay_payment_id || !razorpay_signature) {
            return res.status(400).json({ message: 'Missing Razorpay subscription verification fields' });
        }

        const subscription = await BillingSubscription.findOne({
            user: req.user._id,
            providerSubscriptionId: razorpay_subscription_id
        });

        if (!subscription) {
            return res.status(404).json({ message: 'Subscription record not found' });
        }

        if (subscription.plan !== normalizedPlan) {
            return res.status(400).json({ message: 'Subscription plan mismatch' });
        }

        if (process.env.PAYMENT_SIMULATION !== 'true') {
            if (!process.env.RAZORPAY_KEY_SECRET) {
                return res.status(500).json({ message: 'Razorpay keys missing' });
            }

            const shasum = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET);
            shasum.update(`${razorpay_payment_id}|${subscription.providerSubscriptionId}`);
            if (shasum.digest('hex') !== razorpay_signature) {
                return res.status(400).json({ message: 'Subscription verification failed' });
            }
        }

        subscription.status = 'authenticated';
        subscription.lastPaymentId = razorpay_payment_id;
        subscription.latestEvent = 'checkout.subscription.authorized';
        if (!subscription.currentStart) subscription.currentStart = new Date();
        if (!subscription.currentEnd) subscription.currentEnd = getFallbackExpiry(normalizedPlan);
        await subscription.save();

        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ message: 'User not found' });

        await setUserPlan(user, normalizedPlan, {
            expiresAt: subscription.currentEnd || getFallbackExpiry(normalizedPlan),
            subscriptionId: subscription.providerSubscriptionId,
            subscriptionProvider: 'razorpay',
            subscriptionStatus: subscription.status,
            lastPaymentAt: new Date()
        });

        res.json({
            message: 'Subscription verified',
            user: serializeUser(user),
            subscription,
            plan: normalizedPlan
        });
    } catch (err) {
        console.error('Razorpay subscription verify error:', err.message);
        res.status(500).json({ message: 'Subscription verification failed' });
    }
});

const AUTO_REFUND_WINDOW_DAYS = 7;

router.post('/razorpay/subscription/cancel', protect, async(req, res) => {
    try {
        const subscription = await BillingSubscription.findOne({
            user: req.user._id,
            providerSubscriptionId: req.user.razorpaySubscriptionId
        });

        if (!subscription) return res.status(404).json({ message: 'Active subscription not found' });

        const cycleStart = subscription.currentStart || subscription.createdAt;
        const withinRefundWindow = Boolean(
            cycleStart && (Date.now() - new Date(cycleStart).getTime()) <= AUTO_REFUND_WINDOW_DAYS * 24 * 60 * 60 * 1000
        );
        const cancelAtCycleEnd = withinRefundWindow ? false : (req.body?.cancelAtCycleEnd !== false);

        if (process.env.PAYMENT_SIMULATION === 'true') {
            subscription.status = cancelAtCycleEnd ? 'cancel_scheduled' : 'cancelled';
            subscription.latestEvent = withinRefundWindow
                ? 'simulation.subscription.cancelled_refunded'
                : 'simulation.subscription.cancelled';
            if (!cancelAtCycleEnd) subscription.endedAt = new Date();
            await subscription.save();

            const user = await User.findById(req.user._id);
            if (cancelAtCycleEnd) {
                user.subscriptionStatus = 'cancel_scheduled';
                await user.save();
            } else {
                await setUserFree(user, 'cancelled');
            }

            return res.json({
                message: withinRefundWindow
                    ? 'Subscription cancelled and full refund initiated automatically (7-day guarantee).'
                    : 'Subscription will cancel at the end of your current billing cycle.',
                refunded: withinRefundWindow,
                refund: withinRefundWindow ? { id: `sim_refund_${Date.now()}`, status: 'processed' } : null,
                user: serializeUser(user),
                subscription
            });
        }

        const authHeader = getRazorpayAuthHeader();
        if (!authHeader) return res.status(500).json({ message: 'Razorpay keys not configured' });

        const razorpayRes = await requestRazorpay({
            path: `/v1/subscriptions/${subscription.providerSubscriptionId}/cancel`,
            authHeader,
            payload: {
                cancel_at_cycle_end: Boolean(cancelAtCycleEnd)
            }
        });

        if (!razorpayRes.ok) {
            return res.status(razorpayRes.status).json({
                message: getRazorpayErrorMessage(razorpayRes.body)
            });
        }

        Object.assign(subscription, mapSubscriptionEntity(razorpayRes.body), {
            latestEvent: withinRefundWindow ? 'subscription.cancelled_refund_requested' : 'subscription.cancel_requested'
        });
        await subscription.save();

        let refundResult = { ok: false, body: null };
        if (withinRefundWindow) {
            let paymentId = subscription.lastPaymentId || '';
            if (!paymentId) {
                const invoicesRes = await requestRazorpay({
                    method: 'GET',
                    path: `/v1/invoices?subscription_id=${encodeURIComponent(subscription.providerSubscriptionId)}&count=5`,
                    authHeader
                });
                const items = Array.isArray(invoicesRes.body?.items) ? invoicesRes.body.items : [];
                const paidInvoice = items.find((inv) => inv.status === 'paid' && inv.payment_id);
                if (paidInvoice) paymentId = paidInvoice.payment_id;
            }

            if (paymentId) {
                refundResult = await requestRazorpay({
                    path: `/v1/payments/${encodeURIComponent(paymentId)}/refund`,
                    authHeader,
                    payload: {
                        notes: {
                            reason: '7-day cancellation auto-refund',
                            userId: String(req.user._id),
                            subscriptionId: subscription.providerSubscriptionId
                        }
                    }
                });
            }
        }

        const user = await User.findById(req.user._id);
        if (cancelAtCycleEnd && subscription.currentEnd && subscription.currentEnd > new Date()) {
            user.subscriptionStatus = 'cancel_scheduled';
            await user.save();
        } else {
            await setUserFree(user, 'cancelled');
        }

        const message = withinRefundWindow
            ? (refundResult.ok
                ? 'Subscription cancelled and full refund initiated automatically.'
                : 'Subscription cancelled. Automatic refund could not be triggered—please contact support with your subscription ID.')
            : 'Subscription will cancel at the end of your current billing cycle (past the 7-day refund window).';

        res.json({
            message,
            refunded: Boolean(withinRefundWindow && refundResult.ok),
            refund: refundResult.ok ? refundResult.body : null,
            user: serializeUser(user),
            subscription
        });
    } catch (err) {
        console.error('Razorpay subscription cancel error:', err.message);
        res.status(500).json({ message: 'Unable to cancel subscription' });
    }
});

router.post('/razorpay/order', protect, async(req, res) => {
    try {
        const { plan } = req.body;
        const market = normalizeMarket(req.body?.market);
        const normalizedPlan = normalizePlan(plan);
        if (normalizedPlan && !availablePlans.includes(normalizedPlan)) {
            return res.status(410).json({ message: 'This plan is no longer available. Choose Monthly or Yearly.' });
        }
        if (!normalizedPlan) return res.status(400).json({ message: 'Invalid plan' });
        let selectedPlan;
        try {
            selectedPlan = await resolvePlanPricing(normalizedPlan, {
                market,
                requireLive: process.env.PAYMENT_SIMULATION !== 'true'
            });
        } catch (pricingErr) {
            return res.status(500).json({
                message: `Unable to verify Razorpay ${normalizedPlan} plan amount. Check the plan ID, key mode, and Razorpay amount. ${pricingErr.message}`
            });
        }

        const authHeader = getRazorpayAuthHeader();
        if (process.env.PAYMENT_SIMULATION === 'true') {
            return res.json({
                simulation: true,
                keyId: 'rzp_test_simulation',
                order: { id: 'order_sim_' + Date.now(), amount: Math.round(selectedPlan.amount * 100), currency: selectedPlan.currency },
                plan: selectedPlan,
                market
            });
        }

        if (!authHeader) return res.status(500).json({ message: 'Razorpay keys not configured' });

        const razorpayRes = await createRazorpayOrder({
            amount: Math.round(selectedPlan.amount * 100),
            currency: selectedPlan.currency,
            receipt: `plan_${normalizedPlan}_${Date.now()}`,
            notes: {
                userId: String(req.user._id),
                plan: normalizedPlan,
                market,
                currency: selectedPlan.currency,
                checkoutType: selectedPlan.checkoutType
            }
        }, authHeader);

        if (!razorpayRes.ok) {
            return res.status(razorpayRes.status).json({
                message: getRazorpayErrorMessage(razorpayRes.body)
            });
        }

        res.json({
            keyId: process.env.RAZORPAY_KEY_ID,
            order: razorpayRes.body,
            plan: selectedPlan,
            market,
            pricingVersion: PRICING_VERSION
        });
    } catch (err) {
        console.error('Razorpay plan order error:', err.message);
        res.status(500).json({ message: 'Unable to create Razorpay order' });
    }
});

router.post('/invoices/:id/payment-link', protect, async(req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) return rejectInvalidObjectId(res, 'invoice');

        const invoice = await Invoice.findOne({
            _id: req.params.id,
            user: req.user._id
        });

        if (!invoice) return res.status(404).json({ message: 'Invoice not found' });
        if (invoice.documentType === 'proposal') return res.status(400).json({ message: 'Proposals cannot be paid' });
        if (invoice.status === 'paid') return res.status(400).json({ message: 'This invoice is already paid' });

        const amount = Number(invoice.amount || 0);
        if (!Number.isFinite(amount) || amount <= 0) {
            return res.status(400).json({ message: 'Invoice amount must be greater than zero' });
        }

        if (isReusablePaymentLink(invoice.paymentLink)) {
            return res.json({
                message: 'Payment link already exists',
                paymentLink: invoice.paymentLink,
                invoice
            });
        }

        const publicUrl = getPublicInvoiceUrl(process.env.FRONTEND_URL, invoice._id);

        invoice.paymentLink = {
            provider: 'direct',
            providerPaymentLinkId: `direct_${invoice._id}`,
            shortUrl: publicUrl,
            status: 'created',
            amount,
            currency: invoice.currency || 'INR',
            createdAt: new Date(),
            paidAt: null,
            paymentId: '',
            raw: { direct: true }
        };
        appendInvoicePaymentEvent(invoice, {
            type: 'payment_link.created',
            providerPaymentLinkId: invoice.paymentLink.providerPaymentLinkId,
            status: 'created',
            amount,
            currency: invoice.currency || 'INR',
            message: 'Direct UPI & Bank invoice payment link created.'
        });
        await invoice.save();

        return res.json({
            message: 'Direct payment link created',
            paymentLink: invoice.paymentLink,
            invoice
        });
    } catch (err) {
        console.error('Invoice payment link error:', err.message);
        res.status(500).json({ message: 'Unable to create payment link' });
    }
});

router.post('/public/order', async(req, res) => {
    return res.status(400).json({
        message: 'Invoices are paid directly to the freelancer via UPI QR or Bank Transfer. Platform does not route client funds.'
    });
});

router.post('/public/verify', async(req, res) => {
    try {
        const { invoiceId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
        if (!isValidObjectId(invoiceId)) return rejectInvalidObjectId(res, 'invoice');
        const invoice = await Invoice.findById(invoiceId).populate('user', 'companyName name email');
        if (!invoice) return res.status(404).json({ message: 'Not found' });
        if (invoice.documentType === 'proposal') return res.status(400).json({ message: 'Proposals cannot be paid' });

        if (invoice.status === 'paid') {
            return res.json({ message: 'Already paid', status: 'paid' });
        }

        if (!razorpay_payment_id || !razorpay_order_id || !razorpay_signature) {
            return res.status(400).json({ message: 'Order ID, payment ID, and signature are required.' });
        }

        // Compute net payable balance (after TDS)
        const netPayable = invoiceBalance(invoice);
        if (!Number.isFinite(netPayable) || netPayable <= 0) {
            return res.status(400).json({ message: 'Invalid invoice balance.' });
        }
        const expectedPaise = Math.round(netPayable * 100);
        const invCurrency = String(invoice.currency || 'INR').toUpperCase();
        let confirmedAmount = expectedPaise;

        if (process.env.PAYMENT_SIMULATION !== 'true') {
            if (!process.env.RAZORPAY_KEY_SECRET) {
                return res.status(500).json({ message: 'Razorpay keys missing' });
            }

            const shasum = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET);
            shasum.update(`${razorpay_order_id}|${razorpay_payment_id}`);
            if (shasum.digest('hex') !== razorpay_signature) {
                return res.status(400).json({ message: 'Verification failed' });
            }

            const authHeader = getRazorpayAuthHeader();
            if (!authHeader) {
                return res.status(500).json({ message: 'Razorpay credentials not configured' });
            }

            let orderRes;
            let paymentRes;
            try {
                [orderRes, paymentRes] = await Promise.all([
                    requestRazorpay({ path: `/v1/orders/${razorpay_order_id}`, method: 'GET', authHeader }),
                    requestRazorpay({ path: `/v1/payments/${razorpay_payment_id}`, method: 'GET', authHeader })
                ]);
            } catch (providerErr) {
                return res.status(502).json({ message: 'Could not verify payment with provider. Please try again.' });
            }

            if (!orderRes?.ok || !orderRes?.body || !paymentRes?.ok || !paymentRes?.body) {
                return res.status(400).json({ message: 'Provider order or payment lookup failed.' });
            }

            const orderBody = orderRes.body;
            const paymentBody = paymentRes.body;

            const notesInvoiceId = orderBody.notes?.invoiceId || orderBody.receipt || paymentBody.notes?.invoiceId;
            if (!notesInvoiceId || String(notesInvoiceId) !== String(invoice._id)) {
                return res.status(400).json({ message: 'Payment order does not match this invoice.' });
            }

            if (String(paymentBody.order_id || '') !== String(razorpay_order_id)) {
                return res.status(400).json({ message: 'Payment does not belong to the expected order.' });
            }

            if (String(paymentBody.status || '').toLowerCase() !== 'captured') {
                return res.status(400).json({ message: `Payment is not captured (status: ${paymentBody.status || 'unknown'}).` });
            }

            const orderCurrency = String(orderBody.currency || '').toUpperCase();
            const paymentCurrency = String(paymentBody.currency || '').toUpperCase();
            if (orderCurrency !== invCurrency || paymentCurrency !== invCurrency) {
                return res.status(400).json({ message: `Payment currency (${paymentCurrency || orderCurrency}) does not match invoice (${invCurrency}).` });
            }

            const paidPaise = Number(paymentBody.amount || 0);
            confirmedAmount = paidPaise;
            if (!Number.isSafeInteger(paidPaise) || paidPaise < expectedPaise) {
                return res.status(400).json({ message: 'Payment amount does not fully cover the invoice balance.' });
            }
        }

        // Atomic claim to prevent concurrent double-crediting or payment replay
        const claimed = await Invoice.findOneAndUpdate(
            {
                _id: invoice._id,
                status: { $ne: 'paid' },
                'paymentLink.paymentId': { $ne: razorpay_payment_id }
            },
            {
                $set: {
                    status: 'paid',
                    paidAt: new Date(),
                    'paymentLink.status': 'paid',
                    'paymentLink.paymentId': razorpay_payment_id,
                    'paymentLink.paidAt': new Date()
                }
            },
            { new: true }
        ).populate('user', 'companyName name email');

        if (!claimed) {
            const latest = await Invoice.findById(invoice._id);
            if (latest?.status === 'paid') {
                return res.json({ message: 'Already paid', status: 'paid' });
            }
            return res.status(400).json({ message: 'This payment has already been credited.' });
        }

        await markInvoicePaidFromPayment(claimed, {
            paymentId: razorpay_payment_id,
            paymentEntity: { amount: confirmedAmount, currency: invCurrency }
        });
        res.json({ message: 'Success', status: 'paid' });
    } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

router.post('/razorpay/verify', protect, async(req, res) => {
    try {
        const { plan, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
        const normalizedPlan = normalizePlan(plan);
        if (!normalizedPlan) return res.status(400).json({ message: 'Invalid plan' });
        if (process.env.PAYMENT_SIMULATION === 'true' && !availablePlans.includes(normalizedPlan)) return res.status(410).json({ message: 'This plan is no longer available.' });
        if (!razorpay_payment_id) return res.status(400).json({ message: 'Payment ID is required' });

        // Atomic replay prevention across users: check globally first
        const existingPaymentUser = await User.findOne({ processedPaymentIds: razorpay_payment_id });
        if (existingPaymentUser) {
            return res.status(400).json({ message: 'This payment has already been applied.' });
        }

        let verifiedPlan = normalizedPlan;

        if (process.env.PAYMENT_SIMULATION !== 'true') {
            if (!process.env.RAZORPAY_KEY_SECRET) {
                return res.status(500).json({ message: 'Razorpay keys missing' });
            }

            const shasum = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET);
            shasum.update(`${razorpay_order_id}|${razorpay_payment_id}`);
            if (shasum.digest('hex') !== razorpay_signature) return res.status(400).json({ message: 'Verification failed' });

            // Fetch order from Razorpay to verify genuine plan, owning user, amount, and currency
            let orderVerified = false;
            const authHeader = getRazorpayAuthHeader();
            if (authHeader && razorpay_order_id) {
                try {
                    const orderRes = await requestRazorpay({
                        path: `/v1/orders/${razorpay_order_id}`,
                        method: 'GET',
                        authHeader
                    });
                    if (orderRes.ok && orderRes.body) {
                        const orderUserId = orderRes.body.notes?.userId;
                        if (!orderUserId || String(orderUserId) !== String(req.user._id)) {
                            return res.status(403).json({ message: 'Payment order does not belong to this account.' });
                        }
                        const orderPlan = normalizePlan(orderRes.body.notes?.plan);
                        if (!orderPlan) {
                            return res.status(400).json({ message: 'Order does not contain a valid plan.' });
                        }
                        const orderMarket = normalizeMarket(orderRes.body.notes?.market);
                        const expectedCurrency = orderMarket === 'global' ? DEFAULT_GLOBAL_CURRENCY : 'INR';
                        const expectedPaise = Math.round(getPlanAmount(orderPlan, 0, orderMarket) * 100);
                        const orderCurrency = String(orderRes.body.currency || '').toUpperCase();
                        if (orderCurrency !== expectedCurrency) {
                            return res.status(400).json({ message: 'Payment currency mismatch.' });
                        }
                        if (Number(orderRes.body.amount || 0) < expectedPaise) {
                            return res.status(400).json({ message: 'Payment amount is less than plan price.' });
                        }
                        const paymentRes = await requestRazorpay({
                            path: '/v1/payments/' + encodeURIComponent(razorpay_payment_id),
                            method: 'GET', authHeader
                        });
                        const paid = paymentRes.body;
                        if (!paymentRes.ok || paid?.id !== razorpay_payment_id ||
                            paid.order_id !== razorpay_order_id || paid.status !== 'captured' ||
                            paid.currency !== expectedCurrency || Number(paid.amount) !== Number(orderRes.body.amount)) {
                            return res.status(400).json({ message: 'Could not confirm the captured payment for this order.' });
                        }
                        await recordTeamReceipt(req.user._id, paid);
                        verifiedPlan = orderPlan;
                        orderVerified = true;
                    }
                } catch (orderErr) {
                    console.warn('[Payment] Could not fetch Razorpay order for plan verification:', orderErr.message);
                }
            }

            if (!orderVerified) {
                return res.status(400).json({ message: 'Could not verify payment plan with payment provider.' });
            }
        }

        // Atomic plan activation + payment ID recording in one operation so partial failure never locks out retries
        const now = new Date();
        const expiresAt = getFallbackExpiry(verifiedPlan);
        const user = await User.findOneAndUpdate(
            { _id: req.user._id, processedPaymentIds: { $ne: razorpay_payment_id } },
            {
                $addToSet: { processedPaymentIds: razorpay_payment_id },
                $set: {
                    plan: 'pro',
                    planType: verifiedPlan,
                    planExpiresAt: expiresAt,
                    subscriptionProvider: 'razorpay',
                    subscriptionStatus: 'one_time_payment',
                    lastPaymentAt: now
                }
            },
            { new: true }
        );
        if (!user) {
            return res.status(400).json({ message: 'This payment has already been processed or applied.' });
        }

        res.json({ message: 'Success', user: serializeUser(user), plan: verifiedPlan });
    } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

router.post('/request', protect, upload.single('screenshot'), async(req, res) => {
    try {
        const { plan } = req.body;
        const normalizedPlan = normalizePlan(plan);
        if (normalizedPlan && !availablePlans.includes(normalizedPlan)) {
            return res.status(410).json({ message: 'This plan is no longer available. Choose Monthly or Yearly.' });
        }
        if (!req.file) return res.status(400).json({ message: 'File required' });
        if (!normalizedPlan) return res.status(400).json({ message: 'Invalid plan' });

        await PaymentRequest.create({
            user: req.user._id,
            screenshot: req.file.originalname,
            screenshotName: req.file.originalname,
            screenshotContentType: req.file.mimetype,
            screenshotSize: req.file.size,
            screenshotData: req.file.buffer,
            plan: normalizedPlan,
            amount: getPlanAmount(normalizedPlan),
            currency: 'INR',
            status: 'pending'
        });

        res.json({ message: 'Submitted' });
    } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

router.get('/requests', protect, async(req, res) => {
    try {
        if (req.user.role !== 'admin') return res.status(403).json({ message: 'Forbidden' });
        const requests = await PaymentRequest.find()
            .select('-screenshotData')
            .populate('user', 'name email')
            .sort({ createdAt: -1 });

        res.json(requests.map((request) => ({
            ...request.toObject(),
            screenshotUrl: `/api/payment/requests/${request._id}/screenshot`
        })));
    } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

router.get('/admin/revenue', protect, async(req, res) => {
    try {
        if (req.user.role !== 'admin') return res.status(403).json({ message: 'Forbidden' });

        const agencyPaidStatuses = ['paid', 'in_progress', 'delivered'];
        const activeSubscriptionStatuses = ['active', 'authenticated'];
        const now = new Date();
        const paidPlanIds = ['pro', ...Object.keys(planDetails)];
        const freeAccessPlanIds = ['free', 'trial', 'early_access'];
        const isActivePlan = (user) => !user.planExpiresAt || user.planExpiresAt > now;
        const getAccessType = (user) => {
            const plan = user.plan || 'free';
            if (paidPlanIds.includes(plan) && isActivePlan(user)) return 'paid';
            if (freeAccessPlanIds.includes(plan)) return 'free';
            return 'free';
        };
        const paidUserMatch = {
            role: { $ne: 'admin' },
            plan: { $in: paidPlanIds },
            $or: [
                { planExpiresAt: null },
                { planExpiresAt: { $gt: now } }
            ]
        };
        const [userStats, invoiceStatsResult, activeSubscriptions, billingSubscriptions, manualPaymentRequests, directCheckoutUsers, agencyEarningsResult, paidUsers, allAccessUsers, recentSubscriptions, recentPaidInvoices] = await Promise.all([
            User.aggregate([
                { $match: { role: { $ne: 'admin' } } },
                {
                    $group: {
                        _id: null,
                        totalUsers: { $sum: 1 },
                        proUsers: {
                            $sum: {
                                $cond: [{ $in: ['$plan', ['monthly', 'yearly', 'founder90', 'trial', 'early_access', 'pro']] }, 1, 0]
                            }
                        },
                        trialUsers: {
                            $sum: {
                                $cond: [{ $eq: ['$plan', 'trial'] }, 1, 0]
                            }
                        }
                    }
                }
            ]),
            Invoice.aggregate([
                { $match: { documentType: { $ne: 'proposal' } } },
                {
                    $group: {
                        _id: null,
                        totalInvoiceValue: { $sum: '$amount' },
                        paidRevenue: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, '$amount', 0] } },
                        pendingRevenue: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, '$amount', 0] } },
                        totalInvoices: { $sum: 1 },
                        paidInvoices: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, 1, 0] } },
                        paymentLinks: {
                            $sum: {
                                $cond: [{ $gt: [{ $strLenCP: { $ifNull: ['$paymentLink.shortUrl', ''] } }, 0] }, 1, 0]
                            }
                        }
                    }
                }
            ]),
            BillingSubscription.find({
                status: { $in: activeSubscriptionStatuses }
            }).select('plan amount currency status currentEnd providerSubscriptionId updatedAt').lean(),
            BillingSubscription.find()
                .select('user plan amount firstCycleAmount currency status paidCount lastPaymentId latestEvent currentEnd updatedAt createdAt')
                .lean(),
            PaymentRequest.find({ status: 'approved' })
                .select('user plan amount currency status approvedAt updatedAt createdAt')
                .lean(),
            User.find({
                role: { $ne: 'admin' },
                lastPaymentAt: { $ne: null },
                plan: { $in: Object.keys(planDetails) },
                subscriptionStatus: { $in: ['one_time_payment', 'webhook_payment'] }
            }).select('plan subscriptionStatus lastPaymentAt').lean(),
            AgencySetup.aggregate([
                { $match: { status: { $in: agencyPaidStatuses } } },
                {
                    $group: {
                        _id: null,
                        collected: { $sum: '$amount' },
                        count: { $sum: 1 }
                    }
                }
            ]),
            User.find(paidUserMatch)
                .select('name email phone plan subscriptionStatus subscriptionProvider planStartedAt planExpiresAt lastPaymentAt createdAt')
                .sort({ lastPaymentAt: -1, planStartedAt: -1, createdAt: -1 })
                .limit(100)
                .lean(),
            User.find({ role: { $ne: 'admin' } })
                .select('name email phone linkedinUrl plan isDemo persona freelanceExperience onboardingCompleted subscriptionStatus subscriptionProvider planStartedAt planExpiresAt freeAccessStartedAt freeAccessExpiresAt lastPaymentAt createdAt')
                .sort({ createdAt: -1 })
                .limit(300)
                .lean(),
            BillingSubscription.find()
                .select('plan amount currency status currentEnd providerSubscriptionId latestEvent lastPaymentId updatedAt createdAt')
                .sort({ updatedAt: -1 })
                .limit(8)
                .lean(),
            Invoice.find({ documentType: { $ne: 'proposal' }, status: 'paid' })
                .select('clientName clientEmail invoiceNumber amount currency paidAt paymentLink paymentEvents')
                .sort({ paidAt: -1, updatedAt: -1 })
                .limit(8)
                .lean()
        ]);

        const userSummary = userStats[0] || { totalUsers: 0, proUsers: 0, trialUsers: 0 };
        const invoiceSummary = invoiceStatsResult[0] || {
            totalInvoiceValue: 0,
            paidRevenue: 0,
            pendingRevenue: 0,
            totalInvoices: 0,
            paidInvoices: 0,
            paymentLinks: 0
        };
        const mrr = activeSubscriptions.reduce((sum, subscription) => {
            const rawInr = toInr(subscription.amount || 0, subscription.currency || 'INR');
            if (subscription.plan === 'yearly') return sum + rawInr / 12;
            if (subscription.plan === 'founder90') return sum + rawInr / 3;
            return sum + rawInr;
        }, 0);
        const subscriptionRevenue = billingSubscriptions.reduce((sum, subscription) => {
            const planInr = toInr(getPlanAmount(subscription.plan, subscription.amount), subscription.currency || 'INR');
            const cycles = getSubscriptionPaidCycles(subscription);
            const discount = cycles && subscription.firstCycleAmount
                ? toInr(subscription.amount - subscription.firstCycleAmount, subscription.currency) : 0;
            return sum + planInr * cycles - discount;
        }, 0);
        const manualRevenue = manualPaymentRequests.reduce((sum, request) => {
            const planInr = toInr(getPlanAmount(request.plan, request.amount), request.currency || 'INR');
            return sum + planInr;
        }, 0);
        const knownPlanRevenueUserIds = new Set([
            ...billingSubscriptions.map((subscription) => String(subscription.user || '')).filter(Boolean),
            ...manualPaymentRequests.map((request) => String(request.user || '')).filter(Boolean)
        ]);
        const directCheckoutEstimate = directCheckoutUsers
            .filter((user) => !knownPlanRevenueUserIds.has(String(user._id)))
            .filter((user) => !user.planExpiresAt || new Date(user.planExpiresAt) > new Date())
            .reduce((sum, user) => sum + getPlanAmount(user.plan), 0);
        const agencyEarnings = agencyEarningsResult[0] || { collected: 0, count: 0 };
        const planRevenue = subscriptionRevenue + manualRevenue + directCheckoutEstimate;
        const totalProductEarnings = planRevenue + Number(agencyEarnings.collected || 0);

        res.json({
            users: userSummary,
            invoices: invoiceSummary,
            platformEarnings: {
                totalEarned: Math.round(totalProductEarnings),
                planRevenue: Math.round(planRevenue),
                agencyRevenue: Math.round(Number(agencyEarnings.collected || 0)),
                currency: 'INR',
                sources: {
                    subscriptions: {
                        count: billingSubscriptions.filter((subscription) => getSubscriptionPaidCycles(subscription) > 0).length,
                        collected: Math.round(subscriptionRevenue)
                    },
                    manualApprovals: {
                        count: manualPaymentRequests.length,
                        collected: Math.round(manualRevenue)
                    },
                    directCheckoutEstimate: {
                        count: directCheckoutUsers.filter((user) => !knownPlanRevenueUserIds.has(String(user._id))).length,
                        collected: Math.round(directCheckoutEstimate)
                    },
                    agencySetup: {
                        count: Number(agencyEarnings.count || 0),
                        collected: Math.round(Number(agencyEarnings.collected || 0))
                    }
                },
                note: 'Admin-only platform earnings. Customer invoice amounts are shown separately and are not counted as ClientFlow AI earnings.'
            },
            subscriptions: {
                active: activeSubscriptions.length,
                mrr: Math.round(mrr),
                recent: recentSubscriptions
            },
            paidUsers: paidUsers.map((user) => ({
                id: user._id,
                name: user.name || 'Unnamed user',
                email: user.email || '',
                phone: user.phone || '',
                linkedinUrl: user.linkedinUrl || '',
                plan: user.plan || 'paid',
                amount: getPlanAmount(user.plan),
                currency: 'INR',
                subscriptionStatus: user.subscriptionStatus || '',
                subscriptionProvider: user.subscriptionProvider || '',
                planStartedAt: user.planStartedAt || null,
                planExpiresAt: user.planExpiresAt || null,
                lastPaymentAt: user.lastPaymentAt || null,
                createdAt: user.createdAt || null
            })),
            userAccess: {
                summary: {
                    total: allAccessUsers.length,
                    paid: allAccessUsers.filter((user) => {
                        const isPaidPlan = paidPlanIds.includes(user.plan || 'free');
                        const isExpired = user.planExpiresAt && new Date(user.planExpiresAt) <= now;
                        return isPaidPlan && !isExpired && !user.isDemo;
                    }).length,
                    freeAccess: allAccessUsers.filter((user) => {
                        if (user.isDemo) return false;
                        if (paidPlanIds.includes(user.plan || 'free')) return false;
                        if (user.freeAccessExpiresAt && new Date(user.freeAccessExpiresAt) <= now) return false;
                        return Boolean(user.freeAccessStartedAt || user.freeAccessExpiresAt || ['free', 'trial', 'early_access'].includes(user.plan));
                    }).length,
                    demo: allAccessUsers.filter((user) => Boolean(user.isDemo)).length,
                    expired: allAccessUsers.filter((user) => {
                        if (user.planExpiresAt && new Date(user.planExpiresAt) <= now) return true;
                        if (user.freeAccessExpiresAt && new Date(user.freeAccessExpiresAt) <= now) return true;
                        return false;
                    }).length,
                    free: allAccessUsers.filter((user) => !user.isDemo && !paidPlanIds.includes(user.plan || 'free')).length
                },
                users: allAccessUsers.map((user) => {
                    const isPaidPlan = paidPlanIds.includes(user.plan || 'free');
                    const nowTime = now.getTime();
                    let accessCategory = 'free';
                    let isExpired = false;
                    let daysRemaining = null;
                    let daysExpired = null;

                    if (user.isDemo) {
                        accessCategory = 'demo';
                    } else if (isPaidPlan) {
                        if (user.planExpiresAt && new Date(user.planExpiresAt) <= now) {
                            accessCategory = 'expired';
                            isExpired = true;
                        } else {
                            accessCategory = 'paid';
                        }
                    } else if (user.freeAccessExpiresAt && new Date(user.freeAccessExpiresAt) <= now) {
                        accessCategory = 'expired';
                        isExpired = true;
                    } else if (user.freeAccessStartedAt || user.freeAccessExpiresAt || ['free', 'trial', 'early_access'].includes(user.plan)) {
                        accessCategory = 'free_access';
                    }

                    if (user.planExpiresAt) {
                        const exp = new Date(user.planExpiresAt).getTime();
                        if (!Number.isNaN(exp)) {
                            const diffDays = Math.round((exp - nowTime) / (24 * 60 * 60 * 1000));
                            if (diffDays >= 0) daysRemaining = diffDays;
                            else {
                                daysExpired = Math.abs(diffDays);
                                isExpired = true;
                            }
                        }
                    } else if (user.freeAccessExpiresAt || user.freeAccessStartedAt) {
                        const started = user.freeAccessStartedAt ? new Date(user.freeAccessStartedAt).getTime() : (user.createdAt ? new Date(user.createdAt).getTime() : nowTime);
                        const exp = user.freeAccessExpiresAt ? new Date(user.freeAccessExpiresAt).getTime() : (started + 30 * 24 * 60 * 60 * 1000);
                        const diffDays = Math.round((exp - nowTime) / (24 * 60 * 60 * 1000));
                        if (diffDays >= 0) daysRemaining = diffDays;
                        else {
                            daysExpired = Math.abs(diffDays);
                            isExpired = true;
                        }
                    }

                    const accessType = accessCategory === 'paid' ? 'paid' : (accessCategory === 'demo' ? 'demo' : 'free');

                    return {
                        id: user._id,
                        name: user.name || 'Unnamed user',
                        email: user.email || '',
                        phone: user.phone || '',
                linkedinUrl: user.linkedinUrl || '',
                        plan: user.plan || 'free',
                        accessType,
                        accessCategory,
                        isDemo: Boolean(user.isDemo),
                        persona: user.persona || '',
                        freelanceExperience: user.freelanceExperience || '',
                        onboardingCompleted: Boolean(user.onboardingCompleted),
                        isExpired,
                        daysRemaining,
                        daysExpired,
                        amount: accessCategory === 'paid' ? getPlanAmount(user.plan) : 0,
                        currency: 'INR',
                        subscriptionStatus: user.subscriptionStatus || '',
                        subscriptionProvider: user.subscriptionProvider || '',
                        planStartedAt: user.planStartedAt || null,
                        planExpiresAt: user.planExpiresAt || null,
                        freeAccessStartedAt: user.freeAccessStartedAt || null,
                        freeAccessExpiresAt: user.freeAccessExpiresAt || null,
                        lastPaymentAt: user.lastPaymentAt || null,
                        createdAt: user.createdAt || null
                    };
                })
            },
            recentPaidInvoices
        });
    } catch (err) {
        console.error('ADMIN REVENUE ERROR:', err.message);
        res.status(500).json({ message: 'Unable to load revenue dashboard' });
    }
});

router.post('/admin/request-phones', protect, async(req, res) => {
    try {
        if (req.user.role !== 'admin') return res.status(403).json({ message: 'Forbidden' });
        const sendEmail = require('../utils/sendEmail');
        const usersWithoutPhone = await User.find({
            role: { $ne: 'admin' },
            $or: [
                { phone: { $exists: false } },
                { phone: null },
                { phone: '' }
            ]
        }).select('name email').lean();

        let sentCount = 0;
        for (const u of usersWithoutPhone) {
            if (!u.email || u.email.endsWith('@clientflow.user')) continue;
            try {
                await sendEmail(
                    u.email,
                    '📱 Add your WhatsApp for Instant Payment Alerts on ClientFlow AI',
                    `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
                        <h2 style="color: #0f172a; margin-top: 0;">Hi ${u.name || 'there'} 👋</h2>
                        <p style="color: #334155; font-size: 15px; line-height: 1.6;">
                            We recently added <strong>Direct WhatsApp Payment Tracking & Invoice Alerts</strong> to your ClientFlow AI workspace!
                        </p>
                        <p style="color: #334155; font-size: 15px; line-height: 1.6;">
                            Add your WhatsApp number so you receive instant alerts when:
                        </p>
                        <ul style="color: #334155; font-size: 14px; line-height: 1.8;">
                            <li>A client views or signs your AI proposal</li>
                            <li>A client completes an invoice payment via UPI or Razorpay</li>
                            <li>Payment reminder follow-ups are ready to send</li>
                        </ul>
                        <div style="margin: 28px 0; text-align: center;">
                            <a href="https://www.clientflowai.in/client-flow" style="background-color: #059669; color: white; padding: 14px 28px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 15px; display: inline-block;">
                                📱 Connect WhatsApp in 1 Click
                            </a>
                        </div>
                        <p style="font-size: 13px; color: #64748b; text-align: center;">
                            Best regards,<br/><strong>Ashieq</strong> — Builder, ClientFlow AI
                        </p>
                    </div>`
                );
                sentCount++;
            } catch (err) {
                console.error(`Failed to send phone request email to ${u.email}:`, err.message);
            }
        }

        res.json({ success: true, sentCount, totalUsersWithoutPhone: usersWithoutPhone.length });
    } catch (err) {
        console.error('Request phones error:', err.message);
        res.status(500).json({ message: 'Error sending phone requests' });
    }
});

router.get('/requests/:id/screenshot', protect, async(req, res) => {
    try {
        if (req.user.role !== 'admin') return res.status(403).json({ message: 'Forbidden' });
        if (!isValidObjectId(req.params.id)) return rejectInvalidObjectId(res, 'payment request');

        const request = await PaymentRequest.findById(req.params.id).select('+screenshotData');
        if (!request) return res.status(404).json({ message: 'Not found' });
        if (!request.screenshotData) return res.status(410).json({ message: 'Screenshot is not available' });

        res.set('Content-Type', request.screenshotContentType || 'application/octet-stream');
        res.set('Content-Length', String(request.screenshotData.length));
        res.send(request.screenshotData);
    } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

router.put('/approve/:id', protect, async(req, res) => {
    try {
        if (req.user.role !== 'admin') return res.status(403).json({ message: 'Forbidden' });
        if (!isValidObjectId(req.params.id)) return rejectInvalidObjectId(res, 'payment request');
        const request = await PaymentRequest.findById(req.params.id);
        if (!request) return res.status(404).json({ message: 'Not found' });
        request.status = 'approved';
        request.amount = getPlanAmount(request.plan, request.amount);
        request.currency = request.currency || 'INR';
        request.approvedAt = request.approvedAt || new Date();
        await request.save();
        const user = await User.findById(request.user);
        if (user) await setUserPlan(user, request.plan, {
            subscriptionStatus: 'manual_approval',
            lastPaymentAt: new Date()
        });
        res.json({ message: 'Approved' });
    } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

const syncSubscriptionFromWebhook = async(event, subscriptionEntity, paymentEntity = null) => {
    if (!subscriptionEntity?.id) return;

    const notes = subscriptionEntity.notes || {};
    let subscription = await BillingSubscription.findOne({
        providerSubscriptionId: subscriptionEntity.id
    });

    const normalizedPlan = normalizePlan(subscription?.plan || notes.plan);
    const userId = subscription?.user || notes.userId;
    const market = normalizeMarket(notes.market);

    if (!normalizedPlan || !userId || !isValidObjectId(userId)) return;

    if (!subscription) {
        subscription = new BillingSubscription({
            user: userId,
            plan: normalizedPlan,
            provider: 'razorpay',
            providerSubscriptionId: subscriptionEntity.id,
            amount: getPlanAmount(normalizedPlan, 0, market),
            currency: paymentEntity?.currency || notes.currency || (market === 'global' ? DEFAULT_GLOBAL_CURRENCY : 'INR')
        });
    }

    Object.assign(subscription, mapSubscriptionEntity(subscriptionEntity), {
        latestEvent: event,
        lastPaymentId: paymentEntity?.id || subscription.lastPaymentId
    });

    await subscription.save();

    const user = await User.findById(userId);
    if (!user) return;

    if (event === 'subscription.charged') await recordTeamReceipt(user._id, paymentEntity);
    const status = subscriptionEntity.status || subscription.status;
    const shouldActivate = [
        'subscription.authenticated',
        'subscription.activated',
        'subscription.charged'
    ].includes(event) || ['authenticated', 'active'].includes(status);

    const shouldDeactivate = [
        'subscription.cancelled',
        'subscription.completed',
        'subscription.expired',
        'subscription.halted',
        'subscription.paused'
    ].includes(event) || ['cancelled', 'completed', 'expired', 'halted', 'paused'].includes(status);

    if (shouldActivate) {
        // Protect against stale/delayed webhooks for an older subscription overwriting a newer subscription
        const isCurrentOrNewer = !user.razorpaySubscriptionId ||
            user.razorpaySubscriptionId === subscription.providerSubscriptionId ||
            !user.planExpiresAt ||
            new Date(user.planExpiresAt) <= new Date();

        if (isCurrentOrNewer) {
            const candidateExpiry = subscription.currentEnd || getFallbackExpiry(normalizedPlan);
            const existingExpiry = user.planExpiresAt ? new Date(user.planExpiresAt) : null;
            const finalExpiry = existingExpiry && existingExpiry > candidateExpiry ? existingExpiry : candidateExpiry;
            await setUserPlan(user, normalizedPlan, {
                expiresAt: finalExpiry,
                subscriptionId: subscription.providerSubscriptionId,
                subscriptionProvider: 'razorpay',
                subscriptionStatus: status || 'active',
                lastPaymentAt: paymentEntity ? new Date() : user.lastPaymentAt
            });
        }
        return;
    }

    if (shouldDeactivate) {
        // Only deactivate if this webhook is for the user's CURRENT active subscription
        const isCurrentSubscription = !user.razorpaySubscriptionId || user.razorpaySubscriptionId === subscription.providerSubscriptionId;
        const hasFutureExpiry = user.planExpiresAt && new Date(user.planExpiresAt) > new Date();

        if (isCurrentSubscription && !hasFutureExpiry) {
            await setUserFree(user, status || 'cancelled');
        } else if (isCurrentSubscription && hasFutureExpiry) {
            user.subscriptionStatus = status || 'cancelled';
            await user.save();
        }
    }
};

router.post('/webhook', async (req, res) => {
    try {
        const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
        const signature = req.headers['x-razorpay-signature'];

        if (!secret) {
            console.error('[Webhook] RAZORPAY_WEBHOOK_SECRET is not configured. Rejecting request.');
            return res.status(500).json({ message: 'Webhook endpoint not configured' });
        }

        if (!signature) {
            return res.status(400).json({ message: 'Missing signature' });
        }

        const shasum = crypto.createHmac('sha256', secret);
        shasum.update(req.rawBody || JSON.stringify(req.body));
        if (shasum.digest('hex') !== signature) {
            return res.status(400).json({ message: 'Invalid signature' });
        }

        const { event, payload } = req.body;
        if (event && String(event).startsWith('subscription.')) {
            await syncSubscriptionFromWebhook(
                event,
                payload?.subscription?.entity,
                payload?.payment?.entity
            );
        }

        if (event === 'payment_link.paid') {
            const paymentLinkEntity = payload?.payment_link?.entity;
            const paymentEntity = payload?.payment?.entity;
            const notes = {
                ...normalizeNotes(paymentLinkEntity?.notes),
                ...normalizeNotes(paymentEntity?.notes)
            };

            let inv = null;
            if (notes.invoiceId && isValidObjectId(notes.invoiceId)) {
                inv = await Invoice.findById(notes.invoiceId).populate('user', 'companyName name email');
            } else if (paymentLinkEntity?.id) {
                inv = await Invoice.findOne({
                    'paymentLink.providerPaymentLinkId': paymentLinkEntity.id
                }).populate('user', 'companyName name email');
            }

            if (inv && inv.documentType !== 'proposal') {
                await markInvoicePaidFromPayment(inv, {
                    paymentLinkEntity,
                    paymentEntity
                });
            }
        }

        if (event === 'payment.captured' || event === 'order.paid') {
            const paymentEntity = payload?.payment?.entity;
            const orderEntity = payload?.order?.entity;
            const notes = {
                ...normalizeNotes(orderEntity?.notes),
                ...normalizeNotes(paymentEntity?.notes)
            };
            if (notes?.invoiceId && isValidObjectId(notes.invoiceId)) {
                const inv = await Invoice.findById(notes.invoiceId).populate('user', 'companyName name email');
                if (inv && inv.documentType !== 'proposal') {
                    await markInvoicePaidFromPayment(inv, {
                        paymentId: paymentEntity?.id
                    });
                }
            }
            if (notes?.plan && notes?.userId && isValidObjectId(notes.userId)) {
                const normalizedPlan = normalizePlan(notes.plan);
                if (normalizedPlan) {
                    const paymentId = paymentEntity?.id || payload?.payment?.entity?.id;
                    const now = new Date();
                    const expiresAt = getFallbackExpiry(normalizedPlan);
                    const subStatus = notes.checkoutType === 'one_time' || planDetails[normalizedPlan].checkoutType === 'one_time' ? 'one_time_payment' : 'webhook_payment';
                    const query = paymentId
                        ? { _id: notes.userId, processedPaymentIds: { $ne: paymentId } }
                        : { _id: notes.userId };
                    const update = {
                        $set: {
                            plan: 'pro',
                            planType: normalizedPlan,
                            planExpiresAt: expiresAt,
                            subscriptionProvider: 'razorpay',
                            subscriptionStatus: subStatus,
                            lastPaymentAt: now
                        }
                    };
                    if (paymentId) {
                        update.$addToSet = { processedPaymentIds: paymentId };
                    }
                    await User.findOneAndUpdate(query, update, { new: true });
                    if (!notes.invoiceId && !notes.agencySetupId) await recordTeamReceipt(notes.userId, paymentEntity);
                }
            }
            if (notes?.agencySetupId && isValidObjectId(notes.agencySetupId)) {
                const setup = await AgencySetup.findById(notes.agencySetupId);
                if (setup && setup.status === 'payment_pending') {
                    setup.status = 'paid';
                    setup.payment.providerOrderId = orderEntity?.id || setup.payment.providerOrderId || '';
                    setup.payment.providerPaymentId = paymentEntity?.id || setup.payment.providerPaymentId || '';
                    setup.payment.status = 'paid';
                    setup.payment.paidAt = new Date();
                    if (!setup.deliveryChecklist?.length) {
                        setup.deliveryChecklist = [
                            { key: 'intake', label: 'Review skill, niche, goal, and current problem' },
                            { key: 'offer', label: 'Create clear service offer and positioning' },
                            { key: 'lead_plan', label: 'Create lead source and outreach plan' },
                            { key: 'proposal', label: 'Prepare proposal template and follow-up messages' },
                            { key: 'workspace', label: 'Set up ClientFlow AI project and delivery workflow' },
                            { key: 'payment', label: 'Set up invoice, payment, and collection workflow' },
                            { key: 'handover', label: 'Send handover notes and next 7-day action plan' }
                        ];
                    }
                    await setup.save();
                }
            }
        }
        res.json({ status: 'ok' });
    } catch (err) { res.status(500).json({ message: 'Webhook failed' }); }
});

module.exports = router;
