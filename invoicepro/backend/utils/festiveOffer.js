// India campaign. End is exclusive and also bounds Razorpay authorisation.
const start = Date.parse('2026-12-24T00:00:00+05:30');
const end = Date.parse('2027-01-06T00:00:00+05:30');
const prices = { monthly: [299, 149], yearly: [1999, 1499] };

function festiveOffer(plan, user, now = Date.now(), env = process.env) {
    if (now < start || now >= end || plan.market !== 'india' || plan.currency !== 'INR' ||
        plan.checkoutType !== 'subscription' || !plan.subscriptionReady || plan.warning ||
        (plan.period && plan.period !== plan.id) || !Object.hasOwn(prices, plan.id) || plan.amount !== prices[plan.id][0]) return null;
    if (user && (user.role === 'admin' || user.isDemo || user.lastPaymentAt ||
        !['free', 'trial', 'early_access'].includes(user.plan) ||
        ['active', 'authenticated', 'pending', 'paused', 'halted'].includes(user.subscriptionStatus))) return null;

    const monthly = env.RAZORPAY_FESTIVE_MONTHLY_OFFER_ID;
    const yearly = env.RAZORPAY_FESTIVE_YEARLY_OFFER_ID;
    if (monthly === yearly || ![monthly, yearly].every(id => /^offer_[a-zA-Z0-9]+$/.test(id || ''))) return null;
    if (env.PAYMENT_SIMULATION !== 'true' && plan.amountSource !== 'razorpay') return null;
    return {
        quote: { code: 'FESTIVE2027', firstAmount: prices[plan.id][1], endsAt: new Date(end).toISOString() },
        provider: { offer_id: plan.id === 'monthly' ? monthly : yearly, expire_by: end / 1000 }
    };
}

module.exports = { festiveOffer };
