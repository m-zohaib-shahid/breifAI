import React from 'react';

interface BrandMarkProps {
  className?: string;
  inverted?: boolean;
}

export const BrandMark: React.FC<BrandMarkProps> = ({
  className = 'w-8 h-8',
  inverted = false,
}) => {
  return (
    <span
      className={`${className} rounded-xl flex items-center justify-center shrink-0 ${
        inverted
          ? 'bg-white text-blue-700 shadow-[0_2px_10px_rgba(15,23,42,0.18)]'
          : 'bg-gradient-to-b from-blue-600 to-blue-700 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_2px_8px_rgba(29,78,216,0.28)]'
      }`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 32 32" className="w-[62%] h-[62%]" fill="none">
        <path
          d="M5 23h22"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeOpacity="0.65"
        />
        <rect x="8.5" y="13" width="3" height="7" rx="1.5" fill="currentColor" />
        <rect x="14.5" y="7.5" width="3" height="12.5" rx="1.5" fill="currentColor" />
        <rect x="20.5" y="11" width="3" height="9" rx="1.5" fill="currentColor" />
      </svg>
    </span>
  );
};
