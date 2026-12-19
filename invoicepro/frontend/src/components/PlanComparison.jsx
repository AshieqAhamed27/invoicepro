import React from 'react';
import { getUser, getFreeAccessState, isLoggedIn } from '../utils/auth';

const features = [
  ['Clients', '3', 'Unlimited'],
  ['Invoices per month', '5', 'Unlimited'],
  ['Invoice PDFs', true, true],
  ['Payment tracking', true, true],
  ['Automatic reminders', false, true],
  ['Recurring invoices', false, true],
  ['Custom invoice logo', false, true],
  ['AI proposal writer', false, true],
];

function valueLabel(value) {
  if (typeof value !== 'boolean') return value;
  return value ? (
    <span className="text-emerald-700 dark:text-emerald-300"><span aria-hidden="true">✓</span><span className="sr-only">Included</span></span>
  ) : (
    <span className="text-slate-500 dark:text-slate-400"><span aria-hidden="true">—</span><span className="sr-only">Not included</span></span>
  );
}

export default function PlanComparison() {
  const user = isLoggedIn() ? getUser() : null;
  const trial = getFreeAccessState(user);
  return (
    <div className="my-6 overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
      {(!user || (user.freeForever && trial.active)) && (
        <div className="bg-emerald-50 p-4 text-left text-sm text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100">
          <strong>{user ? 'Pro trial · ' + trial.daysLeft + (trial.daysLeft === 1 ? ' day left' : ' days left') : '30-day free Pro trial for new accounts'}</strong>
          <p className="mt-1">All Pro features are included. Unless you upgrade, you switch automatically to Free Forever. Your records stay saved. No card required and no automatic charge.</p>
        </div>
      )}
      <table className="w-full table-fixed text-center text-[11px] leading-snug sm:text-sm">
        <caption className="p-4 text-left text-base font-bold">Compare plan features</caption>
        <thead className="bg-slate-100 dark:bg-slate-800">
          <tr>
            <th scope="col" className="w-[35%] py-3 pl-2 text-left sm:pl-4">Feature</th>
            {['Free Forever', 'Pro Monthly', 'Pro Yearly'].map(name => (
              <th key={name} scope="col" className="px-0.5 py-3">{name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {features.map(([label, free, pro]) => (
            <tr key={label} className="border-t border-slate-200 dark:border-slate-700">
              <th scope="row" className="py-2.5 pl-2 text-left font-medium sm:pl-4">{label}</th>
              <td>{valueLabel(free)}</td>
              <td>{valueLabel(pro)}</td>
              <td>{valueLabel(pro)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-slate-200 p-3 text-left text-xs dark:border-slate-700">✓ Included · — Not included. Both Pro plans have the same features. Choose monthly or yearly billing.</p>
    </div>
  );
}
