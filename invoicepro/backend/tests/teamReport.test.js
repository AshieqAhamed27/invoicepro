const test = require('node:test');
const assert = require('node:assert/strict');
const auth = require('../middleware/auth');
const { deliverReport, formatReport } = require('../utils/teamReport');

test('report limits content to summary, escapes HTML and hides stale figures',()=>{
  const row = {cycle:'2026-12-19',brief:'<tag> & sample',result:'success',private:'secret',
    metrics:{calculationVersion:1,joined:3,checkouts:1,attempts:0,first:2,repeat:1,payers:1,INR:19900,USD:0,weekAdvice:'Review'}};
  const {html,text}=formatReport(row);
  assert.match(html,/&lt;tag&gt; &amp; sample/);
  assert.match(text,/INR 199.00/);
  assert.doesNotMatch(text,/secret|undefined/);
  row.metrics.calculationVersion=0;
  assert.doesNotMatch(formatReport(row).text,/199.00/);
});

test('only production founder receives one attempt per review and errors stay separate',async t=>{
  const owner = {_id:'one',email:'owner@example.test'};
  const cycle = '2026-12-19';
  const sent = [];
  const states = [];
  let claimed;
  const Status = {
    async findOneAndUpdate(q,u){
      assert.equal(q.paused,false);
      assert.equal(q.failedAt,null);
      assert.equal(q._id,'one');
      if (claimed && claimed >= q.$or[1].emailCycle.$lt) return null;
      claimed=u.$set.emailCycle;
      return {cycle:claimed,result:'success'};
    },
    async updateOne(q,u){states.push(u.$set.emailState);}
  };
  const send = async to=>sent.push(to);
  t.mock.method(auth,'isPrimaryFounder',email=>email===owner.email);
  process.env.RENDER='true';
  process.env.IS_PULL_REQUEST='false';
  process.env.HQ_DAILY_EMAIL='false';
  await deliverReport(Status,owner,cycle,send);
  process.env.HQ_DAILY_EMAIL='true';
  await deliverReport(Status,{email:'other@example.test'},cycle,send);
  process.env.IS_PULL_REQUEST='true';
  await deliverReport(Status,owner,cycle,send);
  process.env.IS_PULL_REQUEST='false';
  assert.equal(claimed,undefined);
  await Promise.all([deliverReport(Status,owner,cycle,send),deliverReport(Status,owner,cycle,send)]);
  await deliverReport(Status,owner,'2026-12-20',async()=>{throw Error('offline');});
  await deliverReport(Status,owner,'2026-12-20',send);
  assert.deepEqual(sent,[owner.email]);
  assert.deepEqual(states,['accepted','unconfirmed']);
});
