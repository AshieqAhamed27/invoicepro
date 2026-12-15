const express = require('express');
const jwt = require('jsonwebtoken');
const ProductAnalyticsEvent = require('../models/ProductAnalyticsEvent');
const User = require('../models/User');
const { protect } = require('../middleware/auth');
const { getJwtSecret } = require('../utils/env');

const router = express.Router();

const PAID_PLANS = ['pro', 'monthly', 'yearly', 'founder90'];
const FREE_ACCESS_PLANS = ['free', 'trial', 'early_access'];

const limitText = (value, maxLength) => {
    if (typeof value !== 'string') return '';
    return value.trim().slice(0, maxLength);
};

const normalizeEventName = (value) => {
    const safeName = limitText(value || 'event', 80)
        .toLowerCase()
        .replace(/[^a-z0-9_.:-]/g, '_')
        .replace(/_+/g, '_');

    return safeName || 'event';
};

const getAuthUser = async(req) => {
    try {
        const authHeader = req.headers.authorization || '';
        if (!authHeader.startsWith('Bearer ')) return null;

        const token = authHeader.split(' ')[1];
        const decoded = jwt.verify(token, getJwtSecret());
        if (!decoded?.id) return null;

        return await User.findById(decoded.id)
            .select('plan role subscriptionStatus')
            .lean();
    } catch (err) {
        return null;
    }
};

const requireAdmin = (req, res) => {
    if (req.user?.role === 'admin') return true;
    res.status(403).json({ message: 'Forbidden' });
    return false;
};

const countUnique = async(match, field) => {
    const query = { ...match };

    if (!query[field]) {
        query[field] = field === 'user'
            ? { $ne: null }
            : { $nin: [null, ''] };
    }

    const values = await ProductAnalyticsEvent.distinct(field, query);

    return values.length;
};

const countFirstSeen = async(match, field, since) => {
    const identityFilter = field === 'user'
        ? { $ne: null }
        : { $nin: [null, ''] };

    const result = await ProductAnalyticsEvent.aggregate([
        {
            $match: {
                ...match,
                [field]: identityFilter
            }
        },
        {
            $group: {
                _id: `$${field}`,
                firstSeenAt: { $min: '$createdAt' }
            }
        },
        {
            $match: {
                firstSeenAt: { $gte: since }
            }
        },
        { $count: 'count' }
    ]);

    return Number(result[0]?.count || 0);
};

const toDayKey = (date) => date.toISOString().slice(0, 10);

const buildDailySeries = (rows, actionRows, startDate, days = 14) => {
    const byDay = rows.reduce((acc, row) => {
        acc[row.date] = row;
        return acc;
    }, {});
    const actionsByDay = actionRows.reduce((acc, row) => {
        if (!acc[row.date]) acc[row.date] = [];
        acc[row.date].push({
            name: row.eventName,
            events: Number(row.events || 0),
            members: Number(row.members || 0),
            visitors: Number(row.visitors || 0)
        });
        return acc;
    }, {});

    return Array.from({ length: days }, (_, index) => {
        const date = new Date(startDate);
        date.setUTCDate(date.getUTCDate() + index);
        const key = toDayKey(date);
        const row = byDay[key] || {};

        return {
            date: key,
            label: date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
            visitors: Number(row.visitors || 0),
            members: Number(row.members || 0),
            pageViews: Number(row.pageViews || 0),
            featureEvents: Number(row.featureEvents || 0),
            signups: Number(row.signups || 0),
            actions: actionsByDay[key] || []
        };
    });
};

