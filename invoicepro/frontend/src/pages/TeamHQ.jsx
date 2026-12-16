import { FeedbackSummary } from '../components/QuickFeedback';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import api from '../utils/api';

const actions = 'https://github.com/AshieqAhamed27/invoicepro/actions';
const panel = 'rounded-2xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-5 sm:p-6';
const subtle = 'text-sm text-slate-600 dark:text-zinc-300';
const field = 'min-w-0 w-full rounded-xl border border-slate-300 px-3 py-3 dark:bg-zinc-950 dark:border-zinc-600';
const accent = 'text-indigo-700 dark:text-indigo-200 font-semibold';

const repairLabels = {
  queued: 'Queued', waiting: 'Waiting', pending: 'Pending', in_progress: 'Running',
  failure: 'Failed · open the log', success: 'Passed · review the patch on GitHub',
  skipped: 'Skipped', cancelled: 'Cancelled', timed_out: 'Timed out'
};

function BriefUsage({ budget }) {
  if (!budget) return null;
  return <div className={subtle + ' mt-3 break-words'}>
    <strong>AI brief requests · {budget.month}</strong>
    <p>{budget.limit === 0 ? 'AI drafting off. Local rules are available.' :
      budget.used >= budget.limit ? 'Monthly request limit reached. Local rules will continue.' :
      'At most one request per daily review cycle.'}</p>
    <p>{budget.used} reserved · Monthly limit {budget.limit} for this account. Failed attempts count. This is a request count, not a bill.</p>
  </div>;
}

function FounderUpdate({ automation }) {
  if (!automation?.checkedAt) return null;
  const { alerts = [], weekly } = automation;
  const date = value => new Date(value).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'});
  const period = row => date(row.start) + ' – ' + date(new Date(row.end).getTime()-1);
  const value = (key,n) => ['INR','USD'].includes(key)
    ? new Intl.NumberFormat('en-IN',{style:'currency',currency:key}).format(n/100) : n;
  return <section className={panel + ' mt-5'}>
    <h2 className="text-xl font-bold">Founder alerts</h2>
    <p className={subtle}>Saved review · {date(automation.checkedAt)} IST</p>
    {alerts.length ? <ul className="my-3 list-disc space-y-2 rounded-xl bg-amber-50 pl-7 pr-3 py-3 text-amber-950 dark:bg-amber-950 dark:text-amber-100">
      {alerts.map(item => <li key={item}>{item}</li>)}
    </ul> : <p>{weekly ? 'No alerts from this review.' : 'Run a new review to update alerts.'}</p>}
    <h3 className="mt-4 font-bold">Weekly business report</h3>
    {!weekly ? <p>Weekly figures unavailable. Try Review now after checking data access.</p> : <>
      <p className={subtle}>Latest · {period(weekly.latest)} IST</p>
      <p className={subtle}>Previous · {period(weekly.previous)} IST</p>
      <table className="my-3 w-full table-fixed text-sm text-right [overflow-wrap:anywhere]">
        <thead><tr><th className="text-left w-2/5">Measure</th><th>Latest</th><th>Previous</th></tr></thead>
        <tbody>{Object.entries({joined:'Signups',invoiced:'Invoicing accounts',checkout:'Checkout visitors',payers:'Paying accounts',INR:'Gross INR',USD:'Gross USD'}).map(([key,label]) =>
          <tr key={key} className="border-t border-slate-200 dark:border-zinc-700">
            <th scope="row" className="text-left font-medium py-2">{label}</th>
            <td>{value(key,weekly.latest[key])}</td><td>{value(key,weekly.previous[key])}</td>
          </tr>)}</tbody>
      </table>
      <p className={subtle}>Distinct accounts per week. Recorded plan payments include renewals before fees and refunds. Missing events can lower totals.</p>
    </>}
  </section>;
}

function ReviewFigures({ automation, children }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const { metrics, paused, failedAt, cycle } = automation;
  const action = paused ? 'Resume automatic assignments to request a fresh review.' : 'Select Review now to update the figures.';
  const warning = 'my-3 rounded-xl bg-amber-50 p-3 text-amber-950 dark:bg-amber-950 dark:text-amber-100';
  if (!metrics) return <p className={warning}>Business totals unavailable. Check the data task. {action}</p>;
  if (metrics.calculationVersion !== 1) {
    return <p className={warning}>Saved figures use a different calculation version and are hidden. {action}</p>;
  }
  // The daily cycle changes at 04:00 UTC (09:30 India time), matching cycleAt on the server.
  const due = new Date(now - 4 * 3600000).toISOString().slice(0, 10);
  return <>
    {(failedAt || paused || !cycle || cycle < due) && <p className={warning}>
      {failedAt ? 'The latest review failed.' : paused ? 'Automatic assignments are paused.' : 'A new daily review is due.'}
      {' '}These figures are from the saved review. {action}
    </p>}
    {children}
  </>;
}

