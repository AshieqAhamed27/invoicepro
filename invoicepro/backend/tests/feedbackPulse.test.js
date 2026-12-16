const test = require('node:test');
const assert = require('node:assert/strict');
const feedback = require('../routes/feedback');
const team = require('../routes/teamHQ');
const Pulse = require('../models/FeedbackPulse');

async function request(router,path,body,user={_id:'owner',role:'user'}) {
  const route = router.stack.find(item => item.route?.path === path).route;
  const res = {code:200,status(code){this.code=code;return this;},json(data){this.data=data;}};
  await route.stack.at(-1).handle({body,user},res);
  return res;
}

test('one answer per signed-in account, rejects invalid choices and excludes staff and demos', async t => {
  const rows = new Map();
  const stub = t.mock.method(Pulse,'updateOne',async (filter,update,options)=>{
    assert.equal(options.upsert,true);
    assert.equal(options.runValidators,true);
    assert.ok(update.$set.answeredAt instanceof Date);
    rows.set(filter._id,update.$set.choice);
  });
  const route = feedback.stack.find(item=>item.route?.path==='/pulse').route;
  assert.equal(route.stack[0].handle,require('../middleware/auth').protect);
  for(const choice of ['invoice','invoice','checkout']) {
    assert.equal((await request(feedback,'/pulse',{choice,user:'someone else'})).code,200);
  }
  assert.deepEqual([...rows],[['owner','checkout']]);
  for(const user of [{role:'admin'},{isDemo:true},{isBanned:true}])
    assert.equal((await request(feedback,'/pulse',{choice:'price'},user)).code,403);
  assert.equal((await request(feedback,'/pulse',{choice:'unknown'})).code,400);
  stub.mock.mockImplementation(async()=>{throw Error('offline');});
  assert.equal((await request(feedback,'/pulse',{choice:'none'})).code,503);
});

test('summary limits dates and returns only recognized counts, highest first',async t=>{
  t.mock.method(Pulse,'aggregate',pipeline=>{
    const range=pipeline[0].$match.answeredAt;
    assert.equal(range.$lte-range.$gte,30*86400000);
    assert.deepEqual(pipeline[1].$group,{_id:'$choice',count:{$sum:1}});
    return {option:async()=>[{_id:'price',count:4,email:'private'},{_id:'unknown',count:9}]};
  });
  const {data}=await request(team,'/feedback-summary');
  assert.deepEqual(data[0],{choice:'price',count:4});
  assert.equal(data.reduce((n,row)=>n+row.count,0),4);
});

test('an absent or invalid rating never creates a five-star review',async()=>{
  for(const rating of [undefined,0,6,1.5])
    assert.equal((await request(feedback,'/',{message:'example',rating})).code,400);
});
