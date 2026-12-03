import React from 'react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import {
  COMPANY_LEGAL_DESCRIPTION,
  COMPANY_NAME,
  LEGAL_EFFECTIVE_DATE,
  SUPPORT_EMAIL,
  UDYAM_REGISTRATION_NUMBER
} from '../utils/company';
import useDocumentMeta from '../utils/useDocumentMeta';

const sections = [
  {
    title: 'Business operator',
    body: `${COMPANY_LEGAL_DESCRIPTION} Udyam Registration Number: ${UDYAM_REGISTRATION_NUMBER}.`
  },
  {
    title: 'Information we collect',
    body: `${COMPANY_NAME} collects the information you provide when you create an account, set up your business profile, add clients, create invoices or proposals, and contact support. This can include your name, email address, company details, client billing information, invoice line items, and payment-related events that are required to operate the product.`
  },
  {
    title: 'How we use product data',
    body: 'We use this information to deliver the service, generate invoices and public invoice links, process product access, respond to support requests, improve the product experience, and protect the platform from misuse.'
  },
  {
    title: 'Payments and third parties',
    body: 'When online payments are enabled, payment processing may be handled by third-party providers such as Razorpay. We may also rely on infrastructure, email, and hosting providers to run the product. These providers only receive the information needed for their part of the service.'
  },
  {
    title: 'Security controls',
    body: 'We use product controls such as account authentication, protected routes, admin-only access, organization roles, audit exports, backup exports, API rate limits, CORS origin checks, request IDs, and unsafe request rejection to protect normal product usage. No online service can guarantee absolute security.'
  },
  {
    title: 'AI and automation providers',
    body: 'When AI or automation features are configured, selected workflow content may be sent to configured AI, email, hosting, payment, analytics, or automation providers only as needed to deliver the requested feature. Users should avoid adding passwords, private keys, or unnecessary sensitive client information into notes, prompts, or messages.'
  },
  {
    title: 'Retention and exports',
    body: 'Organization workspaces can support audit exports and backup exports for business review. Users can also contact support for account-related data questions, correction requests, or deletion requests where applicable.'
  },
  {
    title: 'Your control over account data',
    body: 'You can update your account details, business profile, and invoice content from within the product. If you need help with account access or a support request related to your data, contact us directly.'
  },
  {
    title: 'Contact',
    body: `For privacy questions or account-related requests, email ${SUPPORT_EMAIL}.`
  }
];

export default function Privacy() {
  useDocumentMeta(
    'Privacy Policy | ClientFlow AI',
    'Read the ClientFlow AI privacy policy for account data, client records, invoices, support interactions, and payment-related information.'
  );

  return (
    <div className="premium-page min-h-screen text-slate-900 dark:text-[#F4F4F5]">
      <Navbar />

      <main className="container-custom py-10 sm:py-14 md:py-20">
        <section className="mx-auto max-w-4xl">
          <p className="text-[10px] font-black uppercase tracking-[0.24em] text-amber-700 dark:text-[#FCD34D]">Privacy Policy</p>
          <h1 className="mt-4 text-4xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5] sm:text-5xl md:text-6xl">
            Plain-language privacy information for ClientFlow AI.
          </h1>
          <p className="mt-6 max-w-3xl text-base font-medium leading-relaxed text-slate-600 dark:text-[#C4C4CC] md:text-lg">
            This page explains, at a high level, how {COMPANY_NAME} handles product data for accounts, clients,
            invoices, and support interactions.
          </p>
          <p className="mt-4 text-sm font-semibold text-slate-600 dark:text-[#C4C4CC]">Effective date: {LEGAL_EFFECTIVE_DATE}</p>

          <div className="mt-12 space-y-5">
            {sections.map((section) => (
              <div key={section.title} className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-white dark:bg-[#1A1A1E] p-5 sm:p-8">
                <h2 className="text-2xl font-black text-slate-900 dark:text-[#F4F4F5]">{section.title}</h2>
                <p className="mt-4 text-sm font-medium leading-relaxed text-slate-600 dark:text-[#C4C4CC]">{section.body}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
