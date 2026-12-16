const express = require('express');
const mongoose = require('mongoose');
const { protect, isAdminEmail } = require('../middleware/auth');

const roles = {
  chief: ['Chief of Staff', 'Priorities and founder reports'],
  data: ['Data Analyst', 'Activation and retention'],
  developer: ['Developer', 'Fixes and regression coverage'],
  qa: ['QA Engineer', 'Workflow and release checks'],
  product: ['Product Manager', 'Freelancer usability studies'],
  growth: ['Growth Manager', 'Outreach drafts and experiments']
};
const states = ['Ready', 'In progress', 'Blocked', 'Done'];
const Task = mongoose.model('FounderTask', new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  rule: String,
  cycle: String,
  title: { type: String, trim: true, maxlength: 160, required: true },
  role: { type: String, enum: Object.keys(roles), required: true },
  state: { type: String, enum: states, default: 'Ready' }
}, { timestamps: true }));

const runs = require('../utils/teamRuns');
const { review, Status } = require('../utils/teamAutomation');
const router = express.Router();
router.use(protect, (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  if (req.user.isDemo || req.user.isBanned || req.user.role !== 'admin' || !isAdminEmail(req.user.email)) {
    return res.status(403).json({ message: 'Founder access required.' });
  }
  next();
});

const handle = fn => async (req, res) => {
  try { await fn(req, res); }
  catch { res.status(500).json({ message: 'Team workspace unavailable. Please retry.' }); }
};

router.get('/', handle(async (req, res) => {
  const tasks = await Task.find({ owner: req.user._id }).sort({ updatedAt: -1 }).lean();
  const automation = await Status.findById(req.user._id).lean();
  res.json({ roles, states, tasks, automation });
}));

router.post('/tasks', handle(async (req, res) => {
  const { title, role } = req.body || {};
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 160 ||
      typeof role !== 'string' || !Object.hasOwn(roles, role)) {
    return res.status(400).json({ message: 'Enter a task and choose a team role.' });
  }
  const task = await Task.create({ title, role, owner: req.user._id });
  res.status(201).json(task);
}));

router.patch('/tasks/:id', handle(async (req, res) => {
  const { state, role } = req.body || {};
  if (!mongoose.isObjectIdOrHexString(req.params.id) || !states.includes(state) ||
      typeof role !== 'string' || !Object.hasOwn(roles, role)) {
    return res.status(400).json({ message: 'Invalid task, state or role.' });
  }
  const task = await Task.findOneAndUpdate({ _id: req.params.id, owner: req.user._id },
    { $set: { state, role } }, { new: true, runValidators: true });
  if (!task) return res.status(404).json({ message: 'Task unavailable.' });
  res.json(task);
}));

router.get('/feedback-summary', handle(async (req, res) => {
  const Pulse = require('../models/FeedbackPulse');
  const now = new Date();
  const rows = await Pulse.aggregate([
    { $match: { answeredAt: { $gte: new Date(+now - 30 * 86400000), $lte: now } } },
    { $group: { _id: '$choice', count: { $sum: 1 } } }
  ]).option({ maxTimeMS: 5000 });
  const counts = Pulse.choices.map(choice => ({ choice, count: rows.find(row => row._id === choice)?.count || 0 }));
  res.json(counts.sort((a,b) => b.count - a.count));
}));

router.get('/reports', handle(async (req, res) => {
  try { res.json(await runs()); }
  catch { res.status(503).json({ message: 'Check workflow publication and GitHub access.' }); }
}));

router.get('/repairs', handle(async (req, res) => {
  try { res.json(await runs.repairs()); }
  catch { res.status(503).json({ message: 'Repair history unavailable.' }); }
}));

router.post('/brief', handle(async (req, res) => {
  const { decision, briefId } = req.body || {};
  if (!['approved','rejected'].includes(decision) || typeof briefId !== 'string' || !briefId) {
    return res.status(400).json({ message: 'Invalid review.' });
  }
  const summary = await Status.findOneAndUpdate({ _id:req.user._id, briefId, decision:'pending' },
    { $set:{ decision } }, { new:true });
  if (!summary) return res.status(409).json({ message: 'Refresh the review.' });
  res.json(summary);
}));

router.post('/automation', handle(async (req, res) => {
  const owner = req.user._id;
  const action = req.body?.action;
  if (!['pause','resume','review'].includes(action)) return res.status(400).json({ message: 'Unknown action.' });
  if (action !== 'review') {
    await Status.updateOne({ _id: owner }, { $set: { paused: action === 'pause' } }, { upsert: true });
  }
  if (action !== 'pause') await review(owner, Task, true);
  res.json({ automation: await Status.findById(owner).lean(),
    tasks: await Task.find({ owner }).sort({ updatedAt: -1 }).lean() });
}));

module.exports = router;
