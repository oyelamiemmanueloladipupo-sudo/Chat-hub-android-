import React, { useState } from 'react';
import { BRAND_ASSETS } from '../lib/constants';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showWordmark?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: 'h-9 w-9 rounded-xl',
  md: 'h-12 w-12 rounded-2xl',
  lg: 'h-20 w-20 rounded-3xl',
  xl: 'h-28 w-28 rounded-[2rem]',
};

export const BrandMark: React.FC<BrandMarkProps> = ({
  size = 'md',
  showWordmark = false,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <div
        className={`${SIZE_MAP[size]} shrink-0 bg-white border border-blue-100 shadow-sm overflow-hidden flex items-center justify-center`}
      >
        {!imgFailed ? (
          <img
            src={BRAND_ASSETS.appIcon}
            alt="Chathub icon"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <svg viewBox="0 0 64 64" className="h-3/4 w-3/4" aria-hidden="true">
            <path
              d="M32 8c14.4 0 26 10.3 26 23 0 12.7-11.6 23-26 23-3.7 0-7.2-.7-10.4-2l-11 4.1 3.7-9.3C10 42.6 6 37.1 6 31 6 18.3 17.6 8 32 8Z"
              fill="#2563EB"
            />
            <path
              d="M40 21a12 12 0 1 0 0 20"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <circle cx="30" cy="31" r="2.5" fill="#FFFFFF" />
          </svg>
        )}
      </div>
      {showWordmark && (
        <span className="font-display text-lg font-extrabold tracking-tight text-blue-700 dark:text-blue-400 whitespace-nowrap shrink-0">
          Chathub
        </span>
      )}
    </div>
  );
};
