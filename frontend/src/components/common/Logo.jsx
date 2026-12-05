import React from 'react';
import gymcentricLogo from '../../assets/images/gymcentric_logo.jpg';
import gymcentricIcon from '../../assets/images/gymcentric_icon.png';

export default function Logo({
  size = 'md',
  variant = 'compact', // 'compact' | 'banner'
  showSubtitle = true,
  subtitle = 'TRAIN • TRACK • ACHIEVE',
  className = ''
}) {
  if (variant === 'banner') {
    const bannerSizes = {
      sm: 'max-w-[220px]',
      md: 'max-w-[300px]',
      lg: 'max-w-[360px]'
    };
    return (
      <div className={`select-none ${bannerSizes[size] || bannerSizes.md} w-full ${className}`}>
        <img
          src={gymcentricLogo}
          alt="GymCentric — Train Track Achieve"
          className="w-full h-auto rounded-2xl border border-cyan-500/25 shadow-lg shadow-cyan-500/10 object-cover"
        />
      </div>
    );
  }

  const sizeMap = {
    sm: 'h-8',
    md: 'h-10',
    lg: 'h-14'
  };

  return (
    <div className={`flex items-center gap-3 select-none ${sizeMap[size] || sizeMap.md} ${className}`}>
      <img
        src={gymcentricIcon}
        alt="GymCentric Logo"
        className="h-full w-auto aspect-square rounded-xl flex-shrink-0 object-cover shadow-md shadow-cyan-500/15"
      />

      {/* Brand Typography */}
      <div className="flex flex-col justify-center leading-none">
        <span className="font-extrabold tracking-tight text-xl text-white">
          Gym<span className="text-cyan-400">Centric</span>
        </span>
        {showSubtitle && (
          <span className="text-[9px] uppercase tracking-widest font-semibold text-slate-300 mt-1">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
}
