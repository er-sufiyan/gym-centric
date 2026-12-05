import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Calendar,
  Clock,
  IndianRupee,
  QrCode,
  RefreshCw,
  Phone,
  Sun,
  Moon,
  Receipt,
  MessageCircle,
  Trash2,
  CheckCircle2,
  XCircle,
  UserCheck,
  BellRing,
  Mail,
  Activity,
  Flame,
  AlertTriangle,
  LogOut
} from 'lucide-react';
import MemberAvatar from './MemberAvatar';
import AttendanceMiniGrid from './AttendanceMiniGrid';
import { getMemberExpiryReminder, buildAbsentFollowUpUrl } from '../../utils/whatsapp';

function parsePaymentDate(dateStr) {
  if (!dateStr) return null;
  // Normalize '15-Nov-2026' or '15 Nov 2026'
  const normalized = String(dateStr).replace(/-/g, ' ');
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export default function MemberDetailModal({
  isOpen,
  onClose,
  member,
  payments = [],
  onRenew,
  onOpenPass,
  onSendReceipt,
  onRemoveMember,
  gymName = 'GymCentric',
  showAttendanceStatus = false,
  onMarkAttendance,
  onRemoveAttendance,
  onCheckOutAttendance,
  isMarkingAttendance = false
}) {
  const [expandedMonthIdx, setExpandedMonthIdx] = useState(null);
  const [checkOutEntry, setCheckOutEntry] = useState(null);
  const [checkOutTimeInput, setCheckOutTimeInput] = useState('');
  const [checkOutError, setCheckOutError] = useState('');
  const [isSavingCheckOut, setIsSavingCheckOut] = useState(false);

  useEffect(() => {
    setExpandedMonthIdx(null);
    setCheckOutEntry(null);
    setCheckOutError('');
  }, [member?.id, isOpen]);

  const openInlineCheckOut = (entry) => {
    const nowIst = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(new Date());
    setCheckOutEntry(entry);
    setCheckOutTimeInput(nowIst);
    setCheckOutError('');
  };

  const submitInlineCheckOut = async (e) => {
    e.preventDefault();
    if (!checkOutEntry || !onCheckOutAttendance) return;
    setCheckOutError('');
    setIsSavingCheckOut(true);
    try {
      await onCheckOutAttendance(checkOutEntry, member, checkOutTimeInput);
      setCheckOutEntry(null);
    } catch (err) {
      setCheckOutError(err?.message || 'Failed to save check-out time.');
    } finally {
      setIsSavingCheckOut(false);
    }
  };
  const reminderInfo = useMemo(
    () => (member ? getMemberExpiryReminder(member, gymName) : null),
    [member, gymName]
  );
  const { lastYearPayments, olderHiddenCount, lastYearTotal } = useMemo(() => {
    if (!member) {
      return { lastYearPayments: [], olderHiddenCount: 0, lastYearTotal: 0 };
    }

    const now = new Date();
    const oneYearAgo = new Date(now);
    oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

    const memberPayments = payments.filter(
      (p) =>
        (p.memberId && p.memberId === member.id) ||
        (p.rollNo === member.rollNo && p.memberName === member.name)
    );

    const recent = [];
    let hidden = 0;

    memberPayments.forEach((p) => {
      const d = parsePaymentDate(p.date);
      if (!d || d >= oneYearAgo) {
        recent.push(p);
      } else {
        hidden += 1;
      }
    });

    recent.sort((a, b) => {
      const da = parsePaymentDate(a.date)?.getTime() || 0;
      const db = parsePaymentDate(b.date)?.getTime() || 0;
      return db - da;
    });

    const total = recent.reduce((sum, p) => sum + Number(p.amount || 0), 0);

    return { lastYearPayments: recent, olderHiddenCount: hidden, lastYearTotal: total };
  }, [member, payments]);

  if (!isOpen || !member) return null;

  const isMorning = member.shift === 'MORNING';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
      <div className="bg-[#0b1418] border border-slate-800 rounded-3xl w-full max-w-xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-6 py-4 border-b border-slate-800/80 bg-[#081014] flex-shrink-0">
          <div className="min-w-0">
            <p className="text-[10px] font-bold tracking-[0.2em] uppercase text-cyan-400">Member Profile</p>
            <h3 className="text-sm sm:text-base font-bold text-white mt-0.5 truncate">Full Admission &amp; 1-Year Payment Details</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800/60 flex-shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 overflow-y-auto">
          {/* Identity Card */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-[#060b0e] border border-slate-800/90">
            <div className="flex items-center gap-3.5">
              <MemberAvatar
                member={member}
                className="w-14 h-14 rounded-2xl border border-cyan-500/40"
                fallbackClassName="bg-cyan-500/15 border-cyan-500/30 text-cyan-300 text-base font-extrabold"
              />
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="text-lg font-extrabold text-white">{member.name}</h4>
                  <span className="text-[10px] font-bold bg-slate-800 text-slate-300 px-2 py-0.5 rounded">
                    #{member.rollNo}
                  </span>
                </div>
                <p className="text-xs text-slate-400 flex items-center gap-1.5 mt-1">
                  <Phone className="w-3.5 h-3.5 text-cyan-400" /> {member.phone}
                </p>
                {member.email && (
                  <p className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                    <Mail className="w-3 h-3 text-cyan-400" /> {member.email}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-center flex-wrap">
              {member.status === 'EXPIRED' &&
                member.daysLeft <= 0 &&
                (member.isLeastInteract || member.daysLeft <= -3) && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                    Least Interact
                  </span>
                )}
              {reminderInfo && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                    reminderInfo.alreadySent
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-amber-500/10 text-amber-300 border border-amber-500/30'
                  }`}
                >
                  {reminderInfo.alreadySent ? (
                    <>
                      <CheckCircle2 className="w-3 h-3" />
                      Reminder Sent{member.lastReminderSentAt ? ` (${member.lastReminderSentAt})` : ''}
                    </>
                  ) : (
                    <>
                      <BellRing className="w-3 h-3" />
                      Reminder Not Sent ({reminderInfo.badge})
                    </>
                  )}
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                  member.status === 'ACTIVE'
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                    : member.status === 'INACTIVE'
                    ? 'bg-slate-700/40 text-slate-300 border border-slate-600/40'
                    : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    member.status === 'ACTIVE'
                      ? 'bg-cyan-400'
                      : member.status === 'INACTIVE'
                      ? 'bg-slate-400'
                      : 'bg-rose-400'
                  }`}
                ></span>
                {member.status === 'INACTIVE' ? 'PAUSED' : member.status}
              </span>
            </div>
          </div>

          {/* Admission, Shift Timing & Current Plan Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl bg-[#060b0e] border border-slate-800/80">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-cyan-400" /> Admitted On
              </p>
              <p className="text-sm font-extrabold text-white mt-1.5">{member.admittedDate || 'Not Recorded'}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">Gym joining date</p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#060b0e] border border-slate-800/80">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                {isMorning ? (
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-cyan-400" />
                )}
                Comes In (Shift)
              </p>
              <p className="text-sm font-extrabold text-white mt-1.5">{member.shift}</p>
              <p className="text-[11px] text-cyan-300/90 mt-0.5">
                {isMorning ? 'Morning' : 'Evening'}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#060b0e] border border-slate-800/80">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-cyan-400" /> Current Validity
              </p>
              <p className="text-sm font-extrabold text-white mt-1.5 truncate" title={member.planName}>
                {member.planName}
                {member.planPrice ? ` • ₹${Number(member.planPrice).toLocaleString()}` : ''}
              </p>
              <p
                className={`text-[11px] mt-0.5 font-semibold ${
                  member.daysLeft <= 0
                    ? 'text-rose-400'
                    : member.daysLeft <= 3
                    ? 'text-amber-400'
                    : 'text-slate-400'
                }`}
              >
                {member.daysLeft > 0
                  ? `${member.expiryDate} (${member.daysLeft}d left)`
                  : `Expired (${member.expiryDate})`}
              </p>
            </div>
          </div>

          {/* Activity & Interaction Status Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-[#060b0e] border border-slate-800/80 flex items-center justify-between text-xs">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-emerald-400" /> Check-Ins (Plan)
              </span>
              <span className="font-extrabold text-emerald-300">{member.totalCheckIns || 0}</span>
            </div>
            <div className="p-3 rounded-xl bg-[#060b0e] border border-slate-800/80 flex items-center justify-between text-xs">
              <span className="text-slate-400">Last Interaction</span>
              <span className="font-bold text-slate-200">{member.lastInteractionDate || member.admittedDate || '-'}</span>
            </div>
            <div className="p-3 rounded-xl bg-[#060b0e] border border-slate-800/80 flex items-center justify-between text-xs">
              <span className="text-slate-400">Plan Status</span>
              <span
                className={`font-extrabold ${
                  member.status === 'ACTIVE'
                    ? member.daysLeft <= 3
                      ? 'text-amber-300'
                      : 'text-cyan-300'
                    : member.status === 'INACTIVE'
                    ? 'text-slate-300'
                    : 'text-rose-400'
                }`}
              >
                {member.status === 'ACTIVE'
                  ? member.daysLeft <= 3
                    ? `Expiring (${member.daysLeft}d)`
                    : 'Active'
                  : member.status === 'INACTIVE'
                  ? 'Paused'
                  : 'Expired'}
              </span>
            </div>
          </div>

          {/* 1-Day Today's Attendance Status & 1-Month Plan-Cycle History */}
          {showAttendanceStatus && (
            <div className="rounded-2xl bg-[#060b0e] border border-slate-800/90 overflow-hidden">
              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80">
                <div className="space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Today&apos;s Attendance (1-Day Status)
                  </p>
                  {member.todayCheckedIn ? (
                    <div className="space-y-1">
                      <p className="text-xs font-extrabold text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                        {member.todayCheckOutTime
                          ? `Checked Out Today • In: ${member.todayCheckInTime} → Out: ${member.todayCheckOutTime}${
                              member.todayDurationLabel ? ` (${member.todayDurationLabel})` : ''
                            }`
                          : `In Gym Today • Checked In at ${member.todayCheckInTime}`}
                      </p>
                      {Array.isArray(member.todayAttendance) && member.todayAttendance.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                          {member.todayAttendance.map((entry, idx) => (
                            <span
                              key={entry.id || idx}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-semibold text-emerald-300"
                            >
                              In {entry.timeLabel}
                              {entry.checkOutTimeLabel
                                ? ` → Out ${entry.checkOutTimeLabel}${entry.durationLabel ? ` (${entry.durationLabel})` : ''}`
                                : ' • In Gym'}{' '}
                              •{' '}
                                {entry.source === 'MOBILE_QR'
                                  ? 'Mobile QR'
                                  : entry.source === 'MANUAL'
                                  ? 'Manual'
                                  : 'Desk Scan'}
                              {onCheckOutAttendance && entry.id && !entry.checkOutTimeLabel && (
                                <button
                                  type="button"
                                  onClick={() => openInlineCheckOut(entry)}
                                  className="ml-1 px-1.5 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 font-bold text-[9px] transition-colors"
                                  title="Member forgot to tap OUT? Fill manual check-out time"
                                >
                                  Mark Out
                                </button>
                              )}
                              {onRemoveAttendance && entry.id && (
                                <button
                                  type="button"
                                  onClick={() => onRemoveAttendance(entry, member)}
                                  className="ml-1 text-rose-400 hover:text-rose-200 transition-colors"
                                  title="Remove mistakenly marked attendance & notify member on WhatsApp"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                      {checkOutEntry && (
                        <form
                          onSubmit={submitInlineCheckOut}
                          className="mt-2 p-2.5 rounded-xl bg-slate-900 border border-cyan-500/35 flex flex-wrap items-center gap-2 text-xs"
                        >
                          <span className="text-[11px] font-bold text-cyan-300 flex items-center gap-1">
                            <LogOut className="w-3.5 h-3.5" /> Out Time:
                          </span>
                          <input
                            type="time"
                            required
                            value={checkOutTimeInput}
                            onChange={(e) => setCheckOutTimeInput(e.target.value)}
                            className="bg-[#060b0e] border border-slate-700 rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:border-cyan-400"
                          />
                          <button
                            type="submit"
                            disabled={isSavingCheckOut}
                            className="px-2.5 py-1 rounded-lg bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 text-[#060b0e] font-extrabold text-[11px]"
                          >
                            {isSavingCheckOut ? 'Saving...' : 'Save Out'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setCheckOutEntry(null)}
                            className="px-2 py-1 rounded-lg bg-slate-800 text-slate-300 text-[11px]"
                          >
                            Cancel
                          </button>
                          {checkOutError && (
                            <p className="w-full text-[11px] text-rose-400 font-semibold">{checkOutError}</p>
                          )}
                        </form>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                      <XCircle className="w-4 h-4 flex-shrink-0 text-amber-400" />
                      Not Marked Today
                    </p>
                  )}
                </div>

                {!member.todayCheckedIn &&
                  member.status === 'ACTIVE' &&
                  Number(member.daysLeft ?? 0) > 0 &&
                  onMarkAttendance && (
                    <button
                      type="button"
                      disabled={isMarkingAttendance}
                      onClick={() => onMarkAttendance(member)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-[#060b0e] font-extrabold text-xs transition-colors flex-shrink-0"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      {isMarkingAttendance ? 'Saving...' : 'Mark Present Today'}
                    </button>
                  )}
              </div>

              {member.attendanceSummary && (
                <div className="p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-white">
                        Plan Attendance History{' '}
                        <span className="text-[11px] font-semibold text-cyan-300">
                          ({member.attendanceSummary.planName})
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Admitted <strong className="text-slate-200">{member.attendanceSummary.admittedDate}</strong> •{' '}
                        {member.attendanceSummary.totalPlanMonths > 1
                          ? `${member.attendanceSummary.totalPlanMonths}-Month Plan (${member.attendanceSummary.planStartDate} → ${member.attendanceSummary.planEndDate})`
                          : `Plan Month: ${member.attendanceSummary.cycleStartDate} → ${member.attendanceSummary.cycleEndDate}`}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 self-start sm:self-center flex-wrap">
                      {(member.attendanceSummary.currentStreak || 0) >= 2 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-extrabold">
                          <Flame className="w-3.5 h-3.5 text-amber-400" />
                          {member.attendanceSummary.currentStreak}d Streak
                        </span>
                      )}
                      <span className="px-3 py-1 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-extrabold">
                        {member.attendanceSummary.daysAttendedInMonth} / {member.attendanceSummary.cycleDays} Days ({Math.min(100, Math.round((member.attendanceSummary.daysAttendedInMonth / Math.max(1, member.attendanceSummary.cycleDays)) * 100))}%)
                      </span>
                      {member.attendanceSummary.totalPlanMonths > 1 && (
                        <span className="px-2.5 py-1 rounded-xl bg-cyan-500/10 border border-cyan-500/25 text-cyan-300 text-[11px] font-bold">
                          Plan Total: {member.attendanceSummary.daysAttendedInPlan}d
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 7+ Consecutive Days Absence Retention Alert */}
                  {member.status === 'ACTIVE' &&
                    Number(member.daysLeft ?? 0) > 0 &&
                    (member.attendanceSummary.daysSinceLastAttendance ?? 0) >= 7 && (
                      <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 text-xs">
                          <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                          <div>
                            <p className="font-bold text-rose-300">
                              Absence Alert: {member.attendanceSummary.daysSinceLastAttendance} consecutive days without scan
                            </p>
                            <p className="text-[11px] text-slate-300 mt-0.5">
                              {member.attendanceSummary.lastCheckInDate
                                ? `Last attended on ${member.attendanceSummary.lastCheckInDate}.`
                                : 'No attendance check-in recorded yet in this plan.'}{' '}
                              Send a friendly WhatsApp follow-up to retain this member.
                            </p>
                          </div>
                        </div>
                        {buildAbsentFollowUpUrl(
                          member,
                          gymName,
                          member.attendanceSummary.daysSinceLastAttendance
                        ) && (
                          <a
                            href={buildAbsentFollowUpUrl(
                              member,
                              gymName,
                              member.attendanceSummary.daysSinceLastAttendance
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#060b0e] font-extrabold text-[11px] whitespace-nowrap flex-shrink-0"
                          >
                            <MessageCircle className="w-3.5 h-3.5" /> Send Check-In
                          </a>
                        )}
                      </div>
                    )}

                  {/* All Months Breakdown (Shows current ongoing month times + completed months days-came status) */}
                  <div className="space-y-2">
                    {(Array.isArray(member.attendanceSummary.months) &&
                    member.attendanceSummary.months.length > 0
                      ? member.attendanceSummary.months
                      : [
                          {
                            monthIndex: 1,
                            label: 'Month 1',
                            startDate: member.attendanceSummary.cycleStartDate,
                            endDate: member.attendanceSummary.cycleEndDate,
                            daysInMonth: member.attendanceSummary.cycleDays,
                            daysCame: member.attendanceSummary.daysAttendedInMonth,
                            status: 'CURRENT',
                            history: member.attendanceSummary.history || []
                          }
                        ]
                    ).map((mo) => {
                      const isCurrent = mo.status === 'CURRENT';
                      const isCompleted = mo.status === 'COMPLETED';
                      const isUpcoming = mo.status === 'UPCOMING';
                      const showTimes = isCurrent || expandedMonthIdx === mo.monthIndex;
                      const pct = Math.min(100, Math.round((mo.daysCame / Math.max(1, mo.daysInMonth)) * 100));

                      return (
                        <div
                          key={mo.monthIndex}
                          className={`rounded-xl border p-3 ${
                            isCurrent
                              ? 'bg-[#0b1418] border-emerald-500/35'
                              : isCompleted
                              ? 'bg-[#0b1418]/70 border-slate-800'
                              : 'bg-[#0b1418]/30 border-slate-800/60 opacity-75'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-extrabold text-white">{mo.label}</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  isCurrent
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                    : isCompleted
                                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/25'
                                    : 'bg-slate-800 text-slate-400'
                                }`}
                              >
                                {isCurrent ? 'Ongoing' : isCompleted ? 'Completed' : 'Upcoming'}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {mo.startDate} → {mo.endDate} ({mo.daysInMonth}d)
                              </span>
                            </div>

                            <div className="flex items-center gap-2">
                              {!isUpcoming && (
                                <span className="text-xs font-extrabold text-emerald-300">
                                  {mo.daysCame} / {mo.daysInMonth} Days Came
                                </span>
                              )}
                              {isCompleted && Array.isArray(mo.history) && mo.history.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedMonthIdx((prev) => (prev === mo.monthIndex ? null : mo.monthIndex))
                                  }
                                  className="text-[10px] font-semibold text-cyan-400 hover:text-cyan-300 underline"
                                >
                                  {expandedMonthIdx === mo.monthIndex ? 'Hide Times' : 'View Times'}
                                </button>
                              )}
                            </div>
                          </div>

                          {!isUpcoming && (
                            <div className="w-full h-1 rounded-full bg-slate-800 overflow-hidden mt-2">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  isCurrent ? 'bg-emerald-400' : 'bg-cyan-400'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          )}

                          {showTimes && !isUpcoming && (
                            <div className="mt-2.5 space-y-2.5">
                              <AttendanceMiniGrid
                                startKey={mo.startKey}
                                daysInMonth={mo.daysInMonth}
                                history={mo.history}
                                todayKey={member.attendanceSummary?.todayKey}
                              />
                              {Array.isArray(mo.history) && mo.history.length > 0 ? (
                                <div className="max-h-36 overflow-y-auto divide-y divide-slate-800/70 rounded-lg border border-slate-800/80 bg-[#060b0e]">
                                  {mo.history.map((h) => (
                                    <div
                                      key={h.id}
                                      className="px-3 py-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px]"
                                    >
                                      <div className="flex items-center gap-2">
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                        <span className="font-semibold text-white">
                                          {h.dayName ? `${h.dayName}, ` : ''}
                                          {h.dateLabel || h.dateKey}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-slate-300 font-semibold">
                                          {h.source === 'MOBILE_QR'
                                            ? 'Mobile QR'
                                            : h.source === 'MANUAL'
                                            ? 'Manual'
                                            : 'Desk Scan'}
                                        </span>
                                        <span className="font-bold text-emerald-300">
                                          In {h.timeLabel}
                                          {h.checkOutTimeLabel ? (
                                            <span className="text-cyan-300">
                                              {' '}
                                              → Out {h.checkOutTimeLabel}
                                              {h.durationLabel ? ` (${h.durationLabel})` : ''}
                                            </span>
                                          ) : h.missedCheckOut ? (
                                            <span className="text-slate-400"> • Out: Null</span>
                                          ) : null}
                                        </span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-[11px] text-slate-500">
                                  No check-ins recorded in {mo.label} ({mo.startDate} → {mo.endDate}) yet.
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 1-Year Payment History Only */}
          <div className="rounded-2xl bg-[#060b0e] border border-slate-800/90 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Receipt className="w-4 h-4 text-cyan-400" />
                  Payment History (Last 1 Year Only)
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  1-year retention only • Deleted from both site &amp; database after 1 year
                  {olderHiddenCount > 0 ? ` (${olderHiddenCount} expired >1 yr hidden)` : ''}
                </p>
              </div>

              <div className="flex items-center gap-1.5 text-xs font-extrabold text-cyan-300 bg-cyan-500/10 border border-cyan-500/25 px-3 py-1 rounded-xl">
                <IndianRupee className="w-3.5 h-3.5" />
                <span>{lastYearTotal.toLocaleString()} (1Y Total)</span>
              </div>
            </div>

            <div className="divide-y divide-slate-800/60 max-h-56 overflow-y-auto">
              {lastYearPayments.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  No payments recorded in the last 1 year.
                </div>
              ) : (
                lastYearPayments.map((p) => (
                  <div key={p.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-white">{p.planName || 'Membership Fee'}</p>
                      <p className="text-[11px] text-slate-500">{p.date}</p>
                    </div>
                    <div className="flex items-center gap-2.5 self-start sm:self-center flex-wrap">
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-bold">
                        {p.mode}
                      </span>
                      <span className="font-extrabold text-cyan-300">+₹{Number(p.amount).toLocaleString()}</span>
                      {onSendReceipt && (
                        <button
                          type="button"
                          onClick={() => onSendReceipt(p, member)}
                          className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-[10px] font-bold flex items-center gap-1 transition-colors"
                          title="Send Receipt via WhatsApp"
                        >
                          <MessageCircle className="w-3 h-3" /> Receipt
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-6 py-4 border-t border-slate-800/80 bg-[#081014] flex flex-wrap items-center gap-2.5 flex-shrink-0">
          {onOpenPass && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPass(member);
              }}
              className="flex-1 min-w-[140px] py-2.5 px-3 bg-[#060b0e] hover:bg-slate-900 border border-slate-700 text-cyan-300 font-bold rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5"
            >
              <QrCode className="w-4 h-4" /> Digital QR Pass
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onClose();
              onRenew(member);
            }}
            className="flex-1 min-w-[150px] py-2.5 px-3 bg-cyan-400 hover:bg-cyan-300 text-[#060b0e] font-extrabold rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5"
          >
            <RefreshCw className="w-4 h-4" /> {member.status === 'EXPIRED' ? 'Renew Now' : 'Renew Membership'}
          </button>

          {onRemoveMember && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onRemoveMember(member);
              }}
              className="py-2.5 px-3.5 bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 font-bold rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5"
              title="Remove Member & All Data"
            >
              <Trash2 className="w-4 h-4" /> Remove
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
