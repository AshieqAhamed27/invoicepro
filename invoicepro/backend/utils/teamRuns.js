module.exports = async function teamRuns() {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'ClientFlow-HQ' };
  if (process.env.HQ_GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.HQ_GITHUB_TOKEN;
  const response = await fetch('https://api.github.com/repos/AshieqAhamed27/invoicepro/actions/workflows/daily-health.yml/runs?branch=main&per_page=7',
    { headers, redirect: 'error', signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error('GitHub unavailable');
  const data = await response.json();
  return data.workflow_runs.map(run => ({
    id: run.id, date: run.created_at, result: run.conclusion || run.status, sha: run.head_sha.slice(0, 7)
  }));
};
