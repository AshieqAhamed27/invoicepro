const releaseInfo = require('./release');
const checks = new Map([
  ['Backend regression suite', 'In a disposable checkout under invoicepro/backend, run npm ci then node --test tests/*.test.js. Check whether installation or a test failed.'],
  ['Frontend production build', 'In a disposable checkout under invoicepro/frontend, run npm ci then npm run build with CI=true. Check installation and build errors separately.'],
  ['Founder report', 'Inspect the summary step in daily-health.yml and check the test and build results separately.'],
  ['Run actions/checkout@v4', 'Check repository availability and workflow read permissions before changing application code.'],
  ['Run actions/setup-node@v4', 'Check the runner and requested Node version before changing application code.'],
  ['Set up job', 'Check runner availability and the workflow configuration.']
]);
const failed = result => ['failure', 'timed_out', 'startup_failure'].includes(result);

function githubHeaders() {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'ClientFlow-HQ' };
  if (process.env.HQ_GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.HQ_GITHUB_TOKEN;
  return headers;
}

module.exports = async function teamRuns() {
  const headers = githubHeaders();
  const response = await fetch('https://api.github.com/repos/AshieqAhamed27/invoicepro/actions/workflows/daily-health.yml/runs?branch=main&per_page=7',
    { headers, redirect: 'error', signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error('GitHub unavailable');
  const data = await response.json();
  const runs = data.workflow_runs.map(run => ({
    id: run.id, date: run.created_at, result: run.conclusion || run.status, sha: run.head_sha.slice(0, 7)
  }));
  const latest = runs[0];
  if (latest) {
    const release = releaseInfo(data.workflow_runs[0].head_sha);
    if (release.commit) latest.backend = release;
  }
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
    const suite = latest.failedChecks.find(check => check.name === 'Backend regression suite');
    const retry = job?.steps?.find(step => step.name === 'Backend serial retry');
    if (suite && job?.steps?.some(step => step.name === suite.name && step.conclusion === 'failure')) {
      if (retry?.conclusion === 'success') {
        suite.finding = 'Backend passed on retry';
        suite.instruction = 'Compare parallel and one-at-a-time runs for shared data, timing or resource limits. Confirm with another normal run before changing code.';
      } else if (retry?.conclusion === 'failure') {
        suite.finding = 'Backend retry also failed';
        suite.instruction = 'Open the GitHub report for affected tests and proposed fixes. Compare both failures before editing. They may have different causes.';
      } else if (retry?.conclusion === 'timed_out') {
        suite.finding = 'Backend retry timed out';
        suite.instruction = 'Check slow tests and database startup before attempting a code fix.';
      }
    }
  } catch {
    // Keep the run status even when GitHub cannot provide step details.
  }
  return runs;
};

module.exports.repairs = async function repairs() {
  const response = await fetch('https://api.github.com/repos/AshieqAhamed27/invoicepro/actions/workflows/repair.yml/runs?branch=main&event=workflow_dispatch&per_page=5',
    { headers: githubHeaders(), redirect: 'error', signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error('GitHub unavailable');
  const { workflow_runs } = await response.json();
  return workflow_runs.filter(run => Number.isSafeInteger(run.id) && run.id > 0 &&
    run.head_branch === 'main' && run.event === 'workflow_dispatch' &&
    /^[a-f0-9]{40}$/.test(run.head_sha) && Number.isFinite(Date.parse(run.created_at))
  ).map(run => ({
    id: run.id, date: run.created_at, sha: run.head_sha.slice(0, 7),
    component: /^Repair (frontend|backend) lockfile$/.exec(run.display_title)?.[1] || null,
    result: run.conclusion || run.status
  }));
};
