const steps = new Map([
  ['backend', 'Backend regression suite'],
  ['frontend', 'Frontend production build']
]);

function authorize({owner, actor, triggeringActor, ref, attempt, target, sha, id, run, jobs}) {
  if (!owner || actor !== owner || triggeringActor !== owner || ref !== 'refs/heads/main' ||
      attempt !== '1' || !steps.has(target) || !/^[1-9][0-9]*$/.test(id) ||
      !run || String(run.id) !== id || run.head_sha !== sha || run.head_branch !== 'main' ||
      run.conclusion !== 'failure' || !jobs.some(job => job.name === 'check' &&
        job.steps?.some(step => step.name === steps.get(target) && step.conclusion === 'failure') &&
        job.steps.some(step => step.name === (target === 'backend' ? 'Backend' : 'Frontend') +
          ' lockfile mismatch' && step.conclusion === 'success'))) {
    throw new Error('Use a fresh owner-approved run on main for the latest failed daily check and matching component.');
  }
}

function verifyChange(before, after) {
  const root = lock => lock.packages?.[''];
  if (!root(before) || !root(after) || before.lockfileVersion !== after.lockfileVersion ||
      JSON.stringify(root(before)) === JSON.stringify(root(after))) {
    throw new Error('No supported root dependency mismatch found. Investigate manually.');
  }
}

module.exports = { authorize, verifyChange };
