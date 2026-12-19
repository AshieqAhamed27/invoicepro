const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const mongoose = require('mongoose');
const {saveLimited,monthKey} = require('../utils/freePlan');
const User = require('../models/User');
const Client = require('../models/Client');
const Invoice = require('../models/Invoice');
const {hasPaidPlan,ensureFreeAccessWindow} = require('../middleware/auth');

test('India month boundary and existing plan access', async () => {
  assert.equal(monthKey(new Date('2026-12-31T18:29:59Z')),'2026-12');
  assert.equal(monthKey(new Date('2026-12-31T18:30:00Z')),'2027-01');
  const free = {plan:'free',freeForever:true};
  await ensureFreeAccessWindow(free);
  assert.equal(free.freeAccessStartedAt,undefined);
  assert.equal(hasPaidPlan(free),false);
  const active = {plan:'free',freeAccessStartedAt:new Date(),freeAccessExpiresAt:new Date(Date.now()+86400000)};
  for (const u of [active,{role:'admin'},...['monthly','yearly','pro','founder90','trial','early_access'].map(plan=>({plan}))]) {
    assert.ok(hasPaidPlan(u));
    assert.equal(await saveLimited(u,{invoice:true},async()=>42),42);
  }
});

const port=process.env.HQ_TEST_MONGO_PORT;
test('Free Forever limits, isolation, rollback, renewal and legacy records', {skip:!port}, async t=>{
  assert.match(port,/^[1-9][0-9]{0,4}$/);
  const db='plans_fixture_'+randomUUID().replaceAll('-','');
  await mongoose.connect('mongodb://127.0.0.1:'+port+'/'+db,{directConnection:true,autoIndex:false});
  t.after(async()=>{try{assert.equal(mongoose.connection.name,db);await mongoose.connection.dropDatabase();}finally{await mongoose.disconnect();}});
  const owner=await User.create({name:'Example',email:'one@example.test',password:'test-only-secret'});
  assert.equal(owner.freeForever,true);
  assert.equal(owner.freeAccessExpiresAt - owner.freeAccessStartedAt, 30 * 86400000);
  assert.equal(hasPaidPlan(owner), true);
  await saveLimited(owner, {invoice:true}, async()=>true);
  owner.freeAccessStartedAt = new Date(Date.now() - 30 * 86400000);
  owner.freeAccessExpiresAt = new Date();
  await owner.save();
  const expired = await User.findById(owner._id);
  await ensureFreeAccessWindow(expired);
  assert.equal(hasPaidPlan(expired), false);
  assert.equal(hasPaidPlan({...expired.toObject(), plan:'yearly', planExpiresAt:new Date(Date.now()+86400000)}), true);
  const oldId=new mongoose.Types.ObjectId();
  await User.collection.insertOne({_id:oldId,plan:'free',name:'Existing',email:'old@example.test'});
  const legacy=await User.findById(oldId);
  assert.equal(legacy.freeForever,undefined);
  assert.equal(await saveLimited(legacy,{email:'test@example.test'},async()=>7),7);
  const email=i=>'c'+i+'@example.test';
  const add=i=>saveLimited(owner,{email:email(i)},()=>Client.create({user:owner._id,email:email(i),name:'Example'}));
  await add(1);await add(2);
  const now=new Date('2026-12-31T18:29:00Z');
  const issue=(i,date=now)=>saveLimited(owner,{email:email(i),invoice:true},()=>Invoice.collection.insertOne({user:owner._id,clientEmail:email(i),documentType:'invoice'}),date);
  await issue(3);
  await assert.rejects(add(4),{planStatus:403});
  await assert.rejects(issue(4),{planStatus:403});
  await assert.rejects(saveLimited(owner,{email:email(1),invoice:true},async()=>{throw Error('save failed');},now),/save failed/);
  await issue(1);await issue(2);await issue(3);
  const results=await Promise.allSettled([issue(1),issue(1)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  await Invoice.deleteOne({user:owner._id});
  await assert.rejects(issue(1),{planStatus:403});
  await issue(1,new Date('2026-12-31T18:30:00Z'));
  assert.equal(await saveLimited(legacy,{invoice:true},async()=>7,now),7);
});
