const test = require('node:test');
const assert = require('node:assert/strict');
process.env.ADMIN_EMAILS = 'founder@example.test';
const router = require('../routes/teamHQ');
const Task = require('mongoose').model('FounderTask');
const user = { role: 'admin', email: 'founder@example.test', _id: '507f1f77bcf86cd799439011' };

async function run(method, path, body = {}, id = user._id) {
  const route = router.stack.find(layer => layer.route?.path === path && layer.route.methods[method]);
  const res = { code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; } };
  await route.route.stack[0].handle({ user, params: { id }, body }, res);
  return res;
}

test('HQ requires authentication and approved administrator identity', async () => {
  const [auth, gate] = router.stack;
  const res = { set() {}, status(n) { this.code = n; return this; }, json() {} };
  await auth.handle({ headers: {} }, res, () => assert.fail('anonymous access'));
  assert.equal(res.code, 401);
  for (const current of [{ ...user, isDemo:true }, { ...user, isBanned:true }, { ...user, role: 'user' }, { ...user, email: 'other@example.test' }]) {
    gate.handle({ user: current }, res, () => assert.fail('unapproved access'));
    assert.equal(res.code, 403);
  }
  let passed = false;
  gate.handle({ user }, res, () => { passed = true; });
  assert.ok(passed);
});

test('task writes use authenticated owner, allowed roles and states only', async t => {
  t.mock.method(Task, 'create', async obj => new Task(obj));
  assert.equal((await run('post','/tasks',{ title:'bad', role:'unknown' })).code, 400);
  const saved = await run('post','/tasks',{ title:'Review trial', owner:'other', role:'data' });
  assert.equal(saved.code, 201);
  assert.equal(String(saved.data.owner), user._id);
  assert.equal(saved.data.state, 'Ready');
  const path = '/tasks/:id';
  assert.equal((await run('patch',path,{ state:'invalid', role:'data' })).code, 400);
  const update = t.mock.method(Task, 'findOneAndUpdate', async (query, changes) => {
    assert.equal(query.owner, user._id);
    return changes.$set;
  });
  const done = await run('patch',path,{ role:'qa', state:'Done', owner:'other' });
  assert.deepEqual(done.data, { role:'qa', state:'Done' });
  update.mock.mockImplementation(async () => null);
  assert.equal((await run('patch',path,{role:'qa',state:'Done'})).code,404);
});

test('report view exposes only run metadata and handles missing integration', async t => {
  const stub = t.mock.method(global, 'fetch', async () => ({ ok:false }));
  assert.equal((await run('get','/reports')).code,503);
  stub.mock.mockImplementation(async () => ({ok:true,json:async()=>({workflow_runs:[
    {id:1,head_sha:'1234567890',created_at:'2026-12-15',conclusion:'success',actor:'private'}
  ]})}));
  assert.deepEqual((await run('get','/reports')).data, [{id:1,sha:'1234567',date:'2026-12-15',result:'success'}]);
});

test('failed checks expose only known repair instructions and survive a jobs outage', async t => {
  let outage = false;
  t.mock.method(global, 'fetch', async url => {
    if (url.endsWith('/runs/42/jobs')) {
      if (outage) throw new Error('offline');
      return {ok:true,json:async()=>({jobs:[{steps:[
        {name:'Backend regression suite',conclusion:'failure'},
        {name:'Frontend production build',conclusion:'success'},
        {name:'untrusted',conclusion:'failure'}
      ]}]})};
    }
    return {ok:true,json:async()=>({workflow_runs:[{id:42,head_sha:'abcdef01',conclusion:'failure'}]})};
  });
  const [report] = (await run('get','/reports')).data;
  assert.deepEqual(report.failedChecks.map(item=>item.name), ['Backend regression suite']);
  assert.match(report.failedChecks[0].instruction,/node --test/);
  const tasks = require('../utils/teamAutomation').plan(null, report.result, 0, report.failedChecks);
  assert.match(tasks.find(task => task.role === 'developer').title, /Backend regression suite/);
  assert.ok(tasks.some(task => task.role === 'qa' && task.rule === 'retest'));
  outage = true;
  const [fallback] = (await run('get','/reports')).data;
  assert.equal(fallback.result,'failure');
  assert.deepEqual(fallback.failedChecks,[]);
});

