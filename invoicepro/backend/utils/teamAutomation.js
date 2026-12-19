const { deliverReport } = require('./teamReport');
const { weeklyReport, founderAlerts } = require('./teamWeekly');
const mongoose = require('mongoose');
const crypto = require('node:crypto');
const User = require('../models/User');
const Invoice = require('../models/Invoice');
const Event = require('../models/ProductAnalyticsEvent');
const { isAdminEmail } = require('../middleware/auth');
const { Receipt } = require('./teamReceipts');
const { draftBrief, briefBudget } = require('./teamBrief');
const teamRuns = require('./teamRuns');

const day = 86400000;
const Status = mongoose.model('FounderAutomation', new mongoose.Schema({
  _id: mongoose.Schema.Types.ObjectId,
  paused: { type: Boolean, default: false },
  cycle: String, checkedAt: Date, metrics: Object, result: String,
  aiMonth: String, aiAttempts: Number, briefBudget: Object,
  emailCycle: String, emailState: String, emailUpdatedAt: Date,
  weekly: Object, alerts: [String],
  lastRuns: Array, runsAt: Date,
  brief: String, briefSource: String, decision: String, briefId: String, aiCycle: String,
  suggested: Number, lease: Date, failedAt: Date
}));

// Each day's review becomes due at 04:00 UTC (09:30 IST).
function cycleAt(now) {
  return new Date(now.getTime() - 4 * 3600000).toISOString().slice(0, 10);
}

function weekAdvice(m) {
  if (!m.cohort) return 'Wait for accounts to complete seven days before comparing milestones.';
  if (m.weekCheckoutUnpaid) return 'Check payment records and test checkout before contacting anyone. Some checkout visits have no recorded first-week payment.';
  if (m.weekInvoice < m.cohort) return 'Watch a freelancer create a first invoice with sample details. Note the first step where they need help.';
  if (m.weekRepeat < m.weekInvoice) return 'Ask when freelancers normally send their next invoice. A seven-day gap may be normal.';
  if (!m.weekPaid) return 'Ask repeat users what would make a paid plan useful.';
  return 'Compare these counts with the next signup group before changing pricing.';
}

// A separate query keeps a retention outage from suppressing billing totals.
async function retentionAt(now) {
  const [row] = await User.aggregate([
    { $match: { role: { $ne: 'admin' }, isDemo: { $ne: true }, isBanned: { $ne: true },
      createdAt: { $gte: new Date(+now - 30 * day), $lte: new Date(+now - 14 * day) } } },
    { $project: { createdAt: 1 } },
    { $lookup: {
      from: Invoice.collection.name, localField: '_id', foreignField: 'user',
      let: { signup: '$createdAt', middle: { $add: ['$createdAt', 7 * day] }, end: { $add: ['$createdAt', 14 * day] } },
      pipeline: [
        { $match: { documentType: 'invoice', $expr: { $and: [
          { $gte: ['$createdAt', '$$signup'] }, { $lt: ['$createdAt', '$$end'] }
        ] } } },
        { $group: { _id: { $cond: [{ $lt: ['$createdAt', '$$middle'] }, 1, 2] } } }
      ], as: 'weeks'
    } },
    { $match: { 'weeks._id': 1 } },
    { $group: { _id: null, eligible: { $sum: 1 },
      returned: { $sum: { $cond: [{ $in: [2, '$weeks._id'] }, 1, 0] } } } }
  ]).option({ maxTimeMS: 5000 });
  return { eligible: row?.eligible ?? 0, returned: row?.returned ?? 0 };
}

