const { saveLimited } = require('../utils/freePlan');
const express = require('express');
const mongoose = require('mongoose');
const Invoice = require('../models/Invoice');
const RecurringInvoice = require('../models/RecurringInvoice');
const User = require('../models/User');
const Lead = require('../models/Lead');
const { protect, requirePro, hasPaidPlan } = require('../middleware/auth');
const {
    addDays,
    computeNextRunAt,
    diffDaysUTC,
    getPublicInvoiceUrl,
    parseDateInput
} = require('../utils/recurrence');
const { isValidObjectId, rejectInvalidObjectId } = require('../utils/objectId');

const router = express.Router();
const sendEmail = require('../utils/sendEmail');
const {
    invoiceCreated,
    invoiceReminder
} = require('../utils/emailTemplates');
const {
    sendWhatsAppMessage,
    sendInvoiceWhatsAppAlert
} = require('../utils/whatsappCloud');


const DEFAULT_COMPANY_NAME = 'ClientFlow AI';

const isProposalDocument = (value) => String(value || 'invoice').toLowerCase() === 'proposal';

const isPaidPlan = hasPaidPlan;

const limitText = (value, maxLength) => String(value || '').trim().slice(0, maxLength);

const toCleanStringArray = (value, maxItems = 8, maxLength = 160) => {
    if (Array.isArray(value)) {
        return value
            .map((item) => limitText(item, maxLength))
            .filter(Boolean)
            .slice(0, maxItems);
    }

    return String(value || '')
        .split(/\r?\n|,/)
        .map((item) => limitText(item, maxLength))
        .filter(Boolean)
        .slice(0, maxItems);
};

const normalizeScopeAgreement = (value = {}) => {
    const included = toCleanStringArray(value.included);
    const excluded = toCleanStringArray(value.excluded);
    const revisionLimit = Math.max(0, Math.min(20, Number(value.revisionLimit ?? 2) || 0));
    const extraWorkRate = limitText(value.extraWorkRate, 120);
    const timeline = limitText(value.timeline, 160);
    const hasScope =
        included.length > 0 ||
        excluded.length > 0 ||
        extraWorkRate ||
        timeline ||
        revisionLimit !== 2;

    return {
        included,
        excluded,
        revisionLimit,
        extraWorkRate,
        timeline,
        approvalRequired: value.approvalRequired !== false,
        lockedAt: hasScope ? new Date() : null
    };
};

const getValidSourceLead = async(sourceLeadId, userId) => {
    if (!isValidObjectId(sourceLeadId)) return null;

    return Lead.findOne({
        _id: sourceLeadId,
        user: userId
    });
};

const markProposalLeadWon = async(proposal) => {
    if (!proposal?.sourceLeadId) return null;

    return Lead.findOneAndUpdate(
        {
            _id: proposal.sourceLeadId,
            user: proposal.user?._id || proposal.user
        },
        {
            status: 'won',
            nextFollowUpAt: null
        },
        { new: true }
    );
};

const buildBusinessSnapshot = (user, details = {}) => ({
    name: user.companyName || DEFAULT_COMPANY_NAME,
    email: user.email || '',
    address: user.address || '',
    gstNumber: details.gst || user.gstNumber || '',
    upiId: details.upiId || user.upiId || '',
    logo: user.freeForever && !hasPaidPlan(user) ? '/logo.svg' : user.logo || '/logo.svg',
    bankName: details.bankName || user.bankName || '',
    accountNumber: details.accountNumber || user.accountNumber || '',
    ifscCode: details.ifscCode || user.ifscCode || '',
    swiftCode: details.swiftCode || user.swiftCode || '',
    internationalPaymentLink: details.internationalPaymentLink || user.internationalPaymentLink || ''
});

const getInvoiceDocumentMatch = (documentType) => (
    isProposalDocument(documentType)
        ? { documentType: 'proposal' }
        : { documentType: { $ne: 'proposal' } }
);

const DocumentCounterSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    prefix: { type: String, required: true },
    seq: { type: Number, default: 0 }
});
DocumentCounterSchema.index({ user: 1, prefix: 1 }, { unique: true });
const DocumentCounter = mongoose.models.DocumentCounter || mongoose.model('DocumentCounter', DocumentCounterSchema);

// Generate billing document number atomically, resilient against simultaneous manual & recurring creation
const generateDocumentNumber = async(userId, documentType = 'invoice') => {
    const prefix = isProposalDocument(documentType) ? 'PRO' : 'INV';

    // Ensure counter is seeded at least at the highest existing number for this user + prefix
    let counter = await DocumentCounter.findOne({ user: userId, prefix }).lean();
    if (!counter) {
        const existingDocs = await Invoice.find({
            user: userId,
            ...getInvoiceDocumentMatch(documentType),
            invoiceNumber: new RegExp(`^${prefix}-\\d+`)
        }).select('invoiceNumber').lean();

        let maxNum = 0;
        for (const doc of existingDocs) {
            const m = (doc.invoiceNumber || '').match(/(\d+)$/);
            if (m) {
                const num = parseInt(m[1], 10);
                if (!isNaN(num) && num > maxNum) maxNum = num;
            }
        }

        try {
            await DocumentCounter.findOneAndUpdate(
                { user: userId, prefix },
                { $setOnInsert: { seq: maxNum } },
                { upsert: true, new: true }
            );
        } catch (err) {
            // Ignore duplicate key race during initial seed
            if (err?.code !== 11000) throw err;
        }
    }

    // Atomically increment and reserve the next number
    for (let attempt = 0; attempt < 20; attempt++) {
        counter = await DocumentCounter.findOneAndUpdate(
            { user: userId, prefix },
            { $inc: { seq: 1 } },
            { upsert: true, new: true }
        );
        const candidate = `${prefix}-${String(counter.seq).padStart(4, '0')}`;
        const exists = await Invoice.exists({ user: userId, invoiceNumber: candidate });
        if (!exists) {
            return candidate;
        }
    }

    return `${prefix}-${Date.now().toString().slice(-6)}`;
};

const generateInvoiceNumber = (userId) => generateDocumentNumber(userId, 'invoice');

const isDatePastEndOfDay = (value) => {
    if (!value) return false;

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return false;

    date.setHours(23, 59, 59, 999);
    return date < new Date();
};

const getPaymentPromiseStatus = (promisedDate, currentStatus = 'open') => {
    if (!promisedDate) return 'cleared';
    if (currentStatus === 'kept' || currentStatus === 'cleared') return currentStatus;
    return isDatePastEndOfDay(promisedDate) ? 'missed' : 'open';
};

// ==========================
// GET ALL INVOICES
// ==========================
router.get('/', protect, async(req, res) => {
    try {
        const invoices = await Invoice.find({
            user: req.user._id
        }).sort({ createdAt: -1 });

        res.json({
            invoices,
            count: invoices.length
        });

    } catch (err) {
        console.error('GET INVOICES ERROR:', err);

        res.status(500).json({
            message: 'Server error.'
        });
    }
});