test('only a matching failed check and confirmed mismatch offer a repair', async t => {
  const steps = [{name:'Frontend production build',conclusion:'failure'},
    {name:'Backend lockfile mismatch',conclusion:'success'}];
  t.mock.method(global,'fetch',async url => ({ok:true,json:async()=>url.endsWith('/jobs')
    ? {jobs:[{name:'check',steps}]}
    : {workflow_runs:[{id:42,head_sha:'abcdef01',conclusion:'failure'}]}}));
  const report = async () => (await run('get','/reports')).data[0];
  assert.equal((await report()).repairTargets,undefined);
  steps.push({name:'Frontend lockfile mismatch',conclusion:'success'});
  assert.deepEqual((await report()).repairTargets,['frontend']);
  steps[2].conclusion='skipped';
  assert.equal((await report()).repairTargets,undefined);
});

test('repair history limits metadata to manual main runs and handles outage and retry', async t => {
  const record = {id:42, created_at:'2026-12-16',head_sha:'a'.repeat(40),head_branch:'main',
    event:'workflow_dispatch',display_title:'Repair backend lockfile',conclusion:'success',actor:'private'};
  const stub = t.mock.method(global,'fetch', async () => ({ok:false}));
  assert.equal((await run('get','/repairs')).code,503);
  stub.mock.mockImplementation(async url => {
    assert.match(url,/workflows\/repair\.yml\/runs/);
    return {ok:true,json:async()=>({workflow_runs:[record,{...record,head_branch:'dev'},
      {...record,event:'push'}, {...record,id:'bad'}, {...record,id:43,display_title:'private',
        conclusion:null,status:'in_progress'}]})};
  });
  const base = {date:'2026-12-16',sha:'aaaaaaa'};
  assert.deepEqual((await run('get','/repairs')).data, [
    {...base,id:42,component:'backend',result:'success'},
    {...base,id:43,component:null,result:'in_progress'}
  ]);
  stub.mock.mockImplementation(async()=>({ok:true,json:async()=>({workflow_runs:[]})}));
  assert.deepEqual((await run('get','/repairs')).data,[]);
});

test('live reports compare full backend revisions and never show arbitrary environment values', async t => {
  const previous = process.env.RENDER_GIT_COMMIT;
  t.after(() => {
    if (previous === undefined) delete process.env.RENDER_GIT_COMMIT;
    else process.env.RENDER_GIT_COMMIT = previous;
  });
  const sha = 'a'.repeat(40);
  t.mock.method(global, 'fetch', async () => ({ok:true,json:async()=>({workflow_runs:[
    {id:42,head_sha:sha,conclusion:'success'}
  ]})}));
  const backend = async () => (await run('get','/reports')).data[0].backend;
  process.env.RENDER_GIT_COMMIT = sha.toUpperCase();
  assert.deepEqual(await backend(), {commit:sha.slice(0,12),matches:true});
  process.env.RENDER_GIT_COMMIT = sha.slice(0,39)+'b';
  assert.equal((await backend()).matches,false);
  process.env.RENDER_GIT_COMMIT = 'unavailable';
  assert.equal(await backend(),undefined);
  assert.equal(require('../utils/release')().commit,null);
});

test('serial retry updates developer guidance without clearing the original failure', async t => {
  const retry = {name:'Backend serial retry',conclusion:'success'};
  const steps = [{name:'Backend regression suite',conclusion:'failure'},retry];
  t.mock.method(global,'fetch',async url => ({ok:true,json:async()=>url.endsWith('/jobs')
    ? {jobs:[{name:'check',steps}]}
    : {workflow_runs:[{id:42,head_sha:'abcdef01',conclusion:'failure'}]}}));
  for (const [status,expected] of [['success','passed on retry'],['failure','also failed'],['timed_out','timed out'],['skipped','regression suite']]) {
    retry.conclusion = status;
    const [report] = (await run('get','/reports')).data;
    assert.equal(report.result,'failure');
    const tasks = require('../utils/teamAutomation').plan(null,report.result,0,report.failedChecks);
    assert.ok(tasks.find(item=>item.rule==='repair').title.includes(expected));
    assert.ok(tasks.some(item=>item.rule==='retest'));
  }
});

test('investigation lists known files once and omits raw errors and arbitrary filenames', async () => {
  const investigate = require('../../../.github/investigate.cjs');
  const fail = file => ({type:'test:fail',data:{file,message:'sensitive'}});
  let report = '';
  for await (const line of investigate([fail('tests/teamMetrics.test.js'),fail('tests/teamMetrics.test.js'),fail('private.test.js')])) report += line;
  assert.equal(report.match(/Reproduce in/g).length,1);
  assert.match(report,/HQ_TEST_MONGO_PORT/);
  assert.doesNotMatch(report,/private|sensitive/);
});
