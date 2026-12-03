import React from 'react';
import Navbar from '../../components/Navbar';
import Footer from '../../components/Footer';
import useDocumentMeta from '../../utils/useDocumentMeta';
import { COMPANY_NAME, SITE_URL } from '../../utils/company';

export default function GSTInvoiceFormatIndia() {

  useDocumentMeta(
    'GST Invoice Format India - Freelancer Guide (2026)',
    'Learn GST invoice format for freelancers in India. Includes GST fields, invoice example, and how to create invoices easily.',
    {
      path: '/blog/gst-invoice-format-india',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: 'GST Invoice Format India - Freelancer Guide (2026)',
        description: 'Learn GST invoice format for freelancers in India with required GST fields and invoice examples.',
        datePublished: '2026-05-02',
        dateModified: '2026-05-14',
        author: {
          '@type': 'Organization',
          name: COMPANY_NAME
        },
        publisher: {
          '@type': 'Organization',
          name: COMPANY_NAME,
          logo: {
            '@type': 'ImageObject',
            url: `${SITE_URL}/logo-1200.png`
          }
        },
        mainEntityOfPage: `${SITE_URL}/blog/gst-invoice-format-india`
      }
    }
  );

  return (
    <div className="premium-page min-h-screen text-slate-900 dark:text-[#F4F4F5]">
      <Navbar />

      <main className="container-custom py-16 max-w-3xl">

        <h1 className="text-4xl font-black">
          GST Invoice Format for Freelancers in India (2026)
        </h1>

        <p className="mt-4 text-slate-600 dark:text-[#C4C4CC]">
          If you're a freelancer in India, creating a GST-compliant invoice is important.
          This guide explains the correct invoice format and required fields.
        </p>

        <h2 className="mt-10 text-2xl font-bold">
          Required Fields in GST Invoice
        </h2>
        <p className="mt-3 text-slate-600 dark:text-[#C4C4CC]">
          A GST invoice must include invoice number, date, supplier details,
          GSTIN, client details, item description, tax breakdown, and total amount.
        </p>

        <h2 className="mt-10 text-2xl font-bold">
          GST Invoice Example
        </h2>
        <p className="mt-3 text-slate-600 dark:text-[#C4C4CC]">
          A typical invoice includes line items, CGST and SGST or IGST, and total payable amount.
        </p>

        <h2 className="mt-10 text-2xl font-bold">
          How to Create GST Invoice Easily
        </h2>
        <p className="mt-3 text-slate-600 dark:text-[#C4C4CC]">
          Instead of manual work, you can use tools like ClientFlow AI to generate GST invoices
          and send payment links instantly.
        </p>

        <h2 className="mt-10 text-2xl font-bold">
          Accept Payments via UPI or Razorpay
        </h2>
        <p className="mt-3 text-slate-600 dark:text-[#C4C4CC]">
          After creating invoice, share link and collect payments using UPI apps or Razorpay checkout.
        </p>

      </main>

      <Footer />
    </div>
  );
}
