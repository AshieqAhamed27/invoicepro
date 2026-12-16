const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const { retentionAt, metricsAt } = require('../utils/teamAutomation');
const User = require('../models/User');
const Invoice = require('../models/Invoice');
const Event = require('../models/ProductAnalyticsEvent');
const { Receipt } = require('../utils/teamReceipts');

const port = process.env.HQ_TEST_MONGO_PORT;
test('first-week milestones and rolling totals use distinct accounts and correct cutoffs', {
  skip: port === undefined && 'Requires a disposable local MongoDB port'
}, async t => {
  assert.match(port, /^[1-9][0-9]{0,4}$/);
  const name = 'hq_fixture_' + randomUUID().replaceAll('-', '');
  await mongoose.connect('mongodb://127.0.0.1:' + port + '/' + name, {
    directConnection: true, autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 15000
  });
  t.after(async () => {
    try {
      assert.equal(mongoose.connection.name, name);
      await mongoose.connection.dropDatabase();
    } finally { await mongoose.disconnect(); }
  });
  const now = new Date('2026-12-16T12:00:00Z');
  const day = 86400000;
  assert.equal((await metricsAt(now)).cohort, 0);
  const users = [7*day, 30*day, 12*day, 7*day-1, 30*day+1, 10*day, 10*day, 10*day]
    .map(age => ({ _id: new mongoose.Types.ObjectId(), createdAt: new Date(+now-age) }));
  users[5].role = 'admin';
  users[6].isDemo = true;
  users[7].isBanned = true;
  await User.collection.insertMany(users);
  const at = (i, ms) => ({user:users[i]._id, createdAt:new Date(+users[i].createdAt+ms)});
  const invoice = (i, ms) => ({...at(i,ms), documentType:'invoice'});
  await Invoice.collection.insertMany([
    invoice(0,7*day-1), invoice(0,day-1), invoice(1,day), invoice(1,7*day),
    {...at(2,1),documentType:'quote'}, invoice(3,1), invoice(4,1), invoice(5,1)
  ]);
  const checkout = (i, ms) => ({...at(i,ms), eventName:'checkout_opened'});
  await Event.collection.insertMany([
    checkout(0,0), checkout(0,1), checkout(1,day), checkout(2,7*day), checkout(6,4*day),
    {...at(0,2),eventName:'payment_attempted'}, {...at(0,3),eventName:'payment_attempted'}
  ]);
  const receipt = (i, ms, minor, currency='INR') => ({
    _id:randomUUID(), user:users[i]._id, captured:at(i,ms).createdAt, minor, currency
  });
  await Receipt.collection.insertMany([
    receipt(0,7*day,100), receipt(1,0,200), receipt(1,day,300),
    receipt(2,day,400,'USD'), receipt(4,0,500), receipt(7,day,600)
  ]);
  assert.deepEqual(await retentionAt(now), { eligible:1, returned:1 });
  const result = await metricsAt(now);
  const expected = {
    accounts:5, joined:2, first:4, repeat:2, cohort:3, dayInvoice:1, weekInvoice:2,
    weekRepeat:1, weekCheckout:2, weekPaid:2, weekCheckoutUnpaid:1,
    checkouts:2, attempts:1, payers:3, converted:3, INR:600, USD:400
  };
  for (const [key,value] of Object.entries(expected)) assert.equal(result[key],value,key);
  const { weeklyReport } = require('../utils/teamWeekly');
  const weekly = await weeklyReport(now);
  const { start,end,...latest } = weekly.latest;
  assert.equal(start.toISOString(),'2026-12-06T18:30:00.000Z');
  assert.equal(end.toISOString(),'2026-12-13T18:30:00.000Z');
  assert.deepEqual(latest,{ joined:2,invoiced:2,checkout:2,payers:0,INR:0,USD:0 });
  assert.equal(weekly.previous.USD,400);
  assert.equal(weekly.previous.payers,1);
  assert.equal(await weeklyReport(now,weekly),weekly);
  const extra = [14*day,14*day,14*day-1,15*day].map(age => ({
    _id:new mongoose.Types.ObjectId(), createdAt:new Date(+now-age)
  }));
  await User.collection.insertMany(extra);
  users.push(...extra);
  await Invoice.collection.insertMany([
    invoice(8,0), invoice(8,1), invoice(8,14*day), invoice(9,0), invoice(9,14*day-1),
    invoice(10,0), invoice(10,7*day), invoice(11,7*day)
  ]);
  assert.deepEqual(await retentionAt(now), { eligible:3, returned:2 });
});

test('team review uses isolated owner records, respects pause and reserves failed AI attempts once', {
  skip: port === undefined && 'Requires a disposable local MongoDB port'
}, async t => {
  assert.match(port, /^[1-9][0-9]{0,4}$/);
  const name = 'hq_fixture_' + randomUUID().replaceAll('-', '');
  await mongoose.connect('mongodb://127.0.0.1:' + port + '/' + name, {
    directConnection:true, autoIndex:false, autoCreate:false, serverSelectionTimeoutMS:15000
  });
  t.after(async()=>{
    try {
      assert.equal(mongoose.connection.name,name);
      await mongoose.connection.dropDatabase();
    } finally { await mongoose.disconnect(); }
  });
  const { review, Status } = require('../utils/teamAutomation');
  require('../routes/teamHQ');
  const Task = mongoose.model('FounderTask');
  const owner = new mongoose.Types.ObjectId();
  const other = new mongoose.Types.ObjectId();
  await Status.create([{_id:owner},{_id:other,paused:true}]);
  const config = {HQ_AI_ENABLED:'true',HQ_OPENAI_KEY:'mock',HQ_AI_MODEL:'mock',HQ_AI_MONTHLY_LIMIT:'1'};
  for (const [key,value] of Object.entries(config)) {
    const old = process.env[key];
    t.after(()=>{ if(old===undefined) delete process.env[key]; else process.env[key]=old; });
    process.env[key]=value;
  }
  const calls = [];
  t.mock.method(global,'fetch', async (url,options)=>{
    if (url.startsWith('https://api.github.com/')) return {ok:true,json:async()=>({workflow_runs:[]})};
    calls.push(JSON.parse(options.body));
    return {ok:false};
  });
  const first = new Date('2026-12-16T06:00:00Z');
  await review(other,Task,true,first);
  assert.equal(calls.length,0);
  await Promise.all([review(owner,Task,true,first),review(owner,Task,true,first)]);
  await review(owner,Task,true,first);
  assert.equal(calls.length,1);
  assert.equal(calls[0].max_completion_tokens,600);
  assert.equal(await Task.countDocuments({owner:other}),0);
  assert.equal(await Task.countDocuments({owner,rule:'checks'}),1);
  assert.equal((await Status.findById(owner)).briefSource,'Rules (AI unavailable)');
  await review(owner,Task,true,new Date('2026-12-17T06:00:00Z'));
  const snapshot = await Status.findById(owner);
  assert.deepEqual(snapshot.briefBudget,{month:'2026-12',limit:1,used:1});
  assert.equal(snapshot.briefSource,'Rules');
  assert.equal(calls.length,1);
  await review(owner,Task,true,new Date('2027-01-01T06:00:00Z'));
  assert.equal(calls.length,2);
  assert.equal((await Status.findById(owner)).aiAttempts,1);
  process.env.HQ_AI_MONTHLY_LIMIT='bad';
  await review(owner,Task,true,new Date('2027-02-01T06:00:00Z'));
  assert.equal(calls.length,2);
  assert.equal((await Status.findById(owner)).briefBudget.limit,0);
});