// ==========================
// DASHBOARD SUMMARY
// ==========================
router.get('/dashboard', protect, async(req, res) => {
    try {
        const [statsResult, invoices, trends, paymentLinkCount] = await Promise.all([
            Invoice.aggregate([
                { $match: { user: req.user._id, documentType: { $ne: 'proposal' } } },
                {
                    $project: {
                        status: 1,
                        amount: 1,
                        currency: { $ifNull: ['$currency', 'INR'] },
                        amountInInr: {
                            $switch: {
                                branches: [
                                    { case: { $eq: [{ $toUpper: '$currency' }, 'USD'] }, then: { $multiply: ['$amount', 85] } },
                                    { case: { $eq: [{ $toUpper: '$currency' }, 'EUR'] }, then: { $multiply: ['$amount', 92] } },
                                    { case: { $eq: [{ $toUpper: '$currency' }, 'GBP'] }, then: { $multiply: ['$amount', 108] } },
                                    { case: { $eq: [{ $toUpper: '$currency' }, 'CAD'] }, then: { $multiply: ['$amount', 62] } },
                                    { case: { $eq: [{ $toUpper: '$currency' }, 'AUD'] }, then: { $multiply: ['$amount', 56] } },
                                    { case: { $eq: [{ $toUpper: '$currency' }, 'SGD'] }, then: { $multiply: ['$amount', 63] } },
                                    { case: { $eq: [{ $toUpper: '$currency' }, 'AED'] }, then: { $multiply: ['$amount', 23] } }
                                ],
                                default: '$amount'
                            }
                        }
                    }
                },
                {
                    $group: {
                        _id: null,
                        totalRevenue: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, '$amountInInr', 0] } },
                        pendingAmount: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, '$amountInInr', 0] } },
                        pending: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
                        paid: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, 1, 0] } },
                        total: { $sum: 1 }
                    }
                }
            ]),
            Invoice.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(10).lean(),
            Invoice.aggregate([
                { $match: { user: req.user._id, documentType: { $ne: 'proposal' }, status: 'paid' } },
                {
                    $project: {
                        createdAt: 1,
                        amountInInr: {
                            $switch: {
                                branches: [
                                    { case: { $eq: [{ $toUpper: '$currency' }, 'USD'] }, then: { $multiply: ['$amount', 85] } },
                                    { case: { $eq: [{ $toUpper: '$currency' }, 'EUR'] }, then: { $multiply: ['$amount', 92] } },
                                    { case: { $eq: [{ $toUpper: '$currency' }, 'GBP'] }, then: { $multiply: ['$amount', 108] } },
                                    { case: { $eq: [{ $toUpper: '$currency' }, 'CAD'] }, then: { $multiply: ['$amount', 62] } },
                                    { case: { $eq: [{ $toUpper: '$currency' }, 'AUD'] }, then: { $multiply: ['$amount', 56] } },
                                    { case: { $eq: [{ $toUpper: '$currency' }, 'SGD'] }, then: { $multiply: ['$amount', 63] } },
                                    { case: { $eq: [{ $toUpper: '$currency' }, 'AED'] }, then: { $multiply: ['$amount', 23] } }
                                ],
                                default: '$amount'
                            }
                        }
                    }
                },
                {
                    $group: {
                        _id: { month: { $month: '$createdAt' }, year: { $year: '$createdAt' } },
                        amount: { $sum: '$amountInInr' }
                    }
                },
                { $sort: { '_id.year': -1, '_id.month': -1 } },
                { $limit: 6 }
            ]),
            Invoice.countDocuments({
                user: req.user._id,
                documentType: { $ne: 'proposal' },
                'paymentLink.shortUrl': { $nin: ['', null] }
            })
        ]);

        const stats = statsResult[0] || { totalRevenue: 0, pending: 0, paid: 0, total: 0 };

        res.json({
            invoices,
            stats: {
                totalRevenue: stats.totalRevenue || 0,
                pendingAmount: stats.pendingAmount || 0,
                pending: stats.pending || 0,
                paid: stats.paid || 0,
                total: stats.total || 0,
                paymentLinks: paymentLinkCount || 0,
                trends: trends.map(t => ({
                    label: new Date(t._id.year, t._id.month - 1).toLocaleString('default', { month: 'short' }),
                    value: t.amount
                })).reverse()
            }
        });

    } catch (err) {
        console.error('DASHBOARD INVOICES ERROR:', err);

        res.status(500).json({
            message: 'Server error.'
        });
    }
});

// ==========================
// PUBLIC INVOICE VIEW
// ==========================
router.get('/public/:id', async(req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return rejectInvalidObjectId(res, 'invoice');
        }

        const invoice = await Invoice.findById(req.params.id)
            .populate('user', 'companyName name email gstNumber upiId address logo bankName accountNumber ifscCode swiftCode internationalPaymentLink');

        if (!invoice) {
            return res.status(404).json({
                message: 'Invoice not found.'
            });
        }

        res.json({ invoice });

    } catch (err) {
        console.error('PUBLIC INVOICE ERROR:', err);

        res.status(500).json({
            message: 'Server error.'
        });
    }
});

router.post('/public/:id/accept', async(req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return rejectInvalidObjectId(res, 'proposal');
        }

        const proposal = await Invoice.findById(req.params.id)
            .populate('user', 'companyName name');

        if (!proposal || !isProposalDocument(proposal.documentType)) {
            return res.status(404).json({
                message: 'Proposal not found.'
            });
        }

        if (proposal.proposalStatus === 'accepted') {
            await markProposalLeadWon(proposal);
            return res.json({
                message: 'Proposal already accepted.',
                proposal
            });
        }

        if (isDatePastEndOfDay(proposal.validUntil)) {
            proposal.proposalStatus = 'expired';
            await proposal.save();
            return res.status(400).json({
                message: 'This proposal has expired.',
                proposal
            });
        }

        proposal.proposalStatus = 'accepted';
        proposal.proposalAcceptedAt = new Date();
        proposal.proposalRejectedAt = null;
        await proposal.save();

        await markProposalLeadWon(proposal);

        res.json({
            message: 'Proposal accepted successfully.',
            proposal
        });
    } catch (err) {
        console.error('PUBLIC PROPOSAL ACCEPT ERROR:', err);

        res.status(500).json({
            message: 'Server error.'
        });
    }
});

router.post('/public/:id/change-request', async(req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return rejectInvalidObjectId(res, 'document');
        }

        const invoice = await Invoice.findById(req.params.id);

        if (!invoice) {
            return res.status(404).json({
                message: 'Document not found.'
            });
        }

        const requesterName = limitText(req.body?.requesterName || invoice.clientName, 80);
        const requesterEmail = limitText(req.body?.requesterEmail || invoice.clientEmail, 120).toLowerCase();
        const message = limitText(req.body?.message, 1000);

        if (!message) {
            return res.status(400).json({
                message: 'Please describe the requested change.'
            });
        }

        invoice.changeRequests.push({
            requesterName,
            requesterEmail,
            message,
            status: 'new',
            createdAt: new Date()
        });
        await invoice.save();

        res.status(201).json({
            message: 'Change request saved.',
            changeRequests: invoice.changeRequests
        });
    } catch (err) {
        console.error('PUBLIC CHANGE REQUEST ERROR:', err);

        res.status(500).json({
            message: 'Server error.'
        });
    }
});



