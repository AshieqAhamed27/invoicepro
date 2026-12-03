import React from 'react';
import { Link, Navigate } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import BrandLogo from '../components/BrandLogo';
import useDocumentMeta from '../utils/useDocumentMeta';
import { trackCtaClick } from '../utils/analytics';
import { isLoggedIn } from '../utils/auth';
import { COMPANY_NAME, SITE_URL } from '../utils/company';
import { workflowModes } from '../utils/workflowModes';

export default function WorkflowMode({ modeKey }) {
  const workflow = workflowModes[modeKey];
  const loggedIn = isLoggedIn();

  if (!workflow) return <Navigate to="/" replace />;

  const pageStructuredData = {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: workflow.label,
    description: workflow.summary,
    url: `${SITE_URL}${workflow.path}`,
    provider: {
      '@type': 'Organization',
      name: COMPANY_NAME,
      url: SITE_URL
    },
    step: workflow.steps.map(([title, detail], index) => ({
      '@type': 'HowToStep',
      position: index + 1,
      name: title,
      text: detail
    }))
  };

  useDocumentMeta({
    title: `${workflow.label} | ClientFlow AI`,
    description: workflow.summary,
    path: workflow.path,
    jsonLd: pageStructuredData
  });

  const appStartPath = loggedIn ? workflow.appPath : '/signup';
  const appStartLabel = loggedIn ? 'Start this workflow' : 'Create free account';
  const agencyPath = `/agency?workflow=${workflow.key}#agency-booking`;

  return (
    <div className="premium-page min-h-screen text-slate-900 dark:text-[#F4F4F5]">
      <Navbar />

      <main>
        <section className="relative overflow-hidden border-b border-slate-200 dark:border-[#38383F]">
          <div className="absolute inset-x-0 top-0 h-72 bg-gradient-to-b from-sky-400/10 via-yellow-300/5 to-transparent" />
          <div className="container-custom responsive-split-even relative py-14 sm:py-16 lg:py-24">
            <div>
              <div className="mb-6 inline-flex items-center gap-3 rounded-full border border-sky-200 bg-sky-50 px-4 py-2">
                <span className="h-2 w-2 rounded-full bg-sky-300" />
                <span className="text-[10px] font-black uppercase tracking-[0.22em] text-sky-700 dark:text-sky-300">
                  {workflow.label}
                </span>
              </div>

              <h1 className="max-w-4xl text-4xl font-black leading-tight tracking-tight text-slate-900 dark:text-[#F4F4F5] sm:text-5xl lg:text-6xl">
                {workflow.headline}
              </h1>
              <p className="mt-5 max-w-2xl text-base font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC] sm:text-lg">
                {workflow.summary}
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link
                  to={appStartPath}
                  onClick={() => trackCtaClick(`${workflow.key}_workflow_start`, workflow.path, appStartPath)}
                  className="btn btn-primary px-7 py-4 text-center text-sm"
                >
                  {appStartLabel}
                </Link>
                <Link
                  to={agencyPath}
                  className="btn btn-secondary px-7 py-4 text-center text-sm"
                >
                  Get agency setup
                </Link>
              </div>
            </div>

            <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-white dark:bg-[#1A1A1E] p-5 shadow-2xl shadow-black/30 sm:p-6">
              <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-[#38383F] pb-5">
                <BrandLogo showText={false} markClassName="h-12 w-12" />
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-emerald-700 dark:text-[#6EE7B7]">
                  Clear path
                </span>
              </div>
              <p className="mt-5 text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                This workflow connects existing ClientFlow AI features into one role-specific path for {workflow.audience}.
              </p>
              <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-amber-700 dark:text-[#FCD34D]">Agency setup outcome</p>
                <p className="mt-2 text-sm font-black leading-relaxed text-slate-900 dark:text-[#F4F4F5]">{workflow.setupOutcome}</p>
              </div>
            </div>
          </div>
        </section>

        <section className="py-14 sm:py-16">
          <div className="container-custom">
            <div className="max-w-2xl">
              <p className="text-[10px] font-black uppercase tracking-[0.24em] text-amber-700 dark:text-[#FCD34D]">Workflow steps</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5] sm:text-4xl">
                Follow this order so the product feels simple.
              </h2>
            </div>

            <div className="mt-8 grid gap-5 lg:grid-cols-5">
              {workflow.steps.map(([title, detail, tool, path], index) => {
                const nextPath = loggedIn ? path : '/signup';

                return (
                  <div key={title} className="rounded-[1.5rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-5 transition-all hover:-translate-y-1 hover:border-amber-200">
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-yellow-300 text-sm font-black text-slate-950 dark:text-[#F4F4F5]">
                      {index + 1}
                    </span>
                    <h3 className="mt-5 text-lg font-black text-slate-900 dark:text-[#F4F4F5]">{title}</h3>
                    <p className="mt-2 text-sm font-medium leading-relaxed text-slate-600 dark:text-[#C4C4CC]">{detail}</p>
                    <p className="mt-4 text-[10px] font-black uppercase tracking-widest text-sky-700 dark:text-sky-300">{tool}</p>
                    <Link
                      to={nextPath}
                      className="mt-4 inline-flex rounded-xl border border-slate-200 dark:border-[#38383F] px-4 py-2 text-[10px] font-black uppercase tracking-widest text-slate-900 dark:text-[#F4F4F5] transition hover:bg-slate-100 dark:bg-[#242429]"
                    >
                      Open step
                    </Link>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="border-y border-slate-200 dark:border-[#38383F] bg-emerald-400/[0.035] py-14 sm:py-16">
          <div className="container-custom rounded-[2rem] border border-emerald-200 bg-emerald-300/[0.06] p-6 text-center sm:p-10">
            <h2 className="mx-auto max-w-3xl text-3xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5] sm:text-4xl">
              Want this workflow set up for you?
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-sm font-medium leading-relaxed text-slate-600 dark:text-[#C4C4CC] sm:text-base">
              ClientFlow AI Agency can set up the exact {workflow.label.toLowerCase()} with your offer, messages, proposal, project workspace, invoice, and payment flow.
            </p>
            <Link to={agencyPath} className="btn btn-primary mt-7 inline-flex px-7 py-4 text-sm">
              Book {workflow.label}
            </Link>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
