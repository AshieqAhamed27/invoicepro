const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const https = require('node:https');
const { EventEmitter } = require('node:events');

Object.assign(process.env, {
    EMAIL_USER: 'app@example.test', EMAIL_PASS: 'test-only', RESEND_API_KEY: '',
    JWT_SECRET: 'test-only-secret-not-for-use-in-production', WHATSAPP_BOT_ENABLED: 'true',
    WHATSAPP_ACCESS_TOKEN: 'test', WHATSAPP_PHONE_NUMBER_ID: 'test',
    PAYMENT_SIMULATION: 'false', RAZORPAY_KEY_ID: 'test', RAZORPAY_KEY_SECRET: 'local-test',
    FOUNDER_90_AMOUNT: '899'
});
const User = require('../models/User');
const Organization = require('../models/Organization');
const Invoice = require('../models/Invoice');
const auth = require('../routes/auth');
const payment = require('../routes/payment');
const { sendWhatsAppMessage } = require('../utils/whatsappCloud');

async function call(router, path, body, user) {
    const route = router.stack.find(layer => layer.route?.path === path && layer.route.methods.post);
    const res = { code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; } };
    await route.route.stack.at(-1).handle({ body, user }, res);
    return res;
}

test('signup, email handoff, duplicate rejection and login through real model hooks', async t => {
    let record;
    const mail = [];
    t.mock.method(require('nodemailer'), 'createTransport', () => ({
        sendMail: async message => { mail.push(message); return { messageId: 'local' }; }
    }));
    t.mock.method(Organization.collection, 'findOne', async () => null);
    t.mock.method(User.collection, 'insertOne', async data => {
        record = data;
        return { acknowledged: true, insertedId: data._id };
    });
    t.mock.method(User.collection, 'updateOne', async (_, update) => {
        Object.assign(record, update.$set);
        return { acknowledged: true, matchedCount: 1 };
    });
    t.mock.method(User.collection, 'findOne', async () => record || null);
    const body = { name: 'Test Designer', email: 'designer@example.test', password: 'sample-password', persona: 'freelancer' };
    assert.equal((await call(auth, '/signup', { ...body, password: 'short' })).code, 400);
    const result = await call(auth, '/signup', body);
    assert.equal(result.code, 201);
    assert.ok(result.data.token);
    assert.equal(result.data.user.freeForever,true);
    assert.equal(result.data.user.freeAccess.active, true);
    assert.equal(result.data.user.freeAccess.daysLeft, 30);
    assert.equal(result.data.user.plan, 'free');
    assert.notEqual(record.password, body.password);
    assert.equal(result.data.user.password, undefined);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(mail.length, 1);
    assert.equal(mail[0].to, body.email);
    assert.match(mail[0].subject, /welcome/i);
    assert.equal((await call(auth, '/signup', body)).code, 400);
    const login = await call(auth, '/login', body);
    assert.equal(login.code, 200);
    assert.ok(login.data.token);
    assert.equal(+new Date(login.data.user.freeAccessExpiresAt), +new Date(result.data.user.freeAccessExpiresAt));
    User.collection.findOne.mock.mockImplementation(async () => { throw new Error('Simulated database outage'); });
    assert.equal((await call(auth, '/login', body)).code, 500);
    assert.equal(mail.length, 1);
});

test('WhatsApp text handoff normalizes phone and handles provider rejection', async t => {
    const message = { to: '9876543210', textBody: 'Test invoice' };
    let payload;
    t.mock.method(global, 'fetch', async (_, options) => {
        payload = JSON.parse(options.body);
        return { ok: true, json: async () => ({ messages: [{ id: 'local' }] }) };
    });
    assert.equal((await sendWhatsAppMessage(message)).messageId, 'local');
    assert.equal(payload.to, '919876543210');
    assert.equal(payload.text.body, message.textBody);
    global.fetch.mock.mockImplementation(async () => ({ ok: false, status: 400, json: async () => ({ error: 'mock rejection' }) }));
    assert.equal((await sendWhatsAppMessage(message)).success, false);
});

function provider(t, order, transaction) {
    t.mock.method(https, 'request', ({ path }, callback) => {
        const req = new EventEmitter();
        req.end = () => {
            const res = new EventEmitter();
            res.statusCode = 200;
            callback(res);
            res.emit('data', JSON.stringify(path.includes('/orders/') ? order : transaction));
            res.emit('end');
        };
        return req;
    });
}
const ids = {
    razorpay_payment_id: 'pay_test', razorpay_order_id: 'order_test',
    razorpay_signature: crypto.createHmac('sha256', 'local-test').update('order_test|pay_test').digest('hex')
};

