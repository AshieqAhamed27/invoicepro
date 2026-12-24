import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePlanPrices } from '../utils/usePlanPrices';

const START = Date.parse('2026-12-24T00:00:00+05:30');
const END = Date.parse('2027-01-06T00:00:00+05:30');

function ActiveOffer({ now }) {
  const { plans } = usePlanPrices('india');
  const eligible = [plans?.monthly, plans?.yearly].filter(p => p?.offer && Date.parse(p.offer.endsAt) > now);
  // The clock follows the public campaign dates. Only show a discount with a valid quote.
  if (!eligible.length) {
    return <OfferBanner now={now} deadline={END} headline="First-payment discounts for eligible accounts" />;
  }
  const prices = eligible.map(p =>
    '₹' + p.offer.firstAmount.toLocaleString('en-IN') + ' for the first ' + (p.id === 'monthly' ? 'month' : 'year'));
  const deadline = Math.min(END, ...eligible.map(p => Date.parse(p.offer.endsAt)));
  return <OfferBanner now={now} deadline={deadline} headline={prices.join(' or ')} hasOffer />;
}

function OfferBanner({ now, deadline, headline, upcoming = false, hasOffer = false }) {
  const left = Math.ceil((deadline - now) / 1000);
  const label = upcoming ? 'Offer starts in' : 'Offer ends in';
  const values = [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60];
  return (
    <aside aria-label="Christmas and New Year offer" className="container-custom mt-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-300 bg-gradient-to-br from-emerald-950 via-teal-950 to-slate-950 p-4 text-white shadow-lg dark:border-emerald-800 sm:px-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-amber-200">✦ Christmas &amp; New Year · UPI only</p>
          <p className="mt-1 text-base font-bold text-white sm:text-lg">{headline}</p>
          <p className="mt-1 text-xs text-emerald-100">{upcoming ? 'Starts 24 Dec at midnight IST · Regular prices apply until then' : 'Ends 5 Jan 2027, 11:59 pm IST · Regular rates on renewal'}</p>
        </div>
        <div>
          <p className="mb-2 text-xs font-bold tracking-wide text-amber-200">{label}</p>
          <div role="timer" aria-live="off" aria-label={label} className="flex gap-2">
            {['Days', 'Hrs', 'Min', 'Sec'].map((unit, i) => (
              <div key={unit} className="w-12 rounded-xl border border-white/20 bg-white/10 py-1.5 text-center sm:w-14">
                <span className="block text-xl font-bold tabular-nums text-white">{String(values[i]).padStart(2, '0')}</span>
                <span className="block text-[10px] font-bold uppercase tracking-wide text-emerald-100">{unit}</span>
              </div>
            ))}
          </div>
        </div>
        {!upcoming && <Link to="/payments?market=india#software-plans" className="rounded-xl bg-amber-300 px-5 py-3 text-center text-sm font-bold text-slate-950 hover:bg-amber-200 focus-visible:ring-2 focus-visible:ring-white">{hasOffer ? 'View UPI offer →' : 'View plans →'}</Link>}
      </div>
    </aside>
  );
}

export default function FestiveCountdown() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (Date.now() >= END) return;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      if (time >= END) clearInterval(timer);
    };
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  if (now >= END) return null;
  if (now < START) {
    return <OfferBanner upcoming now={now} deadline={START} headline="Save on your first Pro payment with UPI" />;
  }
  // Mount at launch so an open homepage fetches fresh, account-specific prices.
  return <ActiveOffer now={now} />;
}