// ==========================
// CREATE INVOICE
// ==========================
// Reuse the source invoice ID in the schedule collection. MongoDB's _id
// uniqueness makes concurrent retries safe without changing existing records.
async function scheduleForInvoice(invoice, recurring, user) {
    const frequency = String(recurring.frequency || 'monthly').toLowerCase();
    const interval = Math.max(1, Number(recurring.interval || 1));
    if (!['weekly', 'biweekly', 'monthly', 'yearly'].includes(frequency)) {
        throw new Error('Invalid recurring frequency');
    }
    const startDate = parseDateInput(recurring.startDate) || invoice.date || new Date();
    const dayOfMonth = frequency === 'monthly'
        ? Math.min(31, Math.max(1, Number(recurring.dayOfMonth || startDate.getUTCDate())))
        : null;

    const endDate = parseDateInput(recurring.endDate);
    const maxRuns = recurring.maxRuns ? Math.max(1, Number(recurring.maxRuns)) : null;
    const sendEmailOnEach = recurring.sendEmail !== false;

    const dueDays = invoice.dueDate ? diffDaysUTC(startDate, new Date(invoice.dueDate)) : null;

    const nextRunAt = computeNextRunAt({
        from: startDate,
        frequency,
        interval,
        dayOfMonth
    });
    return RecurringInvoice.create({
        _id: invoice._id,
        user: user._id,
        frequency,
        interval,
        dayOfMonth,
        startDate,
        nextRunAt,
        endDate: endDate || null,
        maxRuns,
        sendEmail: sendEmailOnEach,
        lastInvoiceId: invoice._id,
        createdFromInvoiceId: invoice._id,
        template: {
            clientName: invoice.clientName,
            clientEmail: invoice.clientEmail,
            serviceDescription: invoice.serviceDescription || '',
            items: invoice.items || [],
            amount: invoice.amount,
            currency: invoice.currency || 'INR',
            gst: invoice.gst || '',
            cgst: Number(invoice.cgst) || 0,
            sgst: Number(invoice.sgst) || 0,
            tds: invoice.tds,
            netPayable: invoice.netPayable ?? invoice.amount,
            upiId: invoice.upiId || '',
            notes: invoice.notes || '',
            dueDays
        }
    });
}

router.post('/:id/retry-schedule', protect, async(req, res) => {
    const user = req.user;
    if (!isPaidPlan(user)) return res.status(403).json({ message: 'Recurring invoices require Pro access.' });
    if (!isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid invoice.' });
    const frequency = req.body?.frequency;
    if (!['weekly', 'biweekly', 'monthly', 'yearly'].includes(frequency)) {
        return res.status(400).json({ message: 'Choose a valid recurring frequency.' });
    }
    try {
        const invoice = await Invoice.findOne({ _id: req.params.id, user: user._id, documentType: 'invoice' });
        if (!invoice) return res.status(404).json({ message: 'Invoice unavailable.' });
        if (!invoice.clientEmail) return res.status(400).json({ message: 'An email is required for recurring invoices.' });
        const filter = { user: user._id, createdFromInvoiceId: invoice._id };
        let recurringInvoice = await RecurringInvoice.findOne(filter);
        if (!recurringInvoice) {
            try {
                recurringInvoice = await scheduleForInvoice(invoice, { frequency }, user);
            } catch (err) {
                if (err.code !== 11000) throw err;
                recurringInvoice = await RecurringInvoice.findOne(filter);
                if (!recurringInvoice) throw err;
            }
        }
        return res.json({ recurringInvoice });
    } catch {
        return res.status(500).json({ message: 'Could not confirm schedule. Your invoice is still saved.' });
    }
});

router.post('/', protect, async(req, res) => {
    try {
        const user = req.user;

        if (!user || !user._id) {
            return res.status(401).json({
                message: 'Unauthorized'
            });
        }

        const {
            documentType,
            clientName,
            clientEmail,
            clientPhone,
            serviceDescription,
            amount,
            currency,
            date,
            dueDate,
            validUntil,
            notes,
            logo,
            items,
            gst,
            cgst,
            sgst,
            tds,
            upiId,
            sourceLeadId,
            scopeAgreement,
            recurring
        } = req.body;

        if (!clientName || (!clientEmail && !req.body.clientPhone) || !amount) {
            return res.status(400).json({
                message: 'Missing required fields: client name, amount, and client email or phone are required.'
            });
        }

        const normalizedDocumentType = isProposalDocument(documentType) ? 'proposal' : 'invoice';
        const finalUpiId = normalizedDocumentType === 'invoice' ? (upiId || user.upiId || '') : '';
        const sourceLead = await getValidSourceLead(sourceLeadId, user._id);

        if (normalizedDocumentType === 'proposal' && !isPaidPlan(user)) {
            return res.status(403).json({
                message: 'Proposals are a Pro feature.',
                upgradeRequired: true
            });
        }

        if (normalizedDocumentType === 'invoice' && recurring?.enabled && !isPaidPlan(user)) {
            return res.status(403).json({
                message: 'Recurring invoices are a Pro feature.',
                upgradeRequired: true
            });
        }

        const invoiceNumber = await generateDocumentNumber(user._id, normalizedDocumentType);

        const itemsList = Array.isArray(items) ? items : [];
        const itemsSubtotal = itemsList.reduce((sum, it) => sum + (Number(it.price) || 0), 0);
        const cgstRate = Number(cgst) || 0;
        const sgstRate = Number(sgst) || 0;
        const totalTaxRate = cgstRate + sgstRate;
        const baseAmount = itemsSubtotal > 0 ? itemsSubtotal : (totalTaxRate > 0 ? (Number(amount) || 0) / (1 + totalTaxRate / 100) : (Number(amount) || 0));
        const totalAmount = Number(amount) || (baseAmount + (baseAmount * totalTaxRate) / 100);

        let tdsData = {
            enabled: false,
            rate: 0,
            section: '194J',
            amount: 0,
            certificateNumber: '',
            reconciled: false,
            reconciledAt: null
        };

        if (tds && (tds.enabled || Number(tds.rate) > 0 || Number(tds.amount) > 0)) {
            const rate = Number(tds.rate) || (tds.section === '194C' ? 2 : 10);
            const calculatedAmount = Number(tds.amount) || Math.round((baseAmount * rate) / 100);
            tdsData = {
                enabled: true,
                rate,
                section: String(tds.section || '194J').trim().toUpperCase(),
                amount: calculatedAmount,
                certificateNumber: String(tds.certificateNumber || '').trim(),
                reconciled: Boolean(tds.reconciled),
                reconciledAt: tds.reconciled ? new Date() : null
            };
        }

        const netPayable = Math.max(0, totalAmount - (tdsData.enabled ? tdsData.amount : 0));

        const invoice = await saveLimited(user, {email:clientEmail,phone:clientPhone,invoice:true}, () => Invoice.create({
            documentType: normalizedDocumentType,
            clientName,
            clientEmail,
            clientPhone: clientPhone || '',
            serviceDescription: serviceDescription || '',
            amount: Number(amount),
            currency: currency || 'INR',
            date: date || new Date(),
            dueDate: normalizedDocumentType === 'invoice' ? (dueDate || null) : null,
            validUntil: normalizedDocumentType === 'proposal' ? (validUntil || null) : null,
            notes: notes || '',
            logo: user.freeForever && !isPaidPlan(user) ? null : logo || null,
            items: items || [],
            gst: gst || '',
            cgst: Number(cgst) || 0,
            sgst: Number(sgst) || 0,
            tds: tdsData,
            netPayable,
            upiId: finalUpiId,
            bankName: user.bankName || '',
            accountNumber: user.accountNumber || '',
            ifscCode: user.ifscCode || '',
            swiftCode: user.swiftCode || '',
            internationalPaymentLink: user.internationalPaymentLink || '',
            businessSnapshot: buildBusinessSnapshot(user, {
                gst,
                upiId: finalUpiId
            }),
            invoiceNumber,
            user: user._id,
            proposalStatus: normalizedDocumentType === 'proposal' ? 'sent' : null,
            sourceLeadId: sourceLead?._id || null,
            scopeAgreement: normalizeScopeAgreement(scopeAgreement),

            // ✅ FIXED STATUS SYSTEM
            status: 'pending',
            paidAt: null
        }));

        if (sourceLead && normalizedDocumentType === 'proposal') {
            sourceLead.status = 'proposal_sent';
            sourceLead.lastContactedAt = sourceLead.lastContactedAt || new Date();
            await sourceLead.save();
        }

        let recurringInvoice = null;
        let recurringError = null;

        if (normalizedDocumentType === 'invoice' && recurring && recurring.enabled) {
            try {
                recurringInvoice = await scheduleForInvoice(invoice, recurring, user);
            } catch (err) {
                recurringError = err.message || 'Failed to enable recurring invoices';
            }
        }

        console.log('Billing document created:', invoice._id);

        let invoiceMilestone;
        if (normalizedDocumentType === 'invoice') {
            try {
                const recent = await Invoice.find({ user: user._id, documentType: 'invoice' }).select('_id').limit(3).maxTimeMS(300).lean();
                if (recent.length < 3 && recent.some(row => String(row._id) === String(invoice._id))) {
                    invoiceMilestone = recent.length;
                }
            } catch { /* Analytics must never block invoice creation on failure. */ }
        }
        res.status(201).json({ invoice, recurringInvoice, recurringError, invoiceMilestone });

        // Send email & WhatsApp in background
        setImmediate(async() => {
            const publicInvoiceLink = getPublicInvoiceUrl(process.env.FRONTEND_URL, invoice._id);
            const senderName = user.companyName || user.name || DEFAULT_COMPANY_NAME;

            const isDummyEmail = (email) => !email || email.includes('@whatsapp.clientflow') || email.includes('@clientflow.internal');
            if (invoice.clientEmail && !isDummyEmail(invoice.clientEmail)) {
                try {
                    const template = invoiceCreated({ invoice, publicUrl: publicInvoiceLink, senderName });
                    await sendEmail(invoice.clientEmail, template.subject, template);
                } catch (e) {
                    console.log('Email failed in background:', e.message);
                }
            }

            if (process.env.WHATSAPP_BOT_ENABLED === 'true') {
                try {
                    const recipientPhone = invoice.clientPhone || user.phone;
                    if (recipientPhone) {
                        await sendInvoiceWhatsAppAlert({
                            to: recipientPhone,
                            invoice,
                            freelancerName: senderName,
                            publicUrl: publicInvoiceLink
                        });
                    }
                } catch (waErr) {
                    console.error('WhatsApp dispatch failed in background:', waErr.message);
                }
            }
        });

    } catch (err) {
        if (err.planStatus) return res.status(err.planStatus).json({message:err.message,limitReached:true});
        console.error('CREATE INVOICE ERROR:', err);

        res.status(500).json({
            message: err.message || 'Server error'
        });
    }
});

router.post('/:id/convert', protect, async(req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return rejectInvalidObjectId(res, 'proposal');
        }

        const proposal = await Invoice.findOne({
            _id: req.params.id,
            user: req.user._id
        });

        if (!proposal) {
            return res.status(404).json({
                message: 'Proposal not found.'
            });
        }

        if (!isProposalDocument(proposal.documentType)) {
            return res.status(400).json({
                message: 'Only proposals can be converted.'
            });
        }

        if (proposal.proposalStatus !== 'accepted') {
            return res.status(400).json({
                message: 'Only accepted proposals can be converted.'
            });
        }

        if (proposal.convertedToInvoiceId) {
            const existingInvoice = await Invoice.findOne({
                _id: proposal.convertedToInvoiceId,
                user: req.user._id
            });

            if (existingInvoice) {
                return res.json({
                    message: 'Proposal already converted.',
                    invoice: existingInvoice,
                    proposal
                });
            }
        }

        const user = req.user;
        const invoiceNumber = await generateDocumentNumber(user._id, 'invoice');
        const proposalSnapshot = proposal.businessSnapshot || {};
        const hasProposalSnapshot = Boolean(
            proposalSnapshot.name ||
            proposalSnapshot.email ||
            proposalSnapshot.address ||
            proposalSnapshot.gstNumber ||
            proposalSnapshot.upiId ||
            proposalSnapshot.logo
        );
        const finalUpiId = proposal.upiId || proposalSnapshot.upiId || req.user.upiId || '';
        const invoice = await saveLimited(user, {email:proposal.clientEmail,phone:proposal.clientPhone,invoice:true}, () => Invoice.create({
            documentType: 'invoice',
            clientName: proposal.clientName,
            clientEmail: proposal.clientEmail,
            serviceDescription: proposal.serviceDescription || '',
            amount: Number(proposal.amount || 0),
            currency: proposal.currency || 'INR',
            date: new Date(),
            dueDate: addDays(new Date(), 7),
            notes: proposal.notes || '',
            items: proposal.items || [],
            gst: proposal.gst || '',
            cgst: Number(proposal.cgst) || 0,
            sgst: Number(proposal.sgst) || 0,
            upiId: finalUpiId,
            bankName: user.bankName || '',
            accountNumber: user.accountNumber || '',
            ifscCode: user.ifscCode || '',
            swiftCode: user.swiftCode || '',
            internationalPaymentLink: user.internationalPaymentLink || '',
            businessSnapshot: hasProposalSnapshot
                ? { ...proposalSnapshot, upiId: finalUpiId }
                : buildBusinessSnapshot(req.user, {
                    gst: proposal.gst,
                    upiId: finalUpiId
                }),
            invoiceNumber,
            user: req.user._id,
            status: 'pending',
            paidAt: null,
            sourceProposalId: proposal._id,
            sourceLeadId: proposal.sourceLeadId || null,
            scopeAgreement: proposal.scopeAgreement || normalizeScopeAgreement()
        }));

        proposal.convertedToInvoiceId = invoice._id;
        proposal.convertedAt = new Date();
        await proposal.save();

        res.status(201).json({
            message: 'Proposal converted to invoice.',
            invoice,
            proposal
        });
    } catch (err) {
        if (err.planStatus) return res.status(err.planStatus).json({message:err.message,limitReached:true});
        console.error('CONVERT PROPOSAL ERROR:', err);

        res.status(500).json({
            message: 'Server error.'
        });
    }
});

