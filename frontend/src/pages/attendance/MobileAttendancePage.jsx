import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  QrCode,
  Clock,
  Calendar,
  AlertCircle,
  Loader2,
  UserCheck,
  RefreshCw,
  AlertTriangle,
  Flame
} from 'lucide-react';
import { apiGetPublicAttendanceGymInfo, apiPublicMobileCheckIn } from '../../services/api';

const SAVED_MEMBER_PREFIX = 'gymcentric_mobile_attendance_';

export default function MobileAttendancePage() {
  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const gymId = params?.get('gym') || '';
  const token = params?.get('token') || '';
  const storageKey = gymId ? `${SAVED_MEMBER_PREFIX}${gymId}` : '';

  const [gymInfo, setGymInfo] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [isLoadingGym, setIsLoadingGym] = useState(true);

  const [remembered, setRemembered] = useState(() => {
    if (!storageKey || typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const [identifier, setIdentifier] = useState(() => remembered?.rollNo || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [checkInResult, setCheckInResult] = useState(null);

  useEffect(() => {
    let active = true;
    if (!gymId || !token) {
      setLoadError('Invalid or incomplete attendance QR link. Please scan the QR code at your gym.');
      setIsLoadingGym(false);
      return;
    }

    apiGetPublicAttendanceGymInfo(gymId, token)
      .then((res) => {
        if (!active) return;
        setGymInfo(res.gym);
        setLoadError('');
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err?.message || 'This attendance QR code is invalid or expired.');
      })
      .finally(() => {
        if (active) setIsLoadingGym(false);
      });

    return () => {
      active = false;
    };
  }, [gymId, token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleaned = identifier.trim();
    if (!cleaned) {
      setSubmitError('Please enter your Roll No. or registered mobile number.');
      return;
    }

    setSubmitError('');
    setIsSubmitting(true);
    try {
      const res = await apiPublicMobileCheckIn({
        gymId,
        token,
        identifier: cleaned
      });
      setCheckInResult(res);

      if (storageKey && res?.member?.rollNo) {
        const nextRemembered = {
          rollNo: res.member.rollNo,
          name: res.member.name
        };
        setRemembered(nextRemembered);
        try {
          localStorage.setItem(storageKey, JSON.stringify(nextRemembered));
        } catch {
          // ignore storage errors
        }
      }
    } catch (err) {
      setSubmitError(err?.message || 'Unable to mark attendance. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSwitchMember = () => {
    setRemembered(null);
    setIdentifier('');
    setCheckInResult(null);
    setSubmitError('');
    if (storageKey) {
      try {
        localStorage.removeItem(storageKey);
      } catch {
        // ignore
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#060b0e] text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#0b1418] border border-slate-800 rounded-3xl shadow-2xl overflow-hidden">
        {/* Top Banner */}
        <div className="px-6 py-5 bg-gradient-to-r from-emerald-500/15 via-cyan-500/10 to-transparent border-b border-slate-800/80 flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center font-extrabold text-sm text-emerald-300 flex-shrink-0">
            {gymInfo?.logoInitial || <QrCode className="w-6 h-6" />}
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-bold tracking-[0.18em] uppercase text-emerald-400">
              Mobile QR Attendance
            </p>
            <h1 className="text-lg font-extrabold text-white truncate">
              {gymInfo?.gymName || 'GymCentric Check-In'}
            </h1>
            {gymInfo?.city && <p className="text-[11px] text-slate-400">{gymInfo.city}</p>}
          </div>
        </div>

        <div className="p-6">
          {isLoadingGym ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-400 text-xs gap-3">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
              <span>Verifying gym QR code...</span>
            </div>
          ) : loadError ? (
            <div className="p-5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-center space-y-2">
              <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
              <p className="text-sm font-bold text-white">Invalid Attendance QR</p>
              <p className="text-xs text-rose-200/90 leading-relaxed">{loadError}</p>
            </div>
          ) : checkInResult ? (
            <div className="space-y-4">
              <div
                className={`p-5 rounded-2xl border text-center space-y-2 ${
                  checkInResult.access === 'GRANTED'
                    ? 'bg-emerald-500/10 border-emerald-500/40'
                    : 'bg-rose-500/10 border-rose-500/40'
                }`}
              >
                {checkInResult.access === 'GRANTED' ? (
                  <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                ) : (
                  <XCircle className="w-12 h-12 text-rose-400 mx-auto" />
                )}

                <h2 className="text-lg font-extrabold text-white">
                  {checkInResult.access === 'GRANTED'
                    ? checkInResult.alreadyMarked
                      ? 'Already Checked In'
                      : 'Attendance Saved!'
                    : 'Access Denied'}
                </h2>

                <p className="text-xs text-slate-300">
                  {checkInResult.access === 'GRANTED'
                    ? checkInResult.alreadyMarked
                      ? `Your check-in was already recorded at ${checkInResult.timeLabel}.`
                      : `Check-in time saved at ${checkInResult.timeLabel}. Have a great workout!`
                    : `${checkInResult.reason || 'Membership inactive'}. Please contact your gym owner to renew.`}
                </p>

                {checkInResult.access === 'GRANTED' && checkInResult.shiftMismatch && checkInResult.shiftWarning && (
                  <div className="mt-2 p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[11px] font-semibold flex items-center justify-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                    <span>Shift Window Note: {checkInResult.shiftWarning} (Entry Allowed)</span>
                  </div>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-[#060b0e] border border-slate-800 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Member</span>
                  <span className="font-extrabold text-white">
                    {checkInResult.member?.name} (#{checkInResult.member?.rollNo})
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-emerald-400" /> Saved Time
                  </span>
                  <span className="font-bold text-emerald-300">
                    {checkInResult.timeLabel} • {checkInResult.dateKey}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-cyan-400" /> Plan &amp; Expiry
                  </span>
                  <span className="font-semibold text-slate-200">
                    {checkInResult.member?.planName} ({checkInResult.member?.daysLeft > 0 ? `${checkInResult.member.daysLeft}d left` : 'Expired'})
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Total Check-Ins &amp; Streak</span>
                  <span className="font-bold text-cyan-300 inline-flex items-center gap-2">
                    <span>{checkInResult.member?.totalCheckIns || 0}</span>
                    {(checkInResult.member?.attendanceSummary?.currentStreak || 0) >= 2 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-extrabold">
                        <Flame className="w-3 h-3 text-amber-400" />
                        {checkInResult.member.attendanceSummary.currentStreak}d
                      </span>
                    )}
                  </span>
                </div>
                {checkInResult.member?.attendanceSummary && (
                  <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">
                        {checkInResult.member.attendanceSummary.totalPlanMonths > 1
                          ? `Month ${checkInResult.member.attendanceSummary.currentMonthIndex}/${checkInResult.member.attendanceSummary.totalPlanMonths}`
                          : 'Plan Month'}
                      </span>
                      <span className="font-semibold text-slate-200">
                        {checkInResult.member.attendanceSummary.cycleStartDate} →{' '}
                        {checkInResult.member.attendanceSummary.cycleEndDate}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Days Attended This Month</span>
                      <span className="font-extrabold text-emerald-300">
                        {checkInResult.member.attendanceSummary.daysAttendedInMonth} /{' '}
                        {checkInResult.member.attendanceSummary.cycleDays} Days
                      </span>
                    </div>
                    {Array.isArray(checkInResult.member.attendanceSummary.months) &&
                      checkInResult.member.attendanceSummary.months.length > 1 && (
                        <div className="grid grid-cols-3 gap-1.5 pt-1">
                          {checkInResult.member.attendanceSummary.months.map((mo) => (
                            <div
                              key={mo.monthIndex}
                              className={`px-2 py-1 rounded-lg border text-[10px] text-center ${
                                mo.status === 'CURRENT'
                                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                  : mo.status === 'COMPLETED'
                                  ? 'bg-cyan-500/10 border-cyan-500/25 text-cyan-200'
                                  : 'bg-slate-900/60 border-slate-800 text-slate-500'
                              }`}
                            >
                              <span className="font-bold block">M{mo.monthIndex}</span>
                              <span>{mo.status === 'UPCOMING' ? 'Soon' : `${mo.daysCame}/${mo.daysInMonth}d`}</span>
                            </div>
                          ))}
                        </div>
                      )}
                  </div>
                )}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCheckInResult(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Scan Another
                </button>
                <button
                  type="button"
                  onClick={handleSwitchMember}
                  className="py-2.5 px-3 rounded-xl bg-[#060b0e] border border-slate-800 text-slate-400 hover:text-white text-xs font-semibold"
                >
                  Switch ID
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {remembered && (
                <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-emerald-300 font-semibold">
                    <UserCheck className="w-4 h-4 flex-shrink-0" />
                    <span>
                      Saved ID: <strong>{remembered.name}</strong> (#{remembered.rollNo})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleSwitchMember}
                    className="text-[11px] text-slate-400 hover:text-white underline"
                  >
                    Change
                  </button>
                </div>
              )}

              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
                  Roll No. or Registered Mobile Number
                </label>
                <input
                  type="text"
                  required
                  autoFocus={!remembered}
                  placeholder="e.g. 101 or 9876543210"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Your exact check-in date and time will be saved automatically.
                </p>
              </div>

              {submitError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-semibold">
                  {submitError}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-[#060b0e] font-extrabold rounded-xl text-sm transition-colors shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Saving Attendance...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" /> Mark Attendance Now
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
