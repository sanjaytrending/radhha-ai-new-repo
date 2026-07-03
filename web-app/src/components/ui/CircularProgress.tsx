import React from 'react';

interface CircularProgressProps {
  value: number; // 0 to 100
  size?: number; // width/height in px
  strokeWidth?: number;
  label?: string;
  subLabel?: string;
  colorClass?: string;
  trackColorClass?: string;
}

export default function CircularProgress({
  value,
  size = 120,
  strokeWidth = 10,
  label,
  subLabel,
  colorClass = 'text-indigo-600 dark:text-indigo-400',
  trackColorClass = 'text-neutral-100 dark:text-neutral-900'
}: CircularProgressProps) {
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const offset = circumference - (Math.min(100, Math.max(0, value)) / 100) * circumference;

  return (
    <div className="flex flex-col items-center justify-center relative select-none" style={{ width: size, height: size }}>
      <svg className="transform -rotate-90 w-full h-full">
        {/* Track circle */}
        <circle
          className={trackColorClass}
          stroke="currentColor"
          strokeWidth={strokeWidth}
          fill="transparent"
          r={radius}
          cx={size / 2}
          cy={size / 2}
        />
        {/* Progress circle */}
        <circle
          className={`transition-all duration-700 ease-in-out ${colorClass}`}
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          fill="transparent"
          r={radius}
          cx={size / 2}
          cy={size / 2}
        />
      </svg>
      
      {/* Inner Centered Label */}
      <div className="absolute flex flex-col items-center justify-center text-center">
        <span className="text-xl font-black text-neutral-900 dark:text-white leading-none">
          {label !== undefined ? label : `${value}%`}
        </span>
        {subLabel && (
          <span className="text-[9px] font-bold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider mt-1.5 leading-none">
            {subLabel}
          </span>
        )}
      </div>
    </div>
  );
}