// ==========================
// UPDATE STATUS
// ==========================
router.put('/:id/status', protect, async(req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return rejectInvalidObjectId(res, 'invoice');
        }

        const invoice = await Invoice.findById(req.params.id);

        if (!invoice) {
            return res.status(404).json({
                message: 'Invoice not found.'
            });
        }

        const isOwner = invoice.user.toString() === req.user._id.toString();
        const isAdmin = req.user.role === 'admin';

        if (!isOwner && !isAdmin) {
            return res.status(403).json({
                message: 'Unauthorized action'
            });
        }

        if (isProposalDocument(invoice.documentType)) {
            return res.status(400).json({
                message: 'Proposals cannot be marked as paid.'
            });
        }

        const { status } = req.body;

        if (!['pending', 'paid'].includes(status)) {
            return res.status(400).json({
                message: 'Invalid status'
            });
        }

        invoice.status = status;

        if (status === 'paid') {
            invoice.paidAt = new Date();
        } else {
            invoice.paidAt = null;
        }

        await invoice.save();

        res.json({
            message: 'Status updated!',
            invoice
        });

    } catch (err) {
        console.error('UPDATE STATUS ERROR:', err);

        res.status(500).json({
            message: 'Server error.'
        });
    }
});

router.patch('/:id/payment-promise', protect, async(req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return rejectInvalidObjectId(res, 'invoice');
        }

        const invoice = await Invoice.findOne({
            _id: req.params.id,
            user: req.user._id
        });

        if (!invoice) {
            return res.status(404).json({
                message: 'Invoice not found.'
            });
        }

        if (isProposalDocument(invoice.documentType)) {
            return res.status(400).json({
                message: 'Promise-to-pay can be set only on invoices.'
            });
        }

        if (invoice.status === 'paid') {
            return res.status(400).json({
                message: 'This invoice is already paid.'
            });
        }

        const promisedDate = parseDateInput(req.body?.promisedDate);
        const note = String(req.body?.note || '').trim().slice(0, 240);

        if (!promisedDate) {
            invoice.paymentPromise = {
                promisedDate: null,
                note: '',
                status: 'cleared',
                updatedAt: new Date()
            };
        } else {
            invoice.paymentPromise = {
                promisedDate,
                note,
                status: getPaymentPromiseStatus(promisedDate),
                updatedAt: new Date()
            };
        }

        await invoice.save();

        res.json({
            message: promisedDate ? 'Promise-to-pay saved.' : 'Promise-to-pay cleared.',
            invoice
        });
    } catch (err) {
        console.error('PAYMENT PROMISE ERROR:', err);

        res.status(500).json({
            message: 'Server error.'
        });
    }
});

