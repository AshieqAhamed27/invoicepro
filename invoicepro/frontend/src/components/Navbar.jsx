import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { clearAuth, isLoggedIn, getUser, hasProAccess, getPlanLabel, setPostLoginRedirect } from '../utils/auth';
import { getThemePreference, initTheme, setTheme } from '../utils/theme';
import BrandLogo from './BrandLogo';

// ─── Core Navigation Links for Freelancers ───
const primaryAppLinks = [
  { to: '/client-flow', label: '📊 Dashboard' },
  { to: '/create-invoice', label: '📄 Invoices & QR' },
  { to: '/proposal-writer', label: '✍️ AI Proposals' },
  { to: '/clients', label: '👥 Clients' }
];

export default function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const loggedIn = isLoggedIn();
  const [menuOpen, setMenuOpen] = useState(false);
  const [toolsDropdownOpen, setToolsDropdownOpen] = useState(false);
  const [themePref, setThemePref] = useState(() => getThemePreference());
  const toolsRef = useRef(null);

  useEffect(() => {
    initTheme();
    const onThemeChange = (e) => {
      if (e?.detail?.preference) setThemePref(e.detail.preference);
    };
    window.addEventListener('theme-change', onThemeChange);
    return () => window.removeEventListener('theme-change', onThemeChange);
  }, []);

  const cycleTheme = () => {
    const order = ['light', 'dark', 'system'];
    const next = order[(order.indexOf(themePref) + 1) % order.length];
    setTheme(next);
    setThemePref(next);
  };

  const themeBadgeLabel = themePref === 'dark' ? '🌙 Dark' : themePref === 'light' ? '☀️ Light' : '💻 System';
  const user = getUser();
  const isAdmin = user?.role === 'admin';
  const isPro = hasProAccess(user);
  const planLabel = getPlanLabel(user);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (toolsRef.current && !toolsRef.current.contains(e.target)) {
        setToolsDropdownOpen(false);
      }
    };
    if (toolsDropdownOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [toolsDropdownOpen]);

  const handleLogout = () => {
    clearAuth();
    navigate('/login');
    setMenuOpen(false);
  };

  const navClass = ({ isActive }) =>
    isActive
      ? 'text-indigo-700 dark:text-[#C7D2FE] bg-indigo-50 dark:bg-[#242429] border-indigo-200 dark:border-[#38383F] font-bold'
      : 'text-slate-600 dark:text-[#C4C4CC] border-transparent hover:text-slate-950 dark:hover:text-[#F4F4F5] hover:bg-slate-100/80 dark:hover:bg-[#242429] font-semibold';

  const closeMenu = () => setMenuOpen(false);

  const openStartFree = () => {
    setPostLoginRedirect('/client-flow');
    navigate('/signup');
    closeMenu();
  };

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return undefined;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') closeMenu();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    const desktopQuery = window.matchMedia('(min-width: 1280px)');
    const handleDesktopChange = (event) => {
      if (event.matches) closeMenu();
    };

    handleDesktopChange(desktopQuery);
    desktopQuery.addEventListener('change', handleDesktopChange);

    return () => {
      desktopQuery.removeEventListener('change', handleDesktopChange);
    };
  }, []);

  const mobileItemClass = (state) =>
    `rounded-xl border px-3.5 py-3 transition-all sm:px-4 ${
      state.isActive
        ? 'border-indigo-200 bg-indigo-50/80 text-indigo-950'
        : 'border-slate-200 dark:border-[#38383F] bg-slate-50/70 text-slate-700 dark:text-[#C4C4CC] hover:border-slate-300 dark:border-[#71717A] hover:bg-slate-100 dark:bg-[#242429] hover:text-slate-950 dark:text-[#F4F4F5]'
    }`;
  const mobileStaticItemClass = 'rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50/70 px-3.5 py-3 text-slate-700 dark:text-[#C4C4CC] transition-all hover:border-slate-300 dark:border-[#71717A] hover:bg-slate-100 dark:bg-[#242429] hover:text-slate-950 dark:text-[#F4F4F5] sm:px-4';

  return (
    <>
      {user?.isDemo && (
        <div className="bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-600 text-white text-xs font-bold py-2 px-4 text-center border-b border-indigo-700 flex items-center justify-center gap-3">
          <span>👀 You are exploring ClientFlow AI in <strong>Interactive Demo Mode</strong>.</span>
          <button
            type="button"
            onClick={() => navigate('/signup')}
            className="bg-white dark:bg-[#1A1A1E] text-indigo-950 px-3 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider hover:bg-zinc-100 transition shadow-sm"
          >
            Start Your 30-Day Free Trial →
          </button>
        </div>
      )}
      <nav className="sticky top-0 z-50 px-2 pb-0 pt-[max(0.55rem,env(safe-area-inset-top))] sm:px-4 sm:pt-4">
      <div className="container-custom flex h-14 min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-200/80 dark:border-slate-700 bg-white/85 dark:bg-[#111C2E]/90 px-3 shadow-sm backdrop-blur-xl sm:h-16 sm:rounded-2xl sm:px-5 lg:px-6">
        <NavLink
          to="/"
          onClick={closeMenu}
          className="group flex min-w-0 shrink items-center gap-3"
          aria-label="ClientFlow AI home"
        >
          <BrandLogo
            className="min-w-0"
            markClassName="h-8 w-8 transition-transform duration-300 group-hover:scale-110 sm:h-10 sm:w-10"
            textColor="slate"
          />
        </NavLink>

        <div className="hidden min-w-0 items-center gap-1 text-sm xl:flex">
          {!loggedIn ? (
            <>
              <NavLink to="/" className={(state) => `rounded-lg border px-3 py-2 font-semibold ${navClass(state)}`}>
                Home
              </NavLink>
              <a href="/#how-it-works" className="rounded-lg border border-transparent px-3 py-2 font-semibold text-slate-600 dark:text-[#C4C4CC] transition hover:bg-slate-100 dark:bg-[#242429] hover:text-slate-950 dark:text-[#F4F4F5]">
                How it works
              </a>
              <a href="/#freelancer-protection" className="rounded-lg border border-transparent px-3 py-2 font-semibold text-slate-600 dark:text-[#C4C4CC] transition hover:bg-slate-100 dark:bg-[#242429] hover:text-slate-950 dark:text-[#F4F4F5]">
                Protection
              </a>
              <a href="/#who-for" className="rounded-lg border border-transparent px-3 py-2 font-semibold text-slate-600 dark:text-[#C4C4CC] transition hover:bg-slate-100 dark:bg-[#242429] hover:text-slate-950 dark:text-[#F4F4F5]">
                Who it helps
              </a>
              <NavLink to="/payments" className={(state) => `rounded-lg border px-3 py-2 font-semibold ${navClass(state)}`}>
                Pricing
              </NavLink>
              <NavLink to="/login" className={(state) => `rounded-lg border px-3 py-2 font-semibold ${navClass(state)}`}>
                Login
              </NavLink>
              <button
                type="button"
                onClick={cycleTheme}
                aria-label={`Switch theme (current: ${themePref})`}
                title={`Theme: ${themePref} (click to switch)`}
                className="whitespace-nowrap shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1B293E] px-2.5 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
              >
                {themeBadgeLabel}
              </button>
              <button type="button" onClick={openStartFree} className="btn btn-primary py-2 px-4 text-xs uppercase tracking-wider">
                Start 30 Days Free
              </button>
            </>
          ) : (
            <>
              {primaryAppLinks.map((link) => (
                <NavLink key={link.to} to={link.to} className={(state) => `whitespace-nowrap shrink-0 rounded-lg border px-2.5 py-1.5 font-bold text-xs lg:text-sm ${navClass(state)}`}>
                  {link.label}
                </NavLink>
              ))}

              {/* ─── Compact More Tools Dropdown (Keeps Header Minimal) ─── */}
              <div className="relative shrink-0" ref={toolsRef}>
                <button
                  type="button"
                  onClick={() => setToolsDropdownOpen((v) => !v)}
                  className={`whitespace-nowrap rounded-lg border px-2.5 py-1.5 font-bold text-xs lg:text-sm flex items-center gap-1 transition ${
                    location.pathname === '/profit-tracker' || location.pathname === '/client-finder'
                      ? 'text-indigo-600 bg-indigo-50 border-indigo-200'
                      : 'text-slate-600 dark:text-[#C4C4CC] border-transparent hover:text-slate-950 dark:text-[#F4F4F5] hover:bg-slate-100/80'
                  }`}
                >
                  <span>⚡ Tools</span>
                  <span className="text-[9px] opacity-75">▼</span>
                </button>

                {toolsDropdownOpen && (
                  <div className="absolute top-full mt-2 left-0 w-64 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 p-2 shadow-2xl z-50 animate-fade-in">
                    <NavLink
                      to="/client-finder"
                      onClick={() => setToolsDropdownOpen(false)}
                      className="flex flex-col p-2.5 rounded-xl hover:bg-slate-100 dark:bg-[#242429] dark:hover:bg-white/5 transition"
                    >
                      <span className="font-bold text-xs text-slate-900 dark:text-white">🔍 Find Clients</span>
                      <span className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5">High-conversion startup leads radar</span>
                    </NavLink>
                    <NavLink
                      to="/profit-tracker"
                      onClick={() => setToolsDropdownOpen(false)}
                      className="flex flex-col p-2.5 rounded-xl hover:bg-slate-100 dark:bg-[#242429] dark:hover:bg-white/5 transition"
                    >
                      <span className="font-bold text-xs text-slate-900 dark:text-white">📈 Profit Tracker</span>
                      <span className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5">Real net take-home & hourly wage</span>
                    </NavLink>
                  </div>
                )}
              </div>

              <NavLink to="/settings" className={(state) => `whitespace-nowrap shrink-0 rounded-lg border px-2.5 py-1.5 font-bold text-xs lg:text-sm ${navClass(state)}`}>
                Settings
              </NavLink>
              {isAdmin && (
                <NavLink
                  to="/admin"
                  className="whitespace-nowrap shrink-0 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wider text-amber-900 hover:bg-amber-100"
                >
                  Admin
                </NavLink>
              )}
              {!isPro ? (
                <NavLink to="/payments" className="whitespace-nowrap shrink-0 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-400 px-3 py-1.5 text-xs font-black uppercase tracking-wider text-slate-950 dark:text-[#F4F4F5] shadow-sm hover:from-amber-300 hover:to-yellow-300 transition">
                  Upgrade Pro
                </NavLink>
              ) : (
                <span className="whitespace-nowrap shrink-0 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-800">
                  {planLabel}
                </span>
              )}
              <button
                type="button"
                onClick={cycleTheme}
                aria-label={`Switch theme (current: ${themePref})`}
                title={`Theme: ${themePref} (click to switch)`}
                className="whitespace-nowrap shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1B293E] px-2.5 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:bg-[#242429] dark:hover:bg-slate-700 transition"
              >
                {themeBadgeLabel}
              </button>
              <button type="button" onClick={handleLogout} className="whitespace-nowrap shrink-0 btn btn-secondary text-xs py-1.5 px-2.5">
                Logout
              </button>
            </>
          )}
        </div>

        <div className="ml-auto hidden shrink-0 items-center gap-2 sm:flex xl:hidden">
          {!loggedIn ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={openStartFree}
                className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-black uppercase tracking-widest text-indigo-700 dark:text-[#C7D2FE] transition hover:bg-indigo-100"
              >
                Start Free
              </button>
            </div>
          ) : isAdmin ? (
            <NavLink
              to="/admin"
              onClick={closeMenu}
              className={(state) => `rounded-lg border px-3 py-2 text-xs font-black uppercase tracking-widest transition ${
                state.isActive
                  ? 'border-amber-300 bg-amber-100 text-amber-950'
                  : 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
              }`}
            >
              Admin
            </NavLink>
          ) : !isPro ? (
            <NavLink
              to="/payments"
              onClick={closeMenu}
              className="rounded-lg border border-amber-300 bg-amber-100 px-3 py-2 text-xs font-black uppercase tracking-widest text-amber-950 hover:bg-amber-200"
            >
              Upgrade
            </NavLink>
          ) : (
            <span className="max-w-[10rem] truncate rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-[10px] font-black uppercase tracking-widest text-emerald-800">
              {planLabel}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMenuOpen((open) => !open)}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition-all xl:hidden ${
            menuOpen
              ? 'border-indigo-300 bg-indigo-50 text-indigo-950'
              : 'border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] text-slate-800 dark:text-[#F4F4F5] hover:bg-slate-100 dark:bg-[#242429]'
          }`}
          aria-expanded={menuOpen}
          aria-controls="primary-mobile-navigation"
          aria-label="Toggle navigation menu"
        >
          <span className="relative h-4 w-5">
            <span className={`absolute left-0 top-0 h-0.5 w-5 rounded-full bg-current transition-all ${menuOpen ? 'translate-y-[7px] rotate-45' : ''}`} />
            <span className={`absolute left-0 top-[7px] h-0.5 w-5 rounded-full bg-current transition-all ${menuOpen ? 'opacity-0' : 'opacity-100'}`} />
            <span className={`absolute left-0 top-[14px] h-0.5 w-5 rounded-full bg-current transition-all ${menuOpen ? '-translate-y-[7px] -rotate-45' : ''}`} />
          </span>
        </button>
      </div>

      {menuOpen && (
        <>
          <button
            type="button"
            aria-label="Close navigation overlay"
            className="fixed inset-0 z-40 bg-slate-900/30 backdrop-blur-sm xl:hidden"
            onClick={closeMenu}
          />
          <div
            id="primary-mobile-navigation"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            className="mobile-nav-panel animate-menu-drop fixed inset-x-2 top-[4.45rem] z-50 flex overflow-hidden rounded-xl border border-slate-200 dark:border-[#38383F] bg-white/95 shadow-2xl backdrop-blur-2xl sm:inset-x-4 sm:top-[5.25rem] sm:rounded-2xl md:left-1/2 md:right-auto md:w-[min(44rem,calc(100vw-2rem))] md:-translate-x-1/2 xl:hidden"
          >
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-3 text-base sm:gap-5 sm:p-5">
            <div className="rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4 sm:rounded-2xl">
              <p className="text-[10px] font-black uppercase tracking-[0.22em] text-slate-400">
                {loggedIn ? 'Signed in workspace' : 'ClientFlow AI'}
              </p>
              {loggedIn ? (
                <>
                  <p className="mt-2 text-lg font-black leading-tight text-slate-900 dark:text-[#F4F4F5]">{user?.name || 'Your account'}</p>
                  <p className="mt-1 truncate text-xs font-semibold text-slate-500 dark:text-[#A1A1AA]">{user?.email}</p>
                  <span className={`mt-3 inline-flex rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-widest ${
                    isPro
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      : 'border-amber-300 bg-amber-50 text-amber-900'
                  }`}>
                    {isPro ? planLabel : 'Free plan'}
                  </span>
                </>
              ) : (
                <>
                  <p className="mt-2 text-lg font-black leading-tight text-slate-900 dark:text-[#F4F4F5]">Find clients and get paid faster.</p>
                  <p className="mt-1 text-sm font-semibold leading-relaxed text-slate-500 dark:text-[#A1A1AA]">Start free, then upgrade when Pro helps your business.</p>
                </>
              )}
            </div>

            <div className="grid gap-2">
              <p className="px-1 text-[10px] font-black uppercase tracking-widest text-slate-400">Core Actions</p>
              {loggedIn ? (
                <>
                  <NavLink to="/client-flow" onClick={closeMenu} className={mobileItemClass}>
                    <span className="block text-sm font-black">📊 Dashboard</span>
                    <span className="mt-0.5 block text-xs font-semibold text-slate-500 dark:text-[#A1A1AA]">Cash collected, unpaid invoices & payment alerts</span>
                  </NavLink>
                  <NavLink to="/create-invoice" onClick={closeMenu} className={mobileItemClass}>
                    <span className="block text-sm font-black">📄 Invoices & UPI QR</span>
                    <span className="mt-0.5 block text-xs font-semibold text-slate-500 dark:text-[#A1A1AA]">Create GST invoices & share payment links</span>
                  </NavLink>
                  <NavLink to="/proposal-writer" onClick={closeMenu} className={mobileItemClass}>
                    <span className="block text-sm font-black">✍️ AI Proposals</span>
                    <span className="mt-0.5 block text-xs font-semibold text-slate-500 dark:text-[#A1A1AA]">Generate 60-sec proposals with 50% advance milestone</span>
                  </NavLink>
                  <NavLink to="/clients" onClick={closeMenu} className={mobileItemClass}>
                    <span className="block text-sm font-black">👥 Clients Directory</span>
                    <span className="mt-0.5 block text-xs font-semibold text-slate-500 dark:text-[#A1A1AA]">Saved clients, contacts & payment history</span>
                  </NavLink>
                  <NavLink to="/client-finder" onClick={closeMenu} className={mobileItemClass}>
                    <span className="block text-sm font-black">🔍 Find Clients</span>
                    <span className="mt-0.5 block text-xs font-semibold text-slate-500 dark:text-[#A1A1AA]">Startup leads radar & client outreach</span>
                  </NavLink>
                  <NavLink to="/profit-tracker" onClick={closeMenu} className={mobileItemClass}>
                    <span className="block text-sm font-black">📈 Profit Tracker</span>
                    <span className="mt-0.5 block text-xs font-semibold text-slate-500 dark:text-[#A1A1AA]">Track real net profit, tool overheads & hourly wage</span>
                  </NavLink>
                  <NavLink to="/settings" onClick={closeMenu} className={mobileItemClass}>
                    <span className="block text-sm font-black">⚙️ Settings & Bank UPI</span>
                    <span className="mt-0.5 block text-xs font-semibold text-slate-500 dark:text-[#A1A1AA]">Profile, company logo & UPI payment ID</span>
                  </NavLink>
                </>
              ) : (
                <>
                  <NavLink to="/" onClick={closeMenu} className={mobileItemClass}>
                    <span className="block text-sm font-black">Home</span>
                    <span className="mt-0.5 block text-xs font-semibold text-slate-500 dark:text-[#A1A1AA]">Product overview</span>
                  </NavLink>
                  <a href="/#how-it-works" onClick={closeMenu} className={mobileStaticItemClass}>
                    <span className="block text-sm font-black">How it works</span>
                    <span className="mt-0.5 block text-xs font-semibold text-slate-500 dark:text-[#A1A1AA]">Lead to payment steps</span>
                  </a>
                  <a href="/#freelancer-protection" onClick={closeMenu} className={mobileStaticItemClass}>
                    <span className="block text-sm font-black">Protection</span>
                    <span className="mt-0.5 block text-xs font-semibold text-slate-500 dark:text-[#A1A1AA]">Risk, scope, and payment guard</span>
                  </a>
                  <a href="/#who-for" onClick={closeMenu} className={mobileStaticItemClass}>
                    <span className="block text-sm font-black">Who it helps</span>
                    <span className="mt-0.5 block text-xs font-semibold text-slate-500 dark:text-[#A1A1AA]">Freelancers & service professionals</span>
                  </a>
                  <NavLink to="/payments" onClick={closeMenu} className={mobileItemClass}>
                    <span className="block text-sm font-black">Pricing</span>
                    <span className="mt-0.5 block text-xs font-semibold text-slate-500 dark:text-[#A1A1AA]">Simple ₹499/mo Pro plan</span>
                  </NavLink>
                </>
              )}


            </div>

            <div className="grid gap-2 border-t border-slate-200 dark:border-[#38383F] pt-4 sm:grid-cols-2">
              {!loggedIn ? (
                <>
                  <NavLink to="/login" onClick={closeMenu} className={mobileItemClass}>
                    <span className="block text-sm font-black">Login</span>
                    <span className="mt-0.5 block text-xs font-semibold text-slate-500 dark:text-[#A1A1AA]">Open your workspace</span>
                  </NavLink>
                  <button
                    type="button"
                    onClick={openStartFree}
                    className="rounded-xl bg-slate-950 px-5 py-4 text-sm font-black uppercase tracking-widest text-white shadow-xl hover:bg-black transition active:scale-[0.98] sm:rounded-2xl"
                  >
                    Create Free Account
                  </button>
                </>
              ) : (
                <>
                  {!isPro ? (
                    <NavLink to="/payments" onClick={closeMenu} className="rounded-xl bg-gradient-to-r from-amber-400 to-yellow-400 px-4 py-3 font-black text-slate-950 dark:text-[#F4F4F5] text-center uppercase tracking-wider text-xs shadow-md">
                      Upgrade to Pro (₹499/mo)
                    </NavLink>
                  ) : (
                    <NavLink to="/payment" onClick={closeMenu} className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 font-black text-emerald-800 text-center text-xs">
                      Manage Plan ({planLabel})
                    </NavLink>
                  )}
                  {isAdmin && (
                    <NavLink to="/admin" onClick={closeMenu} className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 font-black text-amber-900 text-center text-xs">
                      Admin Panel
                    </NavLink>
                  )}
                  <button type="button" onClick={handleLogout} className="rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-100 dark:bg-[#242429] px-5 py-3 text-sm font-bold text-slate-600 dark:text-[#C4C4CC] hover:text-slate-900 dark:text-[#F4F4F5] transition">
                    Logout
                  </button>
                </>
              )}
            </div>
          </div>
          </div>
        </>
      )}
    </nav>
  </>
  );
}