router.post('/event', async(req, res) => {
    try {
        const visitorId = limitText(req.body?.visitorId, 100);
        if (!visitorId) {
            return res.status(400).json({ message: 'visitorId is required' });
        }

        const user = await getAuthUser(req);
        const eventName = normalizeEventName(req.body?.eventName);

        const { eventId, plan, market } = req.body;
        const dedupeKey = typeof eventId === 'string' && /^[a-f0-9-]{36}$/i.test(eventId)
            ? JSON.stringify([visitorId,eventName,eventId]) : undefined;
        await ProductAnalyticsEvent.create({
            dedupeKey,
            selectedPlan: ['free','monthly','yearly','founder90'].includes(plan) ? plan : undefined,
            market: ['india','global'].includes(market) ? market : undefined,
            eventName,
            visitorId,
            user: user?._id || null,
            plan: user?.plan || '',
            role: user?.role || '',
            path: limitText(req.body?.path, 240),
            title: limitText(req.body?.title, 160),
            referrer: limitText(req.body?.referrer, 300),
            userAgent: limitText(req.headers['user-agent'], 300)
        });

        res.status(201).json({ ok: true });
    } catch (err) {
        if (err.code === 11000 && err.keyPattern?.dedupeKey) return res.json({ ok: true });
        console.error('PRODUCT ANALYTICS EVENT ERROR:', err.message);
        res.status(500).json({ message: 'Unable to save product analytics event' });
    }
});