// ==========================
// DELETE INVOICE
// ==========================
router.delete('/:id', protect, async(req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return rejectInvalidObjectId(res, 'invoice');
        }

        const invoice = await Invoice.findOneAndDelete({
            _id: req.params.id,
            user: req.user._id
        });

        if (!invoice) {
            return res.status(404).json({
                message: 'Invoice not found.'
            });
        }

        res.json({
            message: 'Invoice deleted.'
        });

    } catch (err) {
        console.error('DELETE ERROR:', err);

        res.status(500).json({
            message: 'Server error.'
        });
    }
});

// ==========================
// GET UNIQUE CLIENTS (CRM)
// ==========================
router.get('/clients', protect, async(req, res) => {
    try {
        const clients = await Invoice.aggregate([
            { $match: { user: req.user._id, documentType: { $ne: 'proposal' } } },
            {
                $group: {
                    _id: '$clientEmail',
                    name: { $first: '$clientName' },
                    email: { $first: '$clientEmail' },
                    totalInvoiced: { $sum: '$amount' },
                    invoiceCount: { $sum: 1 },
                    lastInvoiced: { $max: '$createdAt' }
                }
            },
            { $sort: { lastInvoiced: -1 } }
        ]);

        res.json(clients);
    } catch (err) {
        res.status(500).json({ message: 'Server error' });
    }
});

// ==========================
// RECURRING INVOICES
// ==========================
router.get('/recurring', protect, requirePro, async(req, res) => {
    try {
        const schedules = await RecurringInvoice.find({ user: req.user._id })
            .sort({ createdAt: -1 })
            .lean();

        res.json({ schedules });
    } catch (err) {
        res.status(500).json({ message: 'Server error' });
    }
});

router.patch('/recurring/:id', protect, requirePro, async(req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return rejectInvalidObjectId(res, 'recurring invoice');
        }

        const schedule = await RecurringInvoice.findOne({
            _id: req.params.id,
            user: req.user._id
        });

        if (!schedule) {
            return res.status(404).json({ message: 'Recurring invoice not found' });
        }

        const { status, sendEmail: sendEmailEnabled } = req.body;

        if (status !== undefined) {
            if (!['active', 'paused'].includes(status)) {
                return res.status(400).json({ message: 'Invalid status' });
            }

            schedule.status = status;

            if (status === 'active') {
                schedule.pauseReason = '';
            }
        }

        if (sendEmailEnabled !== undefined) {
            schedule.sendEmail = Boolean(sendEmailEnabled);
        }

        await schedule.save();
        res.json({ schedule });
    } catch (err) {
        res.status(500).json({ message: 'Server error' });
    }
});

router.post('/recurring/:id/run-now', protect, requirePro, async(req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return rejectInvalidObjectId(res, 'recurring invoice');
        }

        const schedule = await RecurringInvoice.findOne({
            _id: req.params.id,
            user: req.user._id
        });

        if (!schedule) {
            return res.status(404).json({ message: 'Recurring invoice not found' });
        }

        if (!isPaidPlan(req.user)) {
            return res.status(403).json({
                message: 'Recurring invoices are a Pro feature.',
                upgradeRequired: true
            });
        }

        const runAt = new Date();
        const invoiceNumber = await generateInvoiceNumber(req.user._id);

        const dueDate = schedule.template?.dueDays !== null && schedule.template?.dueDays !== undefined
            ? addDays(runAt, schedule.template.dueDays)
            : null;

        const invoice = await Invoice.create({
            documentType: 'invoice',
            clientName: schedule.template.clientName,
            clientEmail: schedule.template.clientEmail,
            serviceDescription: schedule.template.serviceDescription || '',
            amount: Number(schedule.template.amount || 0),
            currency: schedule.template.currency || 'INR',
            date: runAt,
            dueDate,
            notes: schedule.template.notes || '',
            items: schedule.template.items || [],
            gst: schedule.template.gst || '',
            cgst: Number(schedule.template.cgst) || 0,
            sgst: Number(schedule.template.sgst) || 0,
            upiId: schedule.template.upiId || '',
            businessSnapshot: buildBusinessSnapshot(req.user, {
                gst: schedule.template.gst,
                upiId: schedule.template.upiId
            }),
            invoiceNumber,
            user: req.user._id,
            status: 'pending',
            paidAt: null
        });

        schedule.lastRunAt = runAt;
        schedule.lastInvoiceId = invoice._id;
        schedule.runCount += 1;
        schedule.pauseReason = '';
        schedule.lastError = '';
        schedule.nextRunAt = computeNextRunAt({
            from: runAt,
            frequency: schedule.frequency,
            interval: schedule.interval,
            dayOfMonth: schedule.dayOfMonth
        });

        if (schedule.maxRuns && schedule.runCount >= schedule.maxRuns) {
            schedule.status = 'paused';
            schedule.pauseReason = 'max_runs_reached';
        }

        if (schedule.endDate && schedule.nextRunAt > schedule.endDate) {
            schedule.status = 'paused';
            schedule.pauseReason = schedule.pauseReason || 'end_date_reached';
        }

        await schedule.save();

        if (schedule.sendEmail && invoice.clientEmail && !invoice.clientEmail.includes('placeholder') && !invoice.clientEmail.includes('dummy') && !invoice.clientEmail.includes('noemail')) {
            setImmediate(async() => {
                try {
                    const publicInvoiceLink = getPublicInvoiceUrl(process.env.FRONTEND_URL, invoice._id);
                    const senderName = req.user.companyName || DEFAULT_COMPANY_NAME;
                    const template = invoiceCreated({ invoice, publicUrl: publicInvoiceLink, senderName });
                    await sendEmail(invoice.clientEmail, template.subject, template);
                } catch (e) {}
            });
        }

        res.status(201).json({ invoice, schedule });
    } catch (err) {
        res.status(500).json({ message: 'Server error' });
    }
});

