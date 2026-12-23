import React from 'react';

export default function FestivePrice({ plan }) {
  if (!plan?.offer) return null;
  const period = plan.id === 'monthly' ? 'month' : 'year';
  const first = plan.offer.firstAmount;
  const money = value => '₹' + value.toLocaleString('en-IN');
  return (
    <div className="my-3 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-left text-sm leading-relaxed text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-100">
      <p className="font-bold">UPI only · Save {money(plan.amount - first)}</p>
      <p><s>{money(plan.amount)}</s> <strong className="text-xl">{money(first)}</strong> for the first {period}</p>
      <p>Then {money(plan.amount)} per {period}. Pay now to claim by 5 Jan 2027 (IST).</p>
      <p className="text-xs">FESTIVE2027 applies automatically with UPI. Cards use the regular price.</p>
    </div>
  );
}
