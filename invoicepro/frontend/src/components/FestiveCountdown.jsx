import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePlanPrices } from '../utils/usePlanPrices';

function OfferBanner() {
  const { plans } = usePlanPrices('india');
  const [now, setNow] = useState(Date.now);
  const deal = plans?.monthly?.offer ? plans.monthly : plans?.yearly;
  const end = Date.parse(deal?.offer?.endsAt);
  const left = Math.ceil((end - now) / 1000);

  useEffect(() => {
    if (!end || end <= Date.now()) return;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      if (time >= end) clearInterval(timer);
    };
    const timer = setInterval(tick, 1000);
    tick();
    return () => clearInterval(timer);
  }, [end]);

  if (!(left > 0)) return null;
  const values = [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60];
  const prices = [plans.monthly, plans.yearly].filter(p => p?.offer).map(p =>
    '₹' + p.offer.firstAmount.toLocaleString('en-IN') + ' for the first ' + (p.id === 'monthly' ? 'month' : 'year'));

  return (
    <aside aria-label="Christmas and New Year offer" className="container-custom mt-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-300 bg-gradient-to-br from-emerald-950 via-teal-950 to-slate-950 p-4 text-white shadow-lg dark:border-emerald-800 sm:px-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-amber-200">✦ Christmas &amp; New Year · UPI only</p>
          <p className="mt-1 text-base font-bold text-white sm:text-lg">{prices.join(' or ')}</p>
          <p className="mt-1 text-xs text-emerald-100">Ends 5 Jan 2027, 11:59 pm IST · Regular rates on renewal</p>
        </div>
        <div role="timer" aria-live="off" aria-label="Time left for UPI savings" className="flex gap-2">
          {['Days', 'Hrs', 'Min', 'Sec'].map((unit, i) => (
            <div key={unit} className="w-12 rounded-xl border border-white/20 bg-white/10 py-1.5 text-center sm:w-14">
              <span className="block text-xl font-bold tabular-nums text-white">{String(values[i]).padStart(2, '0')}</span>
              <span className="block text-[10px] font-bold uppercase tracking-wide text-emerald-100">{unit}</span>
            </div>
          ))}
        </div>
        <Link to="/payments?market=india#software-plans" className="rounded-xl bg-amber-300 px-5 py-3 text-center text-sm font-bold text-slate-950 hover:bg-amber-200 focus-visible:ring-2 focus-visible:ring-white">View UPI offer →</Link>
      </div>
    </aside>
  );
}

export default function FestiveCountdown() {
  // Avoid fetching subscription prices on every homepage visit outside the campaign.
  const start = Date.parse('2026-12-24T00:00:00+05:30');
  const end = Date.parse('2027-01-06T00:00:00+05:30');
  const [active, setActive] = useState(() => Date.now() >= start && Date.now() < end);
  useEffect(() => {
    const delay = start - Date.now();
    if (delay <= 0 || delay > 2147483647) return;
    const timer = setTimeout(() => setActive(true), delay);
    return () => clearTimeout(timer);
  }, [start]);
  return active ? <OfferBanner /> : null;
}