router.post('/recurring/run', async(req, res) => {
    const secret = process.env.CRON_SECRET;
    const provided = req.headers['x-cron-secret'] || req.query?.secret;

    if (!secret) {
        return res.status(500).json({ message: 'CRON_SECRET is not configured' });
    }

    if (provided !== secret) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    const now = new Date();
    const limit = Math.min(50, Math.max(1, Number(req.query?.limit || 25)));

    const dueSchedules = await RecurringInvoice.find({
        status: 'active',
        nextRunAt: { $lte: now }
    }).sort({ nextRunAt: 1 }).limit(limit);

    let processed = 0;
    let created = 0;
    const errors = [];

    for (const schedule of dueSchedules) {
        processed += 1;

        try {
            const user = await User.findById(schedule.user).select('plan planExpiresAt role freeForever freeAccessStartedAt freeAccessExpiresAt companyName name email address gstNumber upiId logo');
            if (!user) {
                schedule.status = 'paused';
                schedule.pauseReason = 'user_missing';
                await schedule.save();
                continue;
            }

            if (!isPaidPlan(user)) {
                schedule.status = 'paused';
                schedule.pauseReason = 'pro_plan_required';
                await schedule.save();
                continue;
            }

            const runAt = schedule.nextRunAt;
            const invoiceNumber = await generateInvoiceNumber(schedule.user);

            const dueDate = schedule.template?.dueDays !== null && schedule.template?.dueDays !== undefined
                ? addDays(runAt, schedule.template.dueDays)
                : null;

        const invoice = await Invoice.create({
                documentType: 'invoice',
                clientName: schedule.template.clientName,
                clientEmail: schedule.template.clientEmail,
                serviceDescription: schedule.template.serviceDescription || '',
                amount: Number(schedule.template.amount || 0),
                currency: schedule.template.currency || 'INR',
                date: runAt,
                dueDate,
                notes: schedule.template.notes || '',
                items: schedule.template.items || [],
                gst: schedule.template.gst || '',
                cgst: Number(schedule.template.cgst) || 0,
                sgst: Number(schedule.template.sgst) || 0,
                upiId: schedule.template.upiId || '',
                businessSnapshot: buildBusinessSnapshot(user, {
                    gst: schedule.template.gst,
                    upiId: schedule.template.upiId
                }),
                invoiceNumber,
                user: schedule.user,
                status: 'pending',
                paidAt: null
            });

            created += 1;

            schedule.lastRunAt = runAt;
            schedule.lastInvoiceId = invoice._id;
            schedule.runCount += 1;
            schedule.pauseReason = '';
            schedule.lastError = '';
            schedule.nextRunAt = computeNextRunAt({
                from: runAt,
                frequency: schedule.frequency,
                interval: schedule.interval,
                dayOfMonth: schedule.dayOfMonth
            });

            if (schedule.maxRuns && schedule.runCount >= schedule.maxRuns) {
                schedule.status = 'paused';
                schedule.pauseReason = 'max_runs_reached';
            }

            if (schedule.endDate && schedule.nextRunAt > schedule.endDate) {
                schedule.status = 'paused';
                schedule.pauseReason = schedule.pauseReason || 'end_date_reached';
            }

            await schedule.save();

            if (schedule.sendEmail && invoice.clientEmail && !invoice.clientEmail.includes('placeholder') && !invoice.clientEmail.includes('dummy') && !invoice.clientEmail.includes('noemail')) {
                setImmediate(async() => {
                    try {
                        const publicInvoiceLink = getPublicInvoiceUrl(process.env.FRONTEND_URL, invoice._id);
                        const senderName = user.companyName || DEFAULT_COMPANY_NAME;
                        const template = invoiceCreated({ invoice, publicUrl: publicInvoiceLink, senderName });
                        await sendEmail(invoice.clientEmail, template.subject, template);
                    } catch (e) {}
                });
            }
        } catch (err) {
            schedule.lastError = err.message || 'Failed to run schedule';
            await schedule.save().catch(() => {});
            errors.push({ id: schedule._id, message: schedule.lastError });
        }
    }

    res.json({ processed, created, errors });
});

// ==========================
// GET SINGLE INVOICE
// ==========================
router.get('/:id', protect, async(req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return rejectInvalidObjectId(res, 'invoice');
        }

        const invoice = await Invoice.findOne({
            _id: req.params.id,
            user: req.user._id
        }).populate('user', 'companyName name email gstNumber upiId address logo bankName accountNumber ifscCode swiftCode internationalPaymentLink');

        if (!invoice) {
            return res.status(404).json({
                message: 'Invoice not found.'
            });
        }

        res.json({ invoice });

    } catch (err) {
        console.error('GET SINGLE ERROR:', err);

        res.status(500).json({
            message: 'Server error.'
        });
    }
});

// ==========================
// SEND REMINDER
// ==========================
router.post('/:id/reminder', protect, async(req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return rejectInvalidObjectId(res, 'invoice');
        }

        const invoice = await Invoice.findOne({ _id: req.params.id, user: req.user._id });
        if (!invoice) return res.status(404).json({ message: 'Invoice not found' });
        if (isProposalDocument(invoice.documentType)) return res.status(400).json({ message: 'Use the public proposal link to request approval' });
        if (invoice.status === 'paid') return res.status(400).json({ message: 'Already paid' });

        const publicLink = invoice.paymentLink?.shortUrl || getPublicInvoiceUrl(process.env.FRONTEND_URL, invoice._id);

        const senderName = req.user.companyName || DEFAULT_COMPANY_NAME;
        const template = invoiceReminder({ invoice, publicUrl: publicLink, senderName });
        await sendEmail(invoice.clientEmail, template.subject, template);

        res.json({ message: 'Reminder sent successfully' });
    } catch (err) {
        console.error('SEND REMINDER ERROR:', err.message);
        res.status(err.status || 500).json({ message: err.message || 'Reminder email failed' });
    }
});

// ==========================================
// AI UPI PAYMENT SCREENSHOT VERIFICATION
// ==========================================
const multer = require('multer');
const https = require('https');

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 } // 5MB limit
});