async function metricsAt(now) {
  const inWeek = field => ({ $and: [
    { $gte: [field, '$$signup'] }, { $lt: [field, { $add: ['$$signup', 7 * day] }] }
  ] });
  const count = condition => ({ $sum: { $cond: [{ $and: ['$cohort', condition] }, 1, 0] } });
  const invoiceBy = (days, n) => ({ $gte: [{ $size: { $filter: {
    input: '$docs', as: 'doc', cond: { $and: [
      { $gte: ['$$doc.createdAt', '$createdAt'] },
      { $lt: ['$$doc.createdAt', { $add: ['$createdAt', days * day] }] }
    ] }
  } } }, n] });
  const opened = { $in: ['checkout_opened', '$checkout.week'] };
  const paid = { $in: [true, '$receipts.week'] };
  const since = new Date(now.getTime() - 7 * day);
  const month = new Date(now.getTime() - 30 * day);
  const [row] = await User.aggregate([
    { $match: { role: { $ne: 'admin' }, isDemo: { $ne: true }, isBanned: { $ne: true } } },
    { $project: { createdAt: 1, freeAccessExpiresAt: 1, plan: 1 } },
    { $lookup: { from: Invoice.collection.name, localField: '_id', foreignField: 'user',
      pipeline: [{ $match: { documentType: 'invoice' } }, { $sort: { createdAt: 1 } }, { $limit: 2 }, { $project: { createdAt: 1 } }], as: 'docs' } },
    { $lookup: { from: Event.collection.name, let: { signup: '$createdAt' }, localField: '_id', foreignField: 'user',
      pipeline: [{ $match: { eventName: { $in: ['checkout_opened','payment_attempted'] }, createdAt: { $gte: month, $lte: now } } },
        { $group: { _id: '$eventName',
          recent: { $max: { $cond: [{ $gte: ['$createdAt', since] }, '$eventName', null] } },
          week: { $max: { $cond: [inWeek('$createdAt'), '$eventName', null] } }
        } }], as: 'checkout' } },
    { $lookup: { from: Receipt.collection.name, let: { signup: '$createdAt' }, localField: '_id', foreignField: 'user',
      pipeline: [{ $match: { captured: { $gte: month, $lte: now } } },
        { $group: { _id: '$currency', amount: { $sum: '$minor' }, week: { $max: inWeek('$captured') } } }], as: 'receipts' } },
    { $addFields: {
      cohort: { $and: [{ $gte: ['$createdAt', month] }, { $lte: ['$createdAt', new Date(now.getTime() - 7 * day)] }] },
      paying: { $gt: [{ $size: '$receipts' }, 0] }
    } },
    { $group: {
      _id: null, accounts: { $sum: 1 },
      joined: { $sum: { $cond: [{ $gte: ['$createdAt', since] }, 1, 0] } },
      first: { $sum: { $cond: [{ $gte: [{ $size: '$docs' }, 1] }, 1, 0] } },
      repeat: { $sum: { $cond: [{ $gte: [{ $size: '$docs' }, 2] }, 1, 0] } },
      checkouts: { $sum: { $cond: [{ $in: ['checkout_opened', '$checkout.recent'] }, 1, 0] } },
      attempts: { $sum: { $cond: [{ $in: ['payment_attempted', '$checkout.recent'] }, 1, 0] } },
      cohort: { $sum: { $cond: ['$cohort', 1, 0] } },
      dayInvoice: count(invoiceBy(1, 1)), weekInvoice: count(invoiceBy(7, 1)), weekRepeat: count(invoiceBy(7, 2)),
      weekCheckout: count(opened), weekPaid: count(paid),
      weekCheckoutUnpaid: count({ $and: [opened, { $not: [paid] }] }),
      converted: { $sum: { $cond: [{ $and: ['$cohort','$paying'] }, 1, 0] } },
      payers: { $sum: { $cond: ['$paying', 1, 0] } },
      ...Object.fromEntries(['INR','USD'].map(code => [code, { $sum: {
        $sum: { $map: { input: '$receipts', as: 'r', in: { $cond: [{ $eq: ['$$r._id',code] }, '$$r.amount', 0] } } }
      } }])) ,
      expired: { $sum: { $cond: [{ $and: [
        { $in: ['$plan', ['free','trial','early_access']] },
        { $gt: ['$freeAccessExpiresAt', null] }, { $lte: ['$freeAccessExpiresAt', now] }
      ] }, 1, 0] } }
    } }
  ]).option({ maxTimeMS: 8000 });
  const summary = row || { dayInvoice: 0, weekInvoice: 0, weekRepeat: 0, weekCheckout: 0, weekPaid: 0, weekCheckoutUnpaid: 0, attempts: 0, cohort: 0, converted: 0, payers: 0, INR: 0, USD: 0, accounts: 0, joined: 0, first: 0, repeat: 0, checkouts: 0, expired: 0 };
  return { ...summary, calculationVersion: 1, weekAdvice: weekAdvice(summary) };
}

function plan(metrics, result, blocked, checks = []) {
  const work = [];
  function add(rule, role, title) { work.push({ rule, role, title }); }
  if (['failure','timed_out','startup_failure'].includes(result)) {
    const names = checks.map(check => check.finding || check.name).join(', ').slice(0,108);
    add('repair','developer', names ? 'Investigate ' + names + '. See Team HQ reports for steps.' : 'Investigate the failed daily checks. Reproduce locally and prepare a tested fix.');
    add('retest','qa','Review the failed workflow steps and verify the fix before release.');
  } else if (result !== 'success') {
    add('checks','qa','Verify the daily workflow and report connection. No recent successful result was confirmed.');
  }
  if (blocked) add('blocked','chief','Review blocked work and identify the next decision required.');
  if (!metrics) {
    add('metrics','data','Check the unavailable account and invoice summary before making recommendations.');
    return work;
  }
  const { accounts, joined, first, repeat, checkouts, expired } = metrics;
  if (accounts > first) add('activation','product','Review the first-invoice journey for accounts with no saved invoice. Identify one step to simplify.');
  if (metrics.retention?.eligible > metrics.retention?.returned) {
    add('repeat','data','Check the usual billing interval before treating a quiet second week as churn. Compare invoicing across two full weeks.');
  } else if (!('retention' in metrics) && first > repeat) add('repeat','data','Investigate repeat invoicing using a cohort with seven full days of history.');
  if (expired) add('feedback','growth','Draft one feedback question for expired free accounts. Leave it unsent for founder review.');
  else if (!joined) add('acquisition','growth','Draft a freelancer acquisition experiment. Do not publish or spend money.');
  if (metrics.weekCheckoutUnpaid > 0) {
    add('conversion','chief','Reconcile missing first-week payments with provider records and test checkout using test mode before changing pricing.');
  } else if (checkouts) add('conversion','chief','Compare recent checkout interest with confirmed payments before changing prices.');
  return work;
}

