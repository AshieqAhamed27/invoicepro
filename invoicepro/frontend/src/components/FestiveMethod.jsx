import React, { useState } from 'react';

const money = amount => '₹' + amount.toLocaleString('en-IN');

export function useFestiveMethod(plan) {
  const [standard, setStandard] = useState(false);
  const regular = Boolean(plan?.offer && standard);
  const price = regular ? { ...plan, offer: undefined } : plan;
  const fields = regular
    ? { paymentChoice: 'standard', regularAmount: plan.amount }
    : { offerCode: plan?.offer?.code, firstAmount: plan?.offer?.firstAmount };
  const options = price?.offer ? {
    config: { display: {
      blocks: { festive: { name: 'Festive offer · UPI only', instruments: [{ method: 'upi' }] } },
      sequence: ['block.festive'], preferences: { show_default_blocks: false }
    } }
  } : {};
  return { plan, price, regular, setStandard, fields, options };
}

export default function FestiveMethod({ choice, disabled }) {
  const { plan, regular, setStandard } = choice;
  if (!plan?.offer) return null;
  const term = plan.id === 'yearly' ? 'year' : 'month';
  return (
    <fieldset disabled={disabled} className="my-5 min-w-0 rounded-2xl border border-slate-300 bg-white p-4 text-left text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white">
      <legend className="sr-only">Payment method</legend>
      <p className="mb-3 font-bold">How would you like to pay?</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {[false, true].map(card => (
          <label key={String(card)} className={'flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm ' +
            (regular === card ? 'border-emerald-600 bg-emerald-50 dark:border-emerald-400 dark:bg-emerald-950' : 'border-slate-300 dark:border-slate-600')}>
            <input type="radio" name="festive-method" checked={regular === card}
              onChange={() => setStandard(card)} className="accent-emerald-700" />
            <span><strong className="block">{card ? 'Card / regular checkout' : 'UPI · Festive offer'}</strong>
              {card ? money(plan.amount) + ' per ' + term : money(plan.offer.firstAmount) + ' for the first ' + term}</span>
          </label>
        ))}
      </div>
      <p className="mt-3 text-sm">{regular ? 'No discount. Select your card in Razorpay.' : 'UPI only. No automatic switch to full price.'} Renews at {money(plan.amount)} per {term}.</p>
    </fieldset>
  );
}
