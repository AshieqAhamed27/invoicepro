import React, { useEffect, useMemo, useState } from 'react';
import api from '../utils/api';
import Navbar from '../components/Navbar';

const API_BASE_URL = api.defaults.baseURL || '';
const API_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, '');
const formatNumber = (value) => Number(value || 0).toLocaleString('en-IN');
const formatMoney = (amount, currency = 'INR') => (
  String(currency || 'INR').toUpperCase() === 'USD'
    ? `$${Number(amount || 0).toLocaleString('en-US')}`
    : `Rs ${Number(amount || 0).toLocaleString('en-IN')}`
);
const formatPercent = (value) => `${Number(value || 0).toLocaleString('en-IN', {
  maximumFractionDigits: 1
})}%`;
const formatDate = (value) => {
  if (!value) return 'Not set';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not set';
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
};
const formatDateTime = (value) => {
  if (!value) return 'Not tested';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not tested';
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
};
const getProviderLabel = (provider) => {
  if (provider === 'anthropic') return 'Anthropic Claude';
  if (provider === 'openai') return 'OpenAI';
  if (provider === 'auto') return 'Auto failover';
  return 'Not selected';
};
const getAiStatusClass = (status) => {
  if (status === 'ready') return 'border-emerald-400/10 bg-emerald-400/5 text-emerald-400';
  if (status === 'fallback-ready') return 'border-sky-400/10 bg-sky-400/5 text-sky-700 dark:text-sky-300';
  return 'border-yellow-400/10 bg-yellow-400/5 text-yellow-400';
};
const getAiTestClass = (result) => {
  if (!result) return 'border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] text-slate-600 dark:text-[#C4C4CC]';
  return result.passed
    ? 'border-emerald-400/10 bg-emerald-400/5 text-emerald-700 dark:text-[#6EE7B7]'
    : 'border-yellow-400/10 bg-yellow-400/5 text-amber-700 dark:text-[#FCD34D]';
};
const getPlanLabel = (plan) => {
  if (plan === 'free') return 'Free';
  if (plan === 'trial') return 'Trial';
  if (plan === 'early_access') return 'Early Access';
  if (plan === 'monthly') return 'Pro Monthly';
  if (plan === 'yearly') return 'Pro Yearly';
  if (plan === 'founder90') return 'Founder 90';
  if (plan === 'pro') return 'Pro';
  return plan || 'Paid';
};
const getStatusLabel = (status) => String(status || 'paid').replaceAll('_', ' ');
const getAccessBadgeInfo = (user) => {
  if (user?.isExpired || user?.accessCategory === 'expired') {
    return {
      label: 'Expired',
      class: 'border-rose-200 bg-rose-50 text-rose-700 dark:text-[#FCA5A5]'
    };
  }
  if (user?.isDemo || user?.accessCategory === 'demo') {
    return {
      label: 'Demo',
      class: 'border-violet-200 bg-violet-50 text-violet-700'
    };
  }
  if (user?.accessCategory === 'paid' || (user?.accessType === 'paid' && !user?.isExpired)) {
    return {
      label: 'Paid',
      class: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:text-[#6EE7B7]'
    };
  }
  if (user?.accessCategory === 'free_access') {
    return {
      label: '30-Day Free',
      class: 'border-amber-200 bg-amber-50 text-amber-700 dark:text-[#FCD34D]'
    };
  }
  return {
    label: 'Free',
    class: 'border-zinc-500/20 bg-zinc-500/10 text-slate-700 dark:text-[#C4C4CC]'
  };
};
const getAccessLabel = (accessType) => accessType === 'paid' ? 'Paid' : 'Free';
const getAccessClass = (accessType) => accessType === 'paid'
  ? 'border-emerald-400/10 bg-emerald-400/5 text-emerald-700 dark:text-[#6EE7B7]'
  : 'border-yellow-400/10 bg-yellow-400/5 text-amber-700 dark:text-[#FCD34D]';
const USER_GRAPH_WIDTH = 720;
const USER_GRAPH_HEIGHT = 220;
const USER_GRAPH_PADDING = 30;
const getUserGraphMax = (rows) => Math.max(
  1,
  ...rows.flatMap((row) => [
    Number(row.visitors || 0),
    Number(row.members || 0),
    Number(row.featureEvents || 0)
  ])
);
const getUserGraphX = (rows, index) => {
  const usableWidth = USER_GRAPH_WIDTH - (USER_GRAPH_PADDING * 2);

  return USER_GRAPH_PADDING + (rows.length === 1
    ? usableWidth / 2
    : (index / (rows.length - 1)) * usableWidth);
};
const getUserGraphY = (row, key, maxValue) => {
  const usableHeight = USER_GRAPH_HEIGHT - (USER_GRAPH_PADDING * 2);

  return USER_GRAPH_PADDING + usableHeight - ((Number(row?.[key] || 0) / maxValue) * usableHeight);
};
const buildUserGraphPoints = (rows, key, maxValue) => {
  if (!rows.length) return '';

  return rows.map((row, index) => {
    const x = getUserGraphX(rows, index);
    const y = getUserGraphY(row, key, maxValue);
    return `${x},${y}`;
  }).join(' ');
};

export default function Admin() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pricing, setPricing] = useState(null);
  const [pricingLoading, setPricingLoading] = useState(true);
  const [pricingError, setPricingError] = useState('');
  const [health, setHealth] = useState(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [healthError, setHealthError] = useState('');
  const [aiTestLoading, setAiTestLoading] = useState(false);
  const [aiTestResult, setAiTestResult] = useState(null);
  const [aiTestError, setAiTestError] = useState('');
  const [revenue, setRevenue] = useState(null);
  const [revenueLoading, setRevenueLoading] = useState(true);
  const [revenueError, setRevenueError] = useState('');
  const [userAccessSearch, setUserAccessSearch] = useState('');
  const [accessFilter, setAccessFilter] = useState('all');
  const [notifyingUserId, setNotifyingUserId] = useState(null);
  const [notifyingAllExpired, setNotifyingAllExpired] = useState(false);
  const [notifyNoticeResult, setNotifyNoticeResult] = useState(null);
  const [requestingPhones, setRequestingPhones] = useState(false);
  const [requestPhonesResult, setRequestPhonesResult] = useState(null);
  const [productAnalytics, setProductAnalytics] = useState(null);
  const [productAnalyticsLoading, setProductAnalyticsLoading] = useState(true);
  const [productAnalyticsError, setProductAnalyticsError] = useState('');
  const [cleanupLoading, setCleanupLoading] = useState(false);
  const [cleanupResult, setCleanupResult] = useState(null);
  const [analyticsUpdatedAt, setAnalyticsUpdatedAt] = useState('');
  const [hoveredGraphIndex, setHoveredGraphIndex] = useState(null);
  const [selectedGraphIndex, setSelectedGraphIndex] = useState(null);
  const [agencyBookings, setAgencyBookings] = useState([]);
  const [agencyLoading, setAgencyLoading] = useState(true);
  const [agencyError, setAgencyError] = useState('');
  const [reviews, setReviews] = useState([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewStats, setReviewStats] = useState({ total: 0, avgRating: null });
  const [revenueSummary, setRevenueSummary] = useState(null);
  const [revenueSummaryLoading, setRevenueSummaryLoading] = useState(true);
  const [adminActionLoadingId, setAdminActionLoadingId] = useState(null);
  const [adminActionMsg, setAdminActionMsg] = useState(null);
  const [emailModalUser, setEmailModalUser] = useState(null);
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [sendingCustomEmail, setSendingCustomEmail] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);
  const [testEmailResult, setTestEmailResult] = useState(null);

  const getScreenshotUrl = (request) => {
    return request.screenshotUrl
      ? `${API_ORIGIN}${request.screenshotUrl}`
      : `${API_ORIGIN}/api/payment/requests/${request._id}/screenshot`;
  };

  const fetchRequests = async () => {
    try {
      setLoading(true);
      const res = await api.get('/payment/requests');
      setRequests(res.data || []);
    } catch (err) {
      console.log(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchPricing = async () => {
    try {
      setPricingLoading(true);
      setPricingError('');
      const res = await api.get('/payment/plans');

      const plans = (res.data?.plans || []).reduce((acc, plan) => {
        if (plan?.id) {
          acc[plan.id] = Number(plan.amount || 0);
        }
        return acc;
      }, {});

      setPricing({
        pricingVersion: res.data?.pricingVersion || 'unknown',
        plans
      });
    } catch (err) {
      console.log(err);
      setPricingError('Could not load live backend pricing.');
    } finally {
      setPricingLoading(false);
    }
  };

  const fetchHealthDetails = async () => {
    try {
      setHealthLoading(true);
      setHealthError('');
      const res = await api.get('/health/details');
      setHealth(res.data || null);
    } catch (err) {
      console.log(err);
      setHealthError('Could not load backend runtime diagnostics.');
    } finally {
      setHealthLoading(false);
    }
  };

  const runAiSmokeTest = async () => {
    try {
      setAiTestLoading(true);
      setAiTestError('');
      const res = await api.post('/ai/support-chat', {
        page: '/admin',
        messages: [
          {
            role: 'user',
            content: 'Admin AI smoke test. Reply in one short sentence that ClientFlow AI provider is working.'
          }
        ]
      });
      const source = res.data?.source || 'fallback';
      const passed = source === 'anthropic' || source === 'openai';

      setAiTestResult({
        passed,
        source,
        checkedAt: new Date().toISOString(),
        answerPreview: String(res.data?.answer || '').slice(0, 180)
      });
    } catch (err) {
      console.log(err);
      setAiTestResult({
        passed: false,
        source: 'error',
        checkedAt: new Date().toISOString(),
        answerPreview: ''
      });
      setAiTestError(err?.friendlyMessage || err?.response?.data?.message || 'AI smoke test failed.');
    } finally {
      setAiTestLoading(false);
    }
  };

  const fetchRevenue = async () => {
    try {
      setRevenueLoading(true);
      setRevenueError('');
      const res = await api.get('/payment/admin/revenue');
      setRevenue(res.data || null);
    } catch (err) {
      console.log(err);
      setRevenueError('Could not load revenue dashboard.');
    } finally {
      setRevenueLoading(false);
    }
  };

  const fetchProductAnalytics = async ({ silent = false } = {}) => {
    try {
      if (!silent) setProductAnalyticsLoading(true);
      setProductAnalyticsError('');
      const res = await api.get('/product-analytics/admin/summary');
      setProductAnalytics(res.data || null);
      setAnalyticsUpdatedAt(res.data?.refreshedAt || new Date().toISOString());
    } catch (err) {
      console.log(err);
      setProductAnalyticsError(err.friendlyMessage || 'Could not load product analytics.');
    } finally {
      setProductAnalyticsLoading(false);
    }
  };


  const fetchReviews = async () => {
    try {
      setReviewsLoading(true);
      const res = await api.get('/feedback');
      setReviews(res.data?.items || []);
      setReviewStats({
        total: res.data?.total || 0,
        avgRating: res.data?.avgRating ?? null
      });
    } catch (err) {
      console.log('Feedback fetch error:', err);
    } finally {
      setReviewsLoading(false);
    }
  };

  const fetchAgencyBookings = async () => {
    try {
      setAgencyLoading(true);
      setAgencyError('');
      const res = await api.get('/agency/admin/bookings');
      setAgencyBookings(res.data?.bookings || []);
    } catch (err) {
      console.log(err);
      setAgencyError('Could not load agency setup bookings.');
    } finally {
      setAgencyLoading(false);
    }
  };

  const runCleanupDuplicates = async () => {
    try {
      setCleanupLoading(true);
      setCleanupResult(null);
      const res = await api.post('/product-analytics/admin/cleanup-duplicate-events');
      setCleanupResult(res.data || {});
      fetchProductAnalytics();
    } catch (err) {
      console.log(err);
      setCleanupResult({ ok: false, message: err?.response?.data?.message || 'Cleanup failed.' });
    } finally {
      setCleanupLoading(false);
    }
  };

  const handleNotifyPlanExpired = async (userId = null) => {
    try {
      if (userId) {
        setNotifyingUserId(userId);
      } else {
        setNotifyingAllExpired(true);
      }
      setNotifyNoticeResult(null);

      const payload = userId ? { userId, force: true } : { allExpired: true };
      const res = await api.post('/notifications/notify-plan-expired', payload);
      setNotifyNoticeResult({
        ok: true,
        message: res.data?.message || (userId ? 'Expiry notice sent successfully.' : 'All expired members notified.')
      });
    } catch (err) {
      console.log(err);
      setNotifyNoticeResult({
        ok: false,
        message: err?.response?.data?.message || err?.message || 'Failed to send notification.'
      });
    } finally {
      setNotifyingUserId(null);
      setNotifyingAllExpired(false);
    }
  };

  const handleRequestPhonesFromActiveUsers = async () => {
    if (!window.confirm('Send an email invitation to all active users who have not linked their WhatsApp number yet?')) return;
    try {
      setRequestingPhones(true);
      setRequestPhonesResult(null);
      const res = await api.post('/payment/admin/request-phones');
      setRequestPhonesResult({
        ok: true,
        message: `Successfully emailed ${res.data?.sentCount || 0} active users to connect WhatsApp!`
      });
    } catch (err) {
      console.error(err);
      setRequestPhonesResult({
        ok: false,
        message: err?.response?.data?.message || err?.message || 'Failed to send phone requests.'
      });
    } finally {
      setRequestingPhones(false);
    }
  };

  const approve = async (id) => {
    try {
      await api.put(`/payment/approve/${id}`);
      alert('Plan upgraded successfully');
      fetchRequests();
    } catch (err) {
      console.log(err);
      alert('Error approving');
    }
  };

  const updateAgencyStatus = async (id, status) => {
    try {
      await api.put(`/agency/admin/bookings/${id}/status`, { status });
      fetchAgencyBookings();
    } catch (err) {
      console.log(err);
      alert(err?.response?.data?.message || 'Could not update setup status');
    }
  };

  const fetchRevenueSummary = async () => {
    try {
      setRevenueSummaryLoading(true);
      const res = await api.get('/admin/revenue/summary');
      setRevenueSummary(res.data || null);
    } catch (err) {
      console.error('Failed to load revenue summary:', err);
    } finally {
      setRevenueSummaryLoading(false);
    }
  };

  const handleUpgradeUser = async (user, plan = 'monthly', days = 30) => {
    const userId = user.id || user._id;
    const planName = plan === 'yearly' ? 'Pro Annual (365 Days)' : 'Pro Monthly (30 Days)';
    if (!window.confirm(`Upgrade ${user.name || user.email} to ${planName}?`)) return;
    try {
      setAdminActionLoadingId(userId);
      setAdminActionMsg(null);
      const res = await api.post(`/admin/users/${userId}/upgrade`, { plan, days });
      setAdminActionMsg({ ok: true, message: res.data?.message || `User upgraded to ${planName} successfully!` });
      fetchRevenue();
      fetchRevenueSummary();
    } catch (err) {
      console.error(err);
      setAdminActionMsg({ ok: false, message: err?.response?.data?.message || 'Upgrade failed.' });
    } finally {
      setAdminActionLoadingId(null);
    }
  };

  const handleExtendTrial = async (user, days = 30) => {
    const userId = user.id || user._id;
    if (!window.confirm(`Extend free trial for ${user.name || user.email} by ${days} days?`)) return;
    try {
      setAdminActionLoadingId(userId);
      setAdminActionMsg(null);
      const res = await api.post(`/admin/users/${userId}/extend-trial`, { days });
      setAdminActionMsg({ ok: true, message: res.data?.message || 'Trial extended!' });
      fetchRevenue();
      fetchRevenueSummary();
    } catch (err) {
      console.error(err);
      setAdminActionMsg({ ok: false, message: err?.response?.data?.message || 'Extension failed.' });
    } finally {
      setAdminActionLoadingId(null);
    }
  };

  const handleDowngradeUser = async (user) => {
    const userId = user.id || user._id;
    if (!window.confirm(`Downgrade ${user.name || user.email} back to free?`)) return;
    try {
      setAdminActionLoadingId(userId);
      setAdminActionMsg(null);
      const res = await api.post(`/admin/users/${userId}/downgrade`);
      setAdminActionMsg({ ok: true, message: res.data?.message || 'User downgraded.' });
      fetchRevenue();
      fetchRevenueSummary();
    } catch (err) {
      console.error(err);
      setAdminActionMsg({ ok: false, message: err?.response?.data?.message || 'Downgrade failed.' });
    } finally {
      setAdminActionLoadingId(null);
    }
  };

  const handleToggleBan = async (user) => {
    const userId = user.id || user._id;
    const action = user.isBanned ? 'unban' : 'ban';
    if (!window.confirm(`Are you sure you want to ${action} ${user.name || user.email}?`)) return;
    try {
      setAdminActionLoadingId(userId);
      setAdminActionMsg(null);
      const res = await api.post(`/admin/users/${userId}/ban`);
      setAdminActionMsg({ ok: true, message: res.data?.message || `User status updated.` });
      fetchRevenue();
      fetchRevenueSummary();
    } catch (err) {
      console.error(err);
      setAdminActionMsg({ ok: false, message: err?.response?.data?.message || 'Ban action failed.' });
    } finally {
      setAdminActionLoadingId(null);
    }
  };

  const handleTestEmailConnection = async () => {
    try {
      setTestingEmail(true);
      setTestEmailResult(null);
      const res = await api.get('/admin/email/test');
      setTestEmailResult({ ok: true, message: res.data?.message || 'Email connection verified!' });
    } catch (err) {
      console.error(err);
      const errMsg = err?.response?.data?.message || err?.message || 'Email connection failed';
      setTestEmailResult({ ok: false, message: `Error: ${errMsg}` });
    } finally {
      setTestingEmail(false);
    }
  };

  const handleOpenEmailModal = (user) => {
    setEmailModalUser(user);
    setEmailSubject(`Important update regarding your ClientFlow AI account`);
    setEmailBody(`Hi ${user.name || 'there'},\n\nWe wanted to follow up and see how ClientFlow AI is working for your freelance work.\n\nLet us know if you need any assistance!\n\nBest,\nClientFlow AI Team`);
  };

  const handleSendDirectEmail = async () => {
    if (!emailModalUser || !emailSubject || !emailBody) return;
    const userId = emailModalUser.id || emailModalUser._id;
    try {
      setSendingCustomEmail(true);
      await api.post(`/admin/users/${userId}/email`, { subject: emailSubject, message: emailBody });
      alert(`Email successfully sent to ${emailModalUser.email}!`);
      setEmailModalUser(null);
    } catch (err) {
      console.error(err);
      alert(err?.response?.data?.message || 'Failed to send custom email.');
    } finally {
      setSendingCustomEmail(false);
    }
  };

  const updateChecklistItem = async (bookingId, item) => {
    try {
      await api.put(`/agency/admin/bookings/${bookingId}/checklist/${item.key}`, {
        done: !item.done,
        notes: item.notes || ''
      });
      fetchAgencyBookings();
    } catch (err) {
      console.log(err);
      alert(err?.response?.data?.message || 'Could not update checklist item');
    }
  };

  useEffect(() => {
    fetchRequests();
    fetchPricing();
    fetchHealthDetails();
    fetchRevenue();
    fetchRevenueSummary();
    fetchProductAnalytics();
    fetchAgencyBookings();
    fetchReviews();
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchProductAnalytics({ silent: true });
      }
    }, 30000);

    return () => window.clearInterval(interval);
  }, []);

  const monthlyAmount = pricing?.plans?.monthly ?? null;
  const yearlyAmount = pricing?.plans?.yearly ?? null;
  const pricingReady = Number(monthlyAmount || 0) > 0 && Number(yearlyAmount || 0) > 0;
  const requiredChecks = health?.envSanity?.required || {};
  const paymentChecks = health?.envSanity?.payments || {};
  const aiChecks = health?.envSanity?.ai || {};
  const recurringChecks = health?.envSanity?.recurring || {};
  const requiredHealthy = Object.values(requiredChecks).length > 0 && Object.values(requiredChecks).every(Boolean);
  const paymentHealthy = paymentChecks.simulationEnabled || (paymentChecks.razorpayKeyId && paymentChecks.razorpayKeySecret);
  const envHealthy = requiredHealthy && Boolean(paymentHealthy);
  const aiReady = Boolean(aiChecks.ready);
  const aiStatusLabel = aiChecks.status === 'fallback-ready'
    ? 'Fallback Ready'
    : aiReady ? 'Ready' : 'Needs Key';
  const agencyRevenue = agencyBookings
    .filter((booking) => ['paid', 'in_progress', 'delivered'].includes(booking.status))
    .reduce((sum, booking) => sum + Number(booking.amount || 0), 0);
  const getAgencyStatusClass = (status) => {
    if (status === 'delivered') return 'border-emerald-400/10 bg-emerald-400/5 text-emerald-400';
    if (status === 'in_progress' || status === 'paid') return 'border-sky-400/10 bg-sky-400/5 text-sky-700 dark:text-sky-300';
    if (status === 'payment_pending') return 'border-yellow-400/10 bg-yellow-400/5 text-yellow-400';
    return 'border-red-400/10 bg-red-400/5 text-rose-700 dark:text-[#FCA5A5]';
  };
  const productTotals = productAnalytics?.totals || {};
  const registeredMembers = Number(productTotals.registeredMembers || 0);
  const uniqueVisitors = Number(productTotals.uniqueVisitors || 0);
  const paidMembers = Number(productTotals.paidMembers || 0);
  const signupRate = uniqueVisitors > 0 ? (registeredMembers / uniqueVisitors) * 100 : 0;
  const paidRate = registeredMembers > 0 ? (paidMembers / registeredMembers) * 100 : 0;
  const dailyActivity = productAnalytics?.dailyActivity || [];
  const userGraphMax = getUserGraphMax(dailyActivity);
  const latestDailyActivity = dailyActivity[dailyActivity.length - 1] || {};
  const activeGraphIndex = hoveredGraphIndex ?? selectedGraphIndex ?? (dailyActivity.length > 0 ? dailyActivity.length - 1 : -1);
  const activeDailyActivity = dailyActivity[activeGraphIndex] || latestDailyActivity;
  const selectedDailyActivity = selectedGraphIndex === null ? null : dailyActivity[selectedGraphIndex];
  const selectedDayActions = Array.isArray(selectedDailyActivity?.actions) ? selectedDailyActivity.actions : [];
  const commonActionDetails = Array.isArray(productAnalytics?.topEvents) ? productAnalytics.topEvents : [];
  const activitySummaryItems = selectedDailyActivity
    ? [
      { label: 'Viewers', value: selectedDailyActivity.visitors, tone: 'text-sky-700 dark:text-sky-300' },
      { label: 'Members', value: selectedDailyActivity.members, tone: 'text-emerald-700 dark:text-[#6EE7B7]' },
      { label: 'Actions', value: selectedDailyActivity.featureEvents, tone: 'text-amber-700 dark:text-[#FCD34D]' },
      { label: 'Signups', value: selectedDailyActivity.signups, tone: 'text-slate-900 dark:text-[#F4F4F5]' }
    ]
    : [
      { label: 'All viewers', value: productTotals.uniqueVisitors, tone: 'text-sky-700 dark:text-sky-300' },
      { label: 'All members', value: productTotals.registeredMembers, tone: 'text-emerald-700 dark:text-[#6EE7B7]' },
      { label: 'Feature actions', value: commonActionDetails.reduce((sum, item) => sum + Number(item.events || 0), 0), tone: 'text-amber-700 dark:text-[#FCD34D]' },
      { label: 'Paid users', value: productTotals.paidMembers, tone: 'text-slate-900 dark:text-[#F4F4F5]' }
    ];
  const activeGraphX = activeGraphIndex >= 0 ? getUserGraphX(dailyActivity, activeGraphIndex) : USER_GRAPH_PADDING;
  const activeTooltipX = Math.max(44, Math.min(USER_GRAPH_WIDTH - 190, activeGraphX - 78));
  const userGraphLines = [
    { key: 'visitors', label: 'Unique viewers', color: '#38bdf8' },
    { key: 'members', label: 'Logged-in members', color: '#34d399' },
    { key: 'featureEvents', label: 'Feature actions', color: '#facc15' }
  ];
  const platformEarnings = revenue?.platformEarnings || {};
  const earningSources = platformEarnings.sources || {};
  const paidUsersList = revenue?.paidUsers || [];
  const revenueUserAccess = revenue?.userAccess || {};
  const analyticsUserAccess = productAnalytics?.userAccess || {};
  const revenueAccessUsers = Array.isArray(revenueUserAccess.users) ? revenueUserAccess.users : [];
  const analyticsAccessUsers = Array.isArray(analyticsUserAccess.users) ? analyticsUserAccess.users : [];
  const userAccessUsers = revenueAccessUsers.length > 0 ? revenueAccessUsers : analyticsAccessUsers;

  const personaSummary = useMemo(() => {
    const freelancers = userAccessUsers.filter((u) => u.persona === 'freelancer');
    const nonFreelancers = userAccessUsers.filter((u) => u.persona && u.persona !== 'freelancer');
    const pending = userAccessUsers.filter((u) => !u.persona);

    const beginners = freelancers.filter((u) => u.freelanceExperience === 'beginner');
    const exp1to3 = freelancers.filter((u) => u.freelanceExperience === '1_to_3_years');
    const exp3to5 = freelancers.filter((u) => u.freelanceExperience === '3_to_5_years');
    const exp5plus = freelancers.filter((u) => u.freelanceExperience === '5_plus_years');

    return {
      freelancers: freelancers.length,
      nonFreelancers: nonFreelancers.length,
      pending: pending.length,
      beginners: beginners.length,
      experienced: freelancers.length - beginners.length,
      exp1to3: exp1to3.length,
      exp3to5: exp3to5.length,
      exp5plus: exp5plus.length
    };
  }, [userAccessUsers]);

  const userAccessSummary = useMemo(() => {
    if (userAccessUsers.length === 0) {
      const fallback = revenueUserAccess.summary || analyticsUserAccess.summary || {};
      return {
        total: Number(fallback.total || 0),
        paid: Number(fallback.paid || 0),
        freeAccess: Number(fallback.freeAccess || 0),
        demo: Number(fallback.demo || 0),
        expired: Number(fallback.expired || 0),
        free: Number(fallback.free || 0)
      };
    }
    return {
      total: userAccessUsers.length,
      paid: userAccessUsers.filter((u) => u.accessCategory === 'paid' || (u.accessType === 'paid' && !u.isExpired)).length,
      freeAccess: userAccessUsers.filter((u) => u.accessCategory === 'free_access').length,
      demo: userAccessUsers.filter((u) => u.isDemo || u.accessCategory === 'demo').length,
      expired: userAccessUsers.filter((u) => u.isExpired || u.accessCategory === 'expired').length,
      free: userAccessUsers.filter((u) => u.accessCategory === 'free').length
    };
  }, [userAccessUsers, revenueUserAccess.summary, analyticsUserAccess.summary]);

  const userAccessLoading = revenueLoading || (revenueAccessUsers.length === 0 && productAnalyticsLoading);
  const hasUserAccessSummaryOnly = userAccessUsers.length === 0 && Number(userAccessSummary.total || 0) > 0;
  const normalizedUserAccessSearch = userAccessSearch.trim().toLowerCase();
  const filteredUserAccessUsers = userAccessUsers.filter((user) => {
    // 1. Access & Persona filter
    if (accessFilter === 'freelancer') {
      if (user.persona !== 'freelancer') return false;
    } else if (accessFilter === 'non_freelancer') {
      if (!user.persona || user.persona === 'freelancer') return false;
    } else if (accessFilter === 'beginner') {
      if (user.persona !== 'freelancer' || user.freelanceExperience !== 'beginner') return false;
    } else if (accessFilter === 'pending') {
      if (user.persona) return false;
    } else if (accessFilter === 'paid') {
      const isPaid = (user.accessCategory === 'paid' || user.accessType === 'paid') && !user.isExpired;
      if (!isPaid) return false;
    } else if (accessFilter === 'demo') {
      if (!user.isDemo && user.accessCategory !== 'demo') return false;
    } else if (accessFilter === 'free_access') {
      if (user.accessCategory !== 'free_access') return false;
    } else if (accessFilter === 'expired') {
      if (!user.isExpired && user.accessCategory !== 'expired') return false;
    }

    // 2. Search query filter
    if (!normalizedUserAccessSearch) return true;
    return [user.email, user.name, user.phone, user.plan, user.accessType, user.accessCategory, user.persona, user.freelanceExperience]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(normalizedUserAccessSearch));
  });

  return (
    <div className="premium-page min-h-screen text-slate-900 dark:text-[#F4F4F5]">
      <Navbar />

      <main className="container-custom py-8 sm:py-10 md:py-16">
        <div className="reveal mb-12">
          <div className="flex items-center gap-2 mb-4">
            <span className="h-px w-8 bg-red-500" />
            <p className="text-[10px] font-black uppercase tracking-widest text-red-500">Security & Permissions</p>
          </div>
          <h1 className="text-4xl font-black sm:text-5xl tracking-tight text-slate-900 dark:text-[#F4F4F5] mb-4">
            Payment Audit
          </h1>
          <p className="max-w-2xl text-lg text-slate-600 dark:text-[#C4C4CC] font-medium leading-relaxed">
            Verify manual payment evidence and confirm live checkout pricing. <a className="font-bold underline" href="/admin/team">Open Team HQ →</a>
          </p>
        </div>

        <section className="reveal reveal-delay-1 mb-12 premium-panel overflow-hidden">
          <div className="border-b border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-5 sm:p-8">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="mb-2 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Product Growth</p>
                <h2 className="text-2xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5]">Unique member and usage analytics</h2>
                <p className="mt-2 max-w-2xl text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                  Counts unique/new people only. Repeated visits from the same visitor are ignored in the main numbers.
                </p>
              </div>
              <span className={`inline-flex rounded-full border px-3 py-1.5 text-[10px] font-black uppercase tracking-widest ${
                productAnalyticsError ? 'border-red-400/10 bg-red-400/5 text-red-400' : 'border-emerald-400/10 bg-emerald-400/5 text-emerald-400'
              }`}>
                {productAnalyticsError ? 'Unavailable' : 'Live Tracking'}
              </span>
            </div>
          </div>

          <div className="grid gap-6 p-5 sm:p-8 md:grid-cols-2 xl:grid-cols-5">
            {[
              { label: 'Total Unique Viewers', value: productTotals.newProductViewers ?? productTotals.uniqueVisitors, tone: 'text-sky-700 dark:text-sky-300' },
              { label: 'View-Only (No Signup)', value: productTotals.viewOnlyVisitors, tone: 'text-sky-400' },
              { label: 'Signed Up & Viewed', value: productTotals.signedUpAndViewed, tone: 'text-slate-900 dark:text-[#F4F4F5]' },
              { label: 'Free Users', value: productTotals.freeAccessMembers, tone: 'text-amber-700 dark:text-[#FCD34D]' },
              { label: 'Paid Users', value: productTotals.paidMembers, tone: 'text-emerald-700 dark:text-[#6EE7B7]' }
            ].map((item) => (
              <div key={item.label} className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-5">
                <p className="mb-3 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">{item.label}</p>
                <p className={`text-3xl font-black tracking-tight ${item.tone}`}>
                  {productAnalyticsLoading ? '--' : formatNumber(item.value)}
                </p>
              </div>
            ))}
          </div>

          {/* User Journey Funnel Breakdown */}
          <div className="border-t border-slate-200 dark:border-[#38383F] px-5 pb-6 pt-6 sm:px-8">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">User Journey Funnel</p>
                <h3 className="mt-1 text-xl font-black text-slate-900 dark:text-[#F4F4F5]">Where members are in the product</h3>
              </div>
              <div className="flex items-center gap-3">
                {cleanupResult && (
                  <span className={`rounded-full border px-3 py-1.5 text-[10px] font-black uppercase tracking-widest ${
                    cleanupResult.ok
                      ? 'border-emerald-400/10 bg-emerald-400/5 text-emerald-700 dark:text-[#6EE7B7]'
                      : 'border-red-400/10 bg-red-400/5 text-rose-700 dark:text-[#FCA5A5]'
                  }`}>
                    {cleanupResult.message || (cleanupResult.ok ? 'Done' : 'Failed')}
                  </span>
                )}
                <button
                  type="button"
                  onClick={runCleanupDuplicates}
                  disabled={cleanupLoading}
                  className="rounded-full border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-4 py-1.5 text-[10px] font-black uppercase tracking-widest text-slate-800 dark:text-[#F4F4F5] transition hover:border-rose-200 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {cleanupLoading ? 'Cleaning...' : '🧹 Remove Duplicate Events'}
                </button>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
              {[
                { label: '👁️ Just Viewed', value: productTotals.viewOnlyVisitors, desc: 'Anonymous – never signed up', border: 'border-sky-200 bg-sky-400/[0.06]', text: 'text-sky-700 dark:text-sky-300' },
                { label: '📝 Signed Up & Browsed', value: productTotals.signedUpAndViewed, desc: 'Registered members who viewed', border: 'border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619]', text: 'text-slate-900 dark:text-[#F4F4F5]' },
                { label: '🎁 30-Day Free Access', value: productTotals.freeAccess30DayMembers, desc: 'Active free trial window', border: 'border-amber-200 bg-yellow-400/[0.06]', text: 'text-amber-700 dark:text-[#FCD34D]' },
                { label: '🔬 Tried Demo', value: productTotals.demoMembers, desc: 'isDemo accounts', border: 'border-violet-200 bg-violet-400/[0.06]', text: 'text-violet-700' },
                { label: '💳 Paid Members', value: productTotals.paidMembers, desc: 'Active paid subscriptions', border: 'border-emerald-200 bg-emerald-400/[0.06]', text: 'text-emerald-700 dark:text-[#6EE7B7]' }
              ].map((item) => (
                <div key={item.label} className={`rounded-[2rem] border p-5 ${item.border}`}>
                  <p className="text-xs font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">{item.label}</p>
                  <p className={`mt-3 text-4xl font-black tracking-tight ${item.text}`}>
                    {productAnalyticsLoading ? '--' : formatNumber(item.value)}
                  </p>
                  <p className="mt-2 text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="px-5 pb-5 sm:px-8 sm:pb-8">
            <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-5 sm:p-6">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Real-Time User Graph</p>
                  <h3 className="mt-2 text-2xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5]">14-day user activity</h3>
                  <p className="mt-2 max-w-2xl text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                    Click a day to inspect only that day&apos;s user actions. Without a selection, the panel shows the overall product summary.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-sky-400/10 bg-sky-400/5 px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-sky-700 dark:text-sky-300">
                    Auto 30s
                  </span>
                  <span className="rounded-full border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">
                    {formatDateTime(analyticsUpdatedAt || productAnalytics?.refreshedAt)}
                  </span>
                  <button
                    type="button"
                    onClick={() => fetchProductAnalytics()}
                    disabled={productAnalyticsLoading}
                    className="rounded-full border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-4 py-1.5 text-[10px] font-black uppercase tracking-widest text-slate-800 dark:text-[#F4F4F5] transition hover:border-sky-200 hover:text-sky-300 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {productAnalyticsLoading ? 'Refreshing' : 'Refresh'}
                  </button>
                  {selectedGraphIndex !== null && (
                    <button
                      type="button"
                      onClick={() => setSelectedGraphIndex(null)}
                      className="rounded-full border border-amber-200 bg-amber-50 px-4 py-1.5 text-[10px] font-black uppercase tracking-widest text-amber-700 dark:text-[#FCD34D] transition hover:bg-amber-50"
                    >
                      Show all activity
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_240px]">
                <div className="min-w-0 overflow-hidden rounded-[1.5rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                  {dailyActivity.length > 0 ? (
                    <>
                      <div className="overflow-x-auto" onMouseLeave={() => setHoveredGraphIndex(null)}>
                        <svg
                          viewBox={`0 0 ${USER_GRAPH_WIDTH} ${USER_GRAPH_HEIGHT}`}
                          className="h-64 min-w-[640px] w-full sm:min-w-0"
                          role="img"
                          aria-label="Fourteen day user activity graph"
                        >
                          {[0, 1, 2, 3].map((line) => {
                            const y = USER_GRAPH_PADDING + ((USER_GRAPH_HEIGHT - (USER_GRAPH_PADDING * 2)) / 3) * line;
                            return (
                              <line
                                key={line}
                                x1={USER_GRAPH_PADDING}
                                y1={y}
                                x2={USER_GRAPH_WIDTH - USER_GRAPH_PADDING}
                                y2={y}
                                stroke="rgba(255,255,255,0.08)"
                                strokeWidth="1"
                              />
                            );
                          })}

                          <text x="4" y={USER_GRAPH_PADDING + 4} fill="rgba(255,255,255,0.45)" fontSize="12" fontWeight="700">
                            {formatNumber(userGraphMax)}
                          </text>
                          <text x="12" y={USER_GRAPH_HEIGHT - USER_GRAPH_PADDING + 4} fill="rgba(255,255,255,0.45)" fontSize="12" fontWeight="700">
                            0
                          </text>

                          {userGraphLines.map((line) => (
                            <polyline
                              key={line.key}
                              points={buildUserGraphPoints(dailyActivity, line.key, userGraphMax)}
                              fill="none"
                              stroke={line.color}
                              strokeWidth="4"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              opacity="0.95"
                              style={{
                                filter: hoveredGraphIndex === null ? 'none' : `drop-shadow(0 0 8px ${line.color})`,
                                transform: hoveredGraphIndex === null ? 'translateY(0)' : 'translateY(-1px)',
                                transition: 'filter 220ms ease, transform 220ms ease'
                              }}
                            />
                          ))}

                          {activeGraphIndex >= 0 && (
                            <>
                              <line
                                x1={activeGraphX}
                                y1={USER_GRAPH_PADDING - 6}
                                x2={activeGraphX}
                                y2={USER_GRAPH_HEIGHT - USER_GRAPH_PADDING + 8}
                                stroke="rgba(255,255,255,0.22)"
                                strokeDasharray="5 6"
                                strokeWidth="2"
                              />

                              {userGraphLines.map((line) => (
                                <circle
                                  key={`${line.key}-active`}
                                  cx={activeGraphX}
                                  cy={getUserGraphY(activeDailyActivity, line.key, userGraphMax)}
                                  r={hoveredGraphIndex === null ? 4 : 6}
                                  fill={line.color}
                                  stroke="#050505"
                                  strokeWidth="3"
                                  style={{ transition: 'r 180ms ease, cy 180ms ease' }}
                                />
                              ))}

                              <g
                                transform={`translate(${activeTooltipX}, 14)`}
                                pointerEvents="none"
                                style={{ transition: 'transform 180ms ease' }}
                              >
                                <rect
                                  width="170"
                                  height="88"
                                  rx="16"
                                  fill="rgba(3,7,18,0.92)"
                                  stroke="rgba(255,255,255,0.12)"
                                />
                                <text x="14" y="22" fill="rgba(255,255,255,0.92)" fontSize="12" fontWeight="800">
                                  {activeDailyActivity.label || 'Selected day'}
                                </text>
                                <text x="14" y="44" fill="#38bdf8" fontSize="11" fontWeight="800">
                                  Viewers: {formatNumber(activeDailyActivity.visitors)}
                                </text>
                                <text x="14" y="62" fill="#34d399" fontSize="11" fontWeight="800">
                                  Members: {formatNumber(activeDailyActivity.members)}
                                </text>
                                <text x="14" y="80" fill="#facc15" fontSize="11" fontWeight="800">
                                  Actions: {formatNumber(activeDailyActivity.featureEvents)}
                                </text>
                              </g>
                            </>
                          )}

                          {dailyActivity.map((row, index) => {
                            const shouldShow = index === 0 || index === dailyActivity.length - 1 || index % 3 === 0;
                            if (!shouldShow) return null;
                            const x = getUserGraphX(dailyActivity, index);
                            return (
                              <text
                                key={row.date}
                                x={x}
                                y={USER_GRAPH_HEIGHT - 6}
                                textAnchor={index === 0 ? 'start' : index === dailyActivity.length - 1 ? 'end' : 'middle'}
                                fill="rgba(255,255,255,0.45)"
                                fontSize="11"
                                fontWeight="700"
                              >
                                {row.label}
                              </text>
                            );
                          })}

                          {dailyActivity.map((row, index) => {
                            const x = getUserGraphX(dailyActivity, index);
                            const previousX = index === 0
                              ? USER_GRAPH_PADDING
                              : (getUserGraphX(dailyActivity, index - 1) + x) / 2;
                            const nextX = index === dailyActivity.length - 1
                              ? USER_GRAPH_WIDTH - USER_GRAPH_PADDING
                              : (x + getUserGraphX(dailyActivity, index + 1)) / 2;

                            return (
                              <rect
                                key={`${row.date}-hover-zone`}
                                x={previousX}
                                y="0"
                                width={Math.max(1, nextX - previousX)}
                                height={USER_GRAPH_HEIGHT}
                                fill="transparent"
                                tabIndex="0"
                                onMouseEnter={() => setHoveredGraphIndex(index)}
                                onFocus={() => setHoveredGraphIndex(index)}
                                onClick={() => setSelectedGraphIndex(index)}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    setSelectedGraphIndex(index);
                                  }
                                }}
                                aria-label={`Show activity for ${row.label}`}
                                style={{ cursor: 'pointer' }}
                              />
                            );
                          })}
                        </svg>
                      </div>

                      <div className="mt-4 flex flex-wrap gap-3">
                        {userGraphLines.map((line) => (
                          <div key={line.key} className="flex items-center gap-2 rounded-full border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-3 py-2">
                            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: line.color }} />
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">{line.label}</span>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="flex min-h-64 items-center justify-center rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6 text-center">
                      <p className="text-sm font-semibold text-slate-600 dark:text-[#C4C4CC]">
                        {productAnalyticsLoading ? 'Loading live graph...' : 'No graph data yet.'}
                      </p>
                    </div>
                  )}
                </div>

                <div className="grid gap-3">
                  <div className={`rounded-2xl border p-4 transition duration-300 ${
                    selectedGraphIndex === null
                      ? 'border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619]'
                      : 'border-sky-200 bg-sky-50 shadow-lg shadow-sky-950/20'
                  }`}>
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">
                      {selectedGraphIndex === null ? 'Common overview' : 'Selected day'}
                    </p>
                    <p className="mt-2 text-lg font-black tracking-tight text-slate-900 dark:text-[#F4F4F5]">
                      {selectedDailyActivity?.label || 'All tracked activity'}
                    </p>
                  </div>

                  {activitySummaryItems.map((item) => (
                    <div key={item.label} className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4 transition duration-300 hover:-translate-y-0.5 hover:border-slate-200 dark:border-[#38383F]">
                      <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">{item.label}</p>
                      <p className={`mt-2 text-3xl font-black tracking-tight ${item.tone}`}>
                        {productAnalyticsLoading ? '--' : formatNumber(item.value)}
                      </p>
                    </div>
                  ))}

                  <div className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">
                      {selectedDailyActivity ? 'Actions on this day' : 'Common feature actions'}
                    </p>
                    <div className="mt-3 grid gap-2">
                      {(selectedDailyActivity ? selectedDayActions : commonActionDetails).slice(0, 5).map((item) => (
                        <div key={item.name || item.eventName} className="flex items-center justify-between gap-3 text-xs">
                          <span className="min-w-0 truncate font-bold text-slate-700 dark:text-[#C4C4CC]">{item.name || item.eventName}</span>
                          <span className="shrink-0 font-black text-amber-700 dark:text-[#FCD34D]">{formatNumber(item.events)}</span>
                        </div>
                      ))}
                      {(selectedDailyActivity ? selectedDayActions : commonActionDetails).length === 0 && (
                        <p className="text-xs font-semibold text-slate-500 dark:text-[#A1A1AA]">No tracked feature actions for this view.</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-6 px-5 pb-5 sm:px-8 sm:pb-8 lg:grid-cols-3">
            <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Growth Funnel</p>
              <div className="mt-4 grid gap-3">
                {[
                  ['Visitor to member', formatPercent(signupRate)],
                  ['Member to paid', formatPercent(paidRate)],
                  ['Paid conversion', formatPercent(productTotals.paidConversionRate)]
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                    <span className="text-xs font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">{label}</span>
                    <span className="text-lg font-black text-slate-900 dark:text-[#F4F4F5]">{productAnalyticsLoading ? '--' : value}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Access Mix</p>
              <div className="mt-4 grid grid-cols-2 gap-3 text-center">
                {[
                  ['Trial', productTotals.trialMembers],
                  ['Early', productTotals.earlyAccessMembers],
                  ['Paid', productTotals.paidMembers],
                  ['Admins', productTotals.adminMembers]
                ].map(([label, value]) => (
                  <div key={label} className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                    <p className="text-2xl font-black text-slate-900 dark:text-[#F4F4F5]">{productAnalyticsLoading ? '--' : formatNumber(value)}</p>
                    <p className="mt-1 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">{label}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">New In Last 7 Days</p>
              <p className="mt-4 text-4xl font-black text-slate-900 dark:text-[#F4F4F5]">
                {productAnalyticsLoading ? '--' : formatNumber(productAnalytics?.last7Days?.newVisitors)}
              </p>
              <p className="mt-2 text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">
                {productAnalyticsLoading
                  ? 'Checking...'
                  : `${formatNumber(productAnalytics?.last7Days?.uniqueVisitors)} unique visitors active, repeated visits ignored`}
              </p>
            </div>
          </div>

          {!productAnalyticsLoading && (
            <div className="grid gap-6 border-t border-slate-200 dark:border-[#38383F] p-5 sm:p-8 lg:grid-cols-2">
              <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Top Pages</p>
                <p className="mt-2 text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                  Shows where users spend attention, so you can improve the real conversion path.
                </p>
                <div className="mt-4 grid gap-3">
                  {(productAnalytics?.topPages || []).length > 0 ? productAnalytics.topPages.map((page) => (
                    <div key={page.path} className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-black text-slate-900 dark:text-[#F4F4F5]">{page.title || page.path}</p>
                          <p className="mt-1 truncate text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">{page.path}</p>
                        </div>
                        <span className="shrink-0 rounded-full border border-sky-400/10 bg-sky-400/5 px-2.5 py-1 text-[9px] font-black uppercase tracking-widest text-sky-700 dark:text-sky-300">
                          {formatNumber(page.uniqueVisitors)} users
                        </span>
                      </div>
                    </div>
                  )) : (
                    <p className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4 text-sm font-semibold text-slate-600 dark:text-[#C4C4CC]">
                      No page data yet.
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Feature Usage</p>
                <p className="mt-2 text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                  Shows what users actually do after landing, not repeated page refreshes.
                </p>
                <div className="mt-4 grid gap-3">
                  {(productAnalytics?.topEvents || []).length > 0 ? productAnalytics.topEvents.map((event) => (
                    <div key={event.eventName} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-black text-slate-900 dark:text-[#F4F4F5]">{event.eventName}</p>
                        <p className="mt-1 text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">
                          {formatNumber(event.users)} members / {formatNumber(event.visitors)} visitors
                        </p>
                      </div>
                      <span className="text-lg font-black text-emerald-700 dark:text-[#6EE7B7]">{formatNumber(event.events)}</span>
                    </div>
                  )) : (
                    <p className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4 text-sm font-semibold text-slate-600 dark:text-[#C4C4CC]">
                      No feature events yet.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {!productAnalyticsLoading && productAnalytics?.recentActivity?.length > 0 && (
            <div className="border-t border-slate-200 dark:border-[#38383F] p-5 sm:p-8">
              <p className="mb-4 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Recent Unique Product Viewers</p>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                {productAnalytics.recentActivity.map((event) => (
                  <div key={event.id} className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                    <p className="truncate text-sm font-black text-slate-900 dark:text-[#F4F4F5]">{event.title || event.path || 'Product view'}</p>
                    <p className="mt-1 truncate text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">{event.path || '/'}</p>
                    <p className="mt-3 text-[10px] font-black uppercase tracking-widest text-sky-700 dark:text-sky-300">{event.plan || 'visitor'}</p>
                    <p className="mt-1 text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">{formatDateTime(event.createdAt)}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {productAnalyticsError && (
            <div className="px-8 pb-8">
              <div className="rounded-2xl border border-amber-400/20 bg-amber-50 p-4 text-sm font-bold text-amber-700 dark:text-[#FCD34D] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <span>{productAnalyticsError}</span>
                <button
                  type="button"
                  onClick={() => fetchProductAnalytics()}
                  className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 dark:text-[#F4F4F5] text-xs font-black uppercase tracking-wider transition w-fit"
                >
                  Retry Now
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="reveal reveal-delay-1 mb-12 premium-panel overflow-hidden">
          <div className="border-b border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-5 sm:p-8">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="mb-2 text-[10px] font-black uppercase tracking-widest text-emerald-700 dark:text-[#6EE7B7]">Admin-only earnings</p>
                <h2 className="text-2xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5]">How much this product earned</h2>
                <p className="mt-2 max-w-2xl text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                  Counts ClientFlow AI plan money and paid setup services. Users&apos; paid invoices are shown separately because that money belongs to their clients/business.
                </p>
              </div>
              <span className={`inline-flex rounded-full border px-3 py-1.5 text-[10px] font-black uppercase tracking-widest ${
                revenueError ? 'border-red-400/10 bg-red-400/5 text-red-400' : 'border-emerald-400/10 bg-emerald-400/5 text-emerald-400'
              }`}>
                {revenueError ? 'Unavailable' : 'Admin only'}
              </span>
            </div>
          </div>

          {/* Live Revenue & Conversion Summary */}
          <div className="mx-5 mb-2 mt-5 rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-emerald-950/40 via-black/40 to-emerald-950/20 p-5 sm:mx-8">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-emerald-700 dark:text-[#6EE7B7]">
                  Live Growth & Conversion
                </span>
                <h3 className="mt-1 text-lg font-black text-slate-900 dark:text-[#F4F4F5]">Monthly Recurring Revenue & Conversions</h3>
                <p className="text-xs text-slate-600 dark:text-[#C4C4CC] mt-0.5">Automated stats across monthly, annual, and founder tiers</p>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-3 text-center sm:text-right">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">Total Users</p>
                  <p className="text-xl font-black text-slate-900 dark:text-[#F4F4F5]">{revenueSummaryLoading ? '--' : formatNumber(revenueSummary?.totalUsers)}</p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-3 text-center sm:text-right">
                  <p className="text-[10px] font-black uppercase tracking-widest text-emerald-400">Conversion Rate</p>
                  <p className="text-xl font-black text-emerald-700 dark:text-[#6EE7B7]">{revenueSummaryLoading ? '--' : `${revenueSummary?.conversionRate || 0}%`}</p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-3 text-center sm:text-right">
                  <p className="text-[10px] font-black uppercase tracking-widest text-amber-700 dark:text-[#FCD34D]">Live MRR</p>
                  <p className="text-xl font-black text-amber-700 dark:text-[#FCD34D]">{revenueSummaryLoading ? '--' : formatMoney(revenueSummary?.mrr)}</p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-3 text-center sm:text-right">
                  <p className="text-[10px] font-black uppercase tracking-widest text-sky-400">Active Paid</p>
                  <p className="text-xl font-black text-sky-700 dark:text-sky-300">{revenueSummaryLoading ? '--' : `${revenueSummary?.paidUsers || 0} (${revenueSummary?.activeMonthly || 0}M / ${revenueSummary?.activeYearly || 0}Y)`}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-6 p-5 sm:p-8 md:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Total Product Earned', value: formatMoney(platformEarnings.totalEarned), tone: 'text-emerald-700 dark:text-[#6EE7B7]' },
              { label: 'Plan Earnings', value: formatMoney(platformEarnings.planRevenue), tone: 'text-slate-900 dark:text-[#F4F4F5]' },
              { label: 'Setup Services Earned', value: formatMoney(platformEarnings.agencyRevenue), tone: 'text-amber-700 dark:text-[#FCD34D]' },
              { label: 'MRR Estimate', value: formatMoney(revenue?.subscriptions?.mrr), tone: 'text-sky-700 dark:text-sky-300' }
            ].map((item) => (
              <div key={item.label} className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
                <p className="mb-3 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">{item.label}</p>
                <p className={`text-3xl font-black tracking-tight ${item.tone}`}>{revenueLoading ? '--' : item.value}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-6 px-5 pb-5 sm:px-8 sm:pb-8 lg:grid-cols-2">
            <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Earning Sources</p>
              <div className="mt-4 grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
                {[
                  ['Subscriptions', formatMoney(earningSources.subscriptions?.collected)],
                  ['Manual Plans', formatMoney(earningSources.manualApprovals?.collected)],
                  ['Direct Checkout', formatMoney(earningSources.directCheckoutEstimate?.collected)],
                  ['Setup Services', formatMoney(earningSources.agencySetup?.collected)]
                ].map(([label, value]) => (
                  <div key={label} className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                    <p className="text-xl font-black text-slate-900 dark:text-[#F4F4F5]">{revenueLoading ? '--' : value}</p>
                    <p className="mt-1 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">{label}</p>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-xs font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                {platformEarnings.note || 'Only admin accounts can load this API.'}
              </p>
            </div>

            <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">User Invoice Money</p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                  <p className="text-2xl font-black text-slate-900 dark:text-[#F4F4F5]">{revenueLoading ? '--' : formatMoney(revenue?.invoices?.paidRevenue)}</p>
                  <p className="mt-1 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Paid by their clients</p>
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                  <p className="text-2xl font-black text-amber-700 dark:text-[#FCD34D]">{revenueLoading ? '--' : formatMoney(revenue?.invoices?.pendingRevenue)}</p>
                  <p className="mt-1 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Pending invoices</p>
                </div>
              </div>
              <p className="mt-4 text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">
                {revenueLoading ? 'Checking...' : `${revenue?.invoices?.paymentLinks || 0} payment links / ${revenue?.invoices?.paidInvoices || 0} paid invoices`}
              </p>
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-[#38383F] p-5 sm:p-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Paid Users</p>
                <h3 className="mt-2 text-xl font-black text-slate-900 dark:text-[#F4F4F5]">Who paid for the product</h3>
              </div>
              <span className="inline-flex rounded-full border border-emerald-400/10 bg-emerald-400/5 px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-emerald-700 dark:text-[#6EE7B7]">
                {revenueLoading ? '--' : `${paidUsersList.length} users`}
              </span>
            </div>

            {revenueLoading ? (
              <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {[1, 2, 3].map((item) => (
                  <div key={item} className="h-36 animate-pulse rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619]" />
                ))}
              </div>
            ) : paidUsersList.length === 0 ? (
              <div className="mt-5 rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6 text-sm font-semibold text-slate-600 dark:text-[#C4C4CC]">
                No paid users yet. When someone buys Pro or an approved paid plan, their name will appear here.
              </div>
            ) : (
              <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {paidUsersList.map((user) => (
                  <div key={user.id || user.email} className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-black text-slate-900 dark:text-[#F4F4F5]">{user.name || 'Unnamed user'}</p>
                        <p className="mt-1 truncate text-xs font-bold text-slate-600 dark:text-[#C4C4CC]">{user.email || 'No email'}</p>
                      </div>
                      <span className="shrink-0 rounded-full border border-emerald-400/10 bg-emerald-400/5 px-2.5 py-1 text-[9px] font-black uppercase tracking-widest text-emerald-700 dark:text-[#6EE7B7]">
                        {getPlanLabel(user.plan)}
                      </span>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <div className="rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-3">
                        <p className="text-[9px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Amount</p>
                        <p className="mt-1 text-sm font-black text-emerald-700 dark:text-[#6EE7B7]">{formatMoney(user.amount)}</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-3">
                        <p className="text-[9px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Status</p>
                        <p className="mt-1 truncate text-sm font-black capitalize text-slate-900 dark:text-[#F4F4F5]">{getStatusLabel(user.subscriptionStatus)}</p>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">
                      <span>Paid: {formatDate(user.lastPaymentAt || user.planStartedAt)}</span>
                      <span>Expire: {formatDate(user.planExpiresAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-slate-200 dark:border-[#38383F] p-5 sm:p-8">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Access Segmentation & Expiry</p>
                <h3 className="mt-2 text-xl font-black text-slate-900 dark:text-[#F4F4F5]">Plan access checker</h3>
                <p className="mt-2 max-w-2xl text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                  Separated view for demo, paid, 30-day free access, and expired members with one-click expiry notifications.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {adminActionMsg && (
                  <span className={`rounded-full border px-3 py-1.5 text-[10px] font-black uppercase tracking-widest ${
                    adminActionMsg.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:text-[#6EE7B7]'
                      : 'border-rose-200 bg-rose-50 text-rose-700 dark:text-[#FCA5A5]'
                  }`}>
                    {adminActionMsg.message}
                  </span>
                )}
                {testEmailResult && (
                  <span className={`rounded-full border px-3 py-1.5 text-[10px] font-black uppercase tracking-widest ${
                    testEmailResult.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:text-[#6EE7B7]'
                      : 'border-rose-200 bg-rose-50 text-rose-700 dark:text-[#FCA5A5]'
                  }`}>
                    {testEmailResult.message}
                  </span>
                )}
                {notifyNoticeResult && (
                  <span className={`rounded-full border px-3 py-1.5 text-[10px] font-black uppercase tracking-widest ${
                    notifyNoticeResult.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:text-[#6EE7B7]'
                      : 'border-rose-200 bg-rose-50 text-rose-700 dark:text-[#FCA5A5]'
                  }`}>
                    {notifyNoticeResult.message}
                  </span>
                )}
                {requestPhonesResult && (
                  <span className={`rounded-full border px-3 py-1.5 text-[10px] font-black uppercase tracking-widest ${
                    requestPhonesResult.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:text-[#6EE7B7]'
                      : 'border-rose-200 bg-rose-50 text-rose-700 dark:text-[#FCA5A5]'
                  }`}>
                    {requestPhonesResult.message}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleTestEmailConnection}
                  disabled={testingEmail}
                  className="rounded-full border border-sky-500/40 bg-sky-50 px-4 py-2 text-[10px] font-black uppercase tracking-widest text-sky-700 dark:text-sky-300 transition hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-40"
                  title="Send a live test email to verify credentials and diagnose errors"
                >
                  {testingEmail ? 'Testing Connection...' : '🧪 Test Email Connection'}
                </button>
                <button
                  type="button"
                  onClick={handleRequestPhonesFromActiveUsers}
                  disabled={requestingPhones}
                  className="rounded-full border border-emerald-500/30 bg-emerald-50 px-4 py-2 text-[10px] font-black uppercase tracking-widest text-emerald-700 dark:text-[#6EE7B7] transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40"
                  title="Send email invitation to all users who haven't added WhatsApp yet"
                >
                  {requestingPhones ? 'Sending Emails...' : '📱 Email Users to Add WhatsApp'}
                </button>
                <button
                  type="button"
                  onClick={() => handleNotifyPlanExpired(null)}
                  disabled={notifyingAllExpired || (userAccessSummary.expired || 0) === 0}
                  className="rounded-full border border-red-500/30 bg-rose-50 px-4 py-2 text-[10px] font-black uppercase tracking-widest text-rose-700 dark:text-[#FCA5A5] transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {notifyingAllExpired ? 'Notifying...' : `🔔 Notify All Expired (${userAccessSummary.expired || 0})`}
                </button>
              </div>
            </div>

            {/* Demographic Persona Breakdown */}
            <div className="mt-6 rounded-2xl border border-sky-200 bg-sky-400/[0.03] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-sky-400">User Demographic Insights</p>
                  <h4 className="text-sm font-black text-slate-900 dark:text-[#F4F4F5]">Freelancers vs Non-Freelancers Breakdown</h4>
                </div>
                <div className="flex items-center gap-2 text-[10px] font-bold text-slate-600 dark:text-[#C4C4CC]">
                  <span>Total Members: {formatNumber(userAccessUsers.length)}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <div className="rounded-xl border border-sky-200 bg-sky-400/[0.06] p-3">
                  <p className="text-[9px] font-black uppercase tracking-widest text-sky-700 dark:text-sky-300">💼 Freelancers</p>
                  <p className="mt-1 text-xl font-black text-slate-900 dark:text-[#F4F4F5]">{formatNumber(personaSummary.freelancers)}</p>
                  <p className="mt-0.5 text-[9px] font-bold text-sky-400">
                    {userAccessUsers.length > 0 ? Math.round((personaSummary.freelancers / userAccessUsers.length) * 100) : 0}% of all users
                  </p>
                </div>

                <div className="rounded-xl border border-indigo-400/20 bg-indigo-400/[0.06] p-3">
                  <p className="text-[9px] font-black uppercase tracking-widest text-indigo-700 dark:text-[#C7D2FE]">🏢 Non-Freelancers</p>
                  <p className="mt-1 text-xl font-black text-slate-900 dark:text-[#F4F4F5]">{formatNumber(personaSummary.nonFreelancers)}</p>
                  <p className="mt-0.5 text-[9px] font-bold text-indigo-400">Agencies, Businesses, Students</p>
                </div>

                <div className="rounded-xl border border-amber-400/20 bg-amber-400/[0.06] p-3">
                  <p className="text-[9px] font-black uppercase tracking-widest text-amber-700 dark:text-[#FCD34D]">🌱 Beginners (&lt; 1 yr)</p>
                  <p className="mt-1 text-xl font-black text-slate-900 dark:text-[#F4F4F5]">{formatNumber(personaSummary.beginners)}</p>
                  <p className="mt-0.5 text-[9px] font-bold text-amber-400">Just started freelancing</p>
                </div>

                <div className="rounded-xl border border-emerald-200 bg-emerald-400/[0.06] p-3">
                  <p className="text-[9px] font-black uppercase tracking-widest text-emerald-700 dark:text-[#6EE7B7]">🚀 1–3+ yrs Exp.</p>
                  <p className="mt-1 text-xl font-black text-slate-900 dark:text-[#F4F4F5]">{formatNumber(personaSummary.experienced)}</p>
                  <p className="mt-0.5 text-[9px] font-bold text-emerald-400">Experienced freelancers</p>
                </div>

                <div className="rounded-xl border border-zinc-700/50 bg-zinc-800/40 p-3">
                  <p className="text-[9px] font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">❓ Role Pending</p>
                  <p className="mt-1 text-xl font-black text-slate-900 dark:text-[#F4F4F5]">{formatNumber(personaSummary.pending)}</p>
                  <p className="mt-0.5 text-[9px] font-bold text-slate-600 dark:text-[#C4C4CC]">Old users not logged in yet</p>
                </div>
              </div>
            </div>

            {/* Access Category Summary Counters */}
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
              {[
                { label: 'All Users', value: userAccessSummary.total, tone: 'text-slate-900 dark:text-[#F4F4F5]', border: 'border-slate-200 dark:border-[#38383F]' },
                { label: '💳 Paid Pro', value: userAccessSummary.paid, tone: 'text-emerald-700 dark:text-[#6EE7B7]', border: 'border-emerald-200 bg-emerald-400/[0.04]' },
                { label: '🎁 30-Day Free', value: userAccessSummary.freeAccess, tone: 'text-amber-700 dark:text-[#FCD34D]', border: 'border-amber-200 bg-yellow-400/[0.04]' },
                { label: '🧪 Demo Accounts', value: userAccessSummary.demo, tone: 'text-violet-700', border: 'border-violet-200 bg-violet-400/[0.04]' },
                { label: '⚠️ Expired Plans', value: userAccessSummary.expired, tone: 'text-red-400', border: 'border-rose-200 bg-red-400/[0.04]' }
              ].map((item) => (
                <div key={item.label} className={`rounded-2xl border p-4 ${item.border}`}>
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">{item.label}</p>
                  <p className={`mt-2 text-2xl font-black tracking-tight ${item.tone}`}>
                    {userAccessLoading ? '--' : formatNumber(item.value)}
                  </p>
                </div>
              ))}
            </div>

            {/* Filter Tabs & Search Bar */}
            <div className="mt-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: 'all', label: 'All', count: userAccessSummary.total },
                  { id: 'freelancer', label: '💼 Freelancers', count: personaSummary.freelancers },
                  { id: 'non_freelancer', label: '🏢 Non-Freelancers', count: personaSummary.nonFreelancers },
                  { id: 'beginner', label: '🌱 Beginners', count: personaSummary.beginners },
                  { id: 'pending', label: '❓ Role Pending', count: personaSummary.pending },
                  { id: 'paid', label: '💳 Paid', count: userAccessSummary.paid },
                  { id: 'free_access', label: '🎁 30-Day Free', count: userAccessSummary.freeAccess },
                  { id: 'demo', label: '🧪 Demo', count: userAccessSummary.demo },
                  { id: 'expired', label: '⚠️ Expired', count: userAccessSummary.expired }
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAccessFilter(tab.id)}
                    className={`rounded-full px-4 py-1.5 text-[10px] font-black uppercase tracking-widest transition ${
                      accessFilter === tab.id
                        ? 'border border-slate-200 dark:border-[#38383F] bg-white dark:bg-[#1A1A1E] text-zinc-950 shadow-md'
                        : 'border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] text-slate-600 dark:text-[#C4C4CC] hover:border-slate-200 dark:border-[#38383F] hover:text-indigo-700 dark:text-[#C7D2FE]'
                    }`}
                  >
                    {tab.label} ({userAccessLoading ? '--' : formatNumber(tab.count)})
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <input
                  value={userAccessSearch}
                  onChange={(event) => setUserAccessSearch(event.target.value)}
                  placeholder="Search email, name, plan"
                  className="h-10 w-full min-w-0 rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-4 text-xs font-bold text-slate-900 dark:text-[#F4F4F5] outline-none transition focus:border-red-500/60 sm:w-64"
                />
                {userAccessSearch && (
                  <button
                    type="button"
                    onClick={() => setUserAccessSearch('')}
                    className="h-10 rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 dark:text-[#C4C4CC] transition hover:border-red-500/30 hover:text-indigo-700 dark:text-[#C7D2FE]"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {userAccessLoading ? (
              <div className="mt-5 space-y-3">
                {[1, 2, 3].map((item) => (
                  <div key={item} className="h-20 animate-pulse rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619]" />
                ))}
              </div>
            ) : filteredUserAccessUsers.length === 0 ? (
              <div className="mt-5 rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6 text-sm font-semibold text-slate-600 dark:text-[#C4C4CC]">
                {hasUserAccessSummaryOnly
                  ? 'User counts are loaded, but the email list is not available from the current backend response yet.'
                  : normalizedUserAccessSearch ? 'No user found for this search. Clear the search to show all users.' : 'No users found for this filter.'}
              </div>
            ) : (
              <div className="mt-5 overflow-hidden rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619]">
                <div className="hidden grid-cols-[minmax(0,1.2fr)_100px_100px_140px_260px] gap-3 border-b border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-4 py-3 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA] md:grid">
                  <span>User Details</span>
                  <span>Access Type</span>
                  <span>Plan / Value</span>
                  <span>Expiry & Timing</span>
                  <span>Reachout & Manage</span>
                </div>
                <div className="divide-y divide-slate-200">
                  {filteredUserAccessUsers.map((user) => {
                    const badge = getAccessBadgeInfo(user);
                    const isUserExpired = user.isExpired || user.accessCategory === 'expired';
                    const isNotifyingThisUser = notifyingUserId === (user.id || user._id);
                    const isActingOnThisUser = adminActionLoadingId === (user.id || user._id);
                    let cleanPhone = (user.phone || '').replace(/[^0-9]/g, '');
                    if (cleanPhone.startsWith('0') && cleanPhone.length === 11) {
                      cleanPhone = `91${cleanPhone.slice(1)}`;
                    } else if (cleanPhone.length === 10) {
                      cleanPhone = `91${cleanPhone}`;
                    }
                    const waMessage = encodeURIComponent(`Hi ${user.name || 'there'}! I'm Ashieq, builder of ClientFlow AI. Thank you for signing up! How has your experience been so far? Can I help you set up an invoice or proposal? I'd love your feedback!`);
                    const emailSubject = encodeURIComponent('Quick question from Ashieq (Builder of ClientFlow AI)');
                    const emailBody = encodeURIComponent(`Hi ${user.name || 'there'},\n\nI noticed you joined ClientFlow AI. I'm Ashieq, the builder.\n\nI wanted to reach out personally to see what you were hoping to accomplish today? Did you run into any issues creating an invoice or proposal?\n\nI would love your honest feedback, good or bad!\n\nBest regards,\nAshieq\nBuilder, ClientFlow AI`);
                    const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(user.email || '')}&su=${emailSubject}&body=${emailBody}`;

                    return (
                      <div key={user.id || user.email} className="grid gap-3 p-4 md:grid-cols-[minmax(0,1.2fr)_100px_100px_140px_260px] md:items-center">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-sm font-black text-slate-900 dark:text-[#F4F4F5]">{user.email || 'No email'}</p>
                            {user.isBanned && (
                              <span className="shrink-0 rounded-full border border-red-500/40 bg-rose-50 px-2 py-0.5 text-[8px] font-black uppercase tracking-widest text-rose-700 dark:text-[#FCA5A5]">
                                BANNED
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-xs font-bold text-slate-700 dark:text-[#C4C4CC]">{user.name || 'Unnamed user'}</p>
                          {user.linkedinUrl ? (
                            <a
                              href={user.linkedinUrl.startsWith('http') ? user.linkedinUrl : `https://${user.linkedinUrl}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-indigo-700 dark:text-[#C7D2FE] hover:underline"
                            >
                              <span>🔗 LinkedIn Profile ↗</span>
                            </a>
                          ) : null}
                          {user.phone ? (
                            <p className="mt-1 flex items-center gap-1 text-xs font-extrabold text-emerald-400">
                              <span>📱</span>
                              <span>+{cleanPhone}</span>
                            </p>
                          ) : (
                            <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-[#A1A1AA]">📱 No phone registered</p>
                          )}
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {user.persona === 'freelancer' ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-sky-700 dark:text-sky-300">
                                💼 Freelancer · {
                                  user.freelanceExperience === 'beginner' ? 'Beginner (<1y)' :
                                  user.freelanceExperience === '1_to_3_years' ? '1–3 yrs' :
                                  user.freelanceExperience === '3_to_5_years' ? '3–5 yrs' :
                                  user.freelanceExperience === '5_plus_years' ? '5+ yrs' : 'Experience not set'
                                }
                              </span>
                            ) : user.persona ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-indigo-400/20 bg-indigo-50 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-indigo-700 dark:text-[#C7D2FE]">
                                🏢 {
                                  user.persona === 'agency' ? 'Agency / Team' :
                                  user.persona === 'small_business' ? 'Small Business' :
                                  user.persona === 'student' ? 'Student' : 'Other Field'
                                }
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-800/60 px-2 py-0.5 text-[9px] font-bold text-slate-600 dark:text-[#C4C4CC]">
                                ❓ Role Pending
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[9px] font-bold text-slate-500 dark:text-[#A1A1AA]">Joined: {formatDate(user.createdAt)}</p>
                        </div>

                        <div>
                          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[9px] font-black uppercase tracking-widest ${badge.class}`}>
                            {badge.label}
                          </span>
                        </div>

                        <div>
                          <p className="text-sm font-black text-slate-900 dark:text-[#F4F4F5]">{getPlanLabel(user.plan)}</p>
                          <p className="mt-1 text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">
                            {user.accessCategory === 'paid' ? formatMoney(user.amount || pricing?.plans?.[user.plan]) : 'Rs 0'}
                          </p>
                        </div>

                        <div className="text-[10px] font-bold tracking-tight text-slate-600 dark:text-[#C4C4CC]">
                          {isUserExpired ? (
                            <p className="font-black text-red-400">
                              ⚠️ Expired {user.daysExpired != null ? `${user.daysExpired}d ago` : ''}
                            </p>
                          ) : user.daysRemaining != null ? (
                            <p className="font-black text-emerald-400">
                              ✓ {user.daysRemaining} days left
                            </p>
                          ) : (
                            <p className="text-slate-600 dark:text-[#C4C4CC]">Active</p>
                          )}
                          <p className="mt-1 text-[9px] text-slate-600 dark:text-[#C4C4CC]">
                            {user.freeAccessExpiresAt
                              ? `Exp: ${formatDate(user.freeAccessExpiresAt)}`
                              : user.planExpiresAt
                              ? `Exp: ${formatDate(user.planExpiresAt)}`
                              : 'No fixed expiry'}
                          </p>
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <div className="flex flex-wrap items-center gap-1">
                            {cleanPhone ? (
                              <a
                                href={`https://wa.me/${cleanPhone}?text=${waMessage}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-50 px-2 py-1 text-[9px] font-black uppercase tracking-wider text-emerald-700 dark:text-[#6EE7B7] transition hover:bg-emerald-500/25 shadow-sm"
                                title="Chat directly from your WhatsApp number"
                              >
                                <span>💬 WhatsApp</span>
                              </a>
                            ) : null}
                            {user.email && !user.email.endsWith('@clientflow.user') ? (
                              <a
                                href={gmailUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-500/40 bg-rose-50 px-2 py-1 text-[9px] font-black uppercase tracking-wider text-rose-700 dark:text-[#FCA5A5] transition hover:bg-red-500/25 shadow-sm"
                                title="Open directly in Gmail Web in browser"
                              >
                                <span>🔴 Gmail</span>
                              </a>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => handleOpenEmailModal(user)}
                              className="rounded-lg border border-sky-500/30 bg-sky-50 px-2 py-1 text-[9px] font-black uppercase tracking-wider text-sky-700 dark:text-sky-300 transition hover:bg-sky-50"
                              title="Send custom email directly to user"
                            >
                              ✉️ Email
                            </button>
                            {isUserExpired && (
                              <button
                                type="button"
                                onClick={() => handleNotifyPlanExpired(user.id || user._id)}
                                disabled={isNotifyingThisUser}
                                className="rounded-lg border border-red-500/30 bg-rose-50 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-rose-700 dark:text-[#FCA5A5] transition hover:bg-rose-50 disabled:opacity-50"
                              >
                                {isNotifyingThisUser ? 'Sending...' : 'Notify Expiry'}
                              </button>
                            )}
                          </div>

                          {/* Admin Management Controls */}
                          <div className="flex flex-wrap items-center gap-1 border-t border-slate-200 dark:border-[#38383F] pt-1.5">
                            {user.accessCategory !== 'paid' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleUpgradeUser(user, 'monthly', 30)}
                                  disabled={isActingOnThisUser}
                                  className="rounded-lg border border-emerald-500/40 bg-emerald-50 px-2 py-1 text-[9px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-50"
                                  title="Upgrade to Pro for 30 days"
                                >
                                  ⚡ 30d Pro
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleUpgradeUser(user, 'yearly', 365)}
                                  disabled={isActingOnThisUser}
                                  className="rounded-lg border border-indigo-500/40 bg-indigo-50 px-2 py-1 text-[9px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300 transition hover:bg-indigo-500/25 disabled:opacity-50"
                                  title="Upgrade to Pro Annual for 365 days (1 Year)"
                                >
                                  ⭐ 1-Year Pass (365d)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleExtendTrial(user, 30)}
                                  disabled={isActingOnThisUser}
                                  className="rounded-lg border border-amber-500/40 bg-amber-50 px-2 py-1 text-[9px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-300 transition hover:bg-amber-500/25 disabled:opacity-50"
                                  title="Add 30 extra days of free trial"
                                >
                                  ⏳ +30d Trial
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleDowngradeUser(user)}
                                disabled={isActingOnThisUser}
                                className="rounded-lg border border-slate-300 dark:border-[#71717A] bg-slate-100 dark:bg-[#242429] px-2 py-1 text-[9px] font-black uppercase tracking-wider text-slate-700 dark:text-[#C4C4CC] transition hover:bg-slate-200 hover:text-slate-900 dark:text-[#F4F4F5] disabled:opacity-50"
                                title="Revert user to free plan"
                              >
                                Downgrade
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleToggleBan(user)}
                              disabled={isActingOnThisUser}
                              className={`rounded-lg border px-2 py-1 text-[9px] font-black uppercase tracking-wider transition disabled:opacity-50 ${
                                user.isBanned
                                  ? 'border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:text-[#6EE7B7] hover:bg-emerald-500/25'
                                  : 'border-red-500/40 bg-rose-50 text-rose-700 dark:text-[#FCA5A5] hover:bg-red-500/25'
                              }`}
                              title={user.isBanned ? 'Unban user' : 'Ban user from logging in'}
                            >
                              {user.isBanned ? '✅ Unban' : '🛑 Ban'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {!revenueLoading && revenue?.recentPaidInvoices?.length > 0 && (
            <div className="border-t border-slate-200 dark:border-[#38383F] p-5 sm:p-8">
              <p className="mb-4 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Recent User Paid Invoices</p>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                {revenue.recentPaidInvoices.map((invoice) => (
                  <div key={invoice._id} className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                    <p className="truncate text-sm font-black text-slate-900 dark:text-[#F4F4F5]">{invoice.clientName}</p>
                    <p className="mt-1 text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">{invoice.invoiceNumber}</p>
                    <p className="mt-3 text-lg font-black text-emerald-700 dark:text-[#6EE7B7]">{formatMoney(invoice.amount)}</p>
                    <p className="mt-1 text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">{formatDate(invoice.paidAt)}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {revenueError && (
            <div className="px-8 pb-8">
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700 dark:text-[#FCA5A5]">
                {revenueError}
              </div>
            </div>
          )}
        </section>

        {/* ⭐ USER REVIEWS & GOOGLE FEEDBACK */}
        <section className="reveal reveal-delay-1 mb-12 premium-panel overflow-hidden">
          <div className="border-b border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-5 sm:p-8">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="mb-2 text-[10px] font-black uppercase tracking-widest text-yellow-400">User Ratings & Sentiment</p>
                <h2 className="text-2xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5]">⭐ User Reviews & Google Feedback</h2>
                <p className="mt-2 max-w-2xl text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                  Ratings and reviews submitted by freelancers. Follow up directly with users on WhatsApp or thank happy reviewers.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3.5 py-1.5 text-xs font-black uppercase tracking-widest text-amber-700 dark:text-[#FCD34D]">
                  {reviewStats.avgRating == null ? 'No ratings yet' : reviewStats.avgRating + ' / 5 Avg Rating'}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-[#38383F] bg-slate-100 dark:bg-[#242429] px-3.5 py-1.5 text-xs font-black uppercase tracking-widest text-slate-700 dark:text-[#C4C4CC]">
                  {reviews.length} Submissions
                </span>
                <button
                  type="button"
                  onClick={fetchReviews}
                  disabled={reviewsLoading}
                  className="rounded-full border border-slate-200 dark:border-[#38383F] bg-slate-100 dark:bg-[#242429] px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC] hover:text-indigo-700 dark:text-[#C7D2FE] transition"
                >
                  {reviewsLoading ? 'Refreshing...' : '🔄 Refresh'}
                </button>
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-8">
            {reviewsLoading ? (
              <div className="py-12 text-center text-sm font-bold text-slate-600 dark:text-[#C4C4CC]">Loading reviews...</div>
            ) : reviews.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-8 text-center">
                <p className="text-2xl mb-2">⭐</p>
                <h3 className="text-lg font-black text-slate-900 dark:text-[#F4F4F5]">No reviews received yet</h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-[#C4C4CC] max-w-md mx-auto">
                  When users submit 1-5 star ratings or feedback through the in-app review widget, they will appear here with 1-click WhatsApp reply buttons.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {reviews.map((r) => {
                  const stars = r.rating ? '★'.repeat(r.rating) : 'Unrated';
                  const isPositive = r.rating >= 4;
                  return (
                    <div
                      key={r._id}
                      className="flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-[#38383F] bg-white dark:bg-[#1A1A1E] p-5 shadow-lg"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-3">
                          <div className="text-yellow-400 text-base font-black">
                            {stars}
                            <span className="text-slate-500 dark:text-[#A1A1AA] ml-1 text-xs">({r.rating}/5)</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {r.postedToGoogle && (
                              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-emerald-700 dark:text-[#6EE7B7]">
                                Google Review ✅
                              </span>
                            )}
                            <span className="rounded-full border border-slate-200 dark:border-[#38383F] bg-slate-100 dark:bg-[#242429] px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-slate-600 dark:text-[#C4C4CC]">
                              {r.category || 'Review'}
                            </span>
                          </div>
                        </div>

                        <p className="text-sm font-medium leading-relaxed text-slate-800 dark:text-[#F4F4F5] italic mb-4">
                          "{r.message}"
                        </p>
                      </div>

                      <div className="border-t border-slate-200 dark:border-[#38383F] pt-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-black text-slate-900 dark:text-[#F4F4F5]">{r.name || 'Anonymous'}</p>
                            <p className="text-[11px] font-medium text-slate-600 dark:text-[#C4C4CC]">{r.email || 'No email'}</p>
                          </div>
                          {r.phone && (
                            <a
                              href={`https://wa.me/${r.phone}?text=${encodeURIComponent(`Hi ${r.name || 'there'}! Ashieq here from ClientFlow AI. Thank you for your review!`)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[10px] font-black uppercase text-emerald-700 dark:text-[#6EE7B7] hover:bg-emerald-500/30 transition"
                            >
                              💬 WhatsApp
                            </a>
                          )}
                        </div>
                        <p className="mt-2 text-[10px] text-slate-500 dark:text-[#A1A1AA]">
                          {new Date(r.createdAt).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <section className="reveal reveal-delay-1 mb-12 premium-panel overflow-hidden">
          <div className="border-b border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-5 sm:p-8">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="mb-2 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Paid Setup Services</p>
                <h2 className="text-2xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5]">Setup clients and delivery checklist</h2>
                <p className="mt-2 max-w-2xl text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                  Track paid setup clients, complete each delivery step, and keep the service outcome visible.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="inline-flex rounded-full border border-emerald-400/10 bg-emerald-400/5 px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-emerald-400">
                  {formatMoney(agencyRevenue)} collected
                </span>
                <span className={`inline-flex rounded-full border px-3 py-1.5 text-[10px] font-black uppercase tracking-widest ${
                  agencyError ? 'border-red-400/10 bg-red-400/5 text-red-400' : 'border-sky-400/10 bg-sky-400/5 text-sky-700 dark:text-sky-300'
                }`}>
                  {agencyError ? 'Unavailable' : `${agencyBookings.length} bookings`}
                </span>
              </div>
            </div>
          </div>

          {agencyError && (
            <div className="p-5 sm:p-8">
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700 dark:text-[#FCA5A5]">
                {agencyError}
              </div>
            </div>
          )}

          {agencyLoading ? (
            <div className="grid gap-5 p-5 sm:p-8 md:grid-cols-2">
              {[1, 2].map((item) => (
                <div key={item} className="h-72 animate-pulse rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619]" />
              ))}
            </div>
          ) : agencyBookings.length === 0 ? (
            <div className="p-5 sm:p-8">
              <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-8 text-center">
                <h3 className="text-xl font-black text-slate-900 dark:text-[#F4F4F5]">No setup-service clients yet</h3>
                <p className="mt-2 text-sm font-semibold text-slate-600 dark:text-[#C4C4CC]">Agency, Automation, and Enterprise setup bookings will appear here.</p>
              </div>
            </div>
          ) : (
            <div className="grid gap-5 p-5 sm:p-8 xl:grid-cols-2">
              {agencyBookings.map((booking) => (
                <div key={booking._id} className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-5">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">{booking.packageName}</p>
                      <h3 className="mt-2 text-2xl font-black text-slate-900 dark:text-[#F4F4F5]">{booking.customerName}</h3>
                      <p className="mt-1 break-all text-xs font-bold text-slate-600 dark:text-[#C4C4CC]">{booking.email} · {booking.whatsapp}</p>
                      <p className="mt-2 text-[10px] font-black uppercase tracking-widest text-sky-700 dark:text-sky-300">
                        Workflow: {(booking.workflowType || 'freelancers').replaceAll('_', ' ')}
                      </p>
                    </div>
                    <span className={`inline-flex rounded-full border px-3 py-1.5 text-[10px] font-black uppercase tracking-widest ${getAgencyStatusClass(booking.status)}`}>
                      {booking.status?.replaceAll('_', ' ')}
                    </span>
                  </div>

                  <div className="mt-5 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                      <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Amount</p>
                      <p className="mt-2 text-xl font-black text-emerald-700 dark:text-[#6EE7B7]">{formatMoney(booking.amount, booking.currency)}</p>
                    </div>
                    <div className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                      <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Booked</p>
                      <p className="mt-2 text-sm font-black text-slate-900 dark:text-[#F4F4F5]">{formatDate(booking.createdAt)}</p>
                    </div>
                  </div>

                  <div className="mt-5 rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-4">
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Setup brief</p>
                    <p className="mt-2 text-sm font-semibold leading-relaxed text-slate-700 dark:text-[#C4C4CC]">
                      <span className="text-slate-900 dark:text-[#F4F4F5]">Skill:</span> {booking.skill}
                    </p>
                    <p className="mt-2 text-sm font-semibold leading-relaxed text-slate-700 dark:text-[#C4C4CC]">
                      <span className="text-slate-900 dark:text-[#F4F4F5]">Problem:</span> {booking.problem}
                    </p>
                    {(booking.targetClient || booking.incomeGoal || booking.portfolioUrl) && (
                      <p className="mt-2 text-xs font-bold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                        Target: {booking.targetClient || 'Not set'} · Goal: {booking.incomeGoal || 'Not set'} · Portfolio: {booking.portfolioUrl || 'Not set'}
                      </p>
                    )}
                  </div>

                  <div className="mt-5">
                    <p className="mb-3 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Delivery checklist</p>
                    <div className="grid gap-2">
                      {(booking.deliveryChecklist || []).map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => updateChecklistItem(booking._id, item)}
                          className={`flex items-start justify-between gap-3 rounded-2xl border p-3 text-left transition ${
                            item.done
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:text-[#6EE7B7]'
                              : 'border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] text-slate-700 dark:text-[#C4C4CC] hover:bg-slate-50 dark:bg-[#161619]'
                          }`}
                        >
                          <span className="text-sm font-bold leading-relaxed">{item.label}</span>
                          <span className="shrink-0 text-[10px] font-black uppercase tracking-widest">
                            {item.done ? 'Done' : 'Mark'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-5 grid gap-3 sm:grid-cols-3">
                    {['in_progress', 'delivered', 'refunded'].map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => updateAgencyStatus(booking._id, status)}
                        className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-4 py-3 text-[10px] font-black uppercase tracking-widest text-slate-700 dark:text-[#C4C4CC] transition hover:bg-slate-100 dark:bg-[#242429]"
                      >
                        {status.replaceAll('_', ' ')}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="reveal reveal-delay-1 mb-12 premium-panel overflow-hidden">
          <div className="border-b border-slate-200 dark:border-[#38383F] p-5 sm:p-8 bg-slate-50 dark:bg-[#161619] flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA] mb-2">Live Checkout Pricing</p>
              <h2 className="text-2xl font-black text-slate-900 dark:text-[#F4F4F5] tracking-tight">Backend payment diagnostics</h2>
            </div>

            <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest border ${pricingError
              ? 'bg-red-400/5 text-red-400 border-red-400/10'
              : pricingReady
                ? 'bg-emerald-400/5 text-emerald-400 border-emerald-400/10'
                : 'bg-yellow-400/5 text-yellow-500 border-yellow-400/10'
              }`}>
              <span className={`h-1.5 w-1.5 rounded-full ${pricingError
                ? 'bg-red-400'
                : pricingReady
                  ? 'bg-emerald-400'
                  : 'bg-yellow-500 animate-pulse'
                }`} />
              {pricingError ? 'Unavailable' : pricingReady ? 'Pricing Loaded' : 'Needs Pricing'}
            </span>
          </div>

          <div className="grid gap-6 p-5 sm:p-8 md:grid-cols-3">
            <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA] mb-3">Monthly Plan</p>
              <p className="text-4xl font-black text-slate-900 dark:text-[#F4F4F5] tracking-tighter">
                {pricingLoading ? '--' : `Rs ${monthlyAmount ?? 'N/A'}`}
              </p>
              <p className="mt-2 text-xs font-bold text-slate-600 dark:text-[#C4C4CC]">
                Source: backend / Razorpay plan
              </p>
            </div>

            <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA] mb-3">Annual Plan</p>
              <p className="text-4xl font-black text-slate-900 dark:text-[#F4F4F5] tracking-tighter">
                {pricingLoading ? '--' : `Rs ${yearlyAmount ?? 'N/A'}`}
              </p>
              <p className="mt-2 text-xs font-bold text-slate-600 dark:text-[#C4C4CC]">
                Source: backend / Razorpay plan
              </p>
            </div>

            <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA] mb-3">Backend Target</p>
              <p className="text-sm font-black text-slate-900 dark:text-[#F4F4F5] break-all leading-relaxed">
                {API_BASE_URL || 'Not configured'}
              </p>
              <p className="mt-3 text-xs font-bold text-slate-600 dark:text-[#C4C4CC] uppercase tracking-widest">
                Version: {pricing?.pricingVersion || 'unknown'}
              </p>
            </div>
          </div>

          {pricingError && (
            <div className="px-8 pb-8">
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700 dark:text-[#FCA5A5]">
                {pricingError}
              </div>
            </div>
          )}
        </section>

        <section className="reveal reveal-delay-2 mb-12 premium-panel overflow-hidden">
          <div className="border-b border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-5 sm:p-8">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="mb-2 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">AI Provider Status</p>
                <h2 className="text-2xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5]">Admin AI diagnostics</h2>
                <p className="mt-2 max-w-2xl text-sm font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
                  Verify which backend AI provider is selected, whether keys are configured, and whether a live AI route returns provider output.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <span className={`inline-flex rounded-full border px-3 py-1.5 text-[10px] font-black uppercase tracking-widest ${getAiStatusClass(aiChecks.status)}`}>
                  {healthLoading ? 'Checking' : aiStatusLabel}
                </span>
                <button
                  type="button"
                  onClick={runAiSmokeTest}
                  disabled={aiTestLoading || healthLoading}
                  className="rounded-full border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-4 py-1.5 text-[10px] font-black uppercase tracking-widest text-slate-800 dark:text-[#F4F4F5] transition hover:border-emerald-200 hover:text-emerald-300 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {aiTestLoading ? 'Testing...' : 'Run AI Test'}
                </button>
              </div>
            </div>
          </div>

          <div className="grid gap-6 p-5 sm:p-8 md:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
              <p className="mb-3 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Selected Provider</p>
              <p className="text-2xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5]">
                {healthLoading ? '--' : getProviderLabel(aiChecks.provider)}
              </p>
              <p className="mt-2 text-xs font-bold text-slate-600 dark:text-[#C4C4CC]">
                Active: {healthLoading ? '--' : getProviderLabel(aiChecks.activeProvider || aiChecks.selectedProvider)}
              </p>
            </div>

            <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
              <p className="mb-3 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Active Model</p>
              <p className="break-words text-xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5]">
                {healthLoading ? '--' : (aiChecks.activeModel || 'No provider ready')}
              </p>
              <p className="mt-2 text-xs font-bold text-slate-600 dark:text-[#C4C4CC]">
                Status: {healthLoading ? '--' : aiStatusLabel}
              </p>
            </div>

            <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
              <p className="mb-3 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Key Readiness</p>
              <div className="space-y-2 text-xs font-bold text-slate-600 dark:text-[#C4C4CC]">
                <p>
                  Anthropic: {aiChecks.anthropicKey
                    ? 'Configured'
                    : aiChecks.selectedProvider === 'anthropic'
                      ? 'Missing selected key'
                      : 'Optional'}
                </p>
                <p>
                  OpenAI: {aiChecks.openAiKey
                    ? 'Configured'
                    : aiChecks.selectedProvider === 'openai'
                      ? 'Missing selected key'
                      : 'Optional'}
                </p>
                <p>Failover: {aiChecks.fallbackAvailable ? 'Available' : aiReady ? 'Not needed' : 'Unavailable'}</p>
              </div>
            </div>

            <div className={`rounded-[2rem] border p-6 ${getAiTestClass(aiTestResult)}`}>
              <p className="mb-3 text-[10px] font-black uppercase tracking-widest opacity-80">Last AI Test</p>
              <p className="text-2xl font-black tracking-tight">
                {aiTestLoading ? 'Running' : aiTestResult ? (aiTestResult.passed ? 'Passed' : 'Fallback') : 'Not tested'}
              </p>
              <p className="mt-2 text-xs font-bold opacity-80">
                Source: {aiTestResult ? getProviderLabel(aiTestResult.source) : '--'}
              </p>
              <p className="mt-1 text-xs font-bold opacity-70">
                {formatDateTime(aiTestResult?.checkedAt)}
              </p>
            </div>
          </div>

          <div className="grid gap-6 px-5 pb-5 sm:px-8 sm:pb-8 lg:grid-cols-2">
            <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Recommended Action</p>
              <p className="mt-3 text-sm font-semibold leading-relaxed text-slate-700 dark:text-[#C4C4CC]">
                {healthLoading ? 'Checking backend AI environment...' : (aiChecks.action || 'Add an AI provider key in backend environment.')}
              </p>
            </div>

            <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA]">Smoke Test Detail</p>
              <p className="mt-3 text-sm font-semibold leading-relaxed text-slate-700 dark:text-[#C4C4CC]">
                {aiTestError || aiTestResult?.answerPreview || 'Click Run AI Test after adding credits or redeploying the backend.'}
              </p>
            </div>
          </div>
        </section>

        <section className="reveal reveal-delay-2 mb-12 premium-panel overflow-hidden">
          <div className="border-b border-slate-200 dark:border-[#38383F] p-5 sm:p-8 bg-slate-50 dark:bg-[#161619] flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA] mb-2">Runtime Diagnostics</p>
              <h2 className="text-2xl font-black text-slate-900 dark:text-[#F4F4F5] tracking-tight">Live backend health details</h2>
            </div>

            <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest border ${healthError
              ? 'bg-red-400/5 text-red-400 border-red-400/10'
              : envHealthy
                ? 'bg-emerald-400/5 text-emerald-400 border-emerald-400/10'
                : 'bg-yellow-400/5 text-yellow-500 border-yellow-400/10'
              }`}>
              <span className={`h-1.5 w-1.5 rounded-full ${healthError
                ? 'bg-red-400'
                : envHealthy
                  ? 'bg-emerald-400'
                  : 'bg-yellow-500 animate-pulse'
                }`} />
              {healthError ? 'Unavailable' : envHealthy ? 'Env Ready' : 'Needs Review'}
            </span>
          </div>

          <div className="grid gap-6 p-5 sm:p-8 md:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA] mb-3">Startup Entrypoint</p>
              <p className="text-2xl font-black text-slate-900 dark:text-[#F4F4F5] tracking-tight break-words">
                {healthLoading ? '--' : (health?.startup?.entrypoint || 'unknown')}
              </p>
              <p className="mt-2 text-xs font-bold text-slate-600 dark:text-[#C4C4CC]">
                Port: {health?.startup?.port || '--'}
              </p>
            </div>

            <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA] mb-3">Database State</p>
              <p className="text-2xl font-black text-slate-900 dark:text-[#F4F4F5] tracking-tight">
                {healthLoading ? '--' : (health?.database?.state || 'unknown')}
              </p>
              <p className="mt-2 text-xs font-bold text-slate-600 dark:text-[#C4C4CC]">
                Uptime: {health?.startup?.uptimeSeconds ?? '--'}s
              </p>
            </div>

            <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA] mb-3">Pricing Version</p>
              <p className="text-2xl font-black text-slate-900 dark:text-[#F4F4F5] tracking-tight break-words">
                {healthLoading ? '--' : (health?.pricingVersion || 'unknown')}
              </p>
              <p className="mt-2 text-xs font-bold text-slate-600 dark:text-[#C4C4CC]">
                Node: {health?.startup?.nodeVersion || '--'}
              </p>
            </div>

            <div className="rounded-[2rem] border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] p-6">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA] mb-3">Env Sanity</p>
              <div className="space-y-2 text-xs font-bold text-slate-600 dark:text-[#C4C4CC]">
                <p>Required: {requiredHealthy ? 'OK' : 'Check'}</p>
                <p>Payments: {paymentChecks.simulationEnabled ? 'Simulation' : paymentHealthy ? 'Keys ready' : 'Check keys'}</p>
                <p>AI: {aiReady ? getProviderLabel(aiChecks.activeProvider || aiChecks.selectedProvider) : 'Provider key missing'}</p>
                <p>Recurring: {recurringChecks.cronSecret ? 'Cron ready' : 'Cron secret missing'}</p>
                <p>CORS origins: {health?.envSanity?.cors?.allowedOriginCount ?? '--'}</p>
              </div>
            </div>
          </div>

          {healthError && (
            <div className="px-8 pb-8">
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700 dark:text-[#FCA5A5]">
                {healthError}
              </div>
            </div>
          )}
        </section>

        {loading ? (
          <div className="grid gap-6 md:grid-cols-2">
            {[1, 2].map((i) => (
              <div key={i} className="h-96 rounded-[2.5rem] bg-slate-100 dark:bg-[#242429] border border-slate-200 dark:border-[#38383F] animate-pulse" />
            ))}
          </div>
        ) : requests.length === 0 ? (
          <div className="premium-panel p-8 text-center sm:p-12 lg:p-20">
            <div className="h-20 w-20 bg-slate-100 dark:bg-[#242429] rounded-full flex items-center justify-center mx-auto mb-8 border border-slate-200 dark:border-[#38383F] text-slate-500 dark:text-[#A1A1AA]">
              <svg className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            </div>
            <h2 className="text-2xl font-black text-slate-900 dark:text-[#F4F4F5] mb-2">No Pending Actions</h2>
            <p className="text-slate-600 dark:text-[#C4C4CC] font-medium">All upgrade requests have been processed.</p>
          </div>
        ) : (
          <div className="reveal reveal-delay-2 grid gap-8 md:grid-cols-2 lg:grid-cols-3">
            {requests.map((req) => (
              <div
                key={req._id}
                className="group premium-panel overflow-hidden transition-all hover:scale-[1.02] hover:border-slate-200 dark:border-[#38383F] shadow-2xl"
              >
                <div className="border-b border-slate-200 dark:border-[#38383F] p-8 bg-slate-50 dark:bg-[#161619]">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-[#A1A1AA] mb-2">Requested Logic</p>
                      <h2 className="text-2xl font-black text-slate-900 dark:text-[#F4F4F5] capitalize tracking-tighter italic">
                        {req.plan} Pro
                      </h2>
                    </div>

                    <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest border ${req.status === 'pending' ? 'bg-yellow-400/5 text-yellow-500 border-yellow-400/10' : 'bg-emerald-400/5 text-emerald-400 border-emerald-400/10'}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${req.status === 'pending' ? 'bg-yellow-500 animate-pulse' : 'bg-emerald-400'}`} />
                      {req.status}
                    </span>
                  </div>
                </div>

                <div className="p-8">
                  <div className="relative mb-8 aspect-video rounded-2xl border border-slate-200 dark:border-[#38383F] overflow-hidden group/img">
                    <img
                      src={getScreenshotUrl(req)}
                      alt="Payment screenshot"
                      className="w-full h-full object-cover transition-transform duration-700 group-hover/img:scale-110"
                    />
                    <div className="absolute inset-0 bg-slate-50 dark:bg-[#161619] opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center p-4">
                      <a
                        href={getScreenshotUrl(req)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-6 py-2 bg-white dark:bg-[#1A1A1E] text-black rounded-xl text-xs font-black uppercase tracking-widest"
                      >
                        View Full Resolution
                      </a>
                    </div>
                  </div>

                  {req.status === 'pending' && (
                    <button
                      onClick={() => approve(req._id)}
                      className="btn btn-primary w-full py-5 rounded-2xl font-black text-sm uppercase tracking-widest shadow-xl shadow-yellow-500/10 hover:shadow-yellow-500/20 active:scale-95 transition-all"
                    >
                      Authorize Upgrade
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        {/* Custom Direct Email Modal */}
        {emailModalUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
            <div className="w-full max-w-lg rounded-3xl border border-slate-200 dark:border-[#38383F] bg-white dark:bg-[#1A1A1E] p-6 shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#38383F] pb-4">
                <div>
                  <h3 className="text-lg font-black text-slate-900 dark:text-[#F4F4F5]">✉️ Direct Email</h3>
                  <p className="text-xs text-slate-600 dark:text-[#C4C4CC]">To: {emailModalUser.name || 'User'} &lt;{emailModalUser.email}&gt;</p>
                </div>
                <button
                  type="button"
                  onClick={() => setEmailModalUser(null)}
                  className="rounded-full border border-slate-200 dark:border-[#38383F] p-2 text-slate-600 dark:text-[#C4C4CC] hover:text-indigo-700 dark:text-[#C7D2FE]"
                >
                  ✕
                </button>
              </div>

              <div className="mt-4 space-y-4">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">Subject</label>
                  <input
                    type="text"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-3.5 py-2.5 text-xs text-slate-900 dark:text-[#F4F4F5] outline-none focus:border-amber-400"
                    placeholder="Subject line"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-[#C4C4CC]">Message</label>
                  <textarea
                    rows={6}
                    value={emailBody}
                    onChange={(e) => setEmailBody(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-3.5 py-2.5 text-xs text-slate-900 dark:text-[#F4F4F5] outline-none focus:border-amber-400 leading-relaxed"
                    placeholder="Write your email message..."
                  />
                </div>
              </div>

              <div className="mt-6 flex items-center justify-end gap-3 border-t border-slate-200 dark:border-[#38383F] pt-4">
                <button
                  type="button"
                  onClick={() => setEmailModalUser(null)}
                  className="rounded-xl border border-slate-200 dark:border-[#38383F] px-4 py-2 text-xs font-bold text-slate-600 dark:text-[#C4C4CC] hover:text-indigo-700 dark:text-[#C7D2FE]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSendDirectEmail}
                  disabled={sendingCustomEmail || !emailSubject.trim() || !emailBody.trim()}
                  className="rounded-xl bg-amber-400 px-5 py-2 text-xs font-black uppercase tracking-widest text-slate-950 dark:text-[#F4F4F5] hover:bg-amber-300 disabled:opacity-50"
                >
                  {sendingCustomEmail ? 'Sending...' : 'Send Email'}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
