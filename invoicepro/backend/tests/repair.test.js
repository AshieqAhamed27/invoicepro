const test = require('node:test');
const assert = require('node:assert/strict');
const {authorize, verifyChange} = require('../../../.github/repair.cjs');
const request = {
  owner:'owner', actor:'owner', triggeringActor:'owner', ref:'refs/heads/main', attempt:'1',
  target:'backend', sha:'abc', id:'42',
  run:{id:42, head_sha:'abc', head_branch:'main', conclusion:'failure'},
  jobs:[{name:'check', steps:[{name:'Backend regression suite', conclusion:'failure'}, {name:'Backend lockfile mismatch', conclusion:'success'}]}]
};
test('repair requires owner, fresh approval and matching failed component', () => {
  authorize(request);
  for (const change of [{actor:'other'}, {triggeringActor:'other'}, {attempt:'2'}, {ref:'refs/heads/dev'},
    {id:'43'}, {sha:'old'}, {target:'frontend'}, {target:'../'}, {jobs:[]}, {jobs:[{name:'check',steps:request.jobs[0].steps.slice(0,1)}]}, {run:null},
    {run:{...request.run, conclusion:'success'}}]) {
    assert.throws(() => authorize({...request,...change}));
  }
});
test('reject unchanged or incompatible lockfiles', () => {
  const lock = version => ({lockfileVersion:3, packages:{'':{dependencies:{demo:version}}}});
  verifyChange(lock('1'),lock('2'));
  assert.throws(() => verifyChange(lock('1'),lock('1')));
  assert.throws(() => verifyChange(lock('1'),{...lock('2'),lockfileVersion:2}));
});
