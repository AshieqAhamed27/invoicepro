import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Navbar from '../components/Navbar';
import useDocumentMeta from '../utils/useDocumentMeta';
import api from '../utils/api';
import { getAccountId, getUser, formatCurrency as formatDocCurrency } from '../utils/auth';

const FX_RATES_TO_INR = { INR: 1, USD: 85, EUR: 92, GBP: 108, CAD: 62, AUD: 56, SGD: 63, AED: 23 };

const defaultTools = [
  { id: 'chatgpt', name: 'ChatGPT or AI assistant', monthlyCost: 1999, allocation: 25 },
  { id: 'design', name: 'Canva, design, or assets', monthlyCost: 499, allocation: 20 },
  { id: 'hosting', name: 'Hosting, domain, or cloud', monthlyCost: 799, allocation: 15 },
  { id: 'automation', name: 'Automation or productivity tools', monthlyCost: 399, allocation: 20 }
];

const defaultState = {
  projectName: 'Website redesign project',
  clientRevenue: 25000,
  expectedHours: 40,
  actualHours: 52,
  targetHourlyIncome: 500,
  collaboratorCost: 5000,
  paymentFeePercent: 2.5,
  otherExpenses: 1200,
  tools: defaultTools
};

const toNumber = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const formatCurrency = (value) =>
  `Rs ${Math.round(toNumber(value)).toLocaleString('en-IN')}`;

const formatPercent = (value) =>
  `${Number(toNumber(value)).toFixed(1).replace('.0', '')}%`;

const buildRecommendation = ({ margin, effectiveHourlyIncome, targetHourlyIncome, hourOverrunPercent }) => {
  if (margin < 15) {
    return {
      tone: 'red',
      title: 'Profit is too thin',
      text: 'Raise the price, reduce tool usage, reduce extra revisions, or collect an advance before starting similar work.'
    };
  }

  if (hourOverrunPercent > 25) {
    return {
      tone: 'yellow',
      title: 'Hours are leaking profit',
      text: 'The project is still profitable, but your time is costing more than expected. Add clearer scope and revision limits next time.'
    };
  }

  if (effectiveHourlyIncome < targetHourlyIncome) {
    return {
      tone: 'yellow',
      title: 'Income target not reached',
      text: 'Your project made money, but your hourly income is below target. Increase package price or reduce delivery time.'
    };
  }

  return {
    tone: 'emerald',
    title: 'Healthy project profit',
    text: 'This project is financially healthy. Save this pricing pattern and use it as a reference for your next proposal.'
  };
};

const toneClasses = {
  emerald: 'border-emerald-200 bg-emerald-300/[0.08] text-emerald-700 dark:text-[#6EE7B7]',
  yellow: 'border-amber-200 bg-yellow-300/[0.08] text-amber-700 dark:text-[#FCD34D]',
  red: 'border-rose-200 bg-red-300/[0.08] text-rose-700 dark:text-[#FCA5A5]'
};

