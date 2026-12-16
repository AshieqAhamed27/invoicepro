const mongoose = require('mongoose');
const choices = ['invoice', 'sharing', 'tracking', 'price', 'checkout', 'other', 'none'];
const schema = new mongoose.Schema({
  _id: { type: mongoose.Schema.Types.ObjectId, required: true },
  choice: { type: String, enum: choices, required: true },
  answeredAt: { type: Date, required: true, expires: 30 * 86400 }
});
schema.statics.choices = choices;
module.exports = mongoose.model('FeedbackPulse', schema);
