import React from 'react';
import { COMPANY_LOGO, COMPANY_SHORT_NAME } from '../utils/company';

export default function BrandLogo({ showText = true, className = '', markClassName = '', textColor = 'slate' }) {
  const textClass = textColor === 'white' ? 'text-slate-900 dark:text-[#F4F4F5]' : 'text-slate-900 dark:text-[#F4F4F5]';

  return (
    <div className={`inline-flex items-center gap-2.5 sm:gap-3 ${className}`}>
      <img
        src={COMPANY_LOGO}
        alt={`${COMPANY_SHORT_NAME} logo`}
        className={`brand-logo-mark h-10 w-10 rounded-lg object-contain sm:h-11 sm:w-11 ${markClassName}`}
      />

      {showText && (
        <span className={`brand-logo-text max-w-[9.5rem] truncate text-lg font-black tracking-tighter sm:max-w-none sm:text-xl ${textClass}`}>
          {COMPANY_SHORT_NAME}
        </span>
      )}
    </div>
  );
}
