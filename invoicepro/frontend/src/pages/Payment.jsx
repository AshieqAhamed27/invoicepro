import FestiveMethod, { useFestiveMethod } from '../components/FestiveMethod';
import FestivePrice from '../components/FestivePrice';
import PlanComparison from '../components/PlanComparison';
import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Navbar from '../components/Navbar';
import api from '../utils/api';
import { getFreeAccessState, getPlanLabel, getUser, hasProAccess } from '../utils/auth';
import { COMPANY_SHORT_NAME, SUPPORT_EMAIL } from '../utils/company';
import { trackEvent } from '../utils/analytics';

const loadRazorpayScript = () => {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
};

const planDetails = {
  monthly: {
    amount: 299,
    currency: "INR",
    label: "Pro Monthly",
    note: "Full Pro workflow with monthly billing for active freelancers who want flexibility.",
    duration: "Billed every 30 days",
    amountSource: "fallback"
  },
  yearly: {
    amount: 1999,
    currency: "INR",
    label: "Pro Annual",
    note: "Full Pro workspace access for one year, billed annually.",
    duration: "Billed every 365 days",
    amountSource: "fallback"
  }
};

const globalPlanDetails = {
  monthly: {
    ...planDetails.monthly,
    amount: 9,
    currency: "USD",
    amountSource: "fallback"
  },
  yearly: {
    ...planDetails.yearly,
    amount: 89,
    currency: "USD",
    amountSource: "fallback"
  }
};

const getSafePlan = (value) => (Object.hasOwn(planDetails, value) ? value : 'monthly');
const getSafeMarket = (value) => (String(value || '').toLowerCase() === 'global' ? 'global' : 'india');

const getMarketFromSearch = (search = '') => {
  try {
    const value = new URLSearchParams(search).get('market');
    return value ? getSafeMarket(value) : '';
  } catch {
    return '';
  }
};

const detectBillingMarket = () => {
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const locale = navigator.language || '';
    if (timeZone === 'Asia/Kolkata' || timeZone === 'Asia/Calcutta' || locale.toLowerCase().endsWith('-in')) {
      return 'india';
    }
  } catch {}

  return 'global';
};

const getFallbackPlanDetails = (market) => (getSafeMarket(market) === 'global' ? globalPlanDetails : planDetails);

const getInitialBillingMarket = () => {
  if (typeof window === 'undefined') return 'india';
  return getMarketFromSearch(window.location.search) ||
    getSafeMarket(localStorage.getItem('billingMarket') || detectBillingMarket());
};

const formatMoney = (amount, currency = 'INR') => {
  const numeric = Number(amount || 0);
  if (currency === 'INR') return `Rs ${numeric.toLocaleString('en-IN')}`;
  if (currency === 'USD') return `$${numeric.toLocaleString('en-US')}`;
  return `${currency} ${numeric.toLocaleString('en-US')}`;
};

const getDurationLabel = (durationDays = 30, checkoutType = 'subscription') => {
  const days = Number(durationDays || 30);
  if (checkoutType === 'one_time') return `Valid for ${days} days`;
  if (days === 365) return "Billed every 365 days";
  if (days === 7) return "Valid for 7 days";
  return "Billed every 30 days";
};

const mapPlansById = (plans = [], fallbackPlans = planDetails) =>
  plans.reduce((acc, plan) => {
    if (plan?.id && Object.hasOwn(fallbackPlans, plan.id)) {
      acc[plan.id] = {
        ...fallbackPlans[plan.id],
        id: plan.id,
        offer: plan.offer,
        amount: Number(plan.amount || 0),
        currency: plan.currency || fallbackPlans[plan.id]?.currency || "INR",
        label: plan.label || plan.id,
        duration: getDurationLabel(plan.durationDays, plan.checkoutType || fallbackPlans[plan.id]?.checkoutType || "subscription"),
        amountSource: plan.amountSource || "backend",
        checkoutType: plan.checkoutType || fallbackPlans[plan.id]?.checkoutType || "subscription",
        subscriptionReady: Boolean(plan.subscriptionReady),
        warning: plan.warning || "",
        market: plan.market || "india"
      };
    }
    return acc;
  }, {});

const getPricingNotice = ({ warnings = [], readinessWarning = '', market = 'india' }) => {
  const warningText = warnings.filter(Boolean).join(' ');
  const hasRazorpayPlanFetchWarning = /Could not fetch live Razorpay plan amount|Razorpay plan amount is missing/i.test(warningText);

  if (hasRazorpayPlanFetchWarning) {
    return [
      `Owner setup notice: live Razorpay ${market === 'global' ? 'USD' : 'INR'} plan price could not be verified, so this page is using the configured fallback price.`,
      'Before real sales, check that the Razorpay plan ID is correct and uses the same test/live mode as your Razorpay keys.',
      readinessWarning
    ].filter(Boolean).join(' ');
  }

  return [warningText, readinessWarning].filter(Boolean).join(' ');
};

const proValueItems = [
  'Money GPS: one best revenue action each day',
  'AI Client Coach: find, talk, close, and collect',
  'Proposal Writer and Deal Room for better conversion',
  'Client Workroom for scope, delivery proof, collaborators, and payment',
  'Unlimited INR and international invoices',
  'Payment tracking, UPI/Razorpay links, and cashflow control'
];

const planFeatureDetails = {
  monthly: {
    title: 'Monthly includes',
    fit: 'Best when you are actively testing or using ClientFlow AI month by month.',
    features: [
      'AI Client Coach for what to do next with leads, proposals, delivery, and payments',
      'Client Finder, Sales Agent, and Outbound Autopilot for finding and following up with prospects',
      'Proposal Writer, Deal Room, and Client Workroom for closing and managing client work',
      'Invoices, payment links, payment follow-up, Money GPS, Growth Plan, and Profit Tracker'
    ]
  },
  yearly: {
    title: 'Yearly includes',
    fit: 'Best when you want the same workflow for a full year with better long-term value.',
    features: [
      'Everything included in Pro Monthly for 12 months',
      'Better value than paying monthly for the whole year',
      'Useful for repeat clients, retainers, long projects, and stable income tracking',
      'Keeps the same client-to-payment system active without monthly decision pressure'
    ]
  }
};

const directClientValueItems = [
  ['No bidding credits', 'Pay for a workflow you control, not for every proposal attempt.'],
  ['No marketplace commission promise', 'ClientFlow AI earns from Pro plans and setup help, not by taking a large seller cut from each project.'],
  ['Own your client system', 'Keep direct leads, proposal records, project proof, invoices, and follow-ups in your workspace.'],
  ['Useful before marketplace scale', 'You can earn with Pro and setup services before building a full client marketplace.']
];

const checkoutValueCards = [
  ['Find and follow up', 'Keep leads, next messages, and daily money actions visible.'],
  ['Sell and deliver', 'Use proposals, deal room, workroom, files, proof, and client notes.'],
  ['Invoice and collect', 'Create invoices, track payment status, and prepare follow-up messages.']
];

const setupPaymentOptions = [
  {
    id: 'agency-starter',
    packageId: 'starter',
    workflowType: 'freelancers',
    label: 'Agency Starter Setup',
    badge: 'Freelancer setup',
    amount: { india: 999, global: 19 },
    currency: { india: 'INR', global: 'USD' },
    detail: 'For freelancers starting from zero: one offer, profile checklist, invoice/payment workflow, and proposal template.',
    cta: 'Pay Starter Setup',
    defaultSkill: 'Freelancer service setup',
    tone: 'yellow'
  },
  {
    id: 'agency-growth',
    packageId: 'growth',
    workflowType: 'freelancers',
    label: 'Agency Growth Setup',
    badge: 'Recommended setup',
    amount: { india: 2999, global: 59 },
    currency: { india: 'INR', global: 'USD' },
    detail: 'For freelancers ready to get clients: lead plan, outreach messages, pricing, proposal flow, and workspace handover.',
    cta: 'Pay Growth Setup',
    defaultSkill: 'Freelancer growth setup',
    recommended: true,
    tone: 'yellow'
  },
  {
    id: 'agency-managed',
    packageId: 'managed',
    workflowType: 'agencies',
    label: 'Managed Growth Setup',
    badge: 'Monthly support',
    amount: { india: 4999, global: 99 },
    currency: { india: 'INR', global: 'USD' },
    detail: 'For ongoing weekly business support with client actions, proposal review, payment checks, and monthly growth report.',
    cta: 'Pay Managed Setup',
    defaultSkill: 'Managed freelancer growth setup',
    tone: 'yellow'
  }
];

const getSafeSetupService = (value) => {
  const service = String(value || '').toLowerCase();
  if (service === 'agency') return 'agency-growth';
  if (service === 'enterprise') return 'agency-growth';
  return setupPaymentOptions.some((option) => option.id === service) ? service : 'agency-growth';
};