router.get('/admin/summary', protect, async(req, res) => {
    try {
        if (!requireAdmin(req, res)) return;

        const now = new Date();
        const nowTime = now.getTime();
        const isActivePlan = (user) => !user.planExpiresAt || new Date(user.planExpiresAt) > now;

        const getAccessCategory = (user) => {
            if (user.isDemo) return 'demo';
            const plan = user.plan || 'free';
            const isPaidPlan = PAID_PLANS.includes(plan);

            if (isPaidPlan) {
                if (user.planExpiresAt && new Date(user.planExpiresAt) <= now) {
                    return 'expired';
                }
                return 'paid';
            }

            if (user.freeAccessExpiresAt && new Date(user.freeAccessExpiresAt) <= now) {
                return 'expired';
            }

            const startedAt = user.freeAccessStartedAt ? new Date(user.freeAccessStartedAt) : (user.createdAt ? new Date(user.createdAt) : null);
            if (startedAt) {
                const expiresAt = user.freeAccessExpiresAt ? new Date(user.freeAccessExpiresAt) : new Date(startedAt.getTime() + 30 * 24 * 60 * 60 * 1000);
                if (expiresAt <= now) {
                    return 'expired';
                }
                return 'free_access';
            }

            return 'free';
        };

        const serializeAccessUser = (user) => {
            const accessCategory = getAccessCategory(user);
            const accessType = accessCategory === 'paid' ? 'paid' : (accessCategory === 'demo' ? 'demo' : 'free');

            let daysRemaining = null;
            let daysExpired = null;
            let isExpired = accessCategory === 'expired';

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

            return {
                id: user._id,
                name: user.name || 'Unnamed user',
                email: user.email || '',
                phone: user.phone || '',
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
                subscriptionStatus: user.subscriptionStatus || '',
                subscriptionProvider: user.subscriptionProvider || '',
                planStartedAt: user.planStartedAt || null,
                planExpiresAt: user.planExpiresAt || null,
                freeAccessStartedAt: user.freeAccessStartedAt || null,
                freeAccessExpiresAt: user.freeAccessExpiresAt || null,
                lastPaymentAt: user.lastPaymentAt || null,
                createdAt: user.createdAt || null
            };
        };
        const last30Days = new Date(now);
        last30Days.setDate(last30Days.getDate() - 30);

        const last7Days = new Date(now);
        last7Days.setDate(last7Days.getDate() - 7);

        const last14Days = new Date(now);
        last14Days.setDate(last14Days.getDate() - 13);
        last14Days.setHours(0, 0, 0, 0);

        const pageViewMatch = {
            eventName: 'page_view',
            role: { $ne: 'admin' }
        };
        const memberUseMatch = {
            role: { $ne: 'admin' },
            user: { $ne: null }
        };

        const [
            signedUpViewerIds,
            rawProductViews,
            uniqueProductViewers,
            newVisitors7d,
            uniqueVisitors7d,
            usersWhoUsedProduct,
            activeMembers30d,
            newMembers7d,
            userSummary,
            accessUsers,
            recentActivity,
            topPages,
            topEvents,
            dailyActivityRows,
            dailyActionRows
        ] = await Promise.all([
            // Unique visitorIds who have EVER had a page_view event with a linked user
            ProductAnalyticsEvent.distinct('visitorId', {
                ...pageViewMatch,
                user: { $ne: null },
                visitorId: { $nin: [null, ''] }
            }),
            ProductAnalyticsEvent.countDocuments(pageViewMatch),
            countUnique(pageViewMatch, 'visitorId'),
            countFirstSeen(pageViewMatch, 'visitorId', last7Days),
            countUnique({ ...pageViewMatch, createdAt: { $gte: last7Days } }, 'visitorId'),
            countUnique(memberUseMatch, 'user'),
            countUnique({ ...memberUseMatch, createdAt: { $gte: last30Days } }, 'user'),
            countFirstSeen(memberUseMatch, 'user', last7Days),
            User.aggregate([
                {
                    $group: {
                        _id: null,
                        registeredMembers: {
                            $sum: { $cond: [{ $ne: ['$role', 'admin'] }, 1, 0] }
                        },
                        freeAccessMembers: {
                            $sum: {
                                $cond: [
                                    {
                                        $and: [
                                            { $ne: ['$role', 'admin'] },
                                            { $in: [{ $ifNull: ['$plan', 'free'] }, FREE_ACCESS_PLANS] }
                                        ]
                                    },
                                    1,
                                    0
                                ]
                            }
                        },
                        freeAccess30DayMembers: {
                            $sum: {
                                $cond: [
                                    {
                                        $and: [
                                            { $ne: ['$role', 'admin'] },
                                            { $in: [{ $ifNull: ['$plan', 'free'] }, FREE_ACCESS_PLANS] },
                                            { $ne: [{ $ifNull: ['$freeAccessStartedAt', null] }, null] }
                                        ]
                                    },
                                    1,
                                    0
                                ]
                            }
                        },
                        demoMembers: {
                            $sum: {
                                $cond: [
                                    { $and: [{ $ne: ['$role', 'admin'] }, { $eq: ['$isDemo', true] }] },
                                    1,
                                    0
                                ]
                            }
                        },
                        paidMembers: {
                            $sum: {
                                $cond: [
                                    {
                                        $and: [
                                            { $ne: ['$role', 'admin'] },
                                            { $in: ['$plan', PAID_PLANS] }
                                        ]
                                    },
                                    1,
                                    0
                                ]
                            }
                        },
                        trialMembers: {
                            $sum: {
                                $cond: [
                                    { $and: [{ $ne: ['$role', 'admin'] }, { $eq: ['$plan', 'trial'] }] },
                                    1,
                                    0
                                ]
                            }
                        },
                        earlyAccessMembers: {
                            $sum: {
                                $cond: [
                                    { $and: [{ $ne: ['$role', 'admin'] }, { $eq: ['$plan', 'early_access'] }] },
                                    1,
                                    0
                                ]
                            }
                        },
                        adminMembers: {
                            $sum: { $cond: [{ $eq: ['$role', 'admin'] }, 1, 0] }
                        }
                    }
                }
            ]),
            User.find({ role: { $ne: 'admin' } })
                .select('name email phone plan isDemo persona freelanceExperience onboardingCompleted subscriptionStatus subscriptionProvider planStartedAt planExpiresAt freeAccessStartedAt freeAccessExpiresAt lastPaymentAt createdAt')
                .sort({ createdAt: -1 })
                .limit(500)
                .lean(),
            ProductAnalyticsEvent.aggregate([
                {
                    $match: {
                        ...pageViewMatch,
                        visitorId: { $nin: [null, ''] }
                    }
                },
                { $sort: { createdAt: -1 } },
                {
                    $group: {
                        _id: '$visitorId',
                        event: { $first: '$$ROOT' }
                    }
                },
                { $replaceRoot: { newRoot: '$event' } },
                { $sort: { createdAt: -1 } },
                { $limit: 8 },
                {
                    $project: {
                        path: 1,
                        title: 1,
                        visitorId: 1,
                        user: 1,
                        plan: 1,
                        createdAt: 1
                    }
                }
            ]),
            ProductAnalyticsEvent.aggregate([
                {
                    $match: {
                        ...pageViewMatch,
                        path: { $nin: [null, ''] }
                    }
                },
                {
                    $group: {
                        _id: '$path',
                        uniqueVisitors: { $addToSet: '$visitorId' },
                        views: { $sum: 1 },
                        title: { $last: '$title' }
                    }
                },
                {
                    $project: {
                        path: '$_id',
                        title: 1,
                        views: 1,
                        uniqueVisitors: { $size: '$uniqueVisitors' },
                        _id: 0
                    }
                },
                { $sort: { uniqueVisitors: -1, views: -1 } },
                { $limit: 8 }
            ]),
            ProductAnalyticsEvent.aggregate([
                {
                    $match: {
                        role: { $ne: 'admin' },
                        eventName: { $nin: [null, '', 'page_view'] }
                    }
                },
                {
                    $group: {
                        _id: '$eventName',
                        users: { $addToSet: '$user' },
                        visitors: { $addToSet: '$visitorId' },
                        events: { $sum: 1 }
                    }
                },
                {
                    $project: {
                        eventName: '$_id',
                        events: 1,
                        users: {
                            $size: {
                                $filter: {
                                    input: '$users',
                                    as: 'user',
                                    cond: { $ne: ['$$user', null] }
                                }
                            }
                        },
                        visitors: { $size: '$visitors' },
                        _id: 0
                    }
                },
                { $sort: { events: -1 } },
                { $limit: 8 }
            ]),
            ProductAnalyticsEvent.aggregate([
                {
                    $match: {
                        role: { $ne: 'admin' },
                        createdAt: { $gte: last14Days }
                    }
                },
                {
                    $project: {
                        day: {
                            $dateToString: {
                                format: '%Y-%m-%d',
                                date: '$createdAt'
                            }
                        },
                        eventName: 1,
                        visitorId: 1,
                        user: 1
                    }
                },
                {
                    $group: {
                        _id: '$day',
                        visitors: { $addToSet: '$visitorId' },
                        members: { $addToSet: '$user' },
                        pageViews: {
                            $sum: { $cond: [{ $eq: ['$eventName', 'page_view'] }, 1, 0] }
                        },
                        featureEvents: {
                            $sum: { $cond: [{ $ne: ['$eventName', 'page_view'] }, 1, 0] }
                        },
                        signups: {
                            $sum: { $cond: [{ $in: ['$eventName', ['sign_up', 'signup', 'register']] }, 1, 0] }
                        }
                    }
                },
                {
                    $project: {
                        date: '$_id',
                        visitors: { $size: '$visitors' },
                        members: {
                            $size: {
                                $filter: {
                                    input: '$members',
                                    as: 'member',
                                    cond: { $ne: ['$$member', null] }
                                }
                            }
                        },
                        pageViews: 1,
                        featureEvents: 1,
                        signups: 1,
                        _id: 0
                    }
                },
                { $sort: { date: 1 } }
            ]),
            ProductAnalyticsEvent.aggregate([
                {
                    $match: {
                        role: { $ne: 'admin' },
                        createdAt: { $gte: last14Days },
                        eventName: { $nin: [null, '', 'page_view'] }
                    }
                },
                {
                    $group: {
                        _id: {
                            date: {
                                $dateToString: {
                                    format: '%Y-%m-%d',
                                    date: '$createdAt'
                                }
                            },
                            eventName: '$eventName'
                        },
                        events: { $sum: 1 },
                        members: { $addToSet: '$user' },
                        visitors: { $addToSet: '$visitorId' }
                    }
                },
                {
                    $project: {
                        date: '$_id.date',
                        eventName: '$_id.eventName',
                        events: 1,
                        members: {
                            $size: {
                                $filter: {
                                    input: '$members',
                                    as: 'member',
                                    cond: { $ne: ['$$member', null] }
                                }
                            }
                        },
                        visitors: { $size: '$visitors' },
                        _id: 0
                    }
                },
                { $sort: { date: 1, events: -1 } }
            ])
        ]);

        const members = userSummary[0] || {
            registeredMembers: 0,
            freeAccessMembers: 0,
            freeAccess30DayMembers: 0,
            demoMembers: 0,
            paidMembers: 0,
            trialMembers: 0,
            earlyAccessMembers: 0,
            adminMembers: 0
        };

        const registeredMembers = Number(members.registeredMembers || 0);
        const accessUserList = accessUsers.map(serializeAccessUser);
        const accessSummary = {
            total: accessUserList.length,
            paid: accessUserList.filter((user) => user.accessCategory === 'paid').length,
            freeAccess: accessUserList.filter((user) => user.accessCategory === 'free_access').length,
            demo: accessUserList.filter((user) => user.isDemo || user.accessCategory === 'demo').length,
            expired: accessUserList.filter((user) => user.isExpired || user.accessCategory === 'expired').length,
            free: accessUserList.filter((user) => user.accessCategory === 'free').length
        };
        const paidMembers = accessSummary.paid;
        const freeAccessMembers = accessSummary.freeAccess;

        // Visitors who NEVER signed up (view-only, no linked user in any event)
        const totalUniqueVisitors = uniqueProductViewers;
        const signedUpAndViewedCount = Array.isArray(signedUpViewerIds) ? signedUpViewerIds.length : 0;
        const viewOnlyVisitors = Math.max(0, totalUniqueVisitors - signedUpAndViewedCount);

        res.json({
            totals: {
                productViews: uniqueProductViewers,
                rawProductViews,
                uniqueVisitors: uniqueProductViewers,
                newProductViewers: uniqueProductViewers,
                usersWhoUsedProduct,
                activeMembers30d,
                newMembers7d,
                registeredMembers,
                freeAccessMembers,
                freeAccess30DayMembers: accessSummary.freeAccess || Number(members.freeAccess30DayMembers || 0),
                demoMembers: accessSummary.demo || Number(members.demoMembers || 0),
                expiredMembers: accessSummary.expired,
                viewOnlyVisitors,
                signedUpAndViewed: signedUpAndViewedCount,
                paidMembers,
                trialMembers: Number(members.trialMembers || 0),
                earlyAccessMembers: Number(members.earlyAccessMembers || 0),
                adminMembers: Number(members.adminMembers || 0),
                paidConversionRate: registeredMembers > 0
                    ? Math.round((paidMembers / registeredMembers) * 1000) / 10
                    : 0
            },
            last7Days: {
                productViews: newVisitors7d,
                newVisitors: newVisitors7d,
                uniqueVisitors: uniqueVisitors7d,
                newMembers: newMembers7d
            },
            recentActivity: recentActivity.map((event) => ({
                id: event._id,
                path: event.path,
                title: event.title,
                plan: event.plan || 'visitor',
                createdAt: event.createdAt
            })),
            topPages,
            topEvents,
            dailyActivity: buildDailySeries(dailyActivityRows, dailyActionRows, last14Days, 14),
            userAccess: {
                summary: accessSummary,
                users: accessUserList
            },
            refreshedAt: now
        });
    } catch (err) {
        console.error('PRODUCT ANALYTICS SUMMARY ERROR:', err.message);
        res.status(500).json({ message: 'Unable to load product analytics' });
    }
});

