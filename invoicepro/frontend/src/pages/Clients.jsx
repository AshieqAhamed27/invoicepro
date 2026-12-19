import { getUser, hasProAccess } from '../utils/auth';
import { clientDirectory } from '../utils/clientDirectory';
import React, { useState, useEffect } from 'react';
import api from '../utils/api';
import Navbar from '../components/Navbar';
import { Link } from 'react-router-dom';

export default function Clients() {
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);

  const [attempt, setAttempt] = useState(0);
  const [incomplete, setIncomplete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    setLoading(true);
    clientDirectory().then(result => {
      if (!active) return;
      setClients(result.clients);
      setIncomplete(result.incomplete);
      setLoading(false);
    });
    return () => { active = false; };
  }, [attempt]);

  async function addClient(event) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const name = form.elements.namedItem('name').value.trim();
    const email = form.elements.namedItem('email').value.trim().toLowerCase();
    if (!name) return setMessage('Enter a client name.');
    if (clients.some(c => c.email?.toLowerCase() === email)) return setMessage('This client is already listed.');
    setSaving(true);
    try {
      const { data } = await api.post('/clients', { name, email });
      setClients(list => [data, ...list]);
      form.reset();
      setMessage('Client saved. Choose this client when creating an invoice.');
    } catch (err) { setMessage(err.response?.data?.message || 'Could not save the client. Check your connection and retry.'); }
    finally { setSaving(false); }
  }

  return (
    <div className="premium-page min-h-screen">
      <Navbar />

      <main className="container-custom py-8 sm:py-10 md:py-16">
        <div className="reveal mb-12 flex flex-col items-start gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2 mb-4">
               <span className="h-px w-8 bg-emerald-600" />
               <p className="text-[10px] font-black uppercase tracking-widest text-emerald-700 dark:text-[#6EE7B7]">Client Directory</p>
            </div>
            <h1 className="text-4xl font-bold sm:text-5xl tracking-tight text-slate-900 dark:text-[#F4F4F5] mb-2">
              Clients
            </h1>
            <p className="text-lg text-slate-600 dark:text-[#C4C4CC] font-medium leading-relaxed">
              Saved contacts and clients you have invoiced.
              {getUser()?.freeForever && !hasProAccess() && <span className="block mt-2">Free Forever includes 3 clients across your directory and invoices. <Link className="underline" to="/payments">Compare plans</Link></span>}
            </p>
          </div>
          
          <Link to="/create-invoice" className="btn btn-primary w-full px-8 py-4 rounded-2xl shadow-xl shadow-indigo-500/15 font-black uppercase tracking-widest text-xs sm:w-auto">
             Create Invoice
          </Link>
        </div>

        {!loading && incomplete && <p role="alert" className="mb-4">Some client records could not be loaded. <button className="underline" onClick={() => setAttempt(n => n + 1)}>Retry</button></p>}
        {!loading && !incomplete && <details className="premium-panel mb-6 p-4">
          <summary className="font-semibold cursor-pointer">Add client</summary>
          <form onSubmit={addClient} className="mt-3 grid sm:grid-cols-3 gap-3 items-end">
            <label>Name<input required name="name" className="input w-full" /></label>
            <label>Email<input required type="email" name="email" className="input w-full" /></label>
            <button disabled={saving} className="btn btn-primary">{saving ? 'Saving…' : 'Save client'}</button>
          </form>
          <p role="status">{message}</p>
        </details>}
        {loading ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
             {[1,2,3].map(i => (
                <div key={i} className="h-48 rounded-[2rem] bg-slate-200/70 border border-slate-200 dark:border-[#38383F] animate-pulse" />
             ))}
          </div>
        ) : incomplete && !clients.length ? null : !Array.isArray(clients) || clients.length === 0 ? (
          <div className="premium-panel p-8 text-center sm:p-12 lg:p-20">
            <h2 className="text-2xl font-black text-slate-900 dark:text-[#F4F4F5] mb-2">No Clients Yet</h2>
            <p className="text-slate-600 dark:text-[#C4C4CC] font-medium mb-8">Add a contact above or create your first invoice.</p>
            <Link to="/create-invoice" className="btn btn-secondary py-4 px-10 rounded-2xl">Create First Invoice</Link>
          </div>
        ) : (
          <div className="reveal reveal-delay-1 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {Array.isArray(clients) && clients.map((client) => (
              <div 
                key={client._id}
                className="group premium-panel p-5 sm:p-8 hover:-translate-y-1 transition-all hover:border-emerald-500/30 relative overflow-hidden"
              >
                <div className="absolute top-0 right-0 p-6 opacity-[0.04] group-hover:opacity-[0.1] transition-opacity pointer-events-none grayscale text-slate-900 dark:text-[#F4F4F5]">
                   <svg className="h-16 w-16" fill="currentColor" viewBox="0 0 24 24">
                     <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z" />
                   </svg>
                </div>
                
                <h3 className="text-2xl font-black text-slate-900 dark:text-[#F4F4F5] italic truncate mb-1">
                  {client.name || 'Anonymous'}
                </h3>

                <p className="break-all text-sm font-bold text-emerald-700 dark:text-[#6EE7B7] lowercase tracking-tight mb-8">
                  {client.email}
                </p>

                <div className="space-y-4">
                   <div className="flex justify-between items-center bg-slate-50 dark:bg-[#161619] p-3 rounded-xl border border-slate-200 dark:border-[#38383F]">
                      <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">
                        Lifetime Billed
                      </span>
                      <span className="text-sm font-black text-slate-900 dark:text-[#F4F4F5]">
                        Rs {Number(client.totalInvoiced || 0).toLocaleString()}
                      </span>
                   </div>

                   <div className="flex justify-between items-center p-3">
                      <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">
                        Invoices
                      </span>
                      <span className="text-sm font-black text-slate-700 dark:text-[#C4C4CC]">
                        {client.invoiceCount || 0} issued
                      </span>
                   </div>

                   <div className="pt-4 border-t border-slate-200 dark:border-[#38383F]">
                      <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">
                        Last Billed
                      </p>
                      <p className="text-xs font-bold text-slate-600 dark:text-[#C4C4CC] mt-1">
                        {client.lastInvoiced
                          ? new Date(client.lastInvoiced).toLocaleDateString(undefined, {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric'
                            })
                          : 'N/A'}
                      </p>
                   </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
