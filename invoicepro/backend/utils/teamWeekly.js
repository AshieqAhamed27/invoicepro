const User = require('../models/User');
const Invoice = require('../models/Invoice');
const Event = require('../models/ProductAnalyticsEvent');
const { Receipt } = require('./teamReceipts');

const day = 86400000;
function monday(now) {
  const local = new Date(+now + 330 * 60000);
  local.setUTCHours(0,0,0,0);
  return new Date(+local - ((local.getUTCDay()+6)%7)*day - 330*60000);
}

async function totals(end) {
  const start = new Date(+end - 7*day);
  const range = { $gte:start, $lt:end };
  const lookup = (model,as,match,tail) => ({ $lookup: {
    from:model.collection.name, localField:'_id', foreignField:'user', as,
    pipeline:[{ $match:match }, ...tail]
  } });
  const one = [{ $limit:1 }, { $project:{ _id:1 } }];
  const count = field => ({ $sum:{ $cond:[{ $gt:[{ $size:field },0] },1,0] } });
  const gross = code => ({ $sum:{ $cond:[{ $eq:['$currency',code] },'$minor',0] } });
  const [row] = await User.aggregate([
    { $match:{ role:{ $ne:'admin' },isDemo:{ $ne:true },isBanned:{ $ne:true },createdAt:{ $lt:end } } },
    { $project:{ createdAt:1 } },
    lookup(Invoice,'docs',{ documentType:'invoice', createdAt:range },one),
    lookup(Event,'visits',{ eventName:'checkout_opened', createdAt:range },one),
    lookup(Receipt,'payments',{ captured:range },[{ $group:{ _id:null,INR:gross('INR'),USD:gross('USD') } }]),
    { $group:{ _id:null,joined:{ $sum:{ $cond:[{ $gte:['$createdAt',start] },1,0] } },
      invoiced:count('$docs'), checkout:count('$visits'), payers:count('$payments'),
      INR:{ $sum:{ $sum:'$payments.INR' } }, USD:{ $sum:{ $sum:'$payments.USD' } } } },
    { $project:{ _id:0 } }
  ]).option({ maxTimeMS:6000 });
  return { start,end,joined:0,invoiced:0,checkout:0,payers:0,INR:0,USD:0,...row };
}

async function weeklyReport(now, saved) {
  const end = monday(now);
  if (saved?.previous && +new Date(saved.latest?.end) === +end) return saved;
  const latest = await totals(end);
  const previous = await totals(latest.start);
  return { latest,previous };
}

function founderAlerts(metrics,result,blocked,weekly,run) {
  const alerts = [];
  if (['failure','startup_failure','timed_out'].includes(result)) alerts.push('Daily checks failed. Open the latest report before releasing changes.');
  else if (result !== 'success') alerts.push('A recent passing check is unconfirmed. Refresh Daily checks.');
  if (run?.backend?.matches === false) alerts.push('The check covered a different backend version. Verify the deployment.');
  if (blocked) alerts.push('A team task is blocked. Review the task board.');
  if (!metrics) alerts.push('Business totals are unavailable. Check data access.');
  else {
    if (!metrics.retention) alerts.push('Second-week invoicing data is unavailable.');
    if (metrics.weekCheckoutUnpaid) alerts.push('Some checkout visitors have no recorded first-week payment. Reconcile provider records before contacting anyone.');
  }
  if (!weekly) alerts.push('The weekly report could not be calculated. Retry the review.');
  else if (weekly.previous.payers > 0 && weekly.latest.payers === 0)
    alerts.push('No plan payments were recorded last week after activity the week before. Check payment tracking.');
  return alerts;
}

module.exports = { monday, weeklyReport, founderAlerts };
