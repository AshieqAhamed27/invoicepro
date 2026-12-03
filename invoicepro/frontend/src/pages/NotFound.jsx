import React from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import { isLoggedIn } from '../utils/auth';
import useDocumentMeta from '../utils/useDocumentMeta';

export default function NotFound() {
  const loggedIn = isLoggedIn();

  useDocumentMeta(
    'Page Not Found | ClientFlow AI',
    'This ClientFlow AI page does not exist or has moved.',
    { robots: 'noindex, follow' }
  );

  const primaryHref = loggedIn ? '/dashboard' : '/';
  const primaryLabel = loggedIn ? 'Back to Dashboard' : 'Back Home';
  const secondaryHref = loggedIn ? '/create-invoice' : '/login';
  const secondaryLabel = loggedIn ? 'Create Invoice' : 'Sign In';

  return (
    <div className="premium-page min-h-screen text-slate-900 dark:text-[#F4F4F5] selection:bg-yellow-400 selection:text-black">
      <Navbar />

      <main className="container-custom py-12 sm:py-20 md:py-28">
        <section className="premium-panel relative overflow-hidden p-6 sm:p-10 lg:p-14">
          <div className="absolute -top-24 right-0 h-80 w-80 rounded-full bg-amber-50 blur-[140px]" />
          <div className="absolute -bottom-32 left-0 h-96 w-96 rounded-full bg-emerald-50 blur-[160px]" />

          <div className="relative max-w-2xl">
            <p className="text-[10px] font-black uppercase tracking-[0.35em] text-slate-500 dark:text-[#A1A1AA]">
              Error 404
            </p>

            <h1 className="mt-5 text-4xl sm:text-6xl font-black tracking-tight leading-[0.95] text-slate-900 dark:text-[#F4F4F5]">
              Lost in the ledger.
            </h1>

            <p className="mt-6 text-slate-600 dark:text-[#C4C4CC] font-medium leading-relaxed">
              This page does not exist or has moved. Use the shortcuts below to get back on track.
            </p>

            <div className="mt-10 flex flex-col sm:flex-row gap-4">
              <Link
                to={primaryHref}
                className="btn btn-primary px-8 py-4 rounded-2xl text-base font-black shadow-xl shadow-yellow-500/10"
              >
                {primaryLabel}
              </Link>

              <Link to={secondaryHref} className="btn btn-dark px-8 py-4 rounded-2xl text-base font-black">
                {secondaryLabel}
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
