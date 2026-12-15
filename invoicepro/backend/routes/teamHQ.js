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
  title: { type: String, trim: true, maxlength: 160, required: true },
  role: { type: String, enum: Object.keys(roles), required: true },
  state: { type: String, enum: states, default: 'Ready' }
}, { timestamps: true }));

const router = express.Router();
router.use(protect, (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  if (req.user.role !== 'admin' || !isAdminEmail(req.user.email)) {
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
  res.json({ roles, states, tasks });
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

router.get('/reports', handle(async (req, res) => {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'ClientFlow-HQ' };
  if (process.env.HQ_GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.HQ_GITHUB_TOKEN;
  const response = await fetch('https://api.github.com/repos/AshieqAhamed27/invoicepro/actions/workflows/daily-health.yml/runs?branch=main&per_page=7',
    { headers, redirect: 'error', signal: AbortSignal.timeout(6000) });
  if (!response.ok) return res.status(503).json({ message: 'Check workflow publication and GitHub access.' });
  const data = await response.json();
  res.json(data.workflow_runs.map(run => ({
    id: run.id, date: run.created_at, result: run.conclusion || run.status, sha: run.head_sha.slice(0, 7)
  })));
}));

module.exports = router;
