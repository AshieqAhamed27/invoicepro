const test = require('node:test');
const assert = require('node:assert/strict');
const { draftBrief } = require('../utils/teamBrief');
const { record, Receipt } = require('../utils/teamReceipts');
const Event = require('../models/ProductAnalyticsEvent');
const analytics = require('../routes/productAnalytics');
const hq = require('../routes/teamHQ');
const { Status } = require('../utils/teamAutomation');

test('receipt is keyed by provider ID and ignores simulation or uncaptured charges', async t => {
  process.env.RAZORPAY_KEY_ID = 'rzp_live_fixture';
  process.env.PAYMENT_SIMULATION = 'true';
  const writes = [];
  t.mock.method(Receipt,'updateOne',async (...args)=>writes.push(args));
  const charge = { id:'fixture', status:'captured', amount:29900,currency:'INR',created_at:1700000000 };
  await record('local',charge);
  process.env.PAYMENT_SIMULATION = 'false';
  await record('local',{...charge,status:'authorized'});
  assert.equal(writes.length,0);
  await record('local',charge);
  await record('local',charge);
  assert.deepEqual(writes[0][0],writes[1][0]);
  assert.equal(writes[0][1].$setOnInsert.minor,29900);
  assert.equal(writes[0][2].upsert,true);
});

test('checkout choice stays separate from account access and a retried event is accepted once', async t => {
  const rows = new Map();
  t.mock.method(Event,'create',async row => {
    if (rows.has(row.dedupeKey)) throw {code:11000,keyPattern:{dedupeKey:1}};
    rows.set(row.dedupeKey,row);
  });
  const handle = analytics.stack.find(x=>x.route?.path==='/event').route.stack.at(-1).handle;
  const body = {eventName:'checkout_opened',visitorId:'local',eventId:require('crypto').randomUUID(),plan:'monthly',market:'india'};
  const res = {status(n){this.code=n;return this;},json(v){assert.ok(v.ok);}};
  await handle({headers:{},body},res);
  await handle({headers:{},body},res);
  assert.equal(rows.size,1);
  const [row]=rows.values();
  assert.equal(row.plan,'');
  assert.equal(row.selectedPlan,'monthly');
  assert.equal(row.market,'india');
});

test('AI is opt-in, claimed once, excludes task text and falls back on failure', async t => {
  const items = [{rule:'feedback',title:'PRIVATE TASK'}];
  process.env.HQ_AI_ENABLED = 'false';
  let calls = 0;
  t.mock.method(global,'fetch',async (_,options)=>{
    calls++;
    assert.ok(!options.body.includes('PRIVATE TASK'));
    return {ok:true,json:async()=>({choices:[{message:{content:'Sample'}}]})};
  });
  assert.equal((await draftBrief(items,'success',async()=>true)).briefSource,'Rules');
  Object.assign(process.env,{HQ_AI_ENABLED:'true',HQ_OPENAI_KEY:'mock',HQ_AI_MODEL:'mock'});
  assert.equal((await draftBrief(items,'success',async()=>true)).brief,'Sample');
  await draftBrief(items,'success',async()=>false);
  assert.equal(calls,1);
  global.fetch.mock.mockImplementation(async()=>({ok:false}));
  assert.match((await draftBrief(items,'failure',async()=>true)).briefSource,/unavailable/);
});

test('approval requires the current pending brief and its owner',async t=>{
  t.mock.method(Status,'findOneAndUpdate',async query=>{
    assert.deepEqual(query,{_id:'owner',briefId:'draft',decision:'pending'});
    return null;
  });
  const handle = hq.stack.find(x=>x.route?.path==='/brief').route.stack.at(-1).handle;
  const res = {status(n){this.code=n;return this;},json(){}};
  await handle({user:{_id:'owner'},body:{briefId:'draft',decision:'approved'}},res);
  assert.equal(res.code,409);
});