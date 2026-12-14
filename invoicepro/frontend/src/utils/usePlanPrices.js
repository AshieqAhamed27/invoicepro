import { useEffect, useState } from 'react';
import api from './api';

export function usePlanPrices(market) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    api.get('/payment/plans', { params: { market } }).then(({ data }) => {
      const plans = {};
      for (const plan of data.plans) {
        if (plan.market !== market || !(Number(plan.amount) > 0)) continue;
        const display = new Intl.NumberFormat(market === 'india' ? 'en-IN' : 'en-US', {
          style: 'currency', currency: plan.currency, minimumFractionDigits: 0
        }).format(plan.amount);
        plans[plan.id] = { ...plan, display };
      }
      if (active) setResult({ market, plans });
    }).catch(() => { if (active) setResult({ market, plans: {} }); });
    return () => { active = false; };
  }, [market, attempt]);
  return {
    plans: result?.market === market ? result.plans : null,
    retry: () => { setResult(null); setAttempt(n => n + 1); }
  };
}