async function assign(Task, owner, cycle, work) {
  for (const item of work) {
    if (await Task.exists({ owner, rule: item.rule, state: { $ne: 'Done' } })) continue;
    // Same owner, rule and day always target one record, even on retry.
    const _id = crypto.createHash('sha256').update([owner, cycle, item.rule].join('/')).digest('hex').slice(0,24);
    await Task.updateOne({ _id, owner }, { $setOnInsert: {
      ...item, owner, cycle, state: 'Ready', createdAt: new Date(), updatedAt: new Date()
    } }, { upsert: true, timestamps: false, runValidators: true });
  }
}

async function review(owner, Task, force = false, now = new Date()) {
  const cycle = cycleAt(now);
  await Status.updateOne({ _id: owner }, { $setOnInsert: { paused: false } }, { upsert: true });
  const lease = new Date(now.getTime() + 120000);
  const lock = await Status.findOneAndUpdate({
    _id: owner, paused: { $ne: true }, ...(force ? {} : { cycle: { $ne: cycle } }),
    $or: [{ lease: null }, { lease: { $lte: now } }]
  }, { $set: { lease } }, { new: true });
  if (!lock) return;
  const guard = { _id: owner, lease };
  try {
    const [metrics, runs, blocked, retention, weekly] = await Promise.all([
      metricsAt(now).catch(() => null), teamRuns().catch(() => []),
      Task.exists({ owner, state: 'Blocked' }), retentionAt(now).catch(() => null),
      weeklyReport(now,lock.weekly).catch(() => null)
    ]);
    if (metrics) metrics.retention = retention;
    const latest = runs[0];
    const result = !latest ? 'unavailable' : now - new Date(latest.date) > day * 1.25 ? 'stale' : latest.result;
    const work = plan(metrics, result, blocked, latest?.failedChecks);
    if (await Status.exists({ ...guard, paused: false })) {
      await assign(Task, owner, cycle, work);
      const summary = { weekly, alerts: founderAlerts(metrics, result, blocked, weekly, latest), metrics, result, cycle, checkedAt: now, suggested: work.length, failedAt: null };
      const budget = briefBudget(cycle, lock);
      summary.briefBudget = budget;
      if (runs.length) Object.assign(summary, { lastRuns: runs, runsAt: now });
      if (lock.cycle !== cycle || !lock.brief || (lock.decision === 'pending' && lock.briefSource === 'Rules' && lock.result !== result)) {
        const draft = await draftBrief(work, result, async () => {
          if (budget.used >= budget.limit) return false;
          // The review lease serializes owners. Reserve before fetch, including failed attempts.
          const claimed = await Status.updateOne({ ...guard, paused: false, aiCycle: { $ne: cycle } },
            { $set: { aiCycle: cycle, aiMonth: budget.month, aiAttempts: budget.used + 1 } });
          if (claimed.modifiedCount !== 1) return false;
          budget.used++;
          return true;
        });
        Object.assign(summary, draft, { decision: 'pending', briefId: crypto.randomUUID() });
      }
      await Status.updateOne({ ...guard, paused: false }, { $set: summary });
    }
  } catch (err) {
    await Status.updateOne(guard, { $set: { failedAt: now } });
    throw err;
  } finally {
    await Status.updateOne(guard, { $unset: { lease: 1 } });
  }
}

function start(server) {
  async function tick() {
    try {
      const owners = await User.find({ role:'admin', isBanned: { $ne:true }, isDemo: { $ne:true } }).select('email').lean();
      for (const owner of owners) {
        if (!isAdminEmail(owner.email)) continue;
        try {
          const now = new Date();
          await review(owner._id, mongoose.model('FounderTask'), false, now);
          await deliverReport(Status, owner, cycleAt(now));
        } catch { console.warn('Team HQ owner review or report failed.'); }
      }
    } catch { console.warn('Team HQ review failed. Will retry on next check.'); }
  }
  const timer = setInterval(tick, 15 * 60000);
  timer.unref();
  server.once('close', () => clearInterval(timer));
  void tick();
}
module.exports = { retentionAt, metricsAt, weekAdvice, Status, start, review, plan, assign, cycleAt };
