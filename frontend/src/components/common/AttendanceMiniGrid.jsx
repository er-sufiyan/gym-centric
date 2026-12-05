import React, { useMemo } from 'react';

function stepDateKey(baseKey, offsetDays) {
  const [y, m, d] = String(baseKey || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return dt.toISOString().slice(0, 10);
}

function formatCellShortDate(dateKey) {
  const [y, m, d] = String(dateKey || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC'
  });
}

function getTodayIstKey() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

/**
 * Visual 30-day (or plan-month daysInMonth) mini attendance grid shared across member profile and QR pass modals.
 */
export default function AttendanceMiniGrid({
  startKey,
  daysInMonth = 30,
  history = [],
  todayKey,
  compact = false
}) {
  const resolvedTodayKey = todayKey || getTodayIstKey();

  const cells = useMemo(() => {
    const total = Math.max(1, Math.min(45, Number(daysInMonth) || 30));
    const logsByDate = new Map();
    (Array.isArray(history) ? history : []).forEach((item) => {
      if (!item?.dateKey) return;
      if (!logsByDate.has(item.dateKey)) {
        logsByDate.set(item.dateKey, []);
      }
      logsByDate.get(item.dateKey).push(item.timeLabel || 'Present');
    });

    const anchorKey = startKey || resolvedTodayKey;
    return Array.from({ length: total }, (_, idx) => {
      const key = stepDateKey(anchorKey, idx);
      const times = logsByDate.get(key) || [];
      const isPresent = times.length > 0;
      const isToday = key === resolvedTodayKey;
      const isFuture = Boolean(key && resolvedTodayKey && key > resolvedTodayKey);
      const dayNumber = idx + 1;
      const shortDate = formatCellShortDate(key);
      const title = isPresent
        ? `Day ${dayNumber} (${shortDate}): Present (${times.join(', ')})`
        : isToday
        ? `Day ${dayNumber} (${shortDate}): Today — Not Marked`
        : isFuture
        ? `Day ${dayNumber} (${shortDate}): Upcoming`
        : `Day ${dayNumber} (${shortDate}): Missed`;

      return { key: key || `d-${idx}`, dayNumber, isPresent, isToday, isFuture, title };
    });
  }, [startKey, daysInMonth, history, resolvedTodayKey]);

  return (
    <div className="space-y-1.5">
      <div
        className={`grid grid-cols-5 sm:grid-cols-10 ${compact ? 'gap-1' : 'gap-1.5'}`}
        role="grid"
        aria-label="Plan month attendance grid"
      >
        {cells.map((cell) => (
          <div
            key={cell.key}
            title={cell.title}
            className={`${
              compact ? 'h-5 text-[9px]' : 'h-6 text-[10px]'
            } rounded-md border flex items-center justify-center font-bold select-none transition-transform hover:scale-105 ${
              cell.isPresent
                ? 'bg-emerald-500/85 border-emerald-400 text-[#060b0e] shadow-sm shadow-emerald-500/20'
                : cell.isToday
                ? 'bg-amber-500/15 border-amber-400 text-amber-300 ring-1 ring-amber-400/50'
                : cell.isFuture
                ? 'bg-slate-900/40 border-slate-800/60 text-slate-600'
                : 'bg-slate-800/70 border-slate-700/70 text-slate-400'
            }`}
          >
            {cell.dayNumber}
          </div>
        ))}
      </div>

      <div className="flex items-center gap-3 text-[10px] text-slate-500 flex-wrap">
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500/85 inline-block" /> Present
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-amber-500/20 border border-amber-400 inline-block" /> Today
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-slate-800/80 border border-slate-700 inline-block" /> Missed
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-slate-900/50 border border-slate-800 inline-block" /> Upcoming
        </span>
      </div>
    </div>
  );
}
