const mongoose = require('mongoose');
const Receipt = mongoose.model('TeamReceipt', new mongoose.Schema({
  _id: String,
  user: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  captured: Date, currency: String, minor: Number
}));

// Only called after a verified provider response or signed billing webhook.
async function record(user, payment) {
  if (process.env.PAYMENT_SIMULATION === 'true' || !process.env.RAZORPAY_KEY_ID?.startsWith('rzp_live_') ||
      !user || !payment?.id || payment.status !== 'captured' ||
      !['INR','USD'].includes(payment.currency) || !Number.isSafeInteger(payment.amount) || payment.amount <= 0) return;
  const captured = new Date(Number(payment.created_at) * 1000);
  if (!Number.isFinite(captured.getTime())) return;
  try {
    await Receipt.updateOne({ _id: payment.id }, { $setOnInsert: {
      user, captured, currency: payment.currency, minor: payment.amount
    } }, { upsert: true, maxTimeMS: 1500 });
  } catch {
    console.warn('Team HQ receipt not recorded. Reconcile provider history.');
  }
}
module.exports = { Receipt, record };