const test = require('node:test');
const assert = require('node:assert/strict');
const Invoice = require('../models/Invoice');
const Schedule = require('../models/RecurringInvoice');
const router = require('../routes/invoices');
const handler = router.stack.find(layer => layer.route?.path === '/:id/retry-schedule').route.stack.at(-1).handle;

test('retry only schedules an owned invoice once, including concurrent retries', async t => {
  const user = { _id: '507f191e810c19729de860ea', plan: 'pro', planExpiresAt: new Date(Date.now() + 86400000) };
  const invoice = { _id: '507f191e810c19729de860eb', user: user._id, documentType: 'invoice',
    clientName: 'Studio', clientEmail: 'studio@example.test', amount: 1000, netPayable: 0,
    date: new Date(), items: [{ name: 'Design', price: 1000 }] };
  let saved;
  t.mock.method(Invoice, 'findOne', async query => query.user === user._id && query._id === invoice._id && query.documentType === 'invoice' ? invoice : null);
  t.mock.method(Invoice, 'create', () => assert.fail('must never create another invoice'));
  t.mock.method(Schedule, 'findOne', async filter => saved?.createdFromInvoiceId === filter.createdFromInvoiceId ? saved : null);
  t.mock.method(Schedule, 'create', async data => {
    assert.equal(data._id, invoice._id);
    assert.equal(new Schedule(data).validateSync(), undefined);
    if (saved) throw Object.assign(new Error('duplicate'), { code: 11000 });
    saved = data;
    return data;
  });
  async function run(owner = user._id, frequency = 'monthly') {
    const res = { code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; } };
    await handler({ user: { ...user, _id: owner }, params: { id: invoice._id }, body: { frequency } }, res);
    return res;
  }
  assert.equal((await run('other')).code, 404);
  assert.equal((await run(user._id, 'bad')).code, 400);
  const [first, second] = await Promise.all([run(), run()]);
  assert.equal(first.code, 200);
  assert.equal(second.code, 200);
  assert.equal(first.data.recurringInvoice, second.data.recurringInvoice);
  assert.equal((await run()).data.recurringInvoice, saved);
  assert.equal(saved.template.netPayable, 0);
});