function RetentionReview({ metrics }) {
  const { retention, weekCheckout, weekCheckoutUnpaid } = metrics;
  const rate = (n,total) => n + ' of ' + total + ' (' + (100*n/total).toFixed(1) + '%)';
  return <section className="my-4 rounded-xl border border-slate-200 dark:border-zinc-700 p-4">
    <h3 className="font-bold">Did freelancers invoice again?</h3>
    {!retention ? <p>Second-week data unavailable. Check again after the next review.</p> :
      retention.eligible ? <>
        <p className="mt-2">{rate(retention.returned, retention.eligible)} invoiced in both weeks.</p>
        <p className={subtle}>Among accounts created 14–30 days ago with a saved invoice in week one. Monthly billing can explain a quiet second week.</p>
        {retention.returned < retention.eligible && <p className="mt-2">Question for an interview · When did you next need to invoice a client, and what did you use?</p>}
      </> : <p>No qualifying accounts with two complete weeks yet.</p>}
    <h3 className="mt-4 font-bold">First-week checkout and payment</h3>
    {weekCheckout ? <>
      <p className="mt-2">{rate(weekCheckout-weekCheckoutUnpaid,weekCheckout)} accounts that opened checkout also had a recorded plan payment that week.</p>
      <p className={subtle}>Accounts created 7–30 days ago. These counts cannot confirm the order of events or why a payment is missing.</p>
      {weekCheckoutUnpaid > 0 && <p className="mt-2">Verify payment records first. Interview question · What happened when you looked at the plan options?</p>}
    </> : <p>No first-week checkout visits recorded for this group.</p>}
  </section>;
}

function FirstWeek({ metrics }) {
  if (metrics.weekInvoice == null) return null;
  return <section className="my-4 rounded-xl border border-slate-200 dark:border-zinc-700 p-4">
    <h3 className="font-bold">First week after signup</h3>
    {metrics.cohort ? <>
      <p className={subtle + ' mt-1'}>Accounts created 7–30 days ago. Each row counts the same group independently.</p>
      <dl className="my-3 space-y-3">
        {Object.entries({dayInvoice:'Saved an invoice within 24 hours', weekInvoice:'Saved an invoice',
          weekRepeat:'Saved at least two invoices', weekCheckout:'Opened checkout', weekPaid:'Recorded plan payment'}).map(([key,label]) =>
          <div key={key}>
            <div className="flex flex-wrap justify-between gap-x-2"><dt>{label}</dt><dd className="font-semibold">{metrics[key]} of {metrics.cohort}</dd></div>
            <div aria-hidden="true" className="mt-1 h-2 rounded-full bg-slate-200 dark:bg-zinc-700">
              <div className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400" style={{width: metrics[key]*100/metrics.cohort + '%'}} />
            </div>
          </div>)}
      </dl>
      <p>{metrics.weekCheckoutUnpaid} opened checkout without a recorded plan payment that week.</p>
      <p className={subtle + ' mt-2'}>Deleted invoices and missing tracking events can lower counts. Payment history starts when tracking began.</p>
    </> : <p>No accounts in this signup group yet.</p>}
    <p className="mt-3"><strong>Next step</strong> · {metrics.weekAdvice}</p>
  </section>;
}

