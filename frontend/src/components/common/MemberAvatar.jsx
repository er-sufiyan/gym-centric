import React, { useEffect, useState } from 'react';

const LEGACY_DUMMY_PHOTO_URLS = new Set([
  'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&h=150&fit=crop&crop=faces',
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&h=150&fit=crop&crop=faces'
]);

export function getMemberInitials(name = '') {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'M';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

export function sanitizeSafePhotoUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  return trimmed && !LEGACY_DUMMY_PHOTO_URLS.has(trimmed) ? trimmed : '';
}

export default function MemberAvatar({
  member,
  className = 'w-10 h-10 rounded-xl border border-slate-700',
  fallbackClassName = 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300 text-xs font-extrabold'
}) {
  const safeUrl = sanitizeSafePhotoUrl(member?.photoUrl);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [safeUrl]);

  if (safeUrl && !imgError) {
    return (
      <img
        src={safeUrl}
        alt={member?.name || 'Member'}
        onError={() => setImgError(true)}
        className={`${className} object-cover flex-shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${className} ${fallbackClassName} flex items-center justify-center flex-shrink-0 select-none`}
      aria-label={member?.name || 'Member'}
    >
      {getMemberInitials(member?.name)}
    </div>
  );
}