const callVisionApi = async ({ imageBuffer, mimeType, prompt }) => {
    const provider = process.env.AI_PROVIDER || 'openai';
    const base64Image = imageBuffer.toString('base64');

    if (provider === 'anthropic' || provider === 'claude') {
        const apiKey = process.env.ANTHROPIC_API_KEY;
        const model = process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-20241022';
        if (!apiKey) throw new Error('Anthropic API key not configured');

        const payload = JSON.stringify({
            model,
            max_tokens: 1000,
            messages: [{
                role: 'user',
                content: [
                    {
                        type: 'image',
                        source: {
                            type: 'base64',
                            media_type: mimeType,
                            data: base64Image
                        }
                    },
                    {
                        type: 'text',
                        text: prompt
                    }
                ]
            }]
        });

        return new Promise((resolve, reject) => {
            const req = https.request({
                hostname: 'api.anthropic.com',
                path: '/v1/messages',
                method: 'POST',
                headers: {
                    'x-api-key': apiKey,
                    'anthropic-version': '2023-06-01',
                    'Content-Type': 'application/json',
                    'Content-Length': Buffer.byteLength(payload)
                },
                timeout: 25000
            }, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => {
                    try {
                        const body = JSON.parse(data);
                        if (res.statusCode < 200 || res.statusCode >= 300) {
                            return reject(new Error(body?.error?.message || 'Anthropic API failed'));
                        }
                        const text = body.content?.map(c => c.text).join('\n') || '';
                        resolve(text.trim());
                    } catch (e) {
                        reject(e);
                    }
                });
            });
            req.on('error', reject);
            req.write(payload);
            req.end();
        });
    } else {
        // OpenAI Vision
        const apiKey = process.env.OPENAI_API_KEY;
        const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
        if (!apiKey) throw new Error('OpenAI API key not configured');

        const payload = JSON.stringify({
            model,
            max_tokens: 1000,
            messages: [{
                role: 'user',
                content: [
                    {
                        type: 'text',
                        text: prompt
                    },
                    {
                        type: 'image_url',
                        image_url: {
                            url: `data:${mimeType};base64,${base64Image}`
                        }
                    }
                ]
            }]
        });

        return new Promise((resolve, reject) => {
            const req = https.request({
                hostname: 'api.openai.com',
                path: '/v1/chat/completions',
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${apiKey}`,
                    'Content-Type': 'application/json',
                    'Content-Length': Buffer.byteLength(payload)
                },
                timeout: 25000
            }, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => {
                    try {
                        const body = JSON.parse(data);
                        if (res.statusCode < 200 || res.statusCode >= 300) {
                            return reject(new Error(body?.error?.message || 'OpenAI API failed'));
                        }
                        const text = body.choices?.[0]?.message?.content || '';
                        resolve(text.trim());
                    } catch (e) {
                        reject(e);
                    }
                });
            });
            req.on('error', reject);
            req.write(payload);
            req.end();
        });
    }
};

router.post('/public/:id/verify-screenshot', upload.single('screenshot'), async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return rejectInvalidObjectId(res, 'invoice');
        }

        const invoice = await Invoice.findById(req.params.id).populate('user');
        if (!invoice) {
            return res.status(404).json({ message: 'Invoice not found.' });
        }

        if (invoice.status === 'paid') {
            return res.status(400).json({ message: 'Invoice is already marked paid.' });
        }

        if (!req.file) {
            return res.status(400).json({ message: 'Please upload a payment screenshot.' });
        }

        const expectedPayable = (invoice.tds?.enabled && Number(invoice.netPayable) > 0)
            ? Number(invoice.netPayable)
            : Number(invoice.amount || 0);

        const prompt = [
            'Analyze this image of a payment receipt or confirmation (e.g. from GPay, PhonePe, Paytm, net banking, or other bank transfers).',
            'Extract the following details:',
            '1. Payment Status (e.g. Success, Pending, Failed, Completed).',
            '2. Paid Amount (as a number).',
            '3. Currency (e.g. INR, USD).',
            '4. Transaction/Reference/UTR ID (as a string).',
            '5. Transaction Date (as a string).',
            '',
            `Determine if this is a valid, successful transaction matching either the net payable amount of ${expectedPayable} (accounting for any TDS deduction) or the full gross invoice amount of ${invoice.amount}, in currency ${invoice.currency || 'INR'}.`,
            'Return ONLY a raw JSON object (no markdown formatting, no ```json wrapper) with this structure:',
            '{',
            '  "isValid": true/false,',
            '  "amount": number,',
            '  "transactionId": "string",',
            '  "date": "string",',
            '  "reasoning": "string"',
            '}'
        ].join('\n');

        const aiResponseText = await callVisionApi({
            imageBuffer: req.file.buffer,
            mimeType: req.file.mimetype,
            prompt
        });

        // Parse JSON safely
        let result;
        try {
            const cleanText = aiResponseText.replace(/```json/g, '').replace(/```/g, '').trim();
            result = JSON.parse(cleanText);
        } catch (err) {
            console.error('Failed to parse AI vision response:', aiResponseText);
            return res.status(422).json({
                message: 'AI was unable to parse the screenshot format. Please make sure the receipt details are clearly visible.',
                rawResponse: aiResponseText
            });
        }

        if (result.isValid) {
            invoice.status = 'payment_review';
            invoice.paymentReviewStatus = 'pending_confirmation';
            
            // Add a payment event recording this screenshot submission
            if (!invoice.paymentEvents) {
                invoice.paymentEvents = [];
            }
            invoice.paymentEvents.push({
                type: 'payment.proof_submitted',
                status: 'pending_review',
                amount: result.amount || invoice.amount,
                currency: invoice.currency || 'INR',
                occurredAt: new Date(),
                providerPaymentId: result.transactionId || 'UPI-SCREENSHOT-PROOF',
                message: `Client submitted payment receipt screenshot. AI verified: ${result.reasoning}. Awaiting freelancer bank deposit confirmation.`
            });

            await invoice.save();

            // Notify freelancer to verify deposit in their bank account
            setImmediate(async () => {
                try {
                    if (invoice.user?.email) {
                        await sendEmail(
                            invoice.user.email,
                            `Payment Receipt Uploaded - Invoice #${invoice.invoiceNumber}`,
                            {
                                text: `Your client uploaded a payment receipt of ${invoice.currency || 'INR'} ${result.amount || invoice.amount} for Invoice #${invoice.invoiceNumber}. Please verify the deposit in your bank account before releasing project deliverables.`,
                                html: `<p>Your client uploaded a payment receipt for <strong>Invoice #${invoice.invoiceNumber}</strong>.</p><p>Amount: <strong>${invoice.currency || 'INR'} ${result.amount || invoice.amount}</strong><br/>Transaction ID: <strong>${result.transactionId || 'N/A'}</strong></p><p>Please check your bank account or UPI app to confirm receipt of funds before releasing project deliverables.</p>`
                            }
                        );
                    }
                } catch (e) {
                    console.error('Failed to notify freelancer of payment proof:', e);
                }
            });

            return res.json({
                success: true,
                message: 'Payment proof submitted! Your receipt has been sent to the freelancer for confirmation.',
                status: 'payment_review',
                transactionId: result.transactionId,
                amount: result.amount
            });
        } else {
            return res.status(400).json({
                success: false,
                message: `Verification failed: ${result.reasoning || 'Payment details do not match the expected amount/currency.'}`
            });
        }
    } catch (err) {
        console.error('VERIFY SCREENSHOT ERROR:', err);
        res.status(500).json({ message: 'Server error during screenshot verification.' });
    }
});

// ==========================================
// 🇮🇳 INDIA TAX & TDS RECONCILIATION SUITE
// ==========================================

// 1. RECONCILE TDS / LOG FORM 16A CERTIFICATE
router.post('/:id/reconcile-tds', protect, async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return rejectInvalidObjectId(res, 'invoice');
        }

        const invoice = await Invoice.findOne({ _id: req.params.id, user: req.user._id });
        if (!invoice) {
            return res.status(404).json({ message: 'Invoice not found.' });
        }

        const { certificateNumber, actualTdsDeducted, section, note } = req.body;

        const tdsAmount = actualTdsDeducted !== undefined ? Number(actualTdsDeducted) : (invoice.tds?.amount || 0);
        const tdsSection = section || invoice.tds?.section || '194J';
        const certNo = certificateNumber || invoice.tds?.certificateNumber || '';

        invoice.tds = {
            enabled: true,
            rate: invoice.tds?.rate || (tdsSection === '194C' ? 2 : 10),
            section: tdsSection,
            amount: tdsAmount,
            certificateNumber: certNo,
            reconciled: Boolean(certNo),
            reconciledAt: certNo ? new Date() : null
        };

        invoice.netPayable = Math.max(0, Number(invoice.amount || 0) - tdsAmount);

        if (note) {
            invoice.notes = invoice.notes ? `${invoice.notes}\n[TDS Note]: ${note}` : `[TDS Note]: ${note}`;
        }

        await invoice.save();

        res.json({
            success: true,
            message: 'TDS reconciled successfully!',
            invoice
        });
    } catch (err) {
        console.error('RECONCILE TDS ERROR:', err);
        res.status(500).json({ message: 'Server error during TDS reconciliation.', error: err.message });
    }
});