function RepairHistory() {
  const [runs, setRuns] = useState(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  async function refresh() {
    setLoading(true);
    setFailed(false);
    setRuns(null);
    try {
      const { data } = await api.get('/team-hq/repairs');
      if (!Array.isArray(data)) throw new Error();
      setRuns(data);
    } catch { setFailed(true); }
    finally { setLoading(false); }
  }
  return <section className={panel}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-bold">Repair history</h2>
      <button type="button" disabled={loading} onClick={refresh} className={accent}>
        {loading ? 'Checking…' : failed ? 'Retry' : runs ? 'Refresh' : 'Check status'}
      </button>
    </div>
    <p className={subtle + ' mt-2'}>Last five requests on main. A passed repair still needs review. GitHub keeps patches for up to seven days.</p>
    <div aria-live="polite">
      {failed && <p className="mt-3">Unable to load repairs. <a className={accent} href={actions + '/workflows/repair.yml'} target="_blank" rel="noreferrer">Open GitHub ↗</a></p>}
      {runs?.length === 0 && <p className="mt-3">No repair requests yet.</p>}
      {runs?.map(run => <a key={run.id} className="mt-3 block border-t border-slate-200 pt-3 dark:border-zinc-700 hover:underline"
          href={actions + '/runs/' + run.id} target="_blank" rel="noreferrer">
        <span className={subtle}>{new Date(run.date).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST · {run.sha}</span>
        <strong className="block capitalize">{run.component || 'Dependency'} repair</strong>
        <span className={accent}>{Object.hasOwn(repairLabels, run.result) ? repairLabels[run.result] : 'Check on GitHub'} ↗</span>
      </a>)}
    </div>
  </section>;
}

function ReleaseCheck({ run }) {
  const { commit, matches } = run.backend || {};
  let message = 'Cannot verify which backend version was checked.';
  if (matches === false) message = 'The latest daily check used a different version. Run the checks on main again after confirming the deployment.';
  if (matches === true) {
    if (run.result === 'success') message = 'Daily checks passed for this backend version.';
    else if (['queued', 'in_progress', 'waiting', 'pending'].includes(run.result)) message = 'Checks for this version are pending.';
    else message = 'Checks for this version did not pass. Open the report below.';
  }
  return <div role="status" className="mb-4 rounded-xl bg-slate-50 p-3 text-sm dark:bg-zinc-800">
    <strong>Backend version <code>{commit || 'unavailable'}</code></strong>
    <p className="mt-1">{message}</p>
  </div>;
}

function Reports({ automation }) {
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
  const history = failed ? automation?.lastRuns || [] : runs || [];
  return <section className={panel}>
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-xl font-bold">Daily checks</h2>
      <button className={accent} onClick={() => setAttempt(n => n + 1)}>Refresh</button>
    </div>
    <p className={subtle + ' mt-2 mb-5'}>Backend tests and frontend build · Scheduled for 9 AM IST after activation</p>
    {failed && <p role="status">{history.length
      ? 'Live reports unavailable. Saved on ' + new Date(automation.runsAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}) + ' IST.'
      : 'Reports unavailable. Check the workflow and GitHub access.'}</p>}
    {!failed && !runs && <p>Checking GitHub…</p>}
    {!failed && runs && !runs.length && <p>No runs yet.</p>}
    {!failed && runs?.[0] && <ReleaseCheck run={runs[0]} />}
    {history.map(run => <div key={run.id}><a href={actions + '/runs/' + run.id} target="_blank" rel="noreferrer"
        className="block border-t border-slate-200 dark:border-zinc-700 py-3 hover:underline">
        <div className="flex justify-between gap-2 flex-wrap">
          <strong>{new Date(run.date).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day:'numeric', month:'short', hour:'numeric', minute:'2-digit' })}</strong>
          <span className={run.result === 'success' ? 'text-emerald-700 dark:text-emerald-300' : 'font-semibold'}>{run.result.replaceAll('_',' ')}</span>
        </div>
        <span className={subtle}>View report · {run.sha} ↗</span>
      </a>
      {!failed && run === history[0] && run.repairTargets?.length > 0 && <div className="mb-4 rounded-xl bg-indigo-50 p-4 text-sm dark:bg-indigo-950">
        <strong>Dependency files are out of sync</strong>
        <p className="my-2 break-words">Run ID <code className="select-all">{run.id}</code> · Component {run.repairTargets.join(' or ')}</p>
        <p>On GitHub, choose Run workflow on main. Enter this ID and select one affected component. Only the owner can request a tested patch. It won’t publish changes.</p>
        <a className={accent + ' inline-block mt-3 underline'} href={actions + '/workflows/repair.yml'} target="_blank" rel="noreferrer">Review repair on GitHub ↗</a>
      </div>}
      {run.failedChecks && <div className="pb-4 text-sm space-y-2">
        {run.failedChecks.length ? <>
          <strong>Repair checklist</strong>
          {run.failedChecks.map(check => <p key={check.name}><b>{check.finding || check.name}</b> · {check.instruction}</p>)}
          <p>Reproduce on this revision using test data. Prepare a minimal fix and rerun the checks for review before release.</p>
        </> : <p>Failed step details unavailable. Open the report to investigate.</p>}
      </div>}
    </div>)}
    <a className={accent + ' inline-block mt-5'} href={actions + '/workflows/daily-health.yml'} target="_blank" rel="noreferrer">Manage schedule on GitHub ↗</a>
  </section>;
}

