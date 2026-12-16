// Fixed instructions only. Never send manual task text or customer records.
const suggestions = {
  repair: 'Developer — Inspect the first failed step and reproduce it locally before changing code.',
  retest: 'QA — Rerun the failing case and check the adjacent workflow.',
  checks: 'QA — Verify the latest GitHub run and check whether the report connection is available.',
  blocked: 'Chief of Staff — Identify a dependency for each blocked task and name the next decision.',
  metrics: 'Data — Check reporting availability before drawing conclusions.',
  activation: 'Product — Observe a freelancer creating a first invoice without help. Record the first point of confusion.',
  repeat: 'Data — Compare invoicing across two full weeks and check whether monthly billing explains gaps.',
  feedback: 'Growth draft — What happened the last time you tried to invoice a client with ClientFlow?',
  acquisition: 'Growth draft — Need to send a freelance invoice? Try creating a sample and previewing it before sharing.',
  conversion: 'Chief of Staff — Compare checkout attempts with captured payments before proposing a pricing change.'
};

function briefBudget(cycle, saved) {
  const month = cycle.slice(0,7);
  const raw = process.env.HQ_AI_MONTHLY_LIMIT ?? '31';
  const limit = /^(0|[1-9]|[12][0-9]|3[01])$/.test(raw) ? Number(raw) : 0;
  const enabled = Boolean(limit && process.env.HQ_AI_ENABLED === 'true' &&
    process.env.HQ_OPENAI_KEY?.trim() && process.env.HQ_AI_MODEL?.trim());
  const used = saved.aiMonth === month ? saved.aiAttempts || 0 :
    (saved.aiCycle?.startsWith(month + '-') ? 1 : 0);
  return { month, limit:enabled ? limit : 0, used };
}

async function draftBrief(work, result, claim) {
  const prompts = work.map(item => suggestions[item.rule]).filter(Boolean);
  const fallback = { brief: prompts.join('\n\n') || 'No rules triggered. Review the daily checks before release.', briefSource:'Rules' };
  if (!prompts.length || process.env.HQ_AI_ENABLED !== 'true' || !process.env.HQ_OPENAI_KEY ||
      !process.env.HQ_AI_MODEL || !(await claim())) return fallback;
  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { Authorization: 'Bearer ' + process.env.HQ_OPENAI_KEY, 'Content-Type':'application/json' },
      body: JSON.stringify({ model: process.env.HQ_AI_MODEL, max_completion_tokens: 600, messages: [
        {role:'system',content:'Draft a short founder report in English. For each listed role give one concrete action and a success check. Include unsent copy for Growth. Never claim actions have occurred. No invented data.'},
        {role:'user',content:prompts.join('\n')}
      ] })
    });
    if (!response.ok) throw new Error();
    const text = (await response.json()).choices?.[0]?.message?.content?.trim();
    if (!text) throw new Error();
    return { brief:text.slice(0,4000), briefSource:'AI draft' };
  } catch { return { ...fallback, briefSource:'Rules (AI unavailable)' }; }
}
module.exports = { draftBrief, briefBudget };