import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import api from '../utils/api';
import { clearAuth, resolvePostLoginRedirect, setAuth } from '../utils/auth';
import Navbar from '../components/Navbar';
import AuthProviderButtons from '../components/AuthProviderButtons';
import { SUPPORT_EMAIL } from '../utils/company';
import useDocumentMeta from '../utils/useDocumentMeta';
import { trackEvent } from '../utils/analytics';

const getSafeReturnPath = (value) => {
  const path = String(value || '').trim();

  if (!path || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) {
    return '';
  }

  return path;
};

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();

  useDocumentMeta(
    'Login | ClientFlow AI',
    'Sign in to manage invoices, clients, recurring billing, and payment tracking in ClientFlow AI.',
    { path: '/login', robots: 'noindex, follow' }
  );

  const [form, setForm] = useState({
    email: '',
    password: ''
  });

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('session') === 'expired') {
      setError('Your session expired. Please sign in again.');
    }

    if (params.get('oauth_error')) {
      setError(params.get('oauth_error'));
    }
  }, [location.search]);

  const completeAuth = (token, user, method) => {
    setAuth(token, user);
    trackEvent('login', { method });
    navigate(resolvePostLoginRedirect(location.state), { replace: true });
  };

  useEffect(() => {
    const hash = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
    const oauthToken = hash.get('oauth_token');

    if (!oauthToken) return undefined;

    const provider = hash.get('oauth_provider') || 'oauth';
    const returnTo = getSafeReturnPath(hash.get('oauth_return'));

    window.history.replaceState(null, '', `${location.pathname}${location.search}`);
    localStorage.setItem('token', oauthToken);
    setLoading(true);

    api.get('/auth/me')
      .then((res) => {
        setAuth(oauthToken, res.data.user);
        trackEvent('login', { method: provider });
        navigate(returnTo || resolvePostLoginRedirect(location.state), { replace: true });
      })
      .catch(() => {
        clearAuth();
        trackEvent('login_error', { method: provider });
        setError('Social login could not be completed. Please try again or use email login.');
      })
      .finally(() => setLoading(false));

    return undefined;
  }, [location.hash, location.pathname, location.search, location.state, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    trackEvent('login_submit', { method: 'email' });

    try {
      const res = await api.post('/auth/login', form);
      setAuth(res.data.token, res.data.user);
      trackEvent('login', { method: 'email' });
      navigate(resolvePostLoginRedirect(location.state), { replace: true });
    } catch (err) {
      setError(
        err.response?.data?.message ||
          'Login failed. Please try again.'
      );
      trackEvent('login_error', { method: 'email' });
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setError('');
    setLoading(true);
    trackEvent('login_submit', { method: 'demo' });

    try {
      const res = await api.post('/auth/demo-login');
      setAuth(res.data.token, res.data.user);
      trackEvent('login', { method: 'demo' });
      navigate('/client-flow', { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to launch demo mode. Please try again.');
      trackEvent('login_error', { method: 'demo' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="premium-page min-h-screen">
      <Navbar />

      <main className="container-custom grid items-start gap-8 py-8 sm:gap-10 sm:py-12 xl:min-h-[calc(100vh-120px)] xl:grid-cols-2 xl:items-center xl:gap-12">
        <section className="hidden lg:block relative">
          <div className="absolute top-0 right-0 w-80 h-80 bg-amber-50 blur-[120px]" />
          <div className="max-w-xl relative">
            <div className="mb-10 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#242429] border border-slate-200 dark:border-[#38383F]">
               <span className="h-1.5 w-1.5 bg-yellow-400 rounded-full animate-pulse" />
               <p className="text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">Client billing workspace</p>
            </div>

            <h1 className="mb-6 text-4xl font-black leading-none tracking-tight xl:text-5xl">
              Sign in to manage <br /> <span className="text-amber-700 dark:text-[#FCD34D]">invoices and collections.</span>
            </h1>

            <p className="mb-12 text-lg text-slate-600 dark:text-[#C4C4CC] font-medium leading-relaxed">
              Access your clients, invoice history, recurring schedules, and payment tracking from one secure workspace.
            </p>

            <div className="grid gap-4">
               {[
                 { t: 'Invoice overview', d: 'See pending and paid invoices without jumping between tools.' },
                 { t: 'Client records', d: 'Keep billing history and saved client details in one place.' },
                 { t: 'Need help?', d: `Support is available at ${SUPPORT_EMAIL}.` }
               ].map((item, i) => (
                 <div key={i} className="flex items-start gap-4 p-5 rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619]">
                    <div className="h-2 w-2 rounded-full bg-yellow-400 mt-2" />
                    <div>
                       <p className="font-bold text-slate-900 dark:text-[#F4F4F5] text-sm">{item.t}</p>
                       <p className="text-xs text-slate-500 dark:text-[#A1A1AA] font-medium">{item.d}</p>
                    </div>
                 </div>
               ))}
            </div>
          </div>
        </section>

        <section className="reveal mx-auto w-full max-w-xl lg:max-w-none">
          <div className="premium-panel p-6 sm:p-10 lg:p-12">
            <div className="mb-10">
              <h2 className="text-3xl font-black text-slate-900 dark:text-[#F4F4F5] leading-none mb-3">
                Welcome.
              </h2>
              <p className="text-sm font-medium text-slate-600 dark:text-[#C4C4CC]">
                Continue with your credentials or try our interactive demo.
              </p>
            </div>

            {/* Demo Mode CTA Card */}
            <div className="mb-6 p-4 rounded-2xl border border-violet-500/25 bg-violet-50 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-black text-slate-900 dark:text-[#F4F4F5]">Want to evaluate without signing up?</p>
                <p className="text-[11px] font-medium text-violet-700/80">Explore pre-filled leads, invoices & proposals in 1 click.</p>
              </div>
              <button
                type="button"
                onClick={handleDemoLogin}
                disabled={loading}
                className="shrink-0 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-4 py-2.5 text-xs font-black uppercase text-slate-900 dark:text-[#F4F4F5] shadow-md transition hover:opacity-90 disabled:opacity-50"
              >
                Try Demo →
              </button>
            </div>

            {error && (
              <div className="mb-8 p-4 rounded-2xl border border-rose-200 bg-red-400/5 text-xs font-bold text-red-400">
                {error}
              </div>
            )}

            <AuthProviderButtons
              mode="login"
              onAuthenticated={completeAuth}
              onError={setError}
              dividerLabel="or use email / mobile number"
            />

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                  <p className="text-[10px] font-black text-slate-600 dark:text-[#C4C4CC] uppercase tracking-widest ml-1">
                    Mobile Number (WhatsApp) or Email
                  </p>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    placeholder="9876543210 or name@company.com"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="input py-4 bg-slate-50 dark:bg-[#161619] border-slate-200 dark:border-[#38383F] focus:bg-slate-50 dark:bg-[#161619] font-bold"
                  />
              </div>

              <div className="space-y-1.5">
                  <p className="text-[10px] font-black text-slate-600 dark:text-[#C4C4CC] uppercase tracking-widest ml-1">Password</p>
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    placeholder="********"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className="input py-4 bg-slate-50 dark:bg-[#161619] border-slate-200 dark:border-[#38383F] focus:bg-slate-50 dark:bg-[#161619]"
                  />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn btn-primary w-full py-5 rounded-2xl shadow-xl shadow-yellow-500/10 font-black text-lg mt-4"
              >
                {loading ? 'Authenticating...' : 'Sign In'}
              </button>
            </form>

            <div className="mt-10 pt-8 border-t border-slate-200 dark:border-[#38383F] text-center">
              <p className="text-sm font-medium text-slate-600 dark:text-[#C4C4CC]">
                New to ClientFlow AI?{' '}
                <Link to="/signup" className="font-black text-amber-700 dark:text-[#FCD34D] hover:text-indigo-700 dark:text-[#C7D2FE] transition-colors">
                  Create an account
                </Link>
              </p>
              <p className="mt-4 text-xs font-medium text-slate-600 dark:text-[#C4C4CC]">
                By continuing, you agree to our{' '}
                <Link to="/terms" className="text-slate-700 dark:text-[#C4C4CC] hover:text-indigo-700 dark:text-[#C7D2FE] transition-colors underline">Terms</Link>
                {' '}and{' '}
                <Link to="/privacy" className="text-slate-700 dark:text-[#C4C4CC] hover:text-indigo-700 dark:text-[#C7D2FE] transition-colors underline">Privacy Policy</Link>.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