test('TDS invoice verifies net balance and rejects partial payment', async t => {
    const invoiceId = '507f191e810c19729de860eb';
    const invoice = { _id: invoiceId, amount: 1180, currency: 'INR', tds: { enabled: true, amount: 100 },
        status: 'unpaid', paymentLink: {}, paymentEvents: [], save: async () => {} };
    const transaction = { id: 'pay_test', order_id: 'order_test', status: 'captured', currency: 'INR', amount: 107999 };
    provider(t, { notes: { invoiceId }, amount: 108000, currency: 'INR' }, transaction);
    t.mock.method(Invoice, 'findById', () => ({ populate: async () => invoice }));
    t.mock.method(Invoice, 'findOneAndUpdate', () => ({ populate: async () => Object.assign(invoice, { status: 'paid' }) }));
    const verify = () => call(payment, '/public/verify', { ...ids, invoiceId });
    assert.equal((await verify()).code, 400);
    assert.equal(invoice.status, 'unpaid');
    transaction.amount = 108000;
    assert.equal((await verify()).data.status, 'paid');
    assert.equal(invoice.paymentEvents[0].amount, 1080);
    assert.equal((await verify()).data.message, 'Already paid');
});

test('Founder checkout records plan, expiry and payment once', async t => {
    const user = new User({ name: 'Test', email: 'plan@example.test' });
    const order = { notes: { userId: String(user._id), plan: 'founder90', market: 'india' }, amount: 89900, currency: 'INR' };
    const transaction = { id: 'pay_test', status: 'captured', order_id: 'order_test', amount: 89900, currency: 'INR' };
    provider(t, order, transaction);
    let applied = false;
    t.mock.method(User, 'findOne', async () => applied ? user : null);
    t.mock.method(User, 'findOneAndUpdate', async (_, update) => {
        applied = true;
        user.set(update.$set);
        return user;
    });
    const verify = () => call(payment, '/razorpay/verify', { ...ids, plan: 'founder90' }, user);
    transaction.status = 'authorized';
    assert.equal((await verify()).code, 400);
    assert.equal(applied, false);
    transaction.status = 'captured';
    const result = await verify();
    assert.equal(result.code, 200);
    assert.ok(user.planExpiresAt > Date.now() + 89 * 86400000);
    assert.equal((await verify()).code, 400);
    assert.equal(user.toObject().planType, 'founder90');
});

test('invoice emails and WhatsApp use the same amount after withholding', async t => {
    const invoice = { invoiceNumber: 'INV-001', clientName: 'Studio', amount: 1180, currency: 'INR', tds: { amount: 100 } };
    const templates = require('../utils/emailTemplates');
    const args = { invoice, publicUrl: 'https://example.test/invoice', senderName: 'Designer' };
    for (const make of [templates.invoiceCreated, templates.invoiceReminder, templates.paymentConfirmed]) {
        assert.match(make(args).text, /1,?080/);
    }
    let message;
    t.mock.method(global, 'fetch', async (_, options) => {
        message = JSON.parse(options.body);
        return { ok: true, json: async () => ({ messages: [{ id: 'local' }] }) };
    });
    await require('../utils/whatsappCloud').sendInvoiceWhatsAppAlert({ ...args, to: '9876543210' });
    assert.match(message.text.body, /1,080/);
});

test('monthly and annual subscription verification keep the purchased term', async t => {
    const Sub = require('../models/BillingSubscription');
    const user = new User({ name: 'Studio', email: 'studio@example.test' });
    user.save = async () => user;
    t.mock.method(User, 'findById', async id => String(id) === String(user._id) ? user : null);
    const subscription = { providerSubscriptionId: 'sub_local', save: async () => {} };
    t.mock.method(Sub, 'findOne', async query => query.providerSubscriptionId === 'sub_local' && query.user === user._id ? subscription : null);
    for (const plan of ['monthly','yearly']) {
        subscription.plan = plan;
        subscription.currentEnd = null;
        const body = { plan, razorpay_subscription_id: 'sub_local', razorpay_payment_id: 'pay_local',
            razorpay_signature: crypto.createHmac('sha256', 'local-test').update('pay_local|sub_local').digest('hex') };
        const verify = data => call(payment, '/razorpay/subscription/verify', data, user);
        assert.equal((await verify({ ...body, razorpay_signature: 'incorrect' })).code, 400);
        const result = await verify(body);
        assert.equal(result.code, 200);
        assert.equal(result.data.user.plan, plan);
        assert.ok(user.planExpiresAt > Date.now() + (plan === 'monthly' ? 29 : 364) * 86400000);
    }
});

test('retired Founder plan rejects new orders, subscriptions and manual requests', async () => {
    for (const path of ['/razorpay/order', '/razorpay/subscription', '/request']) {
        for (const market of ['india','global']) {
            const res = await call(payment,path,{plan:'Founder90',market},{});
            assert.equal(res.code,410);
        }
    }
});

test('public plan list shows only monthly and yearly in both markets', async t => {
    const previous = process.env.PAYMENT_SIMULATION;
    process.env.PAYMENT_SIMULATION = 'true';
    t.after(() => { process.env.PAYMENT_SIMULATION = previous; });
    const route = payment.stack.find(layer => layer.route?.path === '/plans').route;
    for (const market of ['india', 'global']) {
        let result;
        let cache;
        await route.stack.at(-1).handle({ query: { market } }, {
            set(name, value) { if (name === 'Cache-Control') cache = value; },
            json(data) { result = data; }
        });
        assert.equal(cache, 'private, no-store');
        assert.deepEqual(result.plans.map(item => item.id), ['monthly','yearly']);
    }
});
