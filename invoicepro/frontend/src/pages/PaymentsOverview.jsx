import FestivePrice from '../components/FestivePrice';
import PlanComparison from '../components/PlanComparison';
import { usePlanPrices } from '../utils/usePlanPrices';
import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { getFreeAccessState, getUser, hasProAccess, isLoggedIn, setPostLoginRedirect } from '../utils/auth';
import useDocumentMeta from '../utils/useDocumentMeta';
import { COMPANY_NAME, SUPPORT_EMAIL } from '../utils/company';
import { trackCtaClick } from '../utils/analytics';

const markets = {
  india: {
    label: 'India billing',
    detail: 'INR checkout with Razorpay, UPI, cards, and supported Indian payment methods.',
    setupStart: 'Rs 999',
    automationStart: 'Rs 1,499',
    teamSetup: 'Rs 4,999',
    enterpriseSeat: 'Rs 299/user'
  },
  global: {
    label: 'International billing',
    detail: 'USD checkout for users outside India when international payments are enabled.',
    setupStart: '$19',
    automationStart: '$29',
    teamSetup: '$99',
    enterpriseSeat: '$5/user'
  }
};

const getSafeMarket = (value) => (
  String(value || '').toLowerCase() === 'global' ? 'global' : 'india'
);

const paymentOptions = [
  {
    id: 'free',
    label: 'Free Forever',
    badge: 'NO EXPIRY',
    title: 'Manage your first 3 clients',
    detail: 'Save 3 clients, create 5 invoices each month, download PDFs and track payments.',
    bestFor: 'New users testing ClientFlow AI before committing to a paid software plan.',
    cta: 'Start Free Forever',
    tone: 'sky',
    points: [
      '5 invoices per calendar month',
      'Download invoice PDFs',
      'Track payments and outstanding balances'
    ]
  },
  {
    id: 'monthly',
    label: 'Pro Monthly',
    badge: 'POPULAR',
    title: 'Monthly flexible access',
    detail: 'Unlimited clients and invoices, recurring invoices, automated reminders and custom branding.',
    bestFor: 'Active freelancers who want complete flexibility with monthly billing.',
    cta: 'Get Pro Monthly',
    tone: 'yellow',
    points: [
      'AI proposal writer and invoice tools',
      'Unlimited GST invoices, Razorpay links & payment reminders',
      'Recurring invoices and your own invoice logo'
    ]
  },
  {
    id: 'yearly',
    label: 'Pro Annual',
    badge: 'ANNUAL',
    title: 'Yearly stable workflow',
    detail: 'All Pro Monthly features, billed annually.',
    bestFor: 'Established freelancers and small studios managing recurring retainers.',
    cta: 'Get Pro Annual',
    tone: 'emerald',
    points: [
      '12 full months of Pro workspace access',
      'One annual billing cycle',
      'Best for retainer invoicing, long projects & stable income tracking'
    ]
  }
];

const whyPay = [
  ['Recover delayed money', 'If one pending invoice gets collected faster, Pro can be worth more than the monthly price.'],
  ['Close deals faster', 'Cleaner proposals, deal rooms, and follow-ups reduce confusion before the client pays.'],
  ['Save business hours', 'One workspace reduces switching between notes, chat, invoices, files, and reminders.'],
  ['Look professional', 'A clear workroom, invoice, proof, and payment follow-up makes freelancers look like an agency.']
];

const checkoutSteps = [
  ['Choose payment type', 'Free Forever, Pro Monthly or Pro Annual.'],
  ['Login or signup', 'A workspace account is required so access can be attached to the correct user.'],
  ['Pay securely', 'Checkout runs through configured payment providers such as Razorpay.'],
  ['Use the workflow', 'Stay free or upgrade for unlimited clients, unlimited invoices and automation.']
];

const toneClass = {
  sky: 'border-sky-200 bg-sky-300/[0.06]',
  yellow: 'border-yellow-300/35 bg-yellow-300/[0.08]',
  emerald: 'border-emerald-200 bg-emerald-300/[0.07]',
  purple: 'border-purple-300/25 bg-purple-300/[0.06]'
};

const checkoutTypes = [
  {
    title: 'Freelance Workflow',
    label: 'Software subscription',
    detail: 'Free Forever, Pro Monthly, and Pro Annual software access.',
    path: '/payments/freelance-workflow',
    cta: 'Open Workflow Payment',
    tone: 'yellow'
  }
];

export default function PaymentsOverview() {
  const navigate = useNavigate();
  const location = useLocation();
  const loggedIn = isLoggedIn();
  const user = loggedIn ? getUser() : null;
  const isPro = hasProAccess(user);
  const freeAccessState = getFreeAccessState(user);
  const [market, setMarket] = useState(() => {
    const queryMarket = new URLSearchParams(location.search).get('market');
    return getSafeMarket(queryMarket || localStorage.getItem('billingMarket'));
  });
  const { plans, retry } = usePlanPrices(market);
  const savings = !plans?.monthly?.offer && !plans?.yearly?.offer && plans?.monthly && plans?.yearly && plans.monthly.currency === plans.yearly.currency
    ? Math.round(100 * (1 - plans.yearly.amount / (12 * plans.monthly.amount))) : 0;

  useDocumentMeta({
    title: `${COMPANY_NAME} Payment Center`,
    description: 'Simple and transparent pricing for Indian freelancers. Free Forever, Pro monthly and annual plans.',
    path: '/payments'
  });

  const updateMarket = (nextMarket) => {
    const safeMarket = getSafeMarket(nextMarket);
    localStorage.setItem('billingMarket', safeMarket);
    setMarket(safeMarket);
    trackCtaClick(`select_${safeMarket}_billing`, 'payments_page', `/payments?market=${safeMarket}`);
  };

  const startFree = () => {
    if (!loggedIn) {
      setPostLoginRedirect('/client-flow');
      trackCtaClick('payments_start_free', 'payments_page', '/signup');
      navigate('/signup');
      return;
    }

    trackCtaClick('payments_open_free_workspace', 'payments_page', '/client-flow');
    navigate('/client-flow');
  };

  const startCheckout = (planId) => {
    localStorage.setItem('plan', planId);
    localStorage.setItem('billingMarket', market);
    const checkoutPath = `/checkout/${planId}?market=${market}`;

    if (!loggedIn) {
      setPostLoginRedirect(checkoutPath);
      trackCtaClick(`payments_${planId}`, 'payments_page', '/signup');
      navigate('/signup');
      return;
    }

    trackCtaClick(`payments_${planId}`, 'payments_page', checkoutPath);
    navigate(checkoutPath);
  };

  const priceFor = (option) => {
    if (option.id === 'free') return 'Rs 0 / $0';
    const quote = plans?.[option.id];
    if (!quote) return plans ? 'Price unavailable' : 'Checking price…';
    if (option.id === 'monthly') return quote.display + '/month';
    if (option.id === 'yearly') return quote.display + '/year';
    return '';
  };

  return (
    <div className="premium-page min-h-screen">
      <Navbar />

      <main>
        <section className="border-b border-slate-200 dark:border-[#38383F] bg-white dark:bg-[#1A1A1E] py-14 sm:py-16 lg:py-20">
          <div className="container-custom responsive-heading-grid">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.24em] text-amber-700 dark:text-[#FCD34D]">Simple Freelancer Pricing</p>
              <h1 className="mt-3 text-4xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5] sm:text-5xl">
                Transparent plans. Zero hidden fees.
              </h1>
              <p className="mt-5 max-w-2xl text-base font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                New accounts get 30 days of Pro free, then Free Forever. No credit card required.
              </p>
              {(plans?.monthly?.offer || plans?.yearly?.offer) && (
                <a href="#software-plans" className="mt-5 block rounded-xl bg-emerald-100 px-4 py-3 font-bold text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100">
                  Christmas &amp; New Year offer · Save on your first Pro payment with UPI only through 5 Jan 2027 (IST). View offer ↓
                </a>
              )}
              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <button type="button" onClick={startFree} className="btn btn-primary px-7 py-4 text-sm">
                  {loggedIn ? 'Open Workspace' : 'Start 30-day Pro trial →'}
                </button>
                <a href="#software-plans" className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-7 py-4 text-center text-sm font-black uppercase tracking-widest text-slate-900 dark:text-[#F4F4F5] transition hover:bg-slate-50 dark:bg-[#161619]">
                  View Pro Plans ↓
                </a>
              </div>
            </div>

            <div className="rounded-[1.75rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-5">
              <p className="text-[10px] font-black uppercase tracking-[0.22em] text-slate-600 dark:text-[#C4C4CC]">Select Currency / Region</p>
              <div className="mt-4 grid gap-3">
                {Object.entries(markets).map(([id, option]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => updateMarket(id)}
                    className={`rounded-2xl border p-4 text-left transition-all hover:-translate-y-0.5 ${
                      market === id
                        ? 'border-yellow-300/45 bg-amber-50 dark:bg-amber-950 text-slate-900 dark:text-[#F4F4F5]'
                        : 'border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] text-slate-600 dark:text-[#C4C4CC] hover:border-slate-200 dark:border-[#38383F] hover:bg-slate-50 dark:bg-[#161619] hover:text-indigo-700 dark:text-[#C7D2FE]'
                    }`}
                  >
                    <span className="block text-sm font-black">{option.label}</span>
                    <span className="mt-1 block text-xs font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">{option.detail}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="software-plans" className="border-b border-slate-200 dark:border-[#38383F] py-14 sm:py-16 scroll-mt-10">
          <div className="container-custom">
            <div className="mb-8 max-w-3xl">
              <p className="text-[10px] font-black uppercase tracking-[0.24em] text-emerald-700 dark:text-[#6EE7B7]">Software Access Plans</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5] sm:text-4xl">
                Choose the plan that fits your business.
              </h2>
              <p className="mt-4 text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC] sm:text-base">
                Free Forever includes 3 clients and 5 invoices each month. Upgrade for unlimited invoicing and automated follow-ups.
              </p>
              {loggedIn && !user?.freeForever && freeAccessState.active && (
                <p className="mt-3 text-sm font-black text-emerald-700 dark:text-[#6EE7B7]">
                  Your free trial has {freeAccessState.daysLeft} day{freeAccessState.daysLeft === 1 ? '' : 's'} remaining.
                </p>
              )}
            </div>

            <PlanComparison />
            <div className="grid gap-5 lg:grid-cols-3">
              {paymentOptions.map((option) => (
                <div key={option.id} className={`relative flex flex-col justify-between rounded-[1.75rem] border p-6 transition-all hover:-translate-y-1 ${toneClass[option.tone] || toneClass.sky}`}>
                  <div>
                    <div className="flex items-center justify-between">
                      <p className="text-[10px] font-black uppercase tracking-[0.22em] text-slate-600 dark:text-[#C4C4CC]">{option.label}</p>
                      {option.badge && (
                        <span className="rounded-full bg-amber-50 dark:bg-amber-950 border border-amber-200 px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest text-amber-700 dark:text-[#FCD34D]">
                          {option.id === 'yearly' && savings > 0 ? 'SAVE ' + savings + '%' : option.badge}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-3 text-xl font-black leading-tight text-slate-900 dark:text-[#F4F4F5]">{option.title}</h3>
                    {plans?.[option.id]?.offer ? <FestivePrice plan={plans[option.id]} /> : <p className="mt-4 text-3xl font-black text-slate-900 dark:text-[#F4F4F5]">{priceFor(option)}</p>}
                    {plans && !plans[option.id] && option.id !== 'free' && <button type="button" onClick={retry} className="underline">Retry price check</button>}
                    <p className="mt-3 text-sm font-semibold leading-relaxed text-slate-700 dark:text-[#C4C4CC]">{option.detail}</p>
                    <p className="mt-4 rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-3 text-xs font-bold leading-relaxed text-slate-700 dark:text-[#C4C4CC]">
                      {option.id === 'yearly' && savings > 0 ? 'Save ' + savings + '% compared with 12 monthly payments.' : option.bestFor}
                    </p>
                    <div className="mt-5 grid gap-2">
                      {option.points.map((point) => (
                        <p key={point} className="text-xs font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC] flex items-center gap-2">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
                          {point}
                        </p>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => option.id === 'free' ? startFree() : startCheckout(option.id)}
                    className={`mt-6 w-full rounded-2xl px-5 py-4 text-sm font-black transition-all active:scale-95 ${
                      option.id === 'monthly'
                        ? 'bg-yellow-400 text-black hover:bg-yellow-300 shadow-lg shadow-yellow-400/10'
                        : 'border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] text-slate-900 dark:text-[#F4F4F5] hover:bg-slate-100 dark:bg-[#242429]'
                    }`}
                  >
                    {option.id === 'free'
                      ? (loggedIn ? 'Open Workspace' : 'Start 30-day Pro trial')
                      : option.id === 'monthly' && isPro && !freeAccessState.active
                        ? 'Open Workspace'
                        : option.cta}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>



        <section className="border-b border-slate-200 dark:border-[#38383F] bg-emerald-400/[0.035] py-14 sm:py-16">
          <div className="container-custom">
            <div className="mx-auto max-w-3xl text-center">
              <p className="text-[10px] font-black uppercase tracking-[0.24em] text-emerald-700 dark:text-[#6EE7B7]">Why pay?</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5] sm:text-4xl">
                The value is business control, not just buttons.
              </h2>
            </div>
            <div className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
              {whyPay.map(([title, text]) => (
                <div key={title} className="rounded-[1.5rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-5">
                  <h3 className="text-lg font-black text-slate-900 dark:text-[#F4F4F5]">{title}</h3>
                  <p className="mt-3 text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="py-14 sm:py-16">
          <div className="container-custom responsive-heading-grid">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.24em] text-amber-700 dark:text-[#FCD34D]">Payment flow</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5] sm:text-4xl">
                Simple path before checkout.
              </h2>
              <p className="mt-4 text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC] sm:text-base">
                Users should understand what they are paying for before they reach the checkout page.
              </p>
              <p className="mt-4 text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                Billing support: {SUPPORT_EMAIL}
              </p>
            </div>

            <div className="grid gap-4">
              {checkoutSteps.map(([title, text], index) => (
                <div key={title} className="rounded-[1.5rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-5">
                  <p className="text-[10px] font-black uppercase tracking-[0.22em] text-slate-500 dark:text-[#A1A1AA]">Step {index + 1}</p>
                  <h3 className="mt-2 text-lg font-black text-slate-900 dark:text-[#F4F4F5]">{title}</h3>
                  <p className="mt-2 text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
