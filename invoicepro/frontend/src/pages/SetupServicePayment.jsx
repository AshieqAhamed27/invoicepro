import React, { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import api from '../utils/api';
import { getUser } from '../utils/auth';
import { COMPANY_NAME, COMPANY_SHORT_NAME, SUPPORT_EMAIL } from '../utils/company';
import { trackEvent } from '../utils/analytics';
import useDocumentMeta from '../utils/useDocumentMeta';

const loadRazorpayScript = () => new Promise((resolve) => {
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

const getSafeMarket = (value) => (
  String(value || '').toLowerCase() === 'global' ? 'global' : 'india'
);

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

const getInitialMarket = (search = '') => {
  const queryMarket = new URLSearchParams(search).get('market');
  return getSafeMarket(queryMarket || localStorage.getItem('billingMarket') || detectBillingMarket());
};

const formatMoney = (amount, currency = 'INR') => {
  const numeric = Number(amount || 0);
  if (currency === 'INR') return `Rs ${numeric.toLocaleString('en-IN')}`;
  if (currency === 'USD') return `$${numeric.toLocaleString('en-US')}`;
  return `${currency} ${numeric.toLocaleString('en-US')}`;
};

const serviceConfig = {
  agency: {
    eyebrow: 'Agency setup payment',
    title: 'Pay for Agency Setup.',
    subtitle: 'For freelancers who want the ClientFlow AI workflow set up for them.',
    description: 'Choose one setup package, share your basic details, and complete Razorpay checkout. After payment, we contact you on WhatsApp/email and start the setup.',
    path: '/payments/agency-setup',
    supportSubject: 'ClientFlow AI Agency Setup payment support',
    paymentTitle: 'Agency setup packages only.',
    paymentDetail: 'These cards are for done-for-you freelancer setup services. Software access and Pro subscription plans are separate.',
    defaultOptionId: 'growth',
    tone: 'yellow',
    options: [
      {
        id: 'starter',
        packageId: 'starter',
        workflowType: 'freelancers',
        label: 'Starter Setup',
        badge: 'Starter',
        title: 'Setup for first clear workflow',
        amount: { india: 999, global: 19 },
        currency: { india: 'INR', global: 'USD' },
        priceNote: 'one-time setup',
        detail: 'Get your offer, profile checklist, invoice/payment path, and first proposal template ready.',
        bestFor: 'New freelancers who know their skill but need a clean client-ready workflow.',
        points: [
          'Clear service offer and positioning',
          'Profile checklist and trust points',
          'Invoice and payment workflow setup',
          'One proposal template to start faster'
        ],
        defaultSkill: 'Freelancer service setup'
      },
      {
        id: 'growth',
        packageId: 'growth',
        workflowType: 'freelancers',
        label: 'Growth Setup',
        badge: 'Recommended',
        title: 'Setup for finding and closing clients',
        amount: { india: 2999, global: 59 },
        currency: { india: 'INR', global: 'USD' },
        priceNote: 'one-time setup',
        detail: 'Build the lead plan, outreach, pricing, proposal flow, Money GPS, and workspace handover.',
        bestFor: 'Freelancers ready to find clients, send proposals, and follow a 7-day action plan.',
        points: [
          'Lead source and outreach plan',
          'Proposal and pricing support',
          'Money GPS and payment follow-up setup',
          'Workspace handover with next actions'
        ],
        defaultSkill: 'Freelancer growth setup',
        recommended: true
      },
      {
        id: 'managed',
        packageId: 'managed',
        workflowType: 'agencies',
        label: 'Managed Growth',
        badge: 'Monthly support',
        title: 'Setup plus guided growth support',
        amount: { india: 4999, global: 99 },
        currency: { india: 'INR', global: 'USD' },
        priceNote: 'first month support',
        detail: 'Weekly client actions, proposal review, payment checks, and monthly growth reporting.',
        bestFor: 'Freelancers or small agencies who want guided support after the setup is created.',
        points: [
          'Weekly client action plan',
          'Proposal and follow-up review',
          'Delivery and payment workflow checks',
          'Monthly growth report and next steps'
        ],
        defaultSkill: 'Managed freelancer growth setup'
      }
    ],
    steps: [
      ['1', 'Choose package'],
      ['2', 'Fill setup intake'],
      ['3', 'Pay with Razorpay'],
      ['4', 'Receive setup plan']
    ]
  }
};

const getFieldCopy = () => ({
  targetClient: 'Target client type',
  skill: 'Your skill or service',
  incomeGoal: 'Monthly income goal',
  problem: 'What is confusing in your freelancer workflow now?'
});

export default function SetupServicePayment({ serviceType = 'agency' }) {
  const location = useLocation();
  const config = serviceConfig[serviceType] || serviceConfig.agency;
  const user = getUser() || {};
  const [market, setMarket] = useState(() => getInitialMarket(location.search));
  const [selectedOptionId, setSelectedOptionId] = useState(config.defaultOptionId);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [form, setForm] = useState({
    customerName: user.name || '',
    email: user.email || '',
    whatsapp: '',
    skill: '',
    targetClient: '',
    incomeGoal: '',
    problem: ''
  });

  const selectedOption = useMemo(
    () => config.options.find((option) => option.id === selectedOptionId) || config.options[0],
    [config.options, selectedOptionId]
  );
  const fieldCopy = getFieldCopy(serviceType);
  const theme = {
    hero: 'bg-yellow-400/[0.04]',
    eyebrow: 'text-amber-700 dark:text-[#FCD34D]',
    selected: 'border-yellow-300/45 bg-yellow-300/[0.1] shadow-2xl shadow-yellow-950/25',
    recommended: 'border-yellow-300/35 bg-yellow-300/[0.075] hover:border-yellow-300/50',
    step: 'text-amber-700 dark:text-[#FCD34D]',
    action: 'bg-yellow-400 text-black',
    submit: 'bg-yellow-400 text-black hover:bg-yellow-300'
  };
  const relatedPaymentPages = [
    { id: 'software', path: '/payments/freelance-workflow', label: 'Freelance Workflow' },
    { id: 'agency', path: '/payments/agency-setup', label: '1-on-1 Managed Setup' }
  ].filter((item) => item.id !== serviceType);

  useDocumentMeta({
    title: `${config.title} - ${COMPANY_NAME}`,
    description: config.subtitle,
    path: config.path
  });

  const selectMarket = (nextMarket) => {
    const safeMarket = getSafeMarket(nextMarket);
    localStorage.setItem('billingMarket', safeMarket);
    setMarket(safeMarket);
    trackEvent('select_setup_billing_market', { service_type: serviceType, market: safeMarket });
  };

  const updateField = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({
      ...current,
      [name]: value
    }));
  };

  const chooseOption = (optionId) => {
    setSelectedOptionId(optionId);
    window.requestAnimationFrame(() => {
      document.getElementById('setup-payment-form')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      });
    });
  };

  const confirmSimulationPayment = async(booking, order) => {
    const verifyRes = await api.post(`/agency/bookings/${booking._id}/verify`, {
      razorpay_order_id: order.id
    });

    setSuccess(`Payment received for ${verifyRes.data?.booking?.packageName || selectedOption.label}. We will contact you on WhatsApp/email for setup.`);
    setLoading(false);
  };

  const handleSubmit = async(event) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    const name = form.customerName.trim();
    const email = form.email.trim();
    const whatsapp = form.whatsapp.trim();
    const problem = form.problem.trim();

    if (!name || !email || !whatsapp || !problem) {
      setError('Name, email, WhatsApp, and setup problem are required before payment.');
      return;
    }

    try {
      setLoading(true);
      trackEvent('begin_setup_checkout', {
        service_type: serviceType,
        package_id: selectedOption.packageId,
        market,
        value: Number(selectedOption.amount[market] || 0),
        currency: selectedOption.currency[market] || 'INR'
      });

      const bookingRes = await api.post('/agency/bookings', {
        packageId: selectedOption.packageId,
        market,
        workflowType: selectedOption.workflowType,
        customerName: name,
        email,
        whatsapp,
        skill: form.skill.trim() || selectedOption.defaultSkill,
        problem,
        targetClient: form.targetClient.trim(),
        incomeGoal: form.incomeGoal.trim(),
        preferredPlatform: 'LinkedIn',
        source: `${serviceType}_payment_page`
      });

      const booking = bookingRes.data?.booking;
      if (!booking?._id) throw new Error('Setup booking was not created. Please try again.');

      const orderRes = await api.post(`/agency/bookings/${booking._id}/order`);
      const { keyId, order, simulation } = orderRes.data || {};
      if (!order?.id) throw new Error('Setup payment order was not created. Please contact support.');

      if (simulation) {
        await confirmSimulationPayment(booking, order);
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded) throw new Error('Razorpay checkout failed to load. Please retry.');

      const checkout = new window.Razorpay({
        key: keyId,
        amount: order.amount,
        currency: order.currency || selectedOption.currency[market] || 'INR',
        name: COMPANY_SHORT_NAME,
        description: selectedOption.label,
        order_id: order.id,
        prefill: {
          name,
          email,
          contact: whatsapp.replace(/\D/g, '')
        },
        notes: {
          agencySetupId: booking._id,
          setupBookingId: booking._id,
          packageId: selectedOption.packageId,
          setupService: selectedOption.id
        },
        modal: {
          ondismiss: () => setLoading(false)
        },
        handler: async(response) => {
          try {
            const verifyRes = await api.post(`/agency/bookings/${booking._id}/verify`, {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature
            });

            setSuccess(`Payment received for ${verifyRes.data?.booking?.packageName || selectedOption.label}. We will contact you on WhatsApp/email for setup.`);
            trackEvent('setup_payment_success', {
              service_type: serviceType,
              package_id: selectedOption.packageId,
              market,
              value: Number(booking.amount || selectedOption.amount[market] || 0),
              currency: booking.currency || selectedOption.currency[market] || 'INR'
            });
          } catch (verifyErr) {
            setError(verifyErr?.response?.data?.message || 'Payment verification failed. Please contact support.');
          } finally {
            setLoading(false);
          }
        }
      });

      checkout.open();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Unable to create setup payment.');
      setLoading(false);
    }
  };

  return (
    <div className="premium-page min-h-screen text-slate-900 dark:text-[#F4F4F5]">
      <Navbar />

      <main>
        <section className={`border-b border-slate-200 dark:border-[#38383F] py-14 sm:py-16 lg:py-20 ${theme.hero}`}>
          <div className="container-custom responsive-heading-grid">
            <div>
              <p className={`text-[10px] font-black uppercase tracking-[0.24em] ${theme.eyebrow}`}>
                {config.eyebrow}
              </p>
              <h1 className="mt-3 text-4xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5] sm:text-5xl">
                {config.title}
              </h1>
              <p className="mt-5 max-w-2xl text-base font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                {config.description}
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                {relatedPaymentPages.map((item) => (
                  <Link key={item.id} to={item.path} className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-5 py-3 text-center text-xs font-black uppercase tracking-widest text-slate-900 dark:text-[#F4F4F5] transition hover:bg-slate-100 dark:bg-[#242429]">
                    {item.label}
                  </Link>
                ))}
              </div>
            </div>

            <div className="rounded-[1.75rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-5">
              <p className="text-[10px] font-black uppercase tracking-[0.22em] text-slate-600 dark:text-[#C4C4CC]">Billing region</p>
              <div className="mt-4 grid gap-3">
                {[
                  ['india', 'India billing', 'Pay in INR using Razorpay-supported Indian methods.'],
                  ['global', 'International billing', 'Pay in USD when international payments are enabled in Razorpay.']
                ].map(([id, label, detail]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => selectMarket(id)}
                    className={`rounded-2xl border p-4 text-left transition-all hover:-translate-y-0.5 ${
                      market === id
                        ? 'border-yellow-300/45 bg-amber-50 text-slate-900 dark:text-[#F4F4F5]'
                        : 'border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] text-slate-600 dark:text-[#C4C4CC] hover:border-slate-200 dark:border-[#38383F] hover:bg-slate-50 dark:bg-[#161619] hover:text-indigo-700 dark:text-[#C7D2FE]'
                    }`}
                  >
                    <span className="block text-sm font-black">{label}</span>
                    <span className="mt-1 block text-xs font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">{detail}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        

        <section className="border-b border-slate-200 dark:border-[#38383F] py-14 sm:py-16">
          <div className="container-custom">
            <div className="mb-8 max-w-3xl">
              <p className="text-[10px] font-black uppercase tracking-[0.24em] text-slate-600 dark:text-[#C4C4CC]">Choose payment</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5] sm:text-4xl">{config.paymentTitle}</h2>
              <p className="mt-4 text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC] sm:text-base">
                {config.paymentDetail}
              </p>
            </div>

            <div className={`grid gap-5 ${config.options.length > 2 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
              {config.options.map((option) => {
                const selected = selectedOption.id === option.id;
                const amount = formatMoney(option.amount[market], option.currency[market]);
                const selectedClass = theme.selected;
                const idleClass = option.recommended
                  ? theme.recommended
                  : 'border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] hover:border-slate-200 dark:border-[#38383F] hover:bg-slate-50 dark:bg-[#161619]';

                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => chooseOption(option.id)}
                    className={`flex min-h-[560px] flex-col rounded-[1.75rem] border p-6 text-left transition-all hover:-translate-y-1 active:scale-[0.99] ${
                      selected ? selectedClass : idleClass
                    }`}
                  >
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-[0.24em] text-slate-600 dark:text-[#C4C4CC]">
                        {selected ? 'Selected' : option.badge}
                      </p>
                      <h3 className="mt-5 text-2xl font-black leading-tight text-slate-900 dark:text-[#F4F4F5]">
                        {option.title}
                      </h3>
                      <div className="mt-6">
                        <p className="text-4xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5]">
                          {amount}
                        </p>
                        <p className="mt-1 text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">
                          {option.priceNote}
                        </p>
                      </div>
                      <p className="mt-5 text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                        {option.detail}
                      </p>
                      <p className="mt-6 rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4 text-xs font-bold leading-relaxed text-slate-700 dark:text-[#C4C4CC]">
                        {option.bestFor}
                      </p>
                    </div>

                    <div className="mt-6 grid gap-3">
                      {option.points.map((point) => (
                        <p key={point} className="text-xs font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                          {point}
                        </p>
                      ))}
                    </div>

                    <div
                      className={`mt-auto rounded-2xl px-5 py-4 text-center text-sm font-black transition-all ${
                        selected
                          ? theme.action
                          : 'border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] text-slate-900 dark:text-[#F4F4F5]'
                      }`}
                    >
                      {selected ? `Continue with ${option.label}` : option.label}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {config.steps.map(([step, label]) => (
                <div key={step} className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                  <p className={`text-[10px] font-black uppercase tracking-widest ${theme.step}`}>{step}</p>
                  <p className="mt-2 text-sm font-black text-slate-900 dark:text-[#F4F4F5]">{label}</p>
                </div>
              ))}
            </div>

            <form
              id="setup-payment-form"
              onSubmit={handleSubmit}
              className="mt-10 rounded-[1.75rem] border border-slate-200 dark:border-[#38383F] bg-white dark:bg-[#1A1A1E] p-5 shadow-2xl shadow-black/25 sm:p-6 lg:p-8"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.22em] text-slate-600 dark:text-[#C4C4CC]">Payment form</p>
                  <h3 className="mt-2 text-2xl font-black text-slate-900 dark:text-[#F4F4F5]">{selectedOption.label}</h3>
                  <p className="mt-2 text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                    Amount: {formatMoney(selectedOption.amount[market], selectedOption.currency[market])}
                  </p>
                </div>
                <Link to="/payments" className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-4 py-3 text-center text-[10px] font-black uppercase tracking-widest text-slate-900 dark:text-[#F4F4F5] transition hover:bg-slate-100 dark:bg-[#242429]">
                  All Payments
                </Link>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <input name="customerName" value={form.customerName} onChange={updateField} placeholder="Your name" className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-4 py-3 text-sm font-bold text-slate-900 dark:text-[#F4F4F5] outline-none placeholder:text-zinc-700 focus:border-emerald-300/50" />
                <input name="email" type="email" value={form.email} onChange={updateField} placeholder="Email" className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-4 py-3 text-sm font-bold text-slate-900 dark:text-[#F4F4F5] outline-none placeholder:text-zinc-700 focus:border-emerald-300/50" />
                <input name="whatsapp" value={form.whatsapp} onChange={updateField} placeholder="WhatsApp number" className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-4 py-3 text-sm font-bold text-slate-900 dark:text-[#F4F4F5] outline-none placeholder:text-zinc-700 focus:border-emerald-300/50" />
                <input name="targetClient" value={form.targetClient} onChange={updateField} placeholder={fieldCopy.targetClient} className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-4 py-3 text-sm font-bold text-slate-900 dark:text-[#F4F4F5] outline-none placeholder:text-zinc-700 focus:border-emerald-300/50" />
                <input name="skill" value={form.skill} onChange={updateField} placeholder={fieldCopy.skill} className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-4 py-3 text-sm font-bold text-slate-900 dark:text-[#F4F4F5] outline-none placeholder:text-zinc-700 focus:border-emerald-300/50" />
                <input name="incomeGoal" value={form.incomeGoal} onChange={updateField} placeholder={fieldCopy.incomeGoal} className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-4 py-3 text-sm font-bold text-slate-900 dark:text-[#F4F4F5] outline-none placeholder:text-zinc-700 focus:border-emerald-300/50" />
                <textarea name="problem" value={form.problem} onChange={updateField} placeholder={fieldCopy.problem} rows={5} className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-4 py-3 text-sm font-bold text-slate-900 dark:text-[#F4F4F5] outline-none placeholder:text-zinc-700 focus:border-emerald-300/50 sm:col-span-2" />
              </div>

              {error && (
                <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700 dark:text-[#FCA5A5]">
                  {error}
                </div>
              )}
              {success && (
                <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-700 dark:text-[#6EE7B7]">
                  {success}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className={`mt-5 w-full rounded-2xl px-6 py-4 text-sm font-black uppercase tracking-widest transition-all disabled:cursor-not-allowed disabled:opacity-60 ${theme.submit}`}
              >
                {loading ? 'Opening Razorpay...' : `Pay ${formatMoney(selectedOption.amount[market], selectedOption.currency[market])}`}
              </button>

              <p className="mt-4 text-center text-xs font-semibold leading-relaxed text-slate-500 dark:text-[#A1A1AA]">
                Need help before paying? Email {SUPPORT_EMAIL}.
              </p>
            </form>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
