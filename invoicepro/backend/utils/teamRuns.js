const checks = new Map([
  ['Backend regression suite', 'In a disposable checkout under invoicepro/backend, run npm ci then node --test tests/*.test.js. Check whether installation or a test failed.'],
  ['Frontend production build', 'In a disposable checkout under invoicepro/frontend, run npm ci then npm run build with CI=true. Check installation and build errors separately.'],
  ['Founder report', 'Inspect the summary step in daily-health.yml and check the test and build results separately.'],
  ['Run actions/checkout@v4', 'Check repository availability and workflow read permissions before changing application code.'],
  ['Run actions/setup-node@v4', 'Check the runner and requested Node version before changing application code.'],
  ['Set up job', 'Check runner availability and the workflow configuration.']
]);
const failed = result => ['failure', 'timed_out', 'startup_failure'].includes(result);

module.exports = async function teamRuns() {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'ClientFlow-HQ' };
  if (process.env.HQ_GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.HQ_GITHUB_TOKEN;
  const response = await fetch('https://api.github.com/repos/AshieqAhamed27/invoicepro/actions/workflows/daily-health.yml/runs?branch=main&per_page=7',
    { headers, redirect: 'error', signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error('GitHub unavailable');
  const data = await response.json();
  const runs = data.workflow_runs.map(run => ({
    id: run.id, date: run.created_at, result: run.conclusion || run.status, sha: run.head_sha.slice(0, 7)
  }));
  const latest = runs[0];
  if (!failed(latest?.result) || !Number.isSafeInteger(latest.id)) return runs;
  latest.failedChecks = [];
  try {
    const jobs = await fetch('https://api.github.com/repos/AshieqAhamed27/invoicepro/actions/runs/' + latest.id + '/jobs',
      { headers, redirect: 'error', signal: AbortSignal.timeout(4000) });
    if (!jobs.ok) return runs;
    const details = (await jobs.json()).jobs;
    const steps = details.flatMap(job => job.steps || []);
    const job = details.find(item => item.name === 'check');
    if (latest.result === 'failure' && job?.steps) {
      const targets = [];
      for (const [label, name] of [['Backend', 'Backend regression suite'], ['Frontend', 'Frontend production build']]) {
        if (job.steps.some(step => step.name === name && step.conclusion === 'failure') &&
            job.steps.some(step => step.name === label + ' lockfile mismatch' && step.conclusion === 'success')) {
          targets.push(label.toLowerCase());
        }
      }
      if (targets.length) latest.repairTargets = targets;
    }
    latest.failedChecks = [...checks].filter(([name]) =>
      steps.some(step => step.name === name && failed(step.conclusion))
    ).map(([name, instruction]) => ({ name, instruction }));
  } catch {
    // Keep the run status even when GitHub cannot provide step details.
  }
  return runs;
};
