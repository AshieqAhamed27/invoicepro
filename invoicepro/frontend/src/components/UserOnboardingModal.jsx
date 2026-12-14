import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import api from '../utils/api';
import { getUser, updateUser, isLoggedIn } from '../utils/auth';

const ROLES = [
  {
    id: 'freelancer',
    title: 'Freelancer / Solo Pro',
    desc: 'Working independently with your own clients',
    icon: '💼',
    badge: 'Popular'
  },
  {
    id: 'agency',
    title: 'Agency / Studio / Team',
    desc: 'Managing client projects with team members',
    icon: '🏢'
  },
  {
    id: 'small_business',
    title: 'Small Business Owner',
    desc: 'Invoicing customers and managing cashflow',
    icon: '🏪'
  },
  {
    id: 'student',
    title: 'Student / Exploring',
    desc: 'Learning, testing, or building early portfolio',
    icon: '🎓'
  },
  {
    id: 'other',
    title: 'Other Field',
    desc: 'Consultant, creator, or different industry',
    icon: '✨'
  }
];

const EXPERIENCES = [
  {
    id: 'beginner',
    title: 'Beginner (< 1 Year)',
    desc: 'Just getting started or landed first few clients',
    icon: '🌱',
    highlight: 'Recommended tools for beginners included'
  },
  {
    id: '1_to_3_years',
    title: '1 – 3 Years Experience',
    desc: 'Established client base, regular monthly invoices',
    icon: '🚀'
  },
  {
    id: '3_to_5_years',
    title: '3 – 5 Years Experience',
    desc: 'Experienced professional managing multiple retainers',
    icon: '⭐'
  },
  {
    id: '5_plus_years',
    title: '5+ Years Veteran',
    desc: 'Seasoned expert or high-ticket consultant',
    icon: '👑'
  }
];

