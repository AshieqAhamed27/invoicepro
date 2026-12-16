import React, { useState } from 'react';
import api from '../utils/api';

const choices = {
  invoice: ['Creating an invoice', 'Observe a first invoice from start to save.'],
  sharing: ['Sharing an invoice', 'Check the preview and open a shared link on a phone.'],
  tracking: ['Tracking payments', 'Test recording a partial payment and checking the balance.'],
  price: ['Plan pricing', 'Ask what would make a paid plan worthwhile before changing prices.'],
  checkout: ['Buying a plan', 'Test the subscription checkout in test mode.'],
  other: ['Something else', 'Review recent written feedback for recurring problems.'],
  none: ['Nothing right now', '']
};
const question = 'What is the biggest obstacle for you right now?';
const text = 'text-sm text-slate-700 dark:text-zinc-200';

export function QuickFeedback() {
  const [state, setState] = useState('idle');
  async function answer(choice) {
    setState('saving');
    try {
      await api.post('/feedback/pulse', { choice });
      setState('saved');
    } catch { setState('error'); }
  }
  return <fieldset className={text + ' min-w-0 border-b border-slate-200 dark:border-zinc-700 pb-4'}>
    <legend className="font-semibold">{question}</legend>
    {state === 'saved' ? <div role="status" className="mt-2">
      Answer saved. Thank you! <button type="button" className="underline" onClick={() => setState('idle')}>Change answer</button>
    </div> : <>
      <p className="my-2 text-xs">Optional. Tap to send privately. Your latest account answer counts for 30 days. No written review needed.</p>
      <div className="flex flex-wrap gap-2">
        {Object.entries(choices).map(([id, [label]]) =>
          <button key={id} type="button" disabled={state === 'saving'} onClick={() => answer(id)}
            className="rounded-xl border border-slate-300 dark:border-zinc-600 px-3 py-2 text-left hover:bg-indigo-50 dark:hover:bg-zinc-800">{label}</button>)}
      </div>
      {state === 'saving' && <p role="status">Saving...</p>}
      {state === 'error' && <p role="alert">Unable to confirm your answer. Tap an option to retry.</p>}
    </>}
  </fieldset>;
}

export function FeedbackSummary() {
  const [rows, setRows] = useState(null);
  const [state, setState] = useState('idle');
  async function refresh() {
    setState('loading');
    setRows(null);
    try {
      const { data } = await api.get('/team-hq/feedback-summary');
      if (!Array.isArray(data)) throw new Error();
      setRows(data.filter(row => Object.hasOwn(choices, row.choice) && row.count > 0));
      setState('done');
    } catch { setState('error'); }
  }
  const total = rows?.reduce((sum,row) => sum + row.count, 0);
  const issues = rows?.filter(row => row.choice !== 'none') || [];
  const top = issues[0];
  return <section className="rounded-2xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-5 sm:p-6">
    <div className="flex flex-wrap justify-between gap-2">
      <h2 className="text-xl font-bold">Freelancer feedback</h2>
      <button type="button" disabled={state === 'loading'} onClick={refresh} className="font-semibold text-indigo-700 dark:text-indigo-200">
        {state === 'loading' ? 'Loading...' : state === 'error' ? 'Retry' : rows ? 'Refresh' : 'View answers'}
      </button>
    </div>
    <p className={text + ' mt-2'}>{question}</p>
    <p className={text}>Latest answer per account in 30 days. Only volunteers are represented.</p>
    <div aria-live="polite">
      {state === 'error' && <p>Feedback unavailable. Please retry.</p>}
      {rows && (total ? <>
        <p className="mt-3 font-bold">Responses · {total}</p>
        <dl>{rows.map(({choice,count}) => <div className="flex justify-between gap-2 py-1" key={choice}>
          <dt>{choices[choice][0]}</dt><dd className="font-semibold">{count}</dd>
        </div>)}</dl>
        {top && <p className={text + ' mt-3'}>{top.count < 3 || top.count === issues[1]?.count
          ? 'No clear leading issue yet. Gather more answers before deciding.'
          : 'Most reported obstacle · ' + choices[top.choice][0] + '. ' + choices[top.choice][1]}</p>}
      </> : <p className="mt-3">No answers in the last 30 days.</p>)}
    </div>
  </section>;
}
