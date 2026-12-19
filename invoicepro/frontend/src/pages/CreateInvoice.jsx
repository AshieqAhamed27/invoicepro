import { clientDirectory } from '../utils/clientDirectory';
import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../utils/api';
import Navbar from '../components/Navbar';
import { getUser, hasProAccess } from '../utils/auth';
import { trackEvent } from '../utils/analytics';

const currencyOptions = [
  { code: 'INR', symbol: '₹', label: 'INR (₹) - Indian Rupee' },
  { code: 'USD', symbol: '$', label: 'USD ($) - US Dollar' },
  { code: 'EUR', symbol: '€', label: 'EUR (€) - Euro' },
  { code: 'GBP', symbol: '£', label: 'GBP (£) - British Pound' },
  { code: 'AED', symbol: 'AED', label: 'AED - UAE Dirham' },
  { code: 'SGD', symbol: 'S$', label: 'SGD - Singapore Dollar' }
];

export default function CreateInvoice() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const user = getUser() || {};

  const isProposalParam = searchParams.get('type') === 'proposal';
  const isRecurringParam = searchParams.get('recurring') === 'true';

  // Form State
  const [docType, setDocType] = useState(isProposalParam ? 'proposal' : 'invoice');
  const [isRecurring, setIsRecurring] = useState(isRecurringParam);
  const [recurringFrequency, setRecurringFrequency] = useState('monthly');
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [upiId, setUpiId] = useState('');
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [items, setItems] = useState([{ name: '', price: '' }]);
  const [notes, setNotes] = useState('');

  // Optional Tax State
  const [showTax, setShowTax] = useState(false);
  const [gstRate, setGstRate] = useState('');

  // AI Prompt State
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  // Submission State
  const [submitting, setSubmitting] = useState(false);
  const [createdInvoice, setCreatedInvoice] = useState(null);
  const [copied, setCopied] = useState(false);
  const [savedClients, setSavedClients] = useState([]);

  const [scheduleNotice, setScheduleNotice] = useState('');
  const [retryFrequency, setRetryFrequency] = useState(null);
  const [retrying, setRetrying] = useState(false);

  const retrySchedule = async () => {
    if (!retryFrequency || retrying) return;
    setRetrying(true);
    try {
      const { data } = await api.post('/invoices/' + createdInvoice._id + '/retry-schedule', { frequency: retryFrequency });
      if (!data.recurringInvoice) throw new Error();
      setRetryFrequency(null);
      setScheduleNotice('Recurring schedule confirmed.');
    } catch {
      setScheduleNotice('Invoice saved. Schedule still unconfirmed. Check your recurring invoices before trying again.');
    } finally { setRetrying(false); }
  };
  const [contactsIncomplete, setContactsIncomplete] = useState(false);
  useEffect(() => {
    let active = true;
    clientDirectory().then(result => {
      if (active) {
        setSavedClients(result.clients);
        setContactsIncomplete(result.incomplete);
      }
    });
    return () => { active = false; };
  }, []);

  // Initialize with user profile settings and draft from ProposalWriter / ClientRadar
  useEffect(() => {
    if (user.upiId) {
      setUpiId(user.upiId);
    }

    try {
      const savedDraftRaw = localStorage.getItem('invoicepro_ai_invoice_draft');
      if (savedDraftRaw) {
        const draft = JSON.parse(savedDraftRaw);
        if (draft.clientName) setClientName(draft.clientName);
        if (draft.clientEmail) setClientEmail(draft.clientEmail);
        if (draft.clientPhone) setClientPhone(draft.clientPhone);
        if (draft.currency) setCurrency(draft.currency);
        if (draft.upiId) setUpiId(draft.upiId);
        if (draft.dueDate) setDueDate(draft.dueDate);
        if (Array.isArray(draft.items) && draft.items.length > 0) {
          setItems(draft.items.map(it => ({ name: it.name || it.description || '', price: it.price || it.amount || '' })));
        } else if (draft.amount) {
          setItems([{ name: draft.description || draft.serviceDescription || 'Project Scope', price: draft.amount }]);
        }
        if (draft.notes) setNotes(draft.notes);
        if (draft.documentType === 'proposal' || isProposalParam) setDocType('proposal');
        localStorage.removeItem('invoicepro_ai_invoice_draft');
      }
    } catch {}
  }, [isProposalParam]);

  // Handle Quick Date Selection
  const setQuickDueDays = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    setDueDate(d.toISOString().slice(0, 10));
  };

  // Add / Remove Item
  const handleItemChange = (index, field, value) => {
    const updated = [...items];
    updated[index][field] = value;
    setItems(updated);
  };

  const addItem = () => {
    setItems([...items, { name: '', price: '' }]);
  };

  const removeItem = (index) => {
    if (items.length <= 1) return;
    setItems(items.filter((_, i) => i !== index));
  };

  // Calculate Subtotal & Total
  const subtotal = items.reduce((sum, item) => sum + (Number(item.price) || 0), 0);
  const taxPercent = showTax ? (Number(gstRate) || 0) : 0;
  const taxAmount = (subtotal * taxPercent) / 100;
  const total = subtotal + taxAmount;

  // AI Auto-Fill Function
  const handleAiAutoFill = async (e) => {
    e?.preventDefault();
    if (!aiPrompt.trim()) {
      alert('Please enter a brief description (e.g. Website design for Rahul, ₹15,000, due in 7 days)');
      return;
    }

    try {
      setAiLoading(true);
      const res = await api.post('/ai/quick-invoice', { text: aiPrompt });
      const draft = res.data?.draft;

      if (draft) {
        if (draft.clientName) setClientName(draft.clientName);
        if (draft.clientEmail) setClientEmail(draft.clientEmail);
        if (draft.dueDate) setDueDate(draft.dueDate.slice(0, 10));
        if (draft.upiId) setUpiId(draft.upiId);
        if (draft.notes) setNotes(draft.notes);

        if (Array.isArray(draft.items) && draft.items.length > 0) {
          setItems(draft.items.map(item => ({
            name: item.name || '',
            price: item.price !== undefined ? String(item.price) : ''
          })));
        }

        if (draft.cgst || draft.sgst) {
          setShowTax(true);
          setGstRate(String((Number(draft.cgst || 0) + Number(draft.sgst || 0))));
        }

        trackEvent('ai_quick_invoice_autofill', { textLength: aiPrompt.length });
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Could not auto-fill. Please enter details manually.');
    } finally {
      setAiLoading(false);
    }
  };

  // Submit Invoice
  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!clientName.trim()) {
      alert('Please enter the client name.');
      return;
    }

    if (!clientName.trim()) {
      alert('Please enter a client name.');
      return;
    }

    if (docType === 'invoice' && isRecurring && !clientEmail.trim()) {
      alert('Enter a client email for recurring delivery, or turn off recurring to send a single invoice.');
      return;
    }
    if (!clientEmail.trim() && !clientPhone.trim()) {
      alert('Please enter either a client email or phone number.');
      return;
    }

    if (subtotal <= 0) {
      alert('Please add at least one item with a valid price.');
      return;
    }

    if (docType === 'invoice' && currency === 'INR' && !upiId.trim()) {
      alert('Please enter your UPI ID so your client can pay directly to your account.');
      return;
    }

    try {
      setSubmitting(true);
      const halfTax = taxPercent > 0 ? taxPercent / 2 : 0;

      const rawEmail = clientEmail.trim();
      const rawPhone = clientPhone.trim();

      const payload = {
        documentType: docType,
        clientName: clientName.trim(),
        clientEmail: rawEmail,
        clientPhone: rawPhone,
        currency,
        upiId: (docType === 'invoice' && currency === 'INR') ? upiId.trim() : '',
        dueDate,
        items: items.map(item => ({
          name: item.name.trim() || 'Service',
          price: Number(item.price) || 0
        })),
        amount: total,
        cgst: halfTax,
        sgst: halfTax,
        notes: notes.trim(),
        recurring: (docType === 'invoice' && isRecurring) ? { enabled: true, frequency: recurringFrequency } : undefined
      };

      const res = await api.post('/invoices', payload);
      const inv = res.data?.invoice;
      const scheduleFailed = payload.recurring?.enabled && (res.data.recurringError || !res.data.recurringInvoice);
      setRetryFrequency(scheduleFailed ? payload.recurring.frequency : null);
      setScheduleNotice(scheduleFailed ? 'Invoice saved. The schedule was not confirmed.' :
        payload.recurring?.enabled ? 'Recurring schedule created.' : '');
      if (res.data.invoiceMilestone === 1) trackEvent('first_invoice_created');
      if (res.data.invoiceMilestone === 2) trackEvent('second_invoice_created');
      setCreatedInvoice(inv);
      trackEvent('create_invoice_success', { documentType: docType });
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to create document. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const publicPayUrl = createdInvoice
    ? `${window.location.origin}/public/invoice/${createdInvoice._id}`
    : '';

  const markInvoiceShared = () => {
    try {
      const user = JSON.parse(localStorage.getItem('user') || '{}');
      const key = user?._id || user?.id || user?.email || 'default';
      localStorage.setItem(`cf_first_invoice_shared_${key}`, 'true');
    } catch { }
  };

  const copyPayLink = () => {
    if (!publicPayUrl) return;
    navigator.clipboard.writeText(publicPayUrl);
    setCopied(true);
    markInvoiceShared();
    setTimeout(() => setCopied(false), 2500);
  };

  const getWhatsAppShareUrl = () => {
    const docLabel = docType === 'proposal' ? 'proposal' : 'invoice';
    const text = `Hi ${clientName},\n\nHere is your ${docLabel} #${createdInvoice?.invoiceNumber || ''} for ${currency} ${total.toLocaleString('en-IN')}.\n\nYou can view and accept/pay it securely here:\n${publicPayUrl}\n\nThank you!`;
    const rawDigits = clientPhone ? clientPhone.replace(/\D/g, '') : '';
    // Only prepend 91 for Indian 10-digit mobile numbers without country code; preserve international numbers
    const cleanPhone = (rawDigits.length === 10 && !clientPhone.trim().startsWith('+')) ? `91${rawDigits}` : rawDigits;
    return cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#161619] text-slate-900 dark:text-[#F4F4F5] pb-20 font-sans">
      <Navbar />

      <main className="max-w-3xl mx-auto px-4 pt-8 sm:pt-12">
        {/* SUCCESS CARD (Shown immediately when invoice is created - NO CONFUSING REDIRECT) */}
        {createdInvoice ? (
          <div className="bg-white dark:bg-[#1A1A1E] rounded-3xl p-6 sm:p-10 shadow-xl border border-emerald-100 text-center animate-fade-in">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-800 rounded-2xl flex items-center justify-center mx-auto mb-5 text-2xl font-black">
              ✓
            </div>

{scheduleNotice && <p role="alert" className="mb-4 font-semibold">{scheduleNotice}
              {retryFrequency && <button type="button" className="btn btn-secondary mx-2" disabled={retrying} onClick={retrySchedule}>{retrying ? 'Checking…' : 'Retry schedule only'}</button>}
              <button className="underline" onClick={() => navigate('/recurring')}>View recurring invoices</button></p>}
            <span className="inline-block px-3 py-1 bg-emerald-50 text-emerald-700 dark:text-[#6EE7B7] text-xs font-black uppercase tracking-wider rounded-full mb-3 border border-emerald-200">
              Invoice #{createdInvoice.invoiceNumber} Ready!
            </span>

            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-[#F4F4F5] mb-2">
              Invoice Created Successfully
            </h1>

            <p className="text-sm text-slate-600 dark:text-[#C4C4CC] max-w-md mx-auto mb-6">
              Total <strong className="text-slate-900 dark:text-[#F4F4F5] font-bold">{currency} {total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong> for <strong className="text-slate-900 dark:text-[#F4F4F5] font-bold">{clientName}</strong>. Your client can scan the UPI QR code or pay via bank transfer.
            </p>

            {/* Link Box */}
            <div className="bg-slate-50 dark:bg-[#161619] rounded-2xl p-4 border border-slate-200 dark:border-[#38383F] mb-6 flex flex-col sm:flex-row items-center gap-3">
              <input
                type="text"
                readOnly
                value={publicPayUrl}
                className="w-full bg-white dark:bg-[#1A1A1E] border border-slate-200 dark:border-[#38383F] rounded-xl px-4 py-2.5 text-xs text-slate-700 dark:text-[#C4C4CC] font-mono select-all focus:outline-none"
              />
              <button
                type="button"
                onClick={copyPayLink}
                className="w-full sm:w-auto px-6 py-2.5 bg-slate-900 text-white rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-black transition-all shrink-0 active:scale-95"
              >
                {copied ? '✓ Copied!' : 'Copy Link'}
              </button>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row gap-3 justify-center mb-8">
              <a
                href={getWhatsAppShareUrl()}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  markInvoiceShared();
                  trackEvent('whatsapp_draft_opened', { source: 'create_invoice_success' });
                }}
                className="px-6 py-3.5 bg-emerald-700 text-white rounded-xl font-bold text-sm shadow-lg hover:bg-emerald-800 transition-all flex items-center justify-center gap-2 active:scale-95"
              >
                <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                  <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981z"/>
                </svg>
                Open WhatsApp draft
              </a>

              <a
                href={publicPayUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-6 py-3.5 bg-blue-600 text-white rounded-xl font-bold text-sm shadow-lg hover:bg-blue-700 transition-all flex items-center justify-center gap-2 active:scale-95"
              >
                Open Client Pay Page ↗
              </a>

              <button
                type="button"
                onClick={() => navigate(`/invoice/${createdInvoice._id}`)}
                className="px-6 py-3.5 bg-slate-100 dark:bg-[#242429] text-slate-900 dark:text-[#F4F4F5] rounded-xl font-bold text-sm border border-slate-200 dark:border-[#38383F] hover:bg-slate-200 dark:hover:bg-[#38383F] transition-all flex items-center justify-center gap-2 active:scale-95"
              >
                View / Download PDF
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setCreatedInvoice(null);
                setClientName('');
                setClientEmail('');
                setClientPhone('');
                setItems([{ name: '', price: '' }]);
                setAiPrompt('');
              }}
              className="text-xs font-bold text-slate-500 dark:text-[#A1A1AA] hover:text-slate-800 dark:text-[#F4F4F5] uppercase tracking-widest"
            >
              + Create Another Invoice
            </button>
          </div>
        ) : (
          /* MAIN FORM */
          <div className="space-y-6">
            {/* Title & Document Mode Switcher */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h1 className="text-3xl font-black text-slate-900 dark:text-[#F4F4F5] tracking-tight">
                  {docType === 'proposal' ? 'Create Proposal / Quote' : 'Create Invoice'}
                </h1>
                <p className="text-sm text-slate-500 dark:text-[#A1A1AA] mt-1">
                  {docType === 'proposal'
                    ? 'Send professional proposals with project scope. Clients review and accept with 1 click.'
                    : 'Clients scan your UPI QR to pay directly into your bank account. Zero platform cut.'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => navigate('/proposal-writer')}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-[#38383F] bg-white dark:bg-[#1A1A1E] text-xs font-bold text-slate-700 dark:text-[#C4C4CC] hover:text-indigo-700 dark:text-[#C7D2FE] hover:border-indigo-300 transition shadow-sm self-start sm:self-auto"
              >
                📝 Need a proposal? Open AI Proposal Writer →
              </button>
            </div>

            {/* AI AUTO-FILL BOX */}
            <details className="bg-gradient-to-r from-amber-500/10 via-amber-400/5 to-transparent border border-amber-200/80 rounded-2xl p-5 shadow-sm">
<summary className="mb-2 cursor-pointer font-semibold">Draft with AI (optional)</summary>
              <p className="text-xs text-slate-600 dark:text-[#C4C4CC] mb-3">
                Just type what you did in simple words. AI will automatically fill in client name, price, and dates for you!
              </p>
              <form onSubmit={handleAiAutoFill} className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="e.g. Website design for Rahul, ₹15,000, due in 7 days"
                  className="flex-1 bg-white dark:bg-[#1A1A1E] border border-slate-300 dark:border-[#71717A] rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-[#F4F4F5] focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-amber-400"
                />
                <button
                  type="submit"
                  disabled={aiLoading}
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 dark:text-[#F4F4F5] font-black text-xs uppercase tracking-wider rounded-xl transition-all shrink-0 active:scale-95 disabled:opacity-50"
                >
                  {aiLoading ? 'Auto-Filling...' : '🪄 Auto-Fill'}
                </button>
            </form>
          </details>

            {/* FORM CARD */}
            <form onSubmit={handleSubmit} className="bg-white dark:bg-[#1A1A1E] rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-200 dark:border-[#38383F] space-y-6">
              {/* Section 1: Client Details */}
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                  <h3 className="text-xs font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">1. Client Details</h3>
                  {savedClients.length > 0 && (
                    <select
                      aria-label="Select existing client"
                      defaultValue=""
                      onChange={(e) => {
                        const selected = savedClients.find((c) => (c.email || c.name) === e.target.value);
                        if (selected) {
                          setClientName(selected.name || '');
                          setClientEmail(selected.email || '');
                    setClientPhone(selected.phone || '');
                        }
                      }}
                      className="bg-slate-50 dark:bg-[#161619] border border-slate-300 dark:border-[#71717A] rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-[#C4C4CC] focus:outline-none focus:ring-2 focus:ring-slate-900"
                    >
                      <option value="">Reuse existing client...</option>
                      {savedClients.map((c, idx) => (
                        <option key={`${c.email || c.name}-${idx}`} value={c.email || c.name}>
                          {c.name}{c.email ? ` (${c.email})` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
{!hasProAccess(user) && <p className="mb-3 text-sm">Free Forever · 5 invoices per month. Resets on the 1st (India time). <button type="button" className="underline" onClick={() => navigate('/payments')}>Compare plans</button></p>}
<p className="mb-3 text-sm">Enter an email or WhatsApp number. Recurring invoices require email.</p>
{contactsIncomplete && <p role="status">Some saved contacts are unavailable. You can enter details manually.</p>}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-[#C4C4CC] mb-1.5">
                      Client Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      placeholder="e.g. Rahul Sharma"
                      className="w-full bg-slate-50 dark:bg-[#161619] border border-slate-300 dark:border-[#71717A] rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-[#F4F4F5] focus:outline-none focus:bg-white dark:bg-[#1A1A1E] focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-[#C4C4CC] mb-1.5">
                      Client Email
                    </label>
                    <input
                      type="email"
                      value={clientEmail}
                      onChange={(e) => setClientEmail(e.target.value)}
                      placeholder="e.g. rahul@example.com"
                      className="w-full bg-slate-50 dark:bg-[#161619] border border-slate-300 dark:border-[#71717A] rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-[#F4F4F5] focus:outline-none focus:bg-white dark:bg-[#1A1A1E] focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-bold text-slate-700 dark:text-[#C4C4CC]">
                        Client WhatsApp (Optional)
                      </label>
                      <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                        💬 1-Click Send
                      </span>
                    </div>
                    <input
                      type="tel"
                      value={clientPhone}
                      onChange={(e) => setClientPhone(e.target.value)}
                      placeholder="e.g. 9876543210"
                      className="w-full bg-slate-50 dark:bg-[#161619] border border-slate-300 dark:border-[#71717A] rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-[#F4F4F5] focus:outline-none focus:bg-white dark:bg-[#1A1A1E] focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Items / Services Billed */}
              <div className="pt-4 border-t border-slate-100">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xs font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">2. Service & Pricing</h3>
                  <button
                    type="button"
                    onClick={addItem}
                    className="text-xs font-bold text-emerald-600 hover:text-emerald-700 dark:text-[#6EE7B7] flex items-center gap-1"
                  >
                    + Add Another Item
                  </button>
                </div>

                <div className="space-y-3">
                  {items.map((item, index) => (
                    <div key={index} className="p-3 sm:p-0 rounded-2xl bg-slate-50/70 sm:bg-transparent border sm:border-0 border-slate-200/80 flex flex-col sm:flex-row gap-2 sm:gap-3 items-stretch sm:items-center relative">
                      <input
                        type="text"
                        required
                        value={item.name}
                        onChange={(e) => handleItemChange(index, 'name', e.target.value)}
                        placeholder="Service name (e.g. Social Media Management, Logo Design)"
                        className="flex-1 min-w-0 bg-white dark:bg-[#1A1A1E] sm:bg-slate-50 dark:bg-[#161619] border border-slate-300 dark:border-[#71717A] rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-[#F4F4F5] focus:outline-none focus:bg-white dark:bg-[#1A1A1E] focus:ring-2 focus:ring-slate-900 font-medium"
                      />
                      <div className="flex items-center gap-2">
                        <div className="flex-1 sm:w-44 flex rounded-xl border border-slate-300 dark:border-[#71717A] bg-white dark:bg-[#1A1A1E] sm:bg-slate-50 dark:bg-[#161619] focus-within:ring-2 focus-within:ring-slate-900 focus-within:bg-white dark:bg-[#1A1A1E] overflow-hidden shrink-0">
                          <span className="px-3 py-2.5 bg-slate-100 dark:bg-[#242429] border-r border-slate-200 dark:border-[#38383F] text-slate-700 dark:text-[#C4C4CC] text-xs font-bold flex items-center justify-center shrink-0 min-w-[44px]">
                            {currency === 'INR' ? '₹' : currency}
                          </span>
                          <input
                            type="number"
                            required
                            min="0"
                            step="any"
                            value={item.price}
                            onChange={(e) => handleItemChange(index, 'price', e.target.value)}
                            placeholder="0"
                            className="w-full bg-transparent px-3 py-2.5 text-sm text-slate-900 dark:text-[#F4F4F5] focus:outline-none font-bold"
                          />
                        </div>
                        {items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeItem(index)}
                            className="text-slate-600 dark:text-[#C4C4CC] hover:text-rose-500 p-2 text-lg leading-none shrink-0"
                            title="Remove item"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Section 3: Payment & Due Date */}
              <div className="pt-4 border-t border-slate-100">
                <h3 className="text-xs font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC] mb-4">3. Payout & Due Date</h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                  {/* Your UPI ID */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-[#C4C4CC] mb-1">
                      Your UPI ID for Collection {docType === 'invoice' && currency === 'INR' && '*'}
                    </label>
                    <input
                      type="text"
                      required={docType === 'invoice' && currency === 'INR'}
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="e.g. yourname@okhdfcbank or 9876543210@paytm"
                      className="w-full bg-slate-50 dark:bg-[#161619] border border-slate-300 dark:border-[#71717A] rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-[#F4F4F5] font-bold focus:outline-none focus:bg-white dark:bg-[#1A1A1E] focus:ring-2 focus:ring-slate-900 font-mono"
                    />
                    <p className="text-[11px] text-emerald-600 font-medium mt-1">
                      ✓ Clients scan the invoice QR to pay directly into this UPI ID.
                    </p>
                  </div>

                  {/* Currency */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-[#C4C4CC] mb-1">Currency</label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-[#161619] border border-slate-300 dark:border-[#71717A] rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-[#F4F4F5] font-bold focus:outline-none focus:bg-white dark:bg-[#1A1A1E] focus:ring-2 focus:ring-slate-900 cursor-pointer shadow-sm transition"
                    >
                      {currencyOptions.map((opt) => (
                        <option key={opt.code} value={opt.code} className="text-slate-900 dark:text-[#F4F4F5] bg-white dark:bg-[#1A1A1E]">
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Due Date & Quick Buttons */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-[#C4C4CC] mb-1.5">Payment Due Date</label>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <input
                      type="date"
                      required
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="w-full sm:w-auto bg-slate-50 dark:bg-[#161619] border border-slate-300 dark:border-[#71717A] rounded-xl px-4 py-2 text-sm text-slate-900 dark:text-[#F4F4F5] focus:outline-none focus:bg-white dark:bg-[#1A1A1E] focus:ring-2 focus:ring-slate-900 font-bold"
                    />
                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setQuickDueDays(0)}
                        className="px-3.5 py-2 bg-slate-100 dark:bg-[#242429] hover:bg-slate-200 text-slate-700 dark:text-[#C4C4CC] rounded-lg text-xs font-bold transition-all text-center"
                      >
                        Due Today
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuickDueDays(7)}
                        className="px-3.5 py-2 bg-slate-100 dark:bg-[#242429] hover:bg-slate-200 text-slate-700 dark:text-[#C4C4CC] rounded-lg text-xs font-bold transition-all text-center"
                      >
                        In 7 Days
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuickDueDays(15)}
                        className="px-3.5 py-2 bg-slate-100 dark:bg-[#242429] hover:bg-slate-200 text-slate-700 dark:text-[#C4C4CC] rounded-lg text-xs font-bold transition-all text-center"
                      >
                        In 15 Days
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuickDueDays(30)}
                        className="px-3.5 py-2 bg-slate-100 dark:bg-[#242429] hover:bg-slate-200 text-slate-700 dark:text-[#C4C4CC] rounded-lg text-xs font-bold transition-all text-center"
                      >
                        In 30 Days
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Optional Section: Tax & Notes */}
              <div className="pt-4 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setShowTax(!showTax)}
                    className="text-xs font-bold text-slate-500 dark:text-[#A1A1AA] hover:text-slate-800 dark:text-[#F4F4F5] flex items-center gap-1.5"
                  >
                    <span>{showTax ? '▼' : '▶'}</span>
                    <span>{showTax ? 'Hide GST / Tax' : '+ Add GST / Tax (Optional)'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setNotes(notes ? '' : 'Payment via UPI or Bank Transfer. Thank you for your business!')}
                    className="text-xs font-bold text-slate-500 dark:text-[#A1A1AA] hover:text-slate-800 dark:text-[#F4F4F5]"
                  >
                    {notes ? 'Clear Notes' : '+ Add Notes (Optional)'}
                  </button>
                </div>

                {showTax && (
                  <div className="mt-4 p-4 bg-slate-50 dark:bg-[#161619] rounded-2xl border border-slate-200 dark:border-[#38383F] max-w-xs">
                    <label className="block text-xs font-bold text-slate-700 dark:text-[#C4C4CC] mb-1">GST Rate (%)</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={gstRate}
                        onChange={(e) => setGstRate(e.target.value)}
                        placeholder="18"
                        className="w-24 bg-white dark:bg-[#1A1A1E] border border-slate-300 dark:border-[#71717A] rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-[#F4F4F5] font-bold focus:outline-none"
                      />
                      <span className="text-xs text-slate-500 dark:text-[#A1A1AA] font-medium">% (splits into CGST + SGST)</span>
                    </div>
                  </div>
                )}

                {notes !== '' && (
                  <div className="mt-4">
                    <label className="block text-xs font-bold text-slate-700 dark:text-[#C4C4CC] mb-1">Invoice Notes / Bank Details</label>
                    <textarea
                      rows="2"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="e.g. Bank: HDFC, A/C: 1234567890, IFSC: HDFC0001234"
                      className="w-full bg-slate-50 dark:bg-[#161619] border border-slate-300 dark:border-[#71717A] rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-[#F4F4F5] focus:outline-none focus:bg-white dark:bg-[#1A1A1E] focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                )}
              </div>

              {/* Optional Section: Recurring Retainer Schedule */}
              {docType === 'invoice' && (
                <div className="pt-4 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!hasProAccess(user)} checked={isRecurring}
                        onChange={(e) => setIsRecurring(e.target.checked)}
                        className="rounded border-slate-300 dark:border-[#71717A] text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                      />
                      <span className="text-xs font-bold text-slate-700 dark:text-[#C4C4CC]">🔄 Make this a Recurring Retainer Schedule (Pro)</span>
                    </label>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-[#A1A1AA]">
                    On each billing date, ClientFlow AI automatically generates the next invoice and emails it to the client if email delivery is enabled (or saves it for you to review and share).
                  </p>
                  {isRecurring && (
                    <div className="mt-3 p-4 bg-indigo-50/70 border border-indigo-200 rounded-2xl flex flex-wrap items-center gap-3 text-xs">
                      <span className="font-bold text-indigo-900">Billing Frequency:</span>
                      <select
                        value={recurringFrequency}
                        onChange={(e) => setRecurringFrequency(e.target.value)}
                        className="bg-white dark:bg-[#1A1A1E] border border-indigo-200 rounded-xl px-3 py-1.5 font-bold text-slate-900 dark:text-[#F4F4F5] focus:outline-none"
                      >
                        <option value="weekly">Weekly</option>
                        <option value="biweekly">Every 2 Weeks (Bi-weekly)</option>
                        <option value="monthly">Monthly Retainer</option>
                        <option value="yearly">Yearly</option>
                      </select>
                      <span className="text-indigo-600 text-[11px]">Automatically issues a new payment link each cycle.</span>
                    </div>
                  )}
                </div>
              )}

              {/* Total & Submit Button */}
              <div className="pt-6 border-t border-slate-200 dark:border-[#38383F] flex flex-col sm:flex-row items-center justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-wider text-slate-600 dark:text-[#C4C4CC] font-bold">Total Amount</p>
                  <p className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-[#F4F4F5]">
                    {currency === 'INR' ? '₹' : currency} {total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                  {taxAmount > 0 && (
                    <p className="text-[11px] text-slate-500 dark:text-[#A1A1AA]">Includes {taxAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })} GST</p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full sm:w-auto px-8 py-4 bg-slate-900 hover:bg-black text-white font-black text-sm uppercase tracking-wider rounded-2xl shadow-xl transition-all active:scale-95 disabled:opacity-50"
                >
                  {submitting ? 'Creating Document...' : docType === 'proposal' ? 'Create Proposal & Get Link 🚀' : 'Generate Invoice & Get Pay Link 🚀'}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