export default function UserOnboardingModal() {
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [selectedRole, setSelectedRole] = useState('freelancer');
  const [selectedExperience, setSelectedExperience] = useState('beginner');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let isMounted = true;

    // Check if user is eligible for onboarding
    const checkOnboardingEligibility = async () => {
      // Don't show modal if currently on login or signup pages
      const path = location.pathname || '';
      if (/^\/(public|p)\/invoice\//i.test(path) || path === '/login' || path === '/signup') {
        if (isMounted) setIsOpen(false);
        return;
      }

      if (!isLoggedIn()) {
        if (isMounted) setIsOpen(false);
        return;
      }

      const user = getUser();
      if (!user || user.role === 'admin') {
        if (isMounted) setIsOpen(false);
        return;
      }

      // Check if user already has a persona assigned in localStorage
      if (user.persona && user.onboardingCompleted) {
        if (isMounted) setIsOpen(false);
        return;
      }

      // Verify with fresh profile from backend to ensure we don't rely solely on cached localStorage
      try {
        const res = await api.get('/auth/me');
        const freshUser = res.data?.user;
        if (freshUser) {
          updateUser(freshUser);
          if (freshUser.persona && freshUser.onboardingCompleted) {
            if (isMounted) setIsOpen(false);
            return;
          }
        }
      } catch (err) {
        console.warn('Could not sync fresh user profile:', err?.message);
      }

      // Role is mandatory for all members: prompt modal
      if (isMounted) {
        setIsOpen(true);
      }
    };

    checkOnboardingEligibility();

    // Listen to storage & auth change events (e.g. login/logout/signup)
    window.addEventListener('storage', checkOnboardingEligibility);
    window.addEventListener('auth-change', checkOnboardingEligibility);
    return () => {
      isMounted = false;
      window.removeEventListener('storage', checkOnboardingEligibility);
      window.removeEventListener('auth-change', checkOnboardingEligibility);
    };
  }, [location.pathname]);

  const handleNextOrSubmit = async () => {
    setError('');

    // If Freelancer was chosen and we are on Step 1, move to Step 2 (Experience)
    if (selectedRole === 'freelancer' && step === 1) {
      setStep(2);
      return;
    }

    // Submit payload
    try {
      setSubmitting(true);
      const payload = {
        persona: selectedRole,
        freelanceExperience: selectedRole === 'freelancer' ? selectedExperience : ''
      };

      const res = await api.put('/auth/onboarding', payload);
      const updatedUser = res.data?.user || payload;

      // Update local storage user state
      updateUser({
        persona: updatedUser.persona || selectedRole,
        freelanceExperience: updatedUser.freelanceExperience || (selectedRole === 'freelancer' ? selectedExperience : ''),
        onboardingCompleted: true,
        onboardingCompletedAt: new Date().toISOString()
      });

      setIsOpen(false);
    } catch (err) {
      console.error('Failed to save onboarding:', err);
      setError(err?.response?.data?.message || 'Could not save your preferences. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-fadeIn">
      <div className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-slate-200 dark:border-[#38383F] bg-white dark:bg-[#1A1A1E] p-6 sm:p-8 shadow-2xl">
        
        {/* Glow Ambient Decoration */}
        <div className="pointer-events-none absolute -top-24 -left-24 h-48 w-48 rounded-full bg-emerald-50 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-24 h-48 w-48 rounded-full bg-sky-50 blur-3xl" />

        {/* Header */}
        <div className="relative">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest text-emerald-700 dark:text-[#6EE7B7] border border-emerald-200">
              {step === 1 ? 'Step 1 of 2' : 'Step 2 of 2'}
            </span>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-[#C4C4CC]">
              Required Setup · 5 Seconds
            </span>
          </div>
          <h2 className="mt-2 text-2xl font-black tracking-tight text-slate-900 dark:text-[#F4F4F5]">
            {step === 1 ? 'Who are you?' : 'How much experience do you have?'}
          </h2>
          <p className="mt-1 text-xs font-semibold leading-relaxed text-slate-600 dark:text-[#C4C4CC]">
            {step === 1
              ? 'Please select your role to customize your workspace, invoice templates, and payment tools.'
              : 'This helps us configure recommended rates, client tips, and invoice reminders.'}
          </p>
        </div>

        {error && (
          <div className="relative mt-4 rounded-xl border border-red-500/20 bg-rose-50 p-3 text-xs font-bold text-rose-700 dark:text-[#FCA5A5]">
            {error}
          </div>
        )}

        {/* Step 1: Role Selection */}
        {step === 1 && (
          <div className="relative mt-5 space-y-2.5 max-h-[50vh] overflow-y-auto pr-1">
            {ROLES.map((role) => {
              const isSelected = selectedRole === role.id;
              return (
                <div
                  key={role.id}
                  onClick={() => setSelectedRole(role.id)}
                  className={`group flex cursor-pointer items-center justify-between rounded-2xl border p-3.5 transition-all ${
                    isSelected
                      ? 'border-emerald-500/60 bg-emerald-500/[0.08] shadow-lg shadow-emerald-500/10 ring-1 ring-emerald-500/50'
                      : 'border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] hover:border-slate-200 dark:border-[#38383F] hover:bg-slate-50 dark:bg-[#161619]'
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <span className="text-2xl">{role.icon}</span>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className={`text-sm font-black transition ${isSelected ? 'text-slate-900 dark:text-[#F4F4F5]' : 'text-slate-800 dark:text-[#F4F4F5] group-hover:text-indigo-700 dark:text-[#C7D2FE]'}`}>
                          {role.title}
                        </p>
                        {role.badge && (
                          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.2 text-[8px] font-black uppercase tracking-wider text-emerald-700 dark:text-[#6EE7B7]">
                            {role.badge}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-medium text-slate-600 dark:text-[#C4C4CC]">{role.desc}</p>
                    </div>
                  </div>

                  <div className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                    isSelected
                      ? 'border-emerald-400 bg-emerald-400 text-zinc-950 font-black text-xs'
                      : 'border-slate-200 dark:border-[#38383F] bg-transparent'
                  }`}>
                    {isSelected && '✓'}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Step 2: Experience Selection (Freelancer) */}
        {step === 2 && (
          <div className="relative mt-5 space-y-2.5 max-h-[50vh] overflow-y-auto pr-1">
            {EXPERIENCES.map((exp) => {
              const isSelected = selectedExperience === exp.id;
              return (
                <div
                  key={exp.id}
                  onClick={() => setSelectedExperience(exp.id)}
                  className={`group flex cursor-pointer items-center justify-between rounded-2xl border p-3.5 transition-all ${
                    isSelected
                      ? 'border-sky-500/60 bg-sky-500/[0.08] shadow-lg shadow-sky-500/10 ring-1 ring-sky-500/50'
                      : 'border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] hover:border-slate-200 dark:border-[#38383F] hover:bg-slate-50 dark:bg-[#161619]'
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <span className="text-2xl">{exp.icon}</span>
                    <div>
                      <p className={`text-sm font-black transition ${isSelected ? 'text-slate-900 dark:text-[#F4F4F5]' : 'text-slate-800 dark:text-[#F4F4F5] group-hover:text-indigo-700 dark:text-[#C7D2FE]'}`}>
                        {exp.title}
                      </p>
                      <p className="text-[11px] font-medium text-slate-600 dark:text-[#C4C4CC]">{exp.desc}</p>
                      {exp.highlight && isSelected && (
                        <p className="mt-1 text-[10px] font-bold text-sky-700 dark:text-sky-300">✨ {exp.highlight}</p>
                      )}
                    </div>
                  </div>

                  <div className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                    isSelected
                      ? 'border-sky-400 bg-sky-400 text-zinc-950 font-black text-xs'
                      : 'border-slate-200 dark:border-[#38383F] bg-transparent'
                  }`}>
                    {isSelected && '✓'}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Actions */}
        <div className="relative mt-6 flex flex-col gap-3">
          <div className="flex items-center gap-3">
            {step === 2 && (
              <button
                type="button"
                onClick={() => setStep(1)}
                disabled={submitting}
                className="rounded-2xl border border-slate-200 dark:border-[#38383F] bg-slate-50 dark:bg-[#161619] px-5 py-3.5 text-xs font-black uppercase tracking-widest text-slate-700 dark:text-[#C4C4CC] transition hover:bg-slate-50 dark:bg-[#161619] hover:text-indigo-700 dark:text-[#C7D2FE]"
              >
                Back
              </button>
            )}

            <button
              type="button"
              onClick={handleNextOrSubmit}
              disabled={submitting}
              className="flex-1 rounded-2xl bg-emerald-400 hover:bg-emerald-300 px-6 py-3.5 text-center text-xs font-black uppercase tracking-widest text-slate-950 dark:text-[#F4F4F5] transition shadow-lg shadow-emerald-500/20 disabled:opacity-50"
            >
              {submitting
                ? 'Saving Preferences...'
                : (step === 1 && selectedRole === 'freelancer' ? 'Next: Experience Level ➔' : 'Complete Setup & Enter Workspace ✓')}
            </button>
          </div>

          <p className="text-center text-[11px] font-semibold text-slate-600 dark:text-[#C4C4CC]">
            🔒 One-time 5-second setup · You can change this anytime in Settings
          </p>
        </div>

      </div>
    </div>
  );
}