// Unified tax & TDS breakdown calculator ensuring 100% mathematical consistency across CSV, JSON and summaries
const calculateInvoiceTaxBreakdown = (inv) => {
    const totalInvoiced = Number(inv.amount || 0);
    const cgstRate = Number(inv.cgst || 0);
    const sgstRate = Number(inv.sgst || 0);
    const totalTaxRate = cgstRate + sgstRate;
    const itemsSubtotal = Array.isArray(inv.items) && inv.items.length > 0
        ? inv.items.reduce((sum, it) => sum + (Number(it.price) || 0), 0)
        : 0;
    const grossAmt = itemsSubtotal > 0
        ? itemsSubtotal
        : (totalTaxRate > 0 ? (totalInvoiced / (1 + totalTaxRate / 100)) : totalInvoiced);
    const cgstAmt = (grossAmt * cgstRate) / 100;
    const sgstAmt = (grossAmt * sgstRate) / 100;
    const total = totalTaxRate > 0 && itemsSubtotal > 0 ? (grossAmt + cgstAmt + sgstAmt) : totalInvoiced;
    const tdsRate = inv.tds?.enabled ? (Number(inv.tds.rate) || 0) : 0;
    const tdsAmt = inv.tds?.enabled ? (Number(inv.tds.amount) || 0) : 0;
    const net = Math.max(0, inv.netPayable || (total - tdsAmt));

    return {
        grossAmt,
        cgstRate,
        sgstRate,
        cgstAmt,
        sgstAmt,
        total,
        tdsRate,
        tdsAmt,
        net
    };
};

// 2. TDS ANNUAL / QUARTERLY SUMMARY (FOR 26AS & ITR FILING)
router.get('/tax/tds-summary', protect, async (req, res) => {
    try {
        const { year } = req.query;
        const now = new Date();
        const currentYear = year ? Number(year) : (now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1);
        const fyStart = new Date(currentYear, 3, 1);
        const fyEnd = new Date(currentYear + 1, 2, 31, 23, 59, 59);

        const invoices = await Invoice.find({
            user: req.user._id,
            documentType: 'invoice',
            date: { $gte: fyStart, $lte: fyEnd }
        }).sort({ date: -1 });

        let totalGrossBilled = 0;
        let totalCgst = 0;
        let totalSgst = 0;
        let totalTdsDeducted = 0;
        let totalNetReceived = 0;
        let section194JAmount = 0;
        let section194CAmount = 0;
        let reconciledCount = 0;
        let pendingCertificateCount = 0;

        const tdsEntries = [];

        for (const inv of invoices) {
            const tax = calculateInvoiceTaxBreakdown(inv);

            totalGrossBilled += tax.grossAmt;
            totalCgst += tax.cgstAmt;
            totalSgst += tax.sgstAmt;

            if (tax.tdsAmt > 0) {
                totalTdsDeducted += tax.tdsAmt;
                if (inv.tds?.section === '194C') {
                    section194CAmount += tax.tdsAmt;
                } else {
                    section194JAmount += tax.tdsAmt;
                }

                if (inv.tds?.reconciled) {
                    reconciledCount += 1;
                } else {
                    pendingCertificateCount += 1;
                }

                tdsEntries.push({
                    invoiceNumber: inv.invoiceNumber,
                    date: inv.date,
                    clientName: inv.clientName,
                    amount: tax.grossAmt,
                    totalAmount: tax.total,
                    tdsRate: tax.tdsRate,
                    tdsSection: inv.tds?.section || '194J',
                    tdsAmount: tax.tdsAmt,
                    netReceived: tax.net,
                    certificateNumber: inv.tds?.certificateNumber || 'Pending Form 16A',
                    reconciled: Boolean(inv.tds?.reconciled)
                });
            }

            if (inv.status === 'paid') {
                totalNetReceived += tax.net;
            }
        }

        res.json({
            financialYear: `FY ${currentYear}-${(currentYear + 1).toString().slice(-2)}`,
            summary: {
                totalInvoices: invoices.length,
                totalGrossBilled,
                totalGst: totalCgst + totalSgst,
                totalTdsDeducted,
                totalNetReceived,
                section194J: section194JAmount,
                section194C: section194CAmount,
                reconciledCount,
                pendingCertificateCount
            },
            entries: tdsEntries
        });
    } catch (err) {
        console.error('TDS SUMMARY ERROR:', err);
        res.status(500).json({ message: 'Failed to generate TDS summary.', error: err.message });
    }
});

// 3. CHARTERED ACCOUNTANT (CA) EXPORT (CSV / JSON)
router.get('/tax/ca-export', protect, async (req, res) => {
    try {
        const { format, year } = req.query;
        const now = new Date();
        const currentYear = year ? Number(year) : (now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1);
        const fyStart = new Date(currentYear, 3, 1);
        const fyEnd = new Date(currentYear + 1, 2, 31, 23, 59, 59);

        const invoices = await Invoice.find({
            user: req.user._id,
            documentType: 'invoice',
            date: { $gte: fyStart, $lte: fyEnd }
        }).sort({ date: 1 });

        if (format === 'csv') {
            const headers = [
                'Invoice No',
                'Date',
                'Client Name',
                'Client Email',
                'Currency',
                'Gross Amount',
                'CGST',
                'SGST',
                'Total Invoiced',
                'TDS Section',
                'TDS Rate (%)',
                'TDS Deducted',
                'Net Payable / Received',
                'Status',
                'Form 16A Certificate'
            ];

            const rows = invoices.map(inv => {
                const tax = calculateInvoiceTaxBreakdown(inv);
                return [
                    inv.invoiceNumber,
                    inv.date ? new Date(inv.date).toISOString().slice(0, 10) : '',
                    `"${(inv.clientName || '').replace(/"/g, '""')}"`,
                    inv.clientEmail || '',
                    inv.currency || 'INR',
                    tax.grossAmt.toFixed(2),
                    tax.cgstAmt.toFixed(2),
                    tax.sgstAmt.toFixed(2),
                    tax.total.toFixed(2),
                    inv.tds?.enabled ? (inv.tds.section || '194J') : 'N/A',
                    tax.tdsRate,
                    tax.tdsAmt.toFixed(2),
                    tax.net.toFixed(2),
                    inv.status,
                    `"${(inv.tds?.certificateNumber || '').replace(/"/g, '""')}"`
                ].join(',');
            });

            const csvContent = [headers.join(','), ...rows].join('\n');
            res.setHeader('Content-Type', 'text/csv');
            res.setHeader('Content-Disposition', `attachment; filename="clientflow-ca-export-fy${currentYear}.csv"`);
            return res.send(csvContent);
        }

        res.json({
            financialYear: `FY ${currentYear}-${(currentYear + 1).toString().slice(-2)}`,
            count: invoices.length,
            invoices: invoices.map(inv => {
                const tax = calculateInvoiceTaxBreakdown(inv);
                return {
                    invoiceNumber: inv.invoiceNumber,
                    date: inv.date,
                    clientName: inv.clientName,
                    clientEmail: inv.clientEmail || '',
                    currency: inv.currency,
                    grossAmount: tax.grossAmt,
                    cgstRate: tax.cgstRate,
                    sgstRate: tax.sgstRate,
                    cgstAmount: tax.cgstAmt,
                    sgstAmount: tax.sgstAmt,
                    totalAmount: tax.total,
                    tdsSection: inv.tds?.section || 'N/A',
                    tdsRate: tax.tdsRate,
                    tdsDeducted: tax.tdsAmt,
                    netPayable: tax.net,
                    status: inv.status,
                    certificateNumber: inv.tds?.certificateNumber || ''
                };
            })
        });
    } catch (err) {
        console.error('CA EXPORT ERROR:', err);
        res.status(500).json({ message: 'Failed to generate CA export.', error: err.message });
    }
});

/**
 * Direct WhatsApp Test Endpoint
 * POST /api/invoices/test-whatsapp
 */
router.post('/test-whatsapp', protect, async (req, res) => {
    try {
        const targetPhone = req.body.phone || req.user.phone || '919080963704';
        const result = await sendWhatsAppMessage({
            to: targetPhone,
            templateName: 'hello_world',
            languageCode: 'en_US'
        });
        res.json({
            success: result.success,
            targetPhone,
            result
        });
    } catch (err) {
        console.error('Test WhatsApp error:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = router;
