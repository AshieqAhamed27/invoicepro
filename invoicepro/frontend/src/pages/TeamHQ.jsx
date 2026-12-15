import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import api from '../utils/api';

const actions = 'https://github.com/AshieqAhamed27/invoicepro/actions';
const panel = 'rounded-2xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-5 sm:p-6';
const subtle = 'text-sm text-slate-600 dark:text-zinc-300';
const field = 'min-w-0 w-full rounded-xl border border-slate-300 px-3 py-3 dark:bg-zinc-950 dark:border-zinc-600';
const accent = 'text-indigo-700 dark:text-indigo-200 font-semibold';

function Reports() {
  const [runs, setRuns] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    setRuns(null);
    api.get('/team-hq/reports').then(({ data }) => {
      if (active) setRuns(data);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);
  return <section className={panel}>
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-xl font-bold">Daily checks</h2>
      <button className={accent} onClick={() => setAttempt(n => n + 1)}>Refresh</button>
    </div>
    <p className={subtle + ' mt-2 mb-5'}>Backend tests and frontend build · Scheduled for 9 AM IST after activation</p>
    {failed ? <p role="status">Reports unavailable. Check the workflow and GitHub access.</p>
      : !runs ? <p>Checking GitHub…</p> : !runs.length ? <p>No runs yet.</p>
      : runs.map(run => <a key={run.id} href={actions + '/runs/' + run.id} target="_blank" rel="noreferrer"
        className="block border-t border-slate-200 dark:border-zinc-700 py-3 hover:underline">
        <div className="flex justify-between gap-2 flex-wrap">
          <strong>{new Date(run.date).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day:'numeric', month:'short', hour:'numeric', minute:'2-digit' })}</strong>
          <span className={run.result === 'success' ? 'text-emerald-700 dark:text-emerald-300' : 'font-semibold'}>{run.result.replaceAll('_',' ')}</span>
        </div>
        <span className={subtle}>View report · {run.sha} ↗</span>
      </a>)}
    <a className={accent + ' inline-block mt-5'} href={actions + '/workflows/daily-health.yml'} target="_blank" rel="noreferrer">Manage schedule on GitHub ↗</a>
  </section>;
}

export default function TeamHQ() {
  const [board, setBoard] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [role, setRole] = useState('chief');
  const [filter, setFilter] = useState('All');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError('');
    api.get('/team-hq').then(({ data }) => { if (active) setBoard(data); })
      .catch(() => { if (active) setError('Unable to load the board. Check founder access and connectivity.'); });
    return () => { active = false; };
  }, [attempt]);

  async function save(task, change) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { data } = task
        ? await api.patch('/team-hq/tasks/' + task._id, { role: task.role, state: task.state, ...change })
        : await api.post('/team-hq/tasks', { title: title.trim(), role });
      setBoard(old => ({ ...old, tasks: [data, ...old.tasks.filter(item => item._id !== data._id)] }));
      if (!task) { setTitle(''); setFilter('All'); }
    } catch {
      setError('Could not confirm the change. Refresh the board before retrying.');
    } finally { setBusy(false); }
  }
  const tasks = board?.tasks || [];
  const roles = Object.entries(board?.roles || {});
  const visible = tasks.filter(task => filter === 'All' || filter === task.state);
  const roleOptions = roles.map(([key,[name]]) => <option key={key} value={key}>{name}</option>);
  return <div className="premium-page min-h-screen">
    <Navbar />
    <main className="max-w-7xl mx-auto px-4 sm:px-8 py-8">
      <Link to="/admin" className={accent}>← Admin</Link>
      <h1 className="text-4xl font-black tracking-tight mt-4">Team HQ</h1>
      <p className={subtle + ' mt-2'}>Private founder workspace · Assignments are for planning. Run AI roles in your editor.</p>
      {error && <div role="alert" className={panel + ' mt-4'}>{error} <button className={accent} onClick={() => setAttempt(n => n + 1)}>Refresh board</button></div>}
      {!board && !error && <p className="mt-6">Loading workspace…</p>}
      {board && <>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 my-6">
          {board.states.map(state => <button key={state} aria-pressed={filter === state}
            onClick={() => setFilter(state === filter ? 'All' : state)}
            className={panel + ' text-left ' + (state === filter ? 'ring-2 ring-indigo-500' : '')}>
            <span className={subtle}>{state}</span>
            <strong className="block mt-1 text-3xl tabular-nums">{tasks.filter(t => t.state === state).length}</strong>
          </button>)}
        </div>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] items-start">
          <section className={panel}>
            <div className="flex justify-between items-center gap-2">
              <h2 className="font-bold text-xl">Task board</h2>
              {filter !== 'All' && <button className={accent} onClick={() => setFilter('All')}>Show all</button>}
            </div>
            <form onSubmit={e => { e.preventDefault(); if (title.trim()) save(); }} className="grid gap-3 my-5 sm:grid-cols-[1fr_auto]">
              <input className={field + ' sm:col-span-2'} aria-label="Task title" maxLength={160} required disabled={busy}
                value={title} onChange={e => setTitle(e.target.value)} placeholder="What needs doing?" />
              <select aria-label="Assign role" value={role} onChange={e => setRole(e.target.value)} disabled={busy} className={field}>{roleOptions}</select>
              <button disabled={busy || !title.trim()} className="btn btn-primary px-5 disabled:opacity-60">Add task</button>
            </form>
            {!visible.length && <p className={subtle}>{tasks.length ? 'No tasks in this view.' : 'Add your first task above. The editor task board is kept separately.'}</p>}
            {visible.map(task => <article key={task._id} className="border-t border-slate-200 dark:border-zinc-700 py-4">
              <h3 className="font-semibold break-words">{task.title}</h3>
              <div className="grid gap-2 sm:grid-cols-2 mt-3">
                <select disabled={busy} className={field} aria-label={'Owner of ' + task.title} value={task.role} onChange={e => save(task,{role:e.target.value})}>{roleOptions}</select>
                <select disabled={busy} className={field} aria-label={'State of ' + task.title} value={task.state} onChange={e => save(task,{state:e.target.value})}>
                  {board.states.map(state => <option key={state}>{state}</option>)}
                </select>
              </div>
            </article>)}
          </section>
          <div className="grid gap-5">
            <Reports />
            <section className={panel}>
              <h2 className="font-bold text-xl">Team roles</h2>
              {roles.map(([id,[name,focus]]) => <div className="mt-4" key={id}>
                <div className="flex justify-between gap-3"><strong>{name}</strong><span className={accent}>{tasks.filter(t => t.role === id && t.state !== 'Done').length} open</span></div>
                <p className={subtle}>{focus}</p>
              </div>)}
            </section>
          </div>
        </div>
      </>}
    </main>
  </div>;
}
