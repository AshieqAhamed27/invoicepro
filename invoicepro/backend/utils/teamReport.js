const auth = require('../middleware/auth');
const sendEmail = require('./sendEmail');

const link = 'https://www.clientflowai.in/admin/team';
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

function formatReport(report) {
  const m = report.metrics;
  const stats = m?.calculationVersion === 1 ? [
    'Last 7 days',
    m.joined + ' signups | ' + m.checkouts + ' checkout visitors | ' + m.attempts + ' accounts started payment',
    'Saved invoices across all accounts',
    m.first + ' accounts with an invoice | ' + m.repeat + ' with two or more',
    'Recorded plan payments over 30 days',
    m.payers + ' paying accounts | ' + ['INR','USD'].map(code =>
      code + ' ' + (m[code]/100).toFixed(2)).join(' | '),
    'Gross captures include renewals. Check Razorpay for refunds and missing records.',
    '', 'Suggested next step', m.weekAdvice
  ] : ['Business figures unavailable. Check the latest review in Team HQ.'];
  const lines = [
    'ClientFlow AI | Daily founder report', report.cycle + ' | India time',
    '', 'Daily checks: ' + report.result,
    ...(report.alerts || []).map(alert => '- ' + alert),
    '', ...stats, '', 'Team recommendations', report.brief || 'Open Team HQ to review tasks.',
    '', 'Open your private dashboard', link,
    '', 'Pause automatic assignments in Team HQ to pause these emails.'
  ];
  const text = lines.join('\n');
  return { text, html: '<div style="max-width:620px;margin:auto;font:16px/1.55 Arial,sans-serif;color:#172554">' +
    lines.map((line,i) => {
      if (line === link) return '<a href="' + link + '">Open Team HQ</a><br>';
      if (!line) return '<br>';
      const body = escape(line).replaceAll('\n','<br>');
      return (i === 0 || ['Last 7 days','Saved invoices across all accounts','Recorded plan payments over 30 days','Suggested next step'].includes(line) ||
        line === 'Team recommendations' ? '<strong>' + body + '</strong>' : body) + '<br>';
    }).join('') + '</div>' };
}

async function deliverReport(Status, owner, cycle, send = sendEmail) {
  if (process.env.RENDER !== 'true' || process.env.IS_PULL_REQUEST === 'true' ||
      process.env.HQ_DAILY_EMAIL === 'false' || !auth.isPrimaryFounder(owner.email)) return;
  // Claim before delivery so restarts and simultaneous timers cannot resend a report.
  const report = await Status.findOneAndUpdate({
    _id:owner._id, paused:false, cycle, failedAt:null, checkedAt:{ $ne:null },
    $or:[{ emailCycle:null },{ emailCycle:{ $lt:cycle } }]
  },{ $set:{ emailCycle:cycle, emailState:'sending', emailUpdatedAt:new Date() } },{new:true});
  if (!report) return;
  let emailState = 'accepted';
  try {
    await send(owner.email.trim().toLowerCase(), 'ClientFlow AI daily report - ' + cycle, formatReport(report));
  } catch {
    emailState = 'unconfirmed';
    console.warn('Team HQ email delivery unconfirmed. Check provider logs before retrying.');
  }
  await Status.updateOne({_id:owner._id,emailCycle:cycle},{ $set:{ emailState,emailUpdatedAt:new Date() } });
}
module.exports = { deliverReport, formatReport };
