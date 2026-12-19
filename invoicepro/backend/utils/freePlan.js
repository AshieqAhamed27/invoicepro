const mongoose = require('mongoose');
const { randomUUID } = require('node:crypto');
const Client = require('../models/Client');
const Invoice = require('../models/Invoice');
const { hasPaidPlan } = require('../middleware/auth');

const Usage = mongoose.model('FreePlanUsage', new mongoose.Schema({
  _id: mongoose.Schema.Types.ObjectId,
  token: String, until: Date, month: String, issued: Number
}));

const monthKey = now => new Date(+now + 330 * 60000).toISOString().slice(0,7);
const identity = (email,phone) => String(email || '').trim().toLowerCase() ||
  String(phone || '').replace(/\D/g,'');
function stop(message, planStatus = 403) {
  throw Object.assign(new Error(message), { planStatus });
}

// Serialize direct saves and conversions for the same account across server instances.
async function saveLimited(user, contact, save, now = new Date()) {
  if (hasPaidPlan(user) || user.isDemo || (!contact.invoice && !user.freeForever)) return save();
  const token = randomUUID();
  const guard = { _id:user._id, token };
  let usage;
  try {
    usage = await Usage.findOneAndUpdate({
      _id:user._id, $or:[{ until:null },{ until:{ $lte:new Date() } }]
    }, { $set:{ token, until:new Date(Date.now()+120000) } }, { upsert:true, new:true });
  } catch (error) {
    if (error.code === 11000) stop('A save is in progress. Please try again in a moment.',409);
    throw error;
  }
  const month = monthKey(now);
  const issued = usage.month === month ? usage.issued || 0 : 0;
  let reserved = false;
  let saved = false;
  try {
    if (contact.invoice && issued >= 5) {
      stop('All 5 free invoices used this month. Your allowance resets on the 1st (India time). Upgrade to Pro for unlimited invoices.');
    }
    // Preserve unlimited directory access for accounts created before Free Forever.
    if (user.freeForever) {
      const [clients, invoices] = await Promise.all([
        Client.find({user:user._id}).select('email').lean(),
        Invoice.find({user:user._id,documentType:'invoice'}).select('clientEmail clientPhone').lean()
      ]);
      const known = new Set([...clients.map(c=>identity(c.email)), ...invoices.map(i=>identity(i.clientEmail,i.clientPhone))].filter(Boolean));
      if (known.size >= 3 && !known.has(identity(contact.email,contact.phone))) {
        stop('Free Forever includes 3 clients. Choose an existing client or upgrade to Pro for unlimited clients.');
      }
    }
    if (contact.invoice) {
      const claim = await Usage.updateOne(guard,{ $set:{ month, issued:issued+1 } });
      if (!claim.matchedCount) stop('Please retry this save.',409);
      reserved = true;
    }
    const result = await save();
    saved = true;
    return result;
  } finally {
    const update = { $unset:{ token:1, until:1 } };
    if (reserved && !saved) update.$set = { issued };
    await Usage.updateOne(guard,update).catch(()=>console.warn('Free plan save lock will expire automatically.'));
  }
}

module.exports = { saveLimited, monthKey };
