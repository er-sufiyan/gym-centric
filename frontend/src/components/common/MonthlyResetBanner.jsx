import React from 'react';
import { AlertTriangle, CalendarClock, Download } from 'lucide-react';
import { getCalendarMonthWindow } from '../../utils/billingCycle';

export default function MonthlyResetBanner({
  monthLabel,
  variant = 'monthly',
  onDownloadPdf,
  isDownloading = false
}) {
  const isYearly = variant === 'yearly';

  if (variant === 'attendance') {
    const windowInfo = getCalendarMonthWindow();
    const effectiveMonthLabel = monthLabel || windowInfo.monthLabel;
    const { daysUntilReset, monthStartLabel, monthEndLabel, nextMonthStartLabel } = windowInfo;

    // Show pre-month-end reminder during the last 5 days of the calendar month
    if (daysUntilReset > 5) {
      return null;
    }

    const countdownTitle =
      daysUntilReset === 1
        ? `Month-End Reminder: Download ${effectiveMonthLabel} Attendance PDF today (Last Day)`
        : `Month-End Reminder: Download ${effectiveMonthLabel} Attendance PDF (${daysUntilReset} days left)`;

    return (
      <div className="rounded-2xl border border-amber-500/35 bg-amber-500/[0.08] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center flex-shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="text-xs">
            <p className="font-bold text-amber-300">{countdownTitle}</p>
            <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
              Save your offline PDF copy for <span className="text-white font-semibold">{monthStartLabel} – {monthEndLabel}</span> before month end.
              Starting <span className="text-white font-semibold">{nextMonthStartLabel}</span>, a fresh 1st-to-month-end register starts for the new month.
              Member plan-month attendance remains completely unaffected.
            </p>
          </div>
        </div>
        {onDownloadPdf && (
          <button
            type="button"
            onClick={onDownloadPdf}
            disabled={isDownloading}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#060b0e] font-extrabold text-xs whitespace-nowrap disabled:opacity-60 flex-shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            {isDownloading ? 'Generating PDF...' : 'Download Month-End PDF'}
          </button>
        )}
      </div>
    );
  }

  if (!isYearly) {
    const { daysUntilReset, lastDayOfMonth, monthEndLabel, nextMonthStartLabel } =
      getCalendarMonthWindow();

    // Only show the deletion reminder during the last 3 days of the calendar month
    if (daysUntilReset > 3) {
      return null;
    }

    const countdownTitle =
      daysUntilReset === 1
        ? 'Reminder: History will be deleted tonight (Last Day of Month)'
        : `Reminder: History will be deleted in ${daysUntilReset} days (1-Month Ledger)`;

    return (
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.06] p-3.5 flex items-start gap-3">
        <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center flex-shrink-0">
          <AlertTriangle className="w-4 h-4" />
        </div>
        <div className="text-xs">
          <p className="font-bold text-amber-300">{countdownTitle}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Showing {monthLabel} ({lastDayOfMonth}-day month ending {monthEndLabel}). Starting{' '}
            {nextMonthStartLabel}, a new month section begins from the 1st and past-month ledger
            entries are deleted from both this site and the database.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.06] p-3.5 flex items-start gap-3">
      <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center flex-shrink-0">
        <CalendarClock className="w-4 h-4" />
      </div>
      <div className="text-xs">
        <p className="font-bold text-amber-300">1-Year Payment History Retention</p>
        <p className="text-[11px] text-slate-400 mt-0.5">
          Showing transactions from the last 1 year only. Records older than 1 year are
          automatically deleted from both this site and the database.
        </p>
      </div>
    </div>
  );
}