// ══════════════════════════════════════════════════════
// DELETE DUPLICATE ANALYTICS EVENTS (admin only)
// Keeps only the FIRST occurrence of each
// visitorId + eventName + same UTC day.
// ══════════════════════════════════════════════════════
router.post('/admin/cleanup-duplicate-events', protect, async(req, res) => {
    try {
        if (!requireAdmin(req, res)) return;

        const duplicates = await ProductAnalyticsEvent.aggregate([
            {
                $group: {
                    _id: {
                        visitorId: '$visitorId',
                        eventName: '$eventName',
                        day: {
                            $dateToString: {
                                format: '%Y-%m-%d',
                                date: '$createdAt'
                            }
                        }
                    },
                    ids: { $push: '$_id' },
                    count: { $sum: 1 }
                }
            },
            { $match: { count: { $gt: 1 } } }
        ]);

        let deletedCount = 0;
        const toDelete = [];
        for (const group of duplicates) {
            const [, ...extras] = group.ids;
            toDelete.push(...extras);
        }

        if (toDelete.length > 0) {
            const result = await ProductAnalyticsEvent.deleteMany({ _id: { $in: toDelete } });
            deletedCount = result.deletedCount || 0;
        }

        res.json({
            ok: true,
            duplicateGroups: duplicates.length,
            deletedCount,
            message: `Removed ${deletedCount} duplicate analytics events across ${duplicates.length} groups.`
        });
    } catch (err) {
        console.error('CLEANUP DUPLICATE EVENTS ERROR:', err.message);
        res.status(500).json({ message: 'Cleanup failed' });
    }
});

module.exports = router;
