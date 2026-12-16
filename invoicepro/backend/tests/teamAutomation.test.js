const test = require('node:test');
const assert = require('node:assert/strict');
const { Status, cycleAt, plan, assign, review } = require('../utils/teamAutomation');
const metrics = {accounts:12, joined:2, first:6, repeat:3, expired:4, checkouts:1};

test('daily boundary uses 09:30 India time', () => {
  assert.equal(cycleAt(new Date('2026-12-15T03:59:59Z')), '2026-12-14');
  assert.equal(cycleAt(new Date('2026-12-15T04:00:00Z')), '2026-12-15');
});

test('signals select relevant roles and avoid guesses during an outage', () => {
  const work = plan(metrics, 'failure', false);
  assert.equal(new Set(work.map(item => item.role)).size, 6);
  assert.deepEqual(plan(null,'unavailable',false).map(t => t.rule), ['checks','metrics']);
  assert.deepEqual(plan({...metrics,accounts:3,first:3,checkouts:0,expired:0}, 'success', false), []);
});

test('manual records survive, retries and repeated reviews do not duplicate tasks', async () => {
  const rows = new Map([['manual', { state:'Ready', owner:'one' }]]);
  const Task = {
    exists: async q => [...rows.values()].some(t => t.owner === q.owner && t.rule === q.rule && t.state !== 'Done'),
    updateOne: async (q, update) => { if (!rows.has(q._id)) rows.set(q._id,update.$setOnInsert); }
  };
  const work = plan(null,'success',false);
  const run = day => assign(Task,'one',day,work);
  await Promise.all([run('day1'),run('day1')]);
  await run('day2');
  assert.equal(rows.size,2);
  [...rows.values()][1].state = 'Done';
  await run('day1');
  assert.equal(rows.size,2);
  await run('day2');
  await assign(Task,'two','day2',work);
  assert.equal(rows.size,4);
  assert.deepEqual(rows.get('manual'), { state:'Ready', owner:'one' });
});

test('paused review does not query business data or write tasks even when requested manually', async t => {
  t.mock.method(Status,'updateOne',async () => {});
  t.mock.method(Status,'findOneAndUpdate',async q => {
    assert.deepEqual(q.paused, { $ne:true });
    return null;
  });
  await review('one', {}, true);
});

test('review combines account counts and GitHub results, saves a summary and releases the lease', async t => {
  const User = require('../models/User');
  const now = new Date('2026-12-15T04:15:00Z');
  const updates = [];
  const tasks = [];
  t.mock.method(Status, 'updateOne', async (query, update) => updates.push(update));
  t.mock.method(Status, 'findOneAndUpdate', async query => {
    assert.equal(query.cycle.$ne, '2026-12-15');
    return { paused:false };
  });
  t.mock.method(Status, 'exists', async () => true);
  t.mock.method(User, 'aggregate', () => ({ option: async () => [{...metrics,eligible:5,returned:2}] }));
  t.mock.method(global, 'fetch', async () => ({ ok:true, json: async () => ({workflow_runs:[
    { id:1, head_sha:'1234567890', conclusion:'failure', created_at:now.toISOString() }
  ]}) }));
  await review('one', {
    exists:async () => false,
    updateOne:async (query, update) => tasks.push(update.$setOnInsert)
  }, false, now);
  assert.equal(tasks.length,6);
  assert.ok(tasks.every(item => item.state === 'Ready' && item.owner === 'one'));
  assert.equal(updates[1].$set.result, 'failure');
  assert.equal(updates[1].$set.lastRuns[0].id,1);
  assert.equal(updates[1].$set.runsAt,now);
  assert.equal(updates[1].$set.metrics.first,6);
  assert.equal(updates[1].$set.metrics.calculationVersion,1);
  assert.deepEqual(updates.at(-1), { $unset: { lease: 1 } });
});

test('first-week advice prioritizes checking evidence and handles empty groups', () => {
  const {weekAdvice} = require('../utils/teamAutomation');
  const group = {cohort:4,weekInvoice:3,weekRepeat:1,weekPaid:0,weekCheckoutUnpaid:1};
  assert.match(weekAdvice({...group,cohort:0}), /Wait/);
  assert.match(weekAdvice(group), /payment records/);
  group.weekCheckoutUnpaid = 0;
  assert.match(weekAdvice(group), /first invoice/);
  group.weekInvoice = 4;
  assert.match(weekAdvice(group), /seven-day gap/);
  group.weekRepeat = 4;
  assert.match(weekAdvice(group), /paid plan/);
  group.weekPaid = 1;
  assert.match(weekAdvice(group), /next signup group/);
});

test('retention and conversion tasks distinguish incomplete data and confirmed activity', () => {
  const rules = extra => plan({...metrics,checkouts:0,...extra},'success',false);
  for (const retention of [null,{eligible:0,returned:0},{eligible:3,returned:3}]) {
    assert.ok(!rules({retention}).some(item=>item.rule==='repeat'));
  }
  const work = rules({retention:{eligible:3,returned:1},weekCheckoutUnpaid:1});
  assert.equal(work.filter(item=>item.rule==='repeat').length,1);
  assert.match(work.find(item=>item.rule==='conversion').title,/test mode/);
});

test('weekly reports roll over at Monday midnight IST',()=>{
  const { monday } = require('../utils/teamWeekly');
  assert.equal(monday(new Date('2026-12-13T18:29:59.999Z')).toISOString(),'2026-12-06T18:30:00.000Z');
  assert.equal(monday(new Date('2026-12-13T18:30:00Z')).toISOString(),'2026-12-13T18:30:00.000Z');
});

test('founder alerts distinguish missing data, blocked work and a recorded drop',()=>{
  const { founderAlerts } = require('../utils/teamWeekly');
  const weekly = {previous:{payers:1},latest:{payers:0}};
  const normal = {retention:{eligible:0,returned:0}};
  const outage = founderAlerts(null,'unavailable',false,null);
  assert.equal(outage.length,3);
  assert.ok(!outage.some(s=>s.includes('No plan payments')));
  const alerts = founderAlerts({...normal,weekCheckoutUnpaid:1},'failure',true,weekly,{backend:{matches:false}});
  assert.equal(alerts.length,5);
  assert.ok(alerts.some(s=>s.includes('No plan payments')));
  weekly.latest.payers=1;
  assert.deepEqual(founderAlerts(normal,'success',false,weekly),[]);
});