export default function ProfitTracker() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const urlInvoiceId = searchParams.get('invoiceId');

  const user = getUser();
  const userId = getAccountId(user) || 'guest';
  const storageKey = `cf_profit_tracker_${userId}`;

  const [invoices, setInvoices] = useState([]);
  const [loadingInvoices, setLoadingInvoices] = useState(true);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');

  const [state, setState] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || 'null');
      return stored ? { ...defaultState, ...stored, tools: stored.tools?.length ? stored.tools : defaultTools } : defaultState;
    } catch {
      return defaultState;
    }
  });

  useDocumentMeta({
    title: 'Profit Tracker | ClientFlow AI',
    description: 'Track project profit after AI tools, software subscriptions, payment fees, collaborator costs, and delivery hours.'
  });

  // 1. Fetch real workspace invoices from MongoDB
  useEffect(() => {
    let mounted = true;
    api.get('/invoices')
      .then((res) => {
        if (!mounted) return;
        const list = Array.isArray(res.data?.invoices) ? res.data.invoices : [];
        setInvoices(list);
        setLoadingInvoices(false);

        // Auto-select invoice if passed via URL (e.g. from cash recovery center)
        if (urlInvoiceId) {
          const match = list.find((inv) => String(inv._id) === String(urlInvoiceId));
          if (match) {
            handleSelectInvoice(match);
          }
        }
      })
      .catch((err) => {
        console.warn('Unable to load invoices for Profit Tracker:', err.message);
        if (mounted) setLoadingInvoices(false);
      });

    return () => {
      mounted = false;
    };
  }, [urlInvoiceId]);

  const handleSelectInvoice = (inv) => {
    if (!inv) {
      setSelectedInvoiceId('');
      return;
    }

    setSelectedInvoiceId(inv._id);

    // If previously customized for this specific invoice, restore it
    try {
      const savedForInv = localStorage.getItem(`cf_profit_inv_${inv._id}`);
      if (savedForInv) {
        const parsed = JSON.parse(savedForInv);
        setState((prev) => ({ ...prev, ...parsed }));
        return;
      }
    } catch {}

    // Auto-populate from real invoice data with accurate currency conversion & fee calculation
    const invCurrency = String(inv.currency || 'INR').toUpperCase();
    const rate = FX_RATES_TO_INR[invCurrency] || 1;
    const isDirectUpi = !inv.paymentLink || inv.paymentLink?.provider === 'direct';
    const isForeign = invCurrency !== 'INR';
    const feeRate = isDirectUpi ? 0 : isForeign ? 3.5 : 2.0;
    const rawAmount = Number(inv.amount || 0);
    const convertedRevenue = invCurrency === 'INR' ? rawAmount : Math.round(rawAmount * rate);

    setState((prev) => ({
      ...prev,
      projectName: `${inv.invoiceNumber ? '#' + inv.invoiceNumber + ' - ' : ''}${inv.clientName || 'Client Project'}`,
      clientRevenue: convertedRevenue,
      paymentFeePercent: feeRate,
      collaboratorCost: 0,
      otherExpenses: 0
    }));
  };

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      if (selectedInvoiceId) {
        localStorage.setItem(`cf_profit_inv_${selectedInvoiceId}`, JSON.stringify(state));
      }
    } catch { }
  }, [state, selectedInvoiceId, storageKey]);

  const numbers = useMemo(() => {
    const toolCost = state.tools.reduce((total, tool) => {
      const monthlyCost = toNumber(tool.monthlyCost);
      const allocation = Math.min(100, Math.max(0, toNumber(tool.allocation)));
      return total + (monthlyCost * allocation) / 100;
    }, 0);
    const revenue = toNumber(state.clientRevenue);
    const paymentFees = (revenue * toNumber(state.paymentFeePercent)) / 100;
    const totalCosts = toolCost + paymentFees + toNumber(state.collaboratorCost) + toNumber(state.otherExpenses);
    const netProfit = revenue - totalCosts;
    const margin = revenue ? (netProfit / revenue) * 100 : 0;
    const actualHours = Math.max(1, toNumber(state.actualHours));
    const expectedHours = Math.max(1, toNumber(state.expectedHours));
    const effectiveHourlyIncome = netProfit / actualHours;
    const minimumPriceForTarget = totalCosts + (toNumber(state.targetHourlyIncome) * actualHours);
    const hourOverrunPercent = ((actualHours - expectedHours) / expectedHours) * 100;

    return {
      toolCost,
      revenue,
      paymentFees,
      totalCosts,
      netProfit,
      margin,
      actualHours,
      effectiveHourlyIncome,
      minimumPriceForTarget,
      hourOverrunPercent
    };
  }, [state]);

  const recommendation = buildRecommendation({
    margin: numbers.margin,
    effectiveHourlyIncome: numbers.effectiveHourlyIncome,
    targetHourlyIncome: toNumber(state.targetHourlyIncome),
    hourOverrunPercent: numbers.hourOverrunPercent
  });

  const updateField = (field, value) => {
    setState((prev) => ({ ...prev, [field]: value }));
  };

  const updateTool = (id, field, value) => {
    setState((prev) => ({
      ...prev,
      tools: prev.tools.map((tool) => (tool.id === id ? { ...tool, [field]: value } : tool))
    }));
  };

  const addTool = () => {
    setState((prev) => ({
      ...prev,
      tools: [
        ...prev.tools,
        {
          id: `tool-${Date.now()}`,
          name: 'New tool',
          monthlyCost: 0,
          allocation: 10
        }
      ]
    }));
  };

  const removeTool = (id) => {
    setState((prev) => ({
      ...prev,
      tools: prev.tools.filter((tool) => tool.id !== id)
    }));
  };

  const resetExample = () => setState(defaultState);

  return (
    <div className="premium-page min-h-screen text-slate-900 dark:text-[#F4F4F5]">
      <Navbar />

      <main className="container-custom py-8 sm:py-10 md:py-16">
        <section className="mb-10 grid gap-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(320px,0.55fr)] lg:items-end">
          <div>
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2">
              <span className="h-2 w-2 rounded-full bg-emerald-300" />
              <span className="text-[10px] font-black uppercase tracking-[0.22em] text-emerald-700 dark:text-[#6EE7B7]">
                Profit and AI tool cost control
              </span>
            </div>
            <h1 className="max-w-4xl text-4xl font-black leading-[1.02] tracking-tight text-slate-900 dark:text-[#F4F4F5] sm:text-5xl lg:text-6xl">
              Know if a project is actually profitable.
            </h1>
            <p className="mt-5 max-w-3xl text-base font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC] sm:text-lg">
              ClientFlow AI now checks revenue, AI tools, software subscriptions, payment fees, team cost, and delivery hours so freelancers do not work hard and still lose money.
            </p>
            <div className="mt-5 max-w-3xl rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.06] px-4 py-3 flex items-center gap-3">
              <span className="text-emerald-400 text-lg">⚡</span>
              <p className="text-sm font-semibold leading-relaxed text-emerald-700 dark:text-[#6EE7B7]">
                Connected to your real workspace invoices. Select an existing client invoice below to auto-import billed revenue and evaluate true take-home margins.
              </p>
            </div>
          </div>

          <div className={`rounded-[1.5rem] border p-5 ${toneClasses[recommendation.tone]}`}>
            <p className="text-[10px] font-black uppercase tracking-widest opacity-80">AI Profit Signal</p>
            <h2 className="mt-3 text-2xl font-black text-slate-900 dark:text-[#F4F4F5]">{recommendation.title}</h2>
            <p className="mt-3 text-sm font-semibold leading-relaxed text-slate-700 dark:text-[#C4C4CC]">{recommendation.text}</p>
          </div>
        </section>

        <section className="mb-10 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {[
            ['Net profit', formatCurrency(numbers.netProfit), numbers.netProfit >= 0 ? 'After all costs' : 'Project is losing money'],
            ['Profit margin', formatPercent(numbers.margin), 'Healthy target: 30% or more'],
            ['Hourly income', formatCurrency(numbers.effectiveHourlyIncome), `Target: ${formatCurrency(state.targetHourlyIncome)}`],
            ['Minimum next price', formatCurrency(numbers.minimumPriceForTarget), 'Price needed to hit target income']
          ].map(([label, value, detail]) => (
            <article key={label} className="rounded-[1.5rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-5 shadow-xl shadow-black/10 transition hover:-translate-y-1 hover:border-slate-200 dark:border-[#38383F]">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">{label}</p>
              <p className="mt-3 text-3xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5]">{value}</p>
              <p className="mt-2 text-xs font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">{detail}</p>
            </article>
          ))}
        </section>

        {/* ═══════ VISUAL PROFIT & REVENUE CHART ═══════ */}
        <section className="mb-10 rounded-[2rem] border border-violet-500/20 bg-gradient-to-r from-violet-950/40 via-black to-fuchsia-950/20 p-6 shadow-2xl shadow-violet-500/10">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-6">
            <div>
              <span className="violet-pill mb-2 inline-flex text-[10px]">Visual Breakdown</span>
              <h2 className="text-xl font-black text-slate-900 dark:text-[#F4F4F5] sm:text-2xl">Financial Breakdown Chart</h2>
            </div>
            <div className="flex items-center gap-4 text-xs font-semibold text-slate-600 dark:text-[#C4C4CC]">
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-emerald-400 inline-block" /> Revenue</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-rose-400 inline-block" /> Total Costs</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-violet-400 inline-block" /> Net Profit</span>
            </div>
          </div>

          <div className="space-y-4">
            {/* Revenue Bar */}
            <div>
              <div className="flex justify-between text-xs font-bold text-slate-700 dark:text-[#C4C4CC] mb-1.5">
                <span>Client Revenue</span>
                <span>{formatCurrency(numbers.revenue)} (100%)</span>
              </div>
              <div className="h-5 w-full rounded-full bg-slate-50 dark:bg-[#161619] overflow-hidden p-0.5 border border-slate-200 dark:border-[#38383F]">
                <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500" style={{ width: '100%' }} />
              </div>
            </div>

            {/* Total Costs Bar */}
            <div>
              <div className="flex justify-between text-xs font-bold text-slate-700 dark:text-[#C4C4CC] mb-1.5">
                <span>Total Costs (Collaborators + Tools + Fees + Expenses)</span>
                <span>{formatCurrency(numbers.totalCosts)} ({numbers.revenue > 0 ? Math.round((numbers.totalCosts / numbers.revenue) * 100) : 0}%)</span>
              </div>
              <div className="h-5 w-full rounded-full bg-slate-50 dark:bg-[#161619] overflow-hidden p-0.5 border border-slate-200 dark:border-[#38383F]">
                <div className="h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-500 transition-all duration-500" style={{ width: `${Math.min(100, numbers.revenue > 0 ? (numbers.totalCosts / numbers.revenue) * 100 : 0)}%` }} />
              </div>
            </div>

            {/* Net Profit Bar */}
            <div>
              <div className="flex justify-between text-xs font-bold text-slate-700 dark:text-[#C4C4CC] mb-1.5">
                <span>Net Take-Home Profit</span>
                <span className={numbers.netProfit >= 0 ? 'text-violet-700 font-extrabold' : 'text-rose-400 font-extrabold'}>
                  {formatCurrency(numbers.netProfit)} ({numbers.margin}%)
                </span>
              </div>
              <div className="h-5 w-full rounded-full bg-slate-50 dark:bg-[#161619] overflow-hidden p-0.5 border border-slate-200 dark:border-[#38383F]">
                <div className={`h-full rounded-full transition-all duration-500 ${numbers.netProfit >= 0 ? 'bg-gradient-to-r from-violet-500 via-fuchsia-500 to-violet-400' : 'bg-rose-500'}`} style={{ width: `${Math.max(0, Math.min(100, numbers.revenue > 0 ? (numbers.netProfit / numbers.revenue) * 100 : 0))}%` }} />
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-[minmax(0,0.88fr)_minmax(0,1.12fr)]">
          <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-5 shadow-2xl shadow-black/20 sm:p-7">
            {/* ─── Real Workspace Invoice Synchronizer ─── */}
            <div className="mb-6 rounded-2xl border border-emerald-500/30 bg-emerald-950/30 p-4 sm:p-5 shadow-inner">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2">
                  <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-[#6EE7B7]">
                    Sync from Live Invoices
                  </span>
                </div>
                {selectedInvoiceId && (
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-[#6EE7B7] bg-emerald-50 border border-emerald-500/30 px-2.5 py-0.5 rounded-full">
                    ✓ Live Invoice Linked
                  </span>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                <select
                  value={selectedInvoiceId}
                  onChange={(e) => {
                    const inv = invoices.find((i) => String(i._id) === String(e.target.value));
                    handleSelectInvoice(inv);
                  }}
                  disabled={loadingInvoices}
                  className="w-full rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-900 dark:text-[#F4F4F5] outline-none transition focus:border-emerald-400"
                >
                  <option value="">
                    {loadingInvoices
                      ? 'Loading invoices...'
                      : invoices.length > 0
                      ? '⚡ Select an invoice to auto-import billed revenue...'
                      : 'No invoices found (enter custom values below)'}
                  </option>
                  {invoices.map((inv) => (
                    <option key={inv._id} value={inv._id}>
                      #{inv.invoiceNumber || 'INV'} — {inv.clientName || 'Client'} ({formatDocCurrency(inv.amount, inv.currency)} • {inv.status?.toUpperCase() || 'DRAFT'})
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => navigate('/create-invoice')}
                  className="whitespace-nowrap rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 dark:text-[#F4F4F5] font-black text-xs uppercase tracking-wider px-4 py-2.5 transition shadow-sm active:scale-95"
                >
                  + New Invoice
                </button>
              </div>

              <p className="mt-2 text-[11px] text-slate-600 dark:text-[#C4C4CC]">
                {selectedInvoiceId
                  ? 'Billed amount & client details imported. Adjust delivery hours and collaborator expenses below to calculate true net income.'
                  : 'Select any real invoice above to automatically import its amount, or customize project values manually below.'}
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.22em] text-amber-700 dark:text-[#FCD34D]">Project numbers</p>
                <h2 className="mt-2 text-2xl font-black text-slate-900 dark:text-[#F4F4F5]">Project Financials</h2>
              </div>
              <button
                type="button"
                onClick={resetExample}
                className="rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-4 py-2 text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC] hover:text-indigo-700 dark:text-[#C7D2FE] transition hover:bg-slate-100 dark:bg-[#242429]"
              >
                Reset to default
              </button>
            </div>

            <div className="mt-6 grid gap-4">
              <label className="grid gap-2">
                <span className="text-xs font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">Project / Client name</span>
                <input
                  value={state.projectName}
                  onChange={(event) => updateField('projectName', event.target.value)}
                  className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-4 py-3 text-sm font-semibold text-slate-900 dark:text-[#F4F4F5] outline-none transition focus:border-yellow-300/50"
                />
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                {[
                  ['clientRevenue', 'Client revenue', 'number'],
                  ['expectedHours', 'Expected hours', 'number'],
                  ['actualHours', 'Actual hours', 'number'],
                  ['targetHourlyIncome', 'Target hourly income', 'number'],
                  ['collaboratorCost', 'Freelancer/team cost', 'number'],
                  ['paymentFeePercent', 'Payment fee %', 'number'],
                  ['otherExpenses', 'Other expenses', 'number']
                ].map(([field, label, type]) => (
                  <label key={field} className="grid gap-2">
                    <span className="text-xs font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">{label}</span>
                    <input
                      type={type}
                      min="0"
                      value={state[field]}
                      onChange={(event) => updateField(field, event.target.value)}
                      className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-4 py-3 text-sm font-semibold text-slate-900 dark:text-[#F4F4F5] outline-none transition focus:border-yellow-300/50"
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-5 shadow-2xl shadow-black/20 sm:p-7">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.22em] text-sky-700 dark:text-sky-300">AI and software spend</p>
                <h2 className="mt-2 text-2xl font-black text-slate-900 dark:text-[#F4F4F5]">Allocate tool costs to this project</h2>
                <p className="mt-2 text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                  Add the tools you paid for and estimate how much of each tool was used for this project.
                </p>
              </div>
              <button
                type="button"
                onClick={addTool}
                className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-[10px] font-black uppercase tracking-widest text-sky-700 dark:text-sky-300 transition hover:bg-sky-50"
              >
                Add tool
              </button>
            </div>

            <div className="mt-6 grid gap-3">
              {state.tools.map((tool) => {
                const allocated = (toNumber(tool.monthlyCost) * Math.min(100, Math.max(0, toNumber(tool.allocation)))) / 100;

                return (
                  <article key={tool.id} className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                    <div className="grid gap-3 lg:grid-cols-[minmax(0,1.2fr)_120px_110px_auto] lg:items-end">
                      <label className="grid gap-2">
                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Tool</span>
                        <input
                          value={tool.name}
                          onChange={(event) => updateTool(tool.id, 'name', event.target.value)}
                          className="min-w-0 rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-3 py-2.5 text-sm font-semibold text-slate-900 dark:text-[#F4F4F5] outline-none transition focus:border-sky-300/50"
                        />
                      </label>
                      <label className="grid gap-2">
                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Monthly Rs</span>
                        <input
                          type="number"
                          min="0"
                          value={tool.monthlyCost}
                          onChange={(event) => updateTool(tool.id, 'monthlyCost', event.target.value)}
                          className="rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-3 py-2.5 text-sm font-semibold text-slate-900 dark:text-[#F4F4F5] outline-none transition focus:border-sky-300/50"
                        />
                      </label>
                      <label className="grid gap-2">
                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Used %</span>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={tool.allocation}
                          onChange={(event) => updateTool(tool.id, 'allocation', event.target.value)}
                          className="rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-3 py-2.5 text-sm font-semibold text-slate-900 dark:text-[#F4F4F5] outline-none transition focus:border-sky-300/50"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => removeTool(tool.id)}
                        className="rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-3 py-2.5 text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC] transition hover:border-rose-200 hover:bg-rose-50 hover:text-red-100"
                      >
                        Remove
                      </button>
                    </div>
                    <p className="mt-3 text-xs font-semibold text-slate-600 dark:text-[#C4C4CC]">
                      Allocated to this project: <span className="font-black text-slate-900 dark:text-[#F4F4F5]">{formatCurrency(allocated)}</span>
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section className="mt-10 grid gap-6 lg:grid-cols-3">
          <article className="rounded-[1.5rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-5 lg:col-span-2">
            <p className="text-[10px] font-black uppercase tracking-[0.22em] text-purple-300">Cost breakdown</p>
            <div className="mt-5 grid gap-3">
              {[
                ['AI and software tools', numbers.toolCost],
                ['Payment processing fee', numbers.paymentFees],
                ['Freelancer or team cost', state.collaboratorCost],
                ['Other expenses', state.otherExpenses],
                ['Total project cost', numbers.totalCosts]
              ].map(([label, value]) => (
                <div key={label} className="flex flex-col gap-1 rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-sm font-bold text-slate-700 dark:text-[#C4C4CC]">{label}</span>
                  <span className="text-lg font-black text-slate-900 dark:text-[#F4F4F5]">{formatCurrency(value)}</span>
                </div>
              ))}
            </div>
          </article>

          <article className="rounded-[1.5rem] border border-amber-200 bg-yellow-300/[0.06] p-5">
            <p className="text-[10px] font-black uppercase tracking-[0.22em] text-amber-700 dark:text-[#FCD34D]">What this solves</p>
            <h2 className="mt-3 text-2xl font-black text-slate-900 dark:text-[#F4F4F5]">Freelancers stop guessing profit.</h2>
            <ul className="mt-5 space-y-3 text-sm font-semibold leading-relaxed text-slate-700 dark:text-[#C4C4CC]">
              <li>Shows if the price is too low before repeating the same mistake.</li>
              <li>Connects AI tool cost to actual project profit.</li>
              <li>Protects freelancers from working many hours for weak income.</li>
              <li>Gives a better minimum price for the next proposal.</li>
            </ul>
          </article>
        </section>
      </main>
    </div>
  );
}