const SimplePaymentCheckout = ({
  plan,
  market,
  plans,
  current,
  choice,
  pricingLoading,
  pricingWarning,
  pricingBlocked,
  checkoutDisabled,
  loading,
  freeAccessActive,
  freeAccessState,
  subscriptionStatus,
  canCancelSubscription,
  cancelLoading,
  onSelectPlan,
  onSelectMarket,
  onCheckout,
  onCancel
}) => {
  const checkoutLabel = pricingLoading
    ? 'Checking secure price…'
    : loading
      ? 'Opening checkout…'
      : current.checkoutType === 'one_time'
        ? `Pay ${formatMoney(current.amount, current.currency)} once`
        : current.offer ? 'Continue with UPI' : choice.regular ? 'Continue at regular price' : 'Pay securely with Razorpay';

  return (
    <div className="premium-page min-h-screen">
      <Navbar />
      <main className="container-custom py-10 sm:py-14 lg:py-18">
        <section className="mx-auto max-w-5xl">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-amber-700 dark:text-[#FCD34D]">Simple, secure subscription</p>
          <h1 className="mt-4 text-4xl font-black leading-tight text-slate-900 dark:text-[#F4F4F5] sm:text-5xl">Choose a plan. Pay securely. Start working.</h1>
          <p className="mt-4 max-w-2xl text-base font-medium leading-7 text-slate-600 dark:text-[#C4C4CC]">You do not need to pay to try ClientFlow AI. Free Forever includes 3 clients and 5 invoices per month. When you are ready, choose one plan below and complete payment with Razorpay.</p>

          <ol className="mt-8 grid gap-3 sm:grid-cols-3">
            {[
              ['1', 'Try free first', 'Download PDFs and track payments for free.'],
              ['2', 'Choose your plan', 'Choose monthly or yearly billing.'],
              ['3', 'Pay with Razorpay', 'Use UPI, cards, netbanking, or supported global cards.']
            ].map(([number, title, text]) => <li key={number} className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-5"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-yellow-300 text-sm font-black text-slate-950 dark:text-[#F4F4F5]">{number}</span><h2 className="mt-4 text-lg font-black text-slate-900 dark:text-[#F4F4F5]">{title}</h2><p className="mt-2 text-sm font-medium leading-6 text-slate-600 dark:text-[#C4C4CC]">{text}</p></li>)}
          </ol>

          {freeAccessActive && <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-300/[0.08] p-6"><p className="text-xs font-black uppercase tracking-widest text-emerald-700 dark:text-[#6EE7B7]">Your free access is active</p><h2 className="mt-2 text-2xl font-black">You have {freeAccessState.daysLeft || 30} days left — no payment needed today.</h2><p className="mt-2 text-sm font-medium text-slate-700 dark:text-[#C4C4CC]">Keep using ClientFlow AI. You can return here when you are ready to subscribe.</p><Link to="/client-flow" className="mt-5 inline-flex rounded-xl bg-emerald-300 px-5 py-3 text-sm font-black uppercase text-slate-950 dark:text-[#F4F4F5]">Open workspace</Link></div>}

          <section className="mt-10 rounded-3xl border border-slate-200 dark:border-[#38383F] bg-white dark:bg-[#0d1119] p-5 sm:p-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-xs font-black uppercase tracking-widest text-indigo-700 dark:text-[#C7D2FE]">Step 2 of 3</p><h2 className="mt-2 text-2xl font-black">Choose software access</h2><p className="mt-2 text-sm font-medium text-slate-600 dark:text-[#C4C4CC]">Both Pro plans include unlimited clients and invoices, recurring invoices, automatic reminders and a custom invoice logo.</p></div><div className="flex rounded-xl border border-slate-200 dark:border-[#38383F] p-1 text-xs font-black"><button type="button" onClick={() => onSelectMarket('india')} className={`rounded-lg px-3 py-2 ${market === 'india' ? 'bg-white dark:bg-[#1A1A1E] text-slate-950 dark:text-[#F4F4F5]' : 'text-slate-600 dark:text-[#C4C4CC]'}`}>India (₹)</button><button type="button" onClick={() => onSelectMarket('global')} className={`rounded-lg px-3 py-2 ${market === 'global' ? 'bg-white dark:bg-[#1A1A1E] text-slate-950 dark:text-[#F4F4F5]' : 'text-slate-600 dark:text-[#C4C4CC]'}`}>International ($)</button></div></div>
            <PlanComparison />
            <div className="mt-6 grid gap-4 md:grid-cols-2">{Object.entries(plans).map(([id, details]) => <button key={id} type="button" onClick={() => onSelectPlan(id)} className={`rounded-2xl border p-5 text-left transition ${plan === id ? 'border-yellow-300 bg-yellow-300/[0.09] ring-1 ring-yellow-300/50' : 'border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] hover:border-slate-200 dark:border-[#38383F]'}`}><div className="flex items-start justify-between gap-3"><p className="text-base font-black text-slate-900 dark:text-[#F4F4F5]">{details.label}</p>{plan === id && <span className="rounded-full bg-yellow-300 px-2 py-1 text-[10px] font-black text-slate-950">SELECTED</span>}</div>{details.offer ? <FestivePrice plan={details} /> : <p className="mt-4 text-3xl font-black text-slate-900 dark:text-[#F4F4F5]">{pricingLoading ? '…' : formatMoney(details.amount, details.currency)}</p>}<p className="mt-2 text-xs font-bold text-slate-600 dark:text-[#C4C4CC]">{details.offer ? 'Recurring subscription' : details.duration}</p><p className="mt-4 text-sm font-medium leading-6 text-slate-600 dark:text-[#C4C4CC]">{planFeatureDetails[id]?.fit || details.note}</p></button>)}</div>
          </section>

          <FestiveMethod choice={choice} disabled={loading || pricingLoading} />
          <section className="mt-6 grid gap-6 rounded-3xl border border-amber-200 bg-yellow-300/[0.06] p-6 sm:p-8 lg:grid-cols-[1fr_auto] lg:items-center">
            <div><p className="text-xs font-black uppercase tracking-widest text-amber-700 dark:text-[#FCD34D]">Step 3 of 3</p><h2 className="mt-2 text-2xl font-black text-slate-900 dark:text-[#F4F4F5]">Pay for {current.label}</h2><p className="mt-2 text-sm font-medium leading-6 text-slate-700 dark:text-[#C4C4CC]">{pricingLoading ? 'We are checking the current price.' : current.offer ? 'First payment ' + formatMoney(current.offer.firstAmount, current.currency) + ', then ' + formatMoney(current.amount, current.currency) + (plan === 'monthly' ? '/month.' : '/year.') : `${formatMoney(current.amount, current.currency)} · ${current.duration}.`} After payment, your Pro access starts immediately.</p><p className="mt-4 text-xs font-bold text-slate-600 dark:text-[#C4C4CC]">Secure checkout by Razorpay. {current.offer ? 'This discount requires UPI.' : 'Choose a supported payment method in Razorpay.'} You can manage or cancel an active subscription from this page.</p></div>
            <button type="button" onClick={onCheckout} disabled={checkoutDisabled} className="rounded-xl bg-yellow-300 px-7 py-4 text-sm font-black uppercase tracking-wide text-slate-950 dark:text-[#F4F4F5] transition hover:bg-yellow-200 disabled:cursor-not-allowed disabled:opacity-60">{checkoutLabel}</button>
          </section>

          {pricingWarning && <div className={`mt-5 rounded-2xl border p-4 text-sm font-semibold ${pricingBlocked ? 'border-rose-200 bg-rose-50 text-rose-700 dark:text-[#FCA5A5]' : 'border-amber-200 bg-yellow-300/[0.07] text-amber-700 dark:text-[#FCD34D]'}`}>{pricingWarning}</div>}

          {subscriptionStatus && <section className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-300/[0.05] p-5"><p className="text-xs font-black uppercase tracking-widest text-emerald-700 dark:text-[#6EE7B7]">Your current subscription</p><p className="mt-2 font-black text-slate-900 dark:text-[#F4F4F5]">{subscriptionStatus.plan} · {subscriptionStatus.status}</p>{subscriptionStatus.currentEnd && <p className="mt-1 text-sm text-slate-600 dark:text-[#C4C4CC]">Access until {new Date(subscriptionStatus.currentEnd).toLocaleDateString('en-IN')}</p>}{canCancelSubscription && <button type="button" onClick={onCancel} disabled={cancelLoading} className="mt-4 rounded-lg border border-rose-200 px-4 py-2 text-xs font-black uppercase text-rose-700 dark:text-[#FCA5A5] disabled:opacity-60">{cancelLoading ? 'Cancelling…' : 'Cancel renewal'}</button>}</section>}

          <div className="mt-8 flex flex-col gap-3 border-t border-slate-200 dark:border-[#38383F] pt-6 text-sm text-slate-600 dark:text-[#C4C4CC] sm:flex-row sm:items-center sm:justify-between"><p>Questions about plans or billing? Contact our 24/7 founder support.</p><div className="flex gap-4 font-bold"><a href="https://wa.me/919080963704" target="_blank" rel="noopener noreferrer" className="text-emerald-700 dark:text-[#6EE7B7] hover:text-indigo-700 dark:text-[#C7D2FE]">WhatsApp Support</a><a href={`mailto:${SUPPORT_EMAIL}?subject=ClientFlow AI billing support`} className="text-indigo-700 dark:text-[#C7D2FE] hover:text-indigo-700 dark:text-[#C7D2FE]">Billing help</a></div></div>
        </section>
      </main>
    </div>
  );
};

export default function Payment() {
  const location = useLocation();
  const [plan, setPlan] = useState('monthly');
  const [market, setMarket] = useState(getInitialBillingMarket);
  const [loading, setLoading] = useState(false);
  const [setupLoading, setSetupLoading] = useState(false);
  const [earlyAccessLoading, setEarlyAccessLoading] = useState(false);
  const [pricingLoading, setPricingLoading] = useState(true);
  const [serverPlanDetails, setServerPlanDetails] = useState(() => getFallbackPlanDetails(getInitialBillingMarket()));
  const [pricingWarning, setPricingWarning] = useState('');
  const [pricingBlocked, setPricingBlocked] = useState(false);
  const [subscriptionStatus, setSubscriptionStatus] = useState(null);
  const [earlyAccessStatus, setEarlyAccessStatus] = useState(null);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [accountUser, setAccountUser] = useState(() => getUser() || {});
  const [setupServiceId, setSetupServiceId] = useState(() => {
    if (typeof window === 'undefined') return 'agency-growth';
    return getSafeSetupService(new URLSearchParams(window.location.search).get('service'));
  });
  const [setupForm, setSetupForm] = useState(() => {
    const user = getUser() || {};
    return {
      customerName: user.name || '',
      email: user.email || '',
      whatsapp: '',
      skill: '',
      problem: '',
      targetClient: '',
      incomeGoal: ''
    };
  });
  const [setupError, setSetupError] = useState('');
  const [setupSuccess, setSetupSuccess] = useState('');
  const earlyIntent = new URLSearchParams(location.search).get('early') === '1';
  const selectedSetupOption = setupPaymentOptions.find((option) => option.id === setupServiceId) || setupPaymentOptions[1];

  useEffect(() => {
    const selectedPlan = getSafePlan(localStorage.getItem("plan") || "monthly");
    const selectedMarket = getMarketFromSearch(location.search) ||
      getSafeMarket(localStorage.getItem('billingMarket') || detectBillingMarket());
    const selectedService = getSafeSetupService(new URLSearchParams(location.search).get('service'));
    localStorage.setItem("plan", selectedPlan);
    localStorage.setItem('billingMarket', selectedMarket);
    setPlan(selectedPlan);
    setMarket(selectedMarket);
    setSetupServiceId(selectedService);
  }, [location.search]);

  useEffect(() => {
    setSetupForm((current) => ({
      ...current,
      customerName: current.customerName || accountUser?.name || '',
      email: current.email || accountUser?.email || ''
    }));
  }, [accountUser?.email, accountUser?.name]);

  useEffect(() => {
    const loadPricing = async () => {
      try {
        const fallbackPlans = getFallbackPlanDetails(market);
        setPricingLoading(true);
        setPricingBlocked(false);
        setServerPlanDetails(fallbackPlans);
        const res = await api.get(`/payment/plans?market=${market}`);
        const nextPlans = mapPlansById(res.data?.plans || [], fallbackPlans);

        if (nextPlans.monthly?.amount && nextPlans.yearly?.amount) {
          setServerPlanDetails((prev) => ({
            ...prev,
            ...nextPlans
          }));
          const missingRecurring = Object.values(nextPlans)
            .filter((item) => item.checkoutType !== 'one_time' && !item.subscriptionReady)
            .map((item) => item.label);
          const readinessWarning = missingRecurring.length
            ? `${missingRecurring.join(', ')} checkout needs Razorpay ${market === 'global' ? 'USD' : 'INR'} subscription plan IDs before recurring billing can start.`
            : '';
          setPricingWarning(getPricingNotice({
            warnings: res.data?.warnings || [],
            readinessWarning,
            market
          }));
        } else {
          setPricingWarning('Backend did not return both monthly and yearly checkout prices.');
          setPricingBlocked(true);
        }
      } catch {
        setPricingWarning('Could not verify live checkout pricing from the backend. Please retry before taking payments.');
        setPricingBlocked(true);
      } finally {
        setPricingLoading(false);
      }
    };

    loadPricing();
  }, [market]);

  useEffect(() => {
    const loadSubscription = async () => {
      try {
        const res = await api.get('/payment/subscription/status');
        setSubscriptionStatus(res.data?.subscription || null);
        if (res.data?.user) {
          localStorage.setItem('user', JSON.stringify(res.data.user));
          setAccountUser(res.data.user);
        }
      } catch {
        setSubscriptionStatus(null);
      }
    };

    loadSubscription();
  }, []);

  useEffect(() => {
    const loadEarlyAccessStatus = async () => {
      try {
        const res = await api.get('/payment/early-access/status');
        setEarlyAccessStatus(res.data || null);
        if (res.data?.user) {
          localStorage.setItem('user', JSON.stringify(res.data.user));
          setAccountUser(res.data.user);
        }
      } catch {
        setEarlyAccessStatus(null);
      }
    };

    loadEarlyAccessStatus();
  }, []);

  const fallbackPlanDetails = getFallbackPlanDetails(market);
  const freeAccessState = getFreeAccessState(accountUser);
  const freeAccessActive = freeAccessState.active;
  const alternateMarket = market === 'global' ? 'india' : 'global';
  const alternatePlanDetails = getFallbackPlanDetails(alternateMarket);
  const choice = useFestiveMethod(serverPlanDetails[getSafePlan(plan)] || fallbackPlanDetails[getSafePlan(plan)]);
  const current = choice.price;
  const currentPlanReady = current.checkoutType === 'one_time' || current.subscriptionReady;
  const checkoutDisabled = loading || pricingLoading || pricingBlocked || !currentPlanReady;
  const earlyAccessAlreadyUsed = Boolean(accountUser?.earlyAccessUsedAt);
  const earlyAccessClosed = earlyAccessStatus?.enabled === false || Number(earlyAccessStatus?.seatsRemaining || 0) <= 0;
  const activePlanLabel = getPlanLabel(accountUser);
  const earlyAccessDisabled = accountUser?.freeForever || freeAccessActive || earlyAccessLoading || loading || hasProAccess(accountUser) || earlyAccessAlreadyUsed || earlyAccessClosed;
  const earlyAccessButtonLabel = accountUser?.freeForever && !hasProAccess(accountUser) ? 'Free Forever included' : freeAccessActive
    ? `${freeAccessState.daysLeft || 30} Days Left`
    : hasProAccess(accountUser)
    ? `${activePlanLabel} Active`
    : earlyAccessAlreadyUsed
      ? 'Early Access Already Used'
      : earlyAccessClosed
        ? 'Early Access Seats Filled'
        : earlyAccessLoading
          ? 'Activating Early Access...'
          : `Activate ${earlyAccessStatus?.days || 30}-Day Free Access`;
  const selectPlan = (nextPlan) => {
    const safePlan = getSafePlan(nextPlan);
    localStorage.setItem("plan", safePlan);
    setPlan(safePlan);
    trackEvent('select_subscription_plan', {
      plan: safePlan,
      market,
      value: Number(serverPlanDetails[safePlan]?.amount || fallbackPlanDetails[safePlan].amount),
      currency: serverPlanDetails[safePlan]?.currency || fallbackPlanDetails[safePlan].currency || 'INR'
    });
  };

  const selectMarket = (nextMarket) => {
    const safeMarket = getSafeMarket(nextMarket);
    localStorage.setItem('billingMarket', safeMarket);
    setMarket(safeMarket);
    setServerPlanDetails(getFallbackPlanDetails(safeMarket));
    trackEvent('select_billing_market', { market: safeMarket });
  };

  const selectSetupService = (serviceId) => {
    const safeService = getSafeSetupService(serviceId);
    setSetupServiceId(safeService);
    setSetupError('');
    setSetupSuccess('');
    trackEvent('select_setup_service', {
      service: safeService,
      market
    });
  };

  const updateSetupForm = (event) => {
    const { name, value } = event.target;
    setSetupForm((current) => ({
      ...current,
      [name]: value
    }));
  };

  const confirmSetupSimulationPayment = async(booking, order) => {
    const verifyRes = await api.post(`/agency/bookings/${booking._id}/verify`, {
      razorpay_order_id: order.id
    });

    setSetupSuccess(`Payment received for ${verifyRes.data?.booking?.packageName || selectedSetupOption.label}. We will contact you on WhatsApp/email for setup.`);
    setSetupLoading(false);
  };

  const handleSetupPayment = async(event) => {
    event.preventDefault();
    setSetupError('');
    setSetupSuccess('');

    const name = setupForm.customerName.trim();
    const email = setupForm.email.trim();
    const whatsapp = setupForm.whatsapp.trim();
    const problem = setupForm.problem.trim();

    if (!name || !email || !whatsapp || !problem) {
      setSetupError('Name, email, WhatsApp, and setup problem are required before payment.');
      return;
    }

    try {
      setSetupLoading(true);
      trackEvent('begin_setup_checkout', {
        service: selectedSetupOption.id,
        package_id: selectedSetupOption.packageId,
        market,
        value: Number(selectedSetupOption.amount[market] || 0),
        currency: selectedSetupOption.currency[market] || 'INR'
      });

      const bookingRes = await api.post('/agency/bookings', {
        packageId: selectedSetupOption.packageId,
        market,
        workflowType: selectedSetupOption.workflowType,
        customerName: name,
        email,
        whatsapp,
        skill: setupForm.skill.trim() || selectedSetupOption.defaultSkill,
        problem,
        targetClient: setupForm.targetClient.trim(),
        incomeGoal: setupForm.incomeGoal.trim(),
        preferredPlatform: 'LinkedIn',
        source: 'payment_page'
      });

      const booking = bookingRes.data?.booking;
      if (!booking?._id) {
        throw new Error('Setup booking was not created. Please try again.');
      }

      const orderRes = await api.post(`/agency/bookings/${booking._id}/order`);
      const { keyId, order, simulation } = orderRes.data || {};
      if (!order?.id) {
        throw new Error('Setup payment order was not created. Please contact support.');
      }

      if (simulation) {
        await confirmSetupSimulationPayment(booking, order);
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded) {
        throw new Error('Razorpay checkout failed to load. Please retry.');
      }

      const checkout = new window.Razorpay({
        key: keyId,
        amount: order.amount,
        currency: order.currency || selectedSetupOption.currency[market] || 'INR',
        name: COMPANY_SHORT_NAME,
        description: selectedSetupOption.label,
        order_id: order.id,
        prefill: {
          name,
          email,
          contact: whatsapp.replace(/\D/g, '')
        },
        notes: {
          agencySetupId: booking._id,
          packageId: selectedSetupOption.packageId,
          setupService: selectedSetupOption.id
        },
        modal: {
          ondismiss: () => {
            setSetupLoading(false);
          }
        },
        handler: async(response) => {
          try {
            const verifyRes = await api.post(`/agency/bookings/${booking._id}/verify`, {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature
            });

            setSetupSuccess(`Payment received for ${verifyRes.data?.booking?.packageName || selectedSetupOption.label}. We will contact you on WhatsApp/email for setup.`);
            trackEvent('setup_payment_success', {
              service: selectedSetupOption.id,
              package_id: selectedSetupOption.packageId,
              market,
              value: Number(booking.amount || selectedSetupOption.amount[market] || 0),
              currency: booking.currency || selectedSetupOption.currency[market] || 'INR'
            });
          } catch (verifyErr) {
            setSetupError(verifyErr?.response?.data?.message || 'Payment verification failed. Please contact support.');
          } finally {
            setSetupLoading(false);
          }
        }
      });

      checkout.open();
    } catch (err) {
      setSetupError(err?.response?.data?.message || err?.message || 'Unable to create setup payment.');
      setSetupLoading(false);
    }
  };

  const handleEarlyAccessStart = async () => {
    if (earlyAccessDisabled) return;

    try {
      setEarlyAccessLoading(true);
      const res = await api.post('/payment/early-access/start');

      if (res.data?.user) {
        localStorage.setItem('user', JSON.stringify(res.data.user));
        setAccountUser(res.data.user);
      }

      trackEvent('start_early_access', {
        value: 0,
        currency: 'INR'
      });
      alert(res.data?.message || 'Early access activated');
      window.location.href = '/client-flow';
    } catch (err) {
      alert(err?.response?.data?.message || 'Unable to activate early access');
    } finally {
      setEarlyAccessLoading(false);
    }
  };

  const handleOneTimePayment = async (selectedPlan) => {
    let checkoutOpened = false;

    try {
      setLoading(true);
      trackEvent('begin_checkout', {
        plan: selectedPlan,
        market,
        value: Number(current.amount || 0),
        currency: current.currency || 'INR',
        checkout_type: 'one_time'
      });

      const orderRes = await api.post('/payment/razorpay/order', {
        plan: selectedPlan,
        market
      });

      const keyId = orderRes.data?.keyId;
      const order = orderRes.data?.order;
      const simulation = Boolean(orderRes.data?.simulation);
      const serverPlan = orderRes.data?.plan;

      if (!order?.id) {
        throw new Error('Invalid order response');
      }

      if (serverPlan?.id) {
        setServerPlanDetails((prev) => ({
          ...prev,
          [serverPlan.id]: {
            ...prev[serverPlan.id],
            ...serverPlan,
            duration: getDurationLabel(serverPlan.durationDays, serverPlan.checkoutType)
          }
        }));
      }

      if (simulation) {
        const verifyRes = await api.post('/payment/razorpay/verify', {
          plan: selectedPlan,
          razorpay_order_id: order.id,
          razorpay_payment_id: `pay_sim_${Date.now()}`,
          razorpay_signature: 'simulation'
        });

        if (verifyRes.data?.user) {
          localStorage.setItem('user', JSON.stringify(verifyRes.data.user));
        }

        alert('Plan activated');
        window.location.href = '/client-flow';
        return;
      }

      const isLoaded = await loadRazorpayScript();

      if (!isLoaded) {
        alert('Razorpay failed to load');
        return;
      }

      const options = {
        key: keyId,
        name: COMPANY_SHORT_NAME,
        description: serverPlan?.label || current.label,
        order_id: order.id,
        amount: order.amount,
        currency: order.currency || current.currency || 'INR',
        prefill: {
          name: getUser()?.name || '',
          email: getUser()?.email || ''
        },
        modal: {
          ondismiss: function() {
            setLoading(false);
          }
        },
        handler: async function(response) {
          try {
            const verifyRes = await api.post('/payment/razorpay/verify', {
              plan: selectedPlan,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature
            });

            if (verifyRes.data?.user) {
              localStorage.setItem('user', JSON.stringify(verifyRes.data.user));
            }

            trackEvent('purchase', {
              transaction_id: response.razorpay_payment_id,
              plan: selectedPlan,
              market,
              value: Number(serverPlan?.offer?.firstAmount || serverPlan?.amount || current.amount || 0),
              currency: serverPlan?.currency || current.currency || 'INR',
              checkout_type: 'one_time'
            });

            alert('Plan activated');
            window.location.href = '/client-flow';
          } catch (verifyErr) {
            alert(verifyErr?.response?.data?.message || 'Payment verification failed');
            setLoading(false);
          }
        }
      };

      const rzp = new window.Razorpay(options);
      checkoutOpened = true;
      rzp.open();
    } catch (err) {
      alert(err?.response?.data?.message || err?.message || 'Payment failed');
    } finally {
      if (!checkoutOpened) {
        setLoading(false);
      }
    }
  };

  const handleRazorpayPayment = async () => {
    let checkoutOpened = false;
    const selectedPlan = getSafePlan(plan);
    setPlan(selectedPlan);
    localStorage.setItem("plan", selectedPlan);

    if (current.checkoutType === 'one_time') {
      await handleOneTimePayment(selectedPlan);
      return;
    }

    try {
      setLoading(true);
      trackEvent('begin_checkout', {
        plan: selectedPlan,
        market,
        value: Number(current.amount || 0),
        currency: current.currency || 'INR'
      });

      const subscriptionRes = await api.post('/payment/razorpay/subscription', {
        ...choice.fields,
        plan: selectedPlan,
        market
      });

      const keyId = subscriptionRes.data?.keyId;
      const subscription = subscriptionRes.data?.subscription;
      const simulation = Boolean(subscriptionRes.data?.simulation);
      const serverPlan = subscriptionRes.data?.plan;

      if (serverPlan?.amount !== current.amount || serverPlan?.currency !== current.currency || serverPlan?.offer?.firstAmount !== current.offer?.firstAmount) throw new Error('Price changed. Refresh to review pricing.');
      if (!subscription?.id) {
        throw new Error("Invalid subscription response");
      }

      if (serverPlan?.id) {
        setServerPlanDetails((prev) => ({
          ...prev,
          [serverPlan.id]: {
            ...prev[serverPlan.id],
            ...serverPlan,
            duration: getDurationLabel(serverPlan.durationDays, serverPlan.checkoutType)
          }
        }));
      }

      if (simulation) {
        if (subscriptionRes.data?.user) {
          localStorage.setItem('user', JSON.stringify(subscriptionRes.data.user));
        }

        alert("Subscription active");
        trackEvent('purchase', {
          transaction_id: subscription.id,
          plan: selectedPlan,
          market,
          value: Number(serverPlan?.offer?.firstAmount || serverPlan?.amount || current.amount || 0),
          currency: serverPlan?.currency || current.currency || 'INR'
        });
        window.location.href = "/client-flow";
        return;
      }

      const isLoaded = await loadRazorpayScript();

      if (!isLoaded) {
        alert("Razorpay failed to load");
        return;
      }

      const options = {
        key: keyId,
        name: COMPANY_SHORT_NAME,
        description: `${serverPlan?.label || 'Pro'} Subscription`,
        ...choice.options,
        subscription_id: subscription.id,
        prefill: {
          name: getUser()?.name || '',
          email: getUser()?.email || ''
        },
        modal: {
          ondismiss: function() {
            setLoading(false);
          }
        },
        handler: async function(response) {
          try {
            const verifyRes = await api.post('/payment/razorpay/subscription/verify', {
              plan: selectedPlan,
              razorpay_subscription_id: response.razorpay_subscription_id || subscription.id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature
            });

            if (verifyRes.data?.user) {
              localStorage.setItem('user', JSON.stringify(verifyRes.data.user));
            }

            alert("Subscription active");
            trackEvent('purchase', {
              transaction_id: response.razorpay_payment_id,
              plan: selectedPlan,
              market,
              value: Number(serverPlan?.offer?.firstAmount || serverPlan?.amount || current.amount || 0),
              currency: serverPlan?.currency || current.currency || 'INR'
            });
            window.location.href = "/client-flow";
          } catch (verifyErr) {
            const verifyMessage = verifyErr?.response?.data?.message || "Subscription verification failed";
            alert(verifyMessage);
            setLoading(false);
          }
        }
      };

      const rzp = new window.Razorpay(options);
      checkoutOpened = true;
      rzp.open();
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || "Subscription failed";
      alert(msg);
    } finally {
      if (!checkoutOpened) {
        setLoading(false);
      }
    }
  };

  const handleCancelSubscription = async () => {
    if (!window.confirm('Cancel this subscription? If within 7 days of payment, you will receive a full automatic refund immediately. Otherwise, it will cancel at the end of the current billing cycle.')) return;

    try {
      setCancelLoading(true);
      const res = await api.post('/payment/razorpay/subscription/cancel', {
        cancelAtCycleEnd: true
      });

      if (res.data?.user) {
        localStorage.setItem('user', JSON.stringify(res.data.user));
      }

      setSubscriptionStatus(res.data?.subscription || subscriptionStatus);
      trackEvent('cancel_subscription_requested', {
        plan: subscriptionStatus?.plan || plan
      });
      alert(res.data?.message || 'Subscription cancellation requested.');
    } catch (err) {
      alert(err?.response?.data?.message || 'Unable to cancel subscription');
    } finally {
      setCancelLoading(false);
    }
  };

  const canCancelSubscription = subscriptionStatus?.providerSubscriptionId &&
    !['cancelled', 'cancel_scheduled', 'completed', 'expired'].includes(String(subscriptionStatus.status || '').toLowerCase());

  return <SimplePaymentCheckout
    plan={plan}
    market={market}
    plans={serverPlanDetails}
    current={current}
    choice={choice}
    pricingLoading={pricingLoading}
    pricingWarning={pricingWarning}
    pricingBlocked={pricingBlocked}
    checkoutDisabled={checkoutDisabled}
    loading={loading}
    freeAccessActive={freeAccessActive}
    freeAccessState={freeAccessState}
    subscriptionStatus={subscriptionStatus}
    canCancelSubscription={canCancelSubscription}
    cancelLoading={cancelLoading}
    onSelectPlan={selectPlan}
    onSelectMarket={selectMarket}
    onCheckout={handleRazorpayPayment}
    onCancel={handleCancelSubscription}
  />;

  return (
    <div className="premium-page min-h-screen">
      <Navbar />

      <main className="container-custom py-8 sm:py-10 md:py-16 xl:py-20">
        <div className="grid gap-8">
          <section className="reveal">
            <div className="flex items-center gap-2 mb-4">
               <span className="h-px w-8 bg-yellow-400" />
               <p className="text-[10px] font-black uppercase tracking-widest text-yellow-400">Secure Checkout</p>
            </div>
            <h1 className="text-4xl font-bold sm:text-5xl xl:text-7xl tracking-tight text-slate-900 dark:text-[#F4F4F5] mb-6 leading-none">
              ClientFlow AI is free now <br /> <span className="text-slate-500 dark:text-[#A1A1AA]">for your freelance workflow.</span>
            </h1>

            <p className="max-w-xl text-base sm:text-lg text-slate-600 dark:text-[#C4C4CC] font-medium leading-relaxed mb-8 sm:mb-10">
              All logged-in users currently get the full lead-to-payment system: find clients, send proposals, manage delivery, create invoices, and follow up pending money.
            </p>

            {freeAccessActive && (
              <div className="mb-6 rounded-[1.75rem] border border-emerald-200 bg-emerald-300/[0.08] p-5 sm:p-6">
                <p className="text-[10px] font-black uppercase tracking-[0.22em] text-emerald-700 dark:text-[#6EE7B7]">30-day free access is active</p>
                <h2 className="mt-2 text-2xl font-black text-slate-900 dark:text-[#F4F4F5]">
                  You have {freeAccessState.daysLeft || 30} day{(freeAccessState.daysLeft || 30) === 1 ? '' : 's'} left.
                </h2>
                <p className="mt-2 max-w-2xl text-sm font-semibold leading-relaxed text-slate-700 dark:text-[#C4C4CC]">
                  Use the full software workflow during this window. Paid 1-on-1 Managed Setup is also available if a user wants hands-on setup help.
                </p>
                <Link to="/client-flow" className="mt-5 inline-flex rounded-2xl bg-emerald-300 px-6 py-3 text-sm font-black uppercase tracking-widest text-slate-950 dark:text-[#F4F4F5] transition hover:bg-emerald-200">
                  Open Free Workspace
                </Link>
              </div>
            )}

            <div className="mb-6 rounded-[1.75rem] border border-indigo-500/20 bg-indigo-500/[0.06] p-5 sm:p-6">
              <p className="text-[10px] font-black uppercase tracking-[0.22em] text-indigo-400">Software Access & Billing</p>
              <h2 className="mt-2 text-2xl font-black text-slate-900 dark:text-[#F4F4F5]">
                Pro Software Plans
              </h2>
              <p className="mt-2 max-w-2xl text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                Free Forever includes 3 clients and 5 invoices per month. Both Pro plans include unlimited clients and invoices, recurring billing, automatic reminders and custom logos.
              </p>
            </div>

            <div className="mb-6 grid gap-3 sm:grid-cols-2">
              {[
                ['india', 'India billing', 'INR checkout with cards, UPI, and Razorpay subscriptions.', planDetails.monthly],
                ['global', 'International billing', 'USD checkout for customers outside India using supported global cards.', globalPlanDetails.monthly]
              ].map(([id, title, text, price]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => selectMarket(id)}
                  className={`rounded-2xl border p-4 text-left transition-all ${
                    market === id
                      ? 'border-indigo-200 bg-indigo-50 text-slate-900 dark:text-[#F4F4F5]'
                      : 'border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] text-slate-600 dark:text-[#C4C4CC] hover:border-slate-200 dark:border-[#38383F] hover:bg-slate-100 dark:bg-[#242429] hover:text-indigo-700 dark:text-[#C7D2FE]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[10px] font-black uppercase tracking-widest">{title}</p>
                    <span className="rounded-full border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-3 py-1 text-[10px] font-black uppercase tracking-widest text-slate-900 dark:text-[#F4F4F5]">
                      {formatMoney(price.amount, price.currency)}
                    </span>
                  </div>
                  <p className="mt-2 text-xs font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">{text}</p>
                </button>
              ))}
            </div>

            <div className="mb-6 rounded-[1.75rem] border border-amber-200 bg-yellow-300/[0.08] p-5 sm:p-6">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.22em] text-amber-700 dark:text-[#FCD34D]">You are buying</p>
                  <h2 className="mt-2 text-2xl font-black text-slate-900 dark:text-[#F4F4F5]">
                    {current.label} for {pricingLoading ? 'live price check' : formatMoney(current.amount, current.currency)}
                  </h2>
                  <p className="mt-2 text-sm font-semibold leading-relaxed text-slate-700 dark:text-[#C4C4CC]">
                    Free Forever includes PDFs and payment tracking. Upgrade when you need more.
                  </p>
                  {market === 'global' && (
                    <p className="mt-3 text-xs font-bold leading-relaxed text-indigo-700 dark:text-[#C7D2FE]/80">
                      International checkout needs international payments enabled on your Razorpay account. USD recurring subscriptions also need USD plan IDs in Render.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleRazorpayPayment}
                  disabled={checkoutDisabled}
                  className="rounded-2xl bg-yellow-400 px-6 py-4 text-sm font-black uppercase tracking-widest text-black shadow-xl shadow-yellow-950/20 transition-all hover:-translate-y-0.5 hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {pricingLoading ? 'Checking Price' : loading ? 'Opening Checkout' : currentPlanReady ? (freeAccessActive ? 'Upgrade to Pro Now' : 'Buy Now') : 'Setup Required'}
                </button>
              </div>

              <div className="mt-5 grid gap-3 md:grid-cols-3">
                {checkoutValueCards.map(([title, text]) => (
                  <div key={title} className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                    <p className="text-sm font-black text-slate-900 dark:text-[#F4F4F5]">{title}</p>
                    <p className="mt-2 text-xs font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">{text}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="mb-6 rounded-[1.75rem] border border-indigo-200 bg-cyan-300/[0.06] p-5 sm:p-6">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                <div className="max-w-2xl">
                  <p className="text-[10px] font-black uppercase tracking-[0.22em] text-indigo-700 dark:text-[#C7D2FE]">
                    Why this is different
                  </p>
                  <h2 className="mt-2 text-2xl font-black text-slate-900 dark:text-[#F4F4F5]">
                    Pro is a direct-client business system, not another freelance marketplace.
                  </h2>
                  <p className="mt-2 text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                    Upwork and Fiverr monetize marketplace transactions. ClientFlow AI should monetize the operating system freelancers use to win, manage, and collect from their own clients.
                  </p>
                </div>
                <div className="shrink-0 rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-5 py-4">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">Main revenue model</p>
                  <p className="mt-2 text-xl font-black text-slate-900 dark:text-[#F4F4F5]">Pro + Setup</p>
                </div>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {directClientValueItems.map(([title, text]) => (
                  <div key={title} className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                    <p className="text-sm font-black text-slate-900 dark:text-[#F4F4F5]">{title}</p>
                    <p className="mt-2 text-xs font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">{text}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className={`mb-6 rounded-[1.75rem] border p-5 sm:p-6 ${
              earlyIntent
                ? 'border-emerald-300/35 bg-emerald-300/[0.1]'
                : 'border-emerald-200 bg-emerald-300/[0.06]'
            }`}>
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.22em] text-emerald-700 dark:text-[#6EE7B7]">
                    Free Forever
                  </p>
                  <h2 className="mt-2 text-2xl font-black text-slate-900 dark:text-[#F4F4F5]">
                    3 clients and 5 invoices per month.
                  </h2>
                  <p className="mt-2 text-sm font-semibold leading-relaxed text-emerald-50/70">
                    Download PDFs and track payments without a card.
                  </p>
                </div>
                <div className="shrink-0">
                  <button
                    type="button"
                    onClick={handleEarlyAccessStart}
                    disabled={earlyAccessDisabled}
                    className={`w-full rounded-2xl px-5 py-4 text-sm font-black uppercase tracking-widest transition-all lg:w-auto ${
                      earlyAccessDisabled
                        ? 'cursor-not-allowed border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] text-slate-600 dark:text-[#C4C4CC]'
                        : 'bg-emerald-300 text-slate-950 dark:text-[#F4F4F5] hover:-translate-y-0.5 hover:bg-emerald-200 active:scale-95'
                    }`}
                  >
                    {earlyAccessButtonLabel}
                  </button>
                  {!accountUser?.freeForever && earlyAccessStatus && (
                    <p className="mt-3 text-center text-[10px] font-black uppercase tracking-widest text-emerald-700 dark:text-[#6EE7B7]/60">
                      {Math.max(0, Number(earlyAccessStatus.seatsRemaining || 0))} seats left
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="premium-panel p-5 sm:p-8 relative overflow-hidden group">
               <div className="absolute top-0 right-0 p-8 opacity-5 text-slate-900 dark:text-[#F4F4F5] pointer-events-none group-hover:opacity-10 transition-opacity">
                  <svg className="h-20 w-20" fill="currentColor" viewBox="0 0 24 24"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-2 16l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z" /></svg>
               </div>

               <div className="mb-8 grid gap-3 sm:grid-cols-2">
                 {Object.entries(serverPlanDetails).map(([id, details]) => (
                   <button
                     key={id}
                     type="button"
                     onClick={() => selectPlan(id)}
                     className={`rounded-xl border p-4 text-left transition-all ${
                       plan === id
                         ? 'border-amber-200 bg-amber-50 text-slate-900 dark:text-[#F4F4F5]'
                         : 'border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] text-slate-600 dark:text-[#C4C4CC] hover:border-slate-200 dark:border-[#38383F] hover:bg-slate-100 dark:bg-[#242429] hover:text-indigo-700 dark:text-[#C7D2FE]'
                     }`}
                   >
                     <p className="text-[10px] font-black uppercase tracking-widest">{details.label}</p>
                     <p className="mt-2 text-2xl font-black text-slate-900 dark:text-[#F4F4F5]">{formatMoney(details.amount, details.currency)}</p>
                     <p className="mt-1 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">
                       {freeAccessActive ? 'Free trial active' : details.duration}
                     </p>
                     {planFeatureDetails[id] && (
                       <div className="mt-4 rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-3">
                         <p className="text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">
                           {planFeatureDetails[id].title}
                         </p>
                         <p className="mt-2 text-xs font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                           {planFeatureDetails[id].fit}
                         </p>
                         <div className="mt-3 grid gap-2">
                           {planFeatureDetails[id].features.slice(0, 3).map((feature) => (
                             <p key={feature} className="text-[11px] font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                               {feature}
                             </p>
                           ))}
                         </div>
                       </div>
                     )}
                     <p className="mt-3 text-[10px] font-black uppercase tracking-widest text-indigo-700 dark:text-[#C7D2FE]/80">
                       {alternateMarket === 'global' ? 'USD option' : 'INR option'}: {formatMoney(alternatePlanDetails[id]?.amount || 0, alternatePlanDetails[id]?.currency || 'USD')}
                     </p>
                     {details.checkoutType !== 'one_time' && !details.subscriptionReady && (
                       <p className="mt-3 text-[10px] font-black uppercase tracking-widest text-amber-700 dark:text-[#FCD34D]">
                         Plan ID needed
                       </p>
                     )}
                   </button>
                 ))}
               </div>

               <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 mb-8 sm:mb-10 pb-8 sm:pb-10 border-b border-slate-200 dark:border-[#38383F]">
                  <div className="min-w-0">
                    <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-[#F4F4F5] italic mb-1">{current.label}</h2>
                    <p className="text-xs font-bold text-slate-500 dark:text-[#A1A1AA] uppercase tracking-widest leading-relaxed">{current.note}</p>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-[#F4F4F5] tracking-tight">
                      {freeAccessActive ? 'Rs 0 / $0' : pricingLoading ? 'Checking...' : formatMoney(current.amount, current.currency)}
                    </p>
                    <p className="text-[10px] font-black text-slate-500 dark:text-[#A1A1AA] uppercase tracking-widest mt-1">
                      {freeAccessActive ? 'Current software price' : 'Subscription Price'}
                    </p>
                  </div>
               </div>

               {planFeatureDetails[getSafePlan(plan)] && (
                 <div className="mb-8 rounded-[1.5rem] border border-amber-200 bg-yellow-300/[0.05] p-5">
                   <p className="text-[10px] font-black uppercase tracking-[0.22em] text-amber-700 dark:text-[#FCD34D]">
                     {planFeatureDetails[getSafePlan(plan)].title}
                   </p>
                   <p className="mt-2 text-sm font-semibold leading-relaxed text-slate-700 dark:text-[#C4C4CC]">
                     {planFeatureDetails[getSafePlan(plan)].fit}
                   </p>
                   <div className="mt-4 grid gap-3">
                     {planFeatureDetails[getSafePlan(plan)].features.map((feature) => (
                       <p key={feature} className="text-xs font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                         {feature}
                       </p>
                     ))}
                   </div>
                 </div>
               )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 md:gap-8 text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">
                  {proValueItems.map((item) => (
                    <div key={item} className="flex items-center gap-4 group/item">
                       <div className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" />
                       <p className="group-hover:text-indigo-700 dark:text-[#C7D2FE] transition-colors">{item}</p>
                    </div>
                  ))}
                </div>
            </div>
          </section>

          <aside className="reveal reveal-delay-1 h-fit">
            <div className="premium-panel p-5 sm:p-8 xl:p-10">
               <div className="inline-flex items-center gap-2 px-2 py-1 rounded-md bg-slate-100 dark:bg-[#242429] border border-slate-200 dark:border-[#38383F] mb-8">
                 <p className="text-[10px] uppercase tracking-widest font-black text-slate-600 dark:text-[#C4C4CC]">Payment Summary</p>
               </div>

                <div className="space-y-6 mb-10">
                  <div className="flex flex-col gap-1 sm:flex-row sm:justify-between sm:items-center text-sm font-bold">
                    <span className="text-slate-500 dark:text-[#A1A1AA] uppercase tracking-widest">
                      {current.checkoutType === 'one_time' ? 'One-Time Plan' : 'Recurring Plan'}
                    </span>
                    <span className="text-slate-900 dark:text-[#F4F4F5]">{freeAccessActive ? 'Free now' : pricingLoading ? 'Checking...' : formatMoney(current.amount, current.currency)}</span>
                  </div>
                  <div className="flex flex-col gap-1 sm:flex-row sm:justify-between sm:items-center text-sm font-bold">
                    <span className="text-slate-500 dark:text-[#A1A1AA] uppercase tracking-widest">Payment Processing</span>
                    <span className="text-emerald-400 italic">{market === 'global' ? 'Global card' : 'Included'}</span>
                  </div>
                  <div className="pt-6 border-t border-slate-200 dark:border-[#38383F] flex flex-col items-end">
                    <p className="text-[10px] font-black text-slate-500 dark:text-[#A1A1AA] uppercase tracking-[0.2em] mb-2">Plan Amount</p>
                    <p className="text-4xl sm:text-5xl font-black text-slate-900 dark:text-[#F4F4F5] tracking-tight">
                      {freeAccessActive ? 'Free' : pricingLoading ? '--' : formatMoney(current.amount, current.currency)}
                    </p>
                    <p className="text-xs font-bold text-slate-600 dark:text-[#C4C4CC] mt-2">{freeAccessActive ? `${freeAccessState.daysLeft || 30} days left` : current.duration}</p>
                  </div>
               </div>

               {subscriptionStatus && (
                 <div className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                   <p className="text-[10px] font-black uppercase tracking-widest text-emerald-700 dark:text-[#6EE7B7]">Current Subscription</p>
                   <p className="mt-2 text-sm font-bold text-slate-900 dark:text-[#F4F4F5]">
                     {subscriptionStatus.plan} / {subscriptionStatus.status}
                   </p>
                   {subscriptionStatus.currentEnd && (
                     <p className="mt-2 text-xs font-bold text-emerald-700 dark:text-[#6EE7B7]/80">
                       Current access until {new Date(subscriptionStatus.currentEnd).toLocaleDateString('en-IN')}
                     </p>
                   )}
                 </div>
               )}

               <button
                 onClick={handleRazorpayPayment}
                 disabled={checkoutDisabled}
                 className="btn btn-primary w-full py-5 text-lg shadow-xl shadow-black/20 hover:-translate-y-0.5 active:scale-[0.98] transition-all"
               >
                 {pricingLoading
                   ? 'Verifying Price...'
                   : freeAccessActive
                     ? 'Open Free Workspace'
                     : loading
                     ? 'Starting Checkout...'
                     : !currentPlanReady
                       ? 'Checkout Setup Needed'
                       : current.checkoutType === 'one_time'
                         ? `Pay ${market === 'global' ? 'Internationally' : 'Once'} with Razorpay`
                         : market === 'global'
                           ? 'Buy Pro with Global Card'
                           : 'Buy Pro with Razorpay'}
               </button>

               <button
                 type="button"
                 onClick={handleEarlyAccessStart}
                 disabled={earlyAccessDisabled}
                 className={`mt-3 w-full rounded-2xl border border-slate-200 dark:border-[#38383F] px-5 py-4 text-sm font-black text-slate-900 dark:text-[#F4F4F5] transition-all ${
                   earlyAccessDisabled
                     ? 'cursor-not-allowed bg-slate-50 dark:bg-[#161619] opacity-60'
                     : 'bg-slate-50 dark:bg-[#161619] hover:bg-slate-50 dark:bg-[#161619] active:scale-[0.98]'
                 }`}
               >
                 {earlyAccessButtonLabel}
               </button>

               {pricingWarning && (
                 <div className={`mt-4 rounded-2xl border p-4 text-sm font-bold ${
                   pricingBlocked
                     ? 'border-rose-200 bg-rose-50 text-rose-700 dark:text-[#FCA5A5]'
                     : 'border-amber-200 bg-amber-50 text-amber-700 dark:text-[#FCD34D]'
                 }`}>
                   {pricingWarning}
                 </div>
               )}

               <div className="mt-6 rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                 <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Billing Support</p>
                 <p className="mt-2 text-xs font-bold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                   Cancel from here when a Razorpay subscription is active. Refunds are reviewed by support and processed through Razorpay when approved.
                 </p>
                 <div className="mt-4 grid gap-3">
                   {canCancelSubscription && (
                     <button
                       type="button"
                       onClick={handleCancelSubscription}
                       disabled={cancelLoading}
                       className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[10px] font-black uppercase tracking-widest text-rose-700 dark:text-[#FCA5A5] transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                     >
                       {cancelLoading ? 'Cancelling...' : 'Cancel Renewal'}
                     </button>
                   )}
                   <a
                     href={`mailto:${SUPPORT_EMAIL}?subject=ClientFlow AI refund or billing support`}
                     className="rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-4 py-3 text-center text-[10px] font-black uppercase tracking-widest text-slate-900 dark:text-[#F4F4F5] transition hover:bg-slate-50 dark:bg-[#161619]"
                   >
                     Request Refund Support
                   </a>
                 </div>
               </div>

               <div className="mt-8 flex items-center justify-center gap-4 opacity-30 grayscale hover:grayscale-0 hover:opacity-100 transition-all duration-500">
                  <img src="https://cdn.razorpay.com/static/assets/badgetext.png" alt="Razorpay Secure" className="h-6" />
               </div>
            </div>

             <div className="mt-8 p-8 rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619]">
                <p className="text-[10px] font-bold text-slate-500 dark:text-[#A1A1AA] leading-relaxed uppercase tracking-widest text-center">
                  Stay on Free Forever or choose monthly or annual Pro.
                </p>
             </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