export default function TeamHQ() {
  const [board, setBoard] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState({});
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState('All');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError('');
    api.get('/team-hq').then(({ data }) => { if (active) setBoard(data); })
      .catch(() => { if (active) setError('Unable to load the board. Check founder access and connectivity.'); });
    return () => { active = false; };
  }, [attempt]);

  const automation = board?.automation;
  const metrics = automation?.metrics;
  async function decide(decision) {
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/team-hq/brief', { decision, briefId: automation.briefId });
      setBoard(old => ({ ...old, automation:data }));
    } catch { setError('Unable to record the decision. Refresh the board and retry.'); }
    finally { setBusy(false); }
  }
  async function automate(action) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { data } = await api.post('/team-hq/automation', { action });
      setBoard(old => ({ ...old, ...data }));
      setFilter('All');
    } catch {
      setError('Could not confirm the automation update. Refresh the board and retry.');
    } finally { setBusy(false); }
  }

  const tasks = board?.tasks || [];
  const roles = Object.entries(board?.roles || {});
  const assignments = roles.map(([role]) => ({ role, title: drafts[role]?.trim() }))
    .filter(item => item.title);

  async function assign(event) {
    event.preventDefault();
    if (busy || !assignments.length) return;
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const results = await Promise.allSettled(assignments.map(item => api.post('/team-hq/tasks', item)));
      const saved = [];
      const remaining = {};
      results.forEach((result, index) => {
        const { role, title } = assignments[index];
        if (result.status === 'fulfilled' && result.value.data?._id) saved.push(result.value.data);
        else remaining[role] = title;
      });
      setBoard(old => ({ ...old, tasks: [...saved, ...old.tasks] }));
      setDrafts(remaining);
      setFilter('All');
      setNotice(saved.length + ' of ' + assignments.length + ' saved to the board.');
      if (saved.length !== assignments.length) {
        setError('Unconfirmed tasks are still in the form. Refresh the board and check for duplicates before retrying.');
      }
    } finally { setBusy(false); }
  }

  async function save(task, change) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.patch('/team-hq/tasks/' + task._id, { role: task.role, state: task.state, ...change });
      setBoard(old => ({ ...old, tasks: [data, ...old.tasks.filter(item => item._id !== data._id)] }));
    } catch {
      setError('Could not confirm the change. Refresh the board before retrying.');
    } finally { setBusy(false); }
  }
  const visible = tasks.filter(task => filter === 'All' || filter === task.state);
  const roleOptions = roles.map(([key,[name]]) => <option key={key} value={key}>{name}</option>);
  return <div className="premium-page min-h-screen">
    <Navbar />
    <main className="max-w-7xl mx-auto px-4 sm:px-8 py-8">
      <Link to="/admin" className={accent}>← Admin</Link>
      <h1 className="text-4xl font-black tracking-tight mt-4">Team HQ</h1>
      <p className={subtle + ' mt-2'}>Daily rules assign work. Use your editor to carry out the tasks.</p>
      {error && <div role="alert" className={panel + ' mt-4'}>{error} <button className={accent} onClick={() => setAttempt(n => n + 1)}>Refresh board</button></div>}
      {!board && !error && <p className="mt-6">Loading workspace…</p>}
      {board && <>
        <FounderUpdate automation={automation} />
        <section className={panel + ' mt-6'}>
          <div className="flex flex-wrap justify-between items-center gap-4">
            <div>
              <h2 className="font-bold text-xl">Automatic assignments · {automation?.paused ? 'Paused' : 'On'}</h2>
              <p className={subtle}>Daily after 9:30 AM IST or when the server wakes up</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button disabled={busy} className="btn btn-secondary" onClick={() => automate(automation?.paused ? 'resume' : 'pause')}>
                {automation?.paused ? 'Resume' : 'Pause'}
              </button>
              {!automation?.paused && <button disabled={busy} className="btn btn-primary" onClick={() => automate('review')}>Review now</button>}
            </div>
          </div>
          <div role="status" className="mt-4">
            {automation?.failedAt && !automation.checkedAt && <p>The first review failed.</p>}
            {automation?.checkedAt ? <>
              <p className={subtle}>Last review · {new Date(automation.checkedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST · Checks {automation.result} · {automation.suggested} matching rules</p>
              <ReviewFigures automation={automation}>
              {metrics && <>
                <dl className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 my-4">
                  {Object.entries({ accounts:'Accounts', joined:'Joined · 7 days', first:'1+ invoice', repeat:'2+ invoices', checkouts:'Checkout · 7 days', expired:'Expired free access' }).map(([key,label]) =>
                    <div key={key} className="rounded-xl bg-slate-50 dark:bg-zinc-800 p-3">
                      <dt className={subtle}>{label}</dt><dd className="text-2xl font-bold">{metrics[key]}</dd>
                    </div>)}
                </dl>
                <FirstWeek metrics={metrics} />
                <RetentionReview metrics={metrics} />
                {metrics.attempts != null && <div className="my-4 rounded-xl border border-slate-200 dark:border-zinc-700 p-4">
                  <h3 className="font-bold">Subscription activity</h3>
                  <p className="mt-2">{metrics.attempts} accounts started payment in 7 days.</p>
                  <p className="mt-2">{metrics.payers} paying accounts in 30 days · Gross captured</p>
                  <p className="text-2xl font-bold tabular-nums my-1">{['INR','USD'].map(currency =>
                    new Intl.NumberFormat('en-IN', {style:'currency',currency}).format(metrics[currency]/100)).join(' · ')}</p>
                  <p>{metrics.cohort ? metrics.converted + ' of ' + metrics.cohort + ' accounts created 7–30 days ago have a recorded payment (' +
                    (metrics.converted * 100 / metrics.cohort).toFixed(1) + '%).' : 'No accounts in the 7–30 day signup group.'}</p>
                  <p className={subtle + ' mt-2'}>Partial history from rollout. Only recorded live Razorpay plan captures. Excludes manual payments and client invoices. Refunds and fees are not deducted. Confirm totals with Razorpay.</p>
                </div>}
                <p className={subtle}>Counts are accounts. Invoice counts use saved invoices. Checkout means a signed-in visit, not a purchase.</p>
              </>}
              </ReviewFigures>
            </> : <p>Waiting for the first review.</p>}
          </div>
        </section>
        {automation?.brief && <section className={panel + ' mt-5'}>
          <h2 className="text-xl font-bold">Daily founder brief</h2>
          <BriefUsage budget={automation.briefBudget} />
          <p className={subtle}>{automation.cycle} · {automation.briefSource} · {automation.decision}</p>
          <p className="my-4 whitespace-pre-wrap break-words">{automation.brief}</p>
          {automation.decision === 'pending' && <div className="flex flex-wrap gap-3 mb-3">
            <button className="btn btn-primary" disabled={busy} onClick={() => decide('approved')}>Approve brief</button>
            <button className="btn btn-secondary" disabled={busy} onClick={() => decide('rejected')}>Reject brief</button>
          </div>}
          <p className={subtle}>For planning only. No messages, code changes or deployments are triggered by approval.</p>
        </section>}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 my-6">
          {board.states.map(state => <button key={state} aria-pressed={filter === state}
            onClick={() => setFilter(state === filter ? 'All' : state)}
            className={panel + ' text-left ' + (state === filter ? 'ring-2 ring-indigo-500' : '')}>
            <span className={subtle}>{state}</span>
            <strong className="block mt-1 text-3xl tabular-nums">{tasks.filter(t => t.state === state).length}</strong>
          </button>)}
        </div>
        <form onSubmit={assign} className={panel + ' mb-6'}>
          <h2 className="font-bold text-xl">Assign tasks</h2>
          <p className={subtle + ' mt-1'}>Write one task per role. Leave any role blank to skip it.</p>
          <div className="grid gap-4 my-5 sm:grid-cols-2 lg:grid-cols-3">
            {roles.map(([id,[name,focus]]) => <label key={id} className="min-w-0">
              <strong>{name}</strong>
              <span className={subtle + ' block mb-2'}>{focus}</span>
              <textarea aria-label={'Task for ' + name} rows={2} maxLength={160} disabled={busy}
                placeholder="Enter a task…" value={drafts[id] || ''} className={field + ' resize-y'}
                onChange={e => { setNotice(''); setDrafts({ ...drafts, [id]: e.target.value }); }} />
            </label>)}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button disabled={busy || !assignments.length} className="btn btn-primary px-5 disabled:opacity-60">
              {busy ? 'Saving…' : assignments.length ? 'Assign ' + assignments.length + (assignments.length === 1 ? ' task' : ' tasks') : 'Assign tasks'}
            </button>
            <span role="status" className={subtle}>{notice}</span>
          </div>
        </form>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] items-start">
          <section className={panel}>
            <div className="flex justify-between items-center gap-2">
              <h2 className="font-bold text-xl">Task board</h2>
              {filter !== 'All' && <button className={accent} onClick={() => setFilter('All')}>Show all</button>}
            </div>
            {!visible.length && <p className={subtle}>{tasks.length ? 'No tasks in this view.' : 'Add your first task above. The editor task board is kept separately.'}</p>}
            {visible.map(task => <article key={task._id} className="border-t border-slate-200 dark:border-zinc-700 py-4">
              {task.rule && <p className={accent + ' text-xs mb-1'}>Automatically assigned · {task.cycle}</p>}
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
            <FeedbackSummary />
            <Reports automation={automation} />
            <RepairHistory />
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
