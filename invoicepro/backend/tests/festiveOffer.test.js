const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { festiveOffer } = require('../utils/festiveOffer');
const env = {
    PAYMENT_SIMULATION: 'false',
    RAZORPAY_FESTIVE_MONTHLY_OFFER_ID: 'offer_month',
    RAZORPAY_FESTIVE_YEARLY_OFFER_ID: 'offer_year'
};
const monthly = { id: 'monthly', market: 'india', currency: 'INR', checkoutType: 'subscription',
    subscriptionReady: true, amount: 299, amountSource: 'razorpay' };
const start = Date.parse('2026-12-23T18:30:00Z');
const end = Date.parse('2027-01-05T18:30:00Z');
const free = { plan: 'free' };

test('India boundaries, one-off savings and unchanged renewal plan', () => {
    assert.equal(festiveOffer(monthly, free, start-1, env), null);
    assert.equal(festiveOffer(monthly, free, end, env), null);
    for (const user of [undefined, free, {plan:'trial'}, {plan:'early_access'}, {...free,subscriptionStatus:'expired'}]) {
        assert.equal(festiveOffer(monthly, user, start, env).quote.firstAmount, 149);
        const yearly = festiveOffer({...monthly,id:'yearly',amount:1999}, user, end-1, env);
        assert.equal(yearly.quote.firstAmount, 1499);
        assert.deepEqual(yearly.provider, {offer_id:'offer_year', expire_by:end/1000});
    }
    assert.equal(monthly.amount, 299);
});

test('preserves standard pricing for paid, international, unavailable and unconfigured cases', () => {
    for (const user of [{plan:'pro'}, {plan:'monthly'}, {plan:'yearly'}, {plan:'founder90'},
        {...free,lastPaymentAt:new Date()}, {...free,subscriptionStatus:'active'}, {...free,isDemo:true}])
        assert.equal(festiveOffer(monthly,user,start,env),null);
    for (const change of [{market:'global'}, {currency:'USD'}, {amount:300}, {amountSource:'configured'},
        {checkoutType:'one_time'}, {warning:'unavailable'}, {subscriptionReady:false}])
        assert.equal(festiveOffer({...monthly,...change},free,start,env),null);
    assert.equal(festiveOffer(monthly,free,start,{}),null);
});

test('checkout binds confirmed Razorpay offer to existing plan and rejects stale prices', async t => {
    Object.assign(process.env, env, {RAZORPAY_KEY_ID:'rzp_test_local', RAZORPAY_KEY_SECRET:'test-only',
        RAZORPAY_MONTHLY_PLAN_ID:'plan_month', JWT_SECRET:'local-only-for-testing-fixtures'});
    const router = require('../routes/payment');
    const sub = require('../models/BillingSubscription');
    let sent, saved, confirm = true;
    t.mock.method(Date,'now',()=>start);
    t.mock.method(sub,'findOneAndUpdate',async (_,data)=>{saved=data;});
    t.mock.method(require('node:https'),'request',(opts,cb)=>{
        const req = new EventEmitter();
        req.write = data => { sent=JSON.parse(data); };
        req.end = () => {
            const res = new EventEmitter();
            res.statusCode = 200;
            cb(res);
            res.emit('data',JSON.stringify(opts.path === '/v1/subscriptions'
                ? {id:'sub_test',plan_id:sent.plan_id,offer_id:confirm ? sent.offer_id : null}
                : {item:{amount:29900,currency:'INR'},period:'monthly'}));
            res.emit('end');
        };
        return req;
    });
    async function call(path,body) {
        const res={ code:200,set(){},status(code){this.code=code;return this;},json(data){this.data=data;} };
        await router.stack.find(l=>l.route?.path===path).route.stack.at(-1).handle(
            {user:{...free,_id:'fixture'},query:{market:'india'},body},res);
        return res;
    }
    const path='/razorpay/subscription';
    const quote=(await call('/plans')).data.plans.find(p=>p.id==='monthly');
    const body={plan:'monthly', market:'india',offerCode:quote.offer.code,firstAmount:quote.offer.firstAmount};
    assert.equal((await call(path,{...body,firstAmount:1})).code,409);
    assert.equal((await call(path,{plan:'monthly'})).code,409);
    assert.equal(sent,undefined);
    assert.equal((await call(path,body)).code,200);
    assert.equal(sent.offer_id,'offer_month');
    assert.equal(sent.plan_id,'plan_month');
    assert.equal(saved.firstCycleAmount,149);
    assert.equal(saved.amount,299);
    const regular = {plan:'monthly',market:'india',paymentChoice:'standard',regularAmount:299};
    assert.equal((await call(path,{...regular,regularAmount:149})).code,409);
    assert.equal((await call(path,{...regular,...body})).code,409);
    const card = await call(path,regular);
    assert.equal(card.code,200);
    assert.equal(card.data.plan.offer,undefined);
    assert.equal(sent.offer_id,undefined);
    assert.equal(sent.expire_by,undefined);
    assert.equal(saved.firstCycleAmount,undefined);
    assert.equal(saved.amount,299);
    confirm=false;
    assert.equal((await call(path,body)).code,502);
    Date.now.mock.mockImplementation(()=>end);
    assert.equal((await call(path,body)).code,409);
    assert.equal((await call(path,{plan:'monthly'})).code,200);
    assert.equal(sent.offer_id,undefined);
    assert.equal(sent.expire_by,undefined);
});
