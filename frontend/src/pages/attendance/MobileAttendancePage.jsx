import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  Flame,
  LogIn,
  LogOut
} from 'lucide-react';
import {
  apiGetPublicAttendanceGymInfo,
  apiGetPublicMemberAttendanceStatus,
  apiPublicMobileCheckIn
} from '../../services/api';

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
  const [liveStatus, setLiveStatus] = useState(null);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [submittingAction, setSubmittingAction] = useState(''); // 'IN' | 'OUT' | ''
  const [submitError, setSubmitError] = useState('');
  const [checkInResult, setCheckInResult] = useState(null);
  const statusAbortRef = useRef(null);
  const preloadedStatusIdRef = useRef('');

  const loadGymAndInitialStatus = useCallback(() => {
    if (!gymId || !token) {
      setLoadError('Invalid or incomplete attendance QR link. Please scan the QR code at your gym.');
      setIsLoadingGym(false);
      return undefined;
    }

    let active = true;
    setIsLoadingGym(true);
    setLoadError('');
    const initialId = String(remembered?.rollNo || '').trim();

    apiGetPublicAttendanceGymInfo(gymId, token, initialId)
      .then((res) => {
        if (!active) return;
        setGymInfo(res.gym);
        if (initialId) {
          preloadedStatusIdRef.current = initialId;
          setLiveStatus(res.memberStatus || null);
        }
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
  }, [gymId, token, remembered?.rollNo]);

  useEffect(() => {
    return loadGymAndInitialStatus();
  }, [loadGymAndInitialStatus]);

  // Auto-detect whether this member already checked in (IN) so OUT option is ready immediately
  useEffect(() => {
    const cleaned = identifier.trim();
    if (!gymId || !token || !gymInfo || !cleaned || checkInResult) {
      if (!cleaned) setLiveStatus(null);
      return undefined;
    }

    if (preloadedStatusIdRef.current && preloadedStatusIdRef.current === cleaned) {
      preloadedStatusIdRef.current = '';
      return undefined;
    }

    if (statusAbortRef.current) {
      statusAbortRef.current.abort();
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      const controller = new AbortController();
      statusAbortRef.current = controller;
      setIsCheckingStatus(true);
      try {
        const res = await apiGetPublicMemberAttendanceStatus(gymId, token, cleaned, {
          signal: controller.signal
        });
        if (!cancelled && !controller.signal.aborted) {
          setLiveStatus(res?.found ? res.member : null);
        }
      } catch {
        if (!cancelled && !controller.signal.aborted) {
          setLiveStatus(null);
        }
      } finally {
        if (!cancelled) {
          setIsCheckingStatus(false);
        }
      }
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (statusAbortRef.current) {
        statusAbortRef.current.abort();
      }
    };
  }, [gymId, token, gymInfo, identifier, checkInResult]);

  const submitAttendanceAction = async (action = 'IN') => {
    const cleaned = identifier.trim();
    if (!cleaned) {
      setSubmitError('Please enter your Roll No. or registered mobile number.');
      return;
    }

    // Abort any inflight status lookup so iOS/5G does not contend with the check-in POST
    if (statusAbortRef.current) {
      statusAbortRef.current.abort();
    }
    setIsCheckingStatus(false);
    setSubmitError('');
    setSubmittingAction(action);
    try {
      const res = await apiPublicMobileCheckIn({
        gymId,
        token,
        identifier: cleaned,
        action
      });
      setCheckInResult(res);

      if (res?.member) {
        setLiveStatus({
          name: res.member.name,
          rollNo: res.member.rollNo,
          status: res.member.status,
          sessionStatus: res.member.todaySessionStatus,
          isCheckedInNow: res.member.todaySessionStatus === 'IN_GYM',
          checkInTimeLabel: res.member.todayCheckInTime || res.timeLabel || '',
          checkOutTimeLabel: res.member.todayCheckOutTime || res.checkOutTimeLabel || '',
          durationLabel: res.member.todayDurationLabel || res.durationLabel || ''
        });
      }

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
      setSubmitError(err?.message || 'Unable to save attendance. Please try again.');
    } finally {
      setSubmittingAction('');
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    const defaultAction = liveStatus?.isCheckedInNow ? 'OUT' : 'IN';
    submitAttendanceAction(defaultAction);
  };

  const handleSwitchMember = () => {
    setRemembered(null);
    setIdentifier('');
    setLiveStatus(null);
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

  const isCurrentlyInGym = Boolean(liveStatus?.isCheckedInNow);

  return (
    <div className="min-h-screen bg-[#060b0e] text-slate-100 flex items-center justify-center p-3 sm:p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-md bg-[#0b1418] border border-slate-800 rounded-3xl shadow-2xl overflow-hidden">
        {/* Top Banner */}
        <div className="px-4 py-4 sm:px-6 sm:py-5 bg-gradient-to-r from-emerald-500/15 via-cyan-500/10 to-transparent border-b border-slate-800/80 flex items-center gap-3 sm:gap-3.5">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center font-extrabold text-sm text-emerald-300 flex-shrink-0">
            {gymInfo?.logoInitial || <QrCode className="w-6 h-6" />}
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-bold tracking-[0.18em] uppercase text-emerald-400">
              Mobile QR Attendance • IN / OUT
            </p>
            <h1 className="text-base sm:text-lg font-extrabold text-white truncate">
              {gymInfo?.gymName || 'GymCentric Check-In'}
            </h1>
            {gymInfo?.city && <p className="text-[11px] text-slate-400 truncate">{gymInfo.city}</p>}
          </div>
        </div>

        <div className="p-4 sm:p-6">
          {isLoadingGym ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-400 text-xs gap-3">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
              <span>Verifying gym QR code...</span>
            </div>
          ) : loadError ? (
            <div className="p-5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
              <p className="text-sm font-bold text-white">Could Not Load Gym QR</p>
              <p className="text-xs text-rose-200/90 leading-relaxed">{loadError}</p>
              <button
                type="button"
                onClick={loadGymAndInitialStatus}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold text-xs"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Try Again
              </button>
            </div>
          ) : checkInResult ? (
            <div className="space-y-4">
              {(() => {
                const isOutAction = checkInResult.action === 'OUT';
                const isNotCheckedIn = checkInResult.access === 'NOT_CHECKED_IN';
                const isDenied = checkInResult.access === 'DENIED';
                const isAlreadyIn =
                  checkInResult.access === 'GRANTED' && !isOutAction && checkInResult.alreadyMarked;

                return (
                  <div
                    className={`p-5 rounded-2xl border text-center space-y-2 ${
                      isDenied
                        ? 'bg-rose-500/10 border-rose-500/40'
                        : isAlreadyIn || isNotCheckedIn
                        ? 'bg-amber-500/10 border-amber-500/40'
                        : isOutAction
                        ? 'bg-cyan-500/10 border-cyan-500/40'
                        : 'bg-emerald-500/10 border-emerald-500/40'
                    }`}
                  >
                    {isDenied ? (
                      <XCircle className="w-12 h-12 text-rose-400 mx-auto" />
                    ) : isAlreadyIn || isNotCheckedIn ? (
                      <AlertCircle className="w-12 h-12 text-amber-400 mx-auto" />
                    ) : isOutAction ? (
                      <LogOut className="w-12 h-12 text-cyan-400 mx-auto" />
                    ) : (
                      <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                    )}

                    <h2 className="text-lg font-extrabold text-white">
                      {isDenied
                        ? checkInResult.alreadyVisitedToday
                          ? 'Already Visited Today • Access Denied'
                          : 'Access Denied'
                        : isNotCheckedIn
                        ? checkInResult.alreadyCheckedOut
                          ? 'Already Checked Out'
                          : 'Not Checked In Yet'
                        : isAlreadyIn
                        ? 'You Already Checked In'
                        : isOutAction
                        ? 'Checked Out (OUT)!'
                        : 'Checked In (IN)!'}
                    </h2>

                    <p className="text-xs text-slate-300 leading-relaxed">
                      {isDenied
                        ? checkInResult.alreadyVisitedToday
                          ? checkInResult.reason
                          : `${checkInResult.reason || 'Membership inactive'}. Please contact your gym owner to renew.`
                        : isNotCheckedIn
                        ? checkInResult.reason
                        : isAlreadyIn
                        ? `You already checked in at ${checkInResult.timeLabel}. Tap OUT when you leave.`
                        : isOutAction
                        ? `Check-out recorded at ${checkInResult.checkOutTimeLabel}${
                            checkInResult.durationLabel ? ` (${checkInResult.durationLabel})` : ''
                          }. Session resets after 12:00 AM.`
                        : `Check-in time saved at ${checkInResult.timeLabel}. Tap OUT when you leave!`}
                    </p>

                    {isAlreadyIn && (
                      <div className="pt-2">
                        <button
                          type="button"
                          disabled={Boolean(submittingAction)}
                          onClick={() => submitAttendanceAction('OUT')}
                          className="w-full py-2.5 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#060b0e] font-extrabold text-xs inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          {submittingAction === 'OUT' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <LogOut className="w-3.5 h-3.5" />
                          )}
                          Tap OUT Now (Save Exit Time)
                        </button>
                      </div>
                    )}

                    {isNotCheckedIn && !checkInResult.alreadyCheckedOut && (
                      <div className="pt-2">
                        <button
                          type="button"
                          disabled={Boolean(submittingAction)}
                          onClick={() => submitAttendanceAction('IN')}
                          className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#060b0e] font-extrabold text-xs inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          {submittingAction === 'IN' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <LogIn className="w-3.5 h-3.5" />
                          )}
                          Tap IN Now (Check In)
                        </button>
                      </div>
                    )}

                    {checkInResult.access === 'GRANTED' &&
                      checkInResult.shiftMismatch &&
                      checkInResult.shiftWarning && (
                        <div className="mt-2 p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[11px] font-semibold flex items-center justify-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                          <span>Shift Window Note: {checkInResult.shiftWarning} (Entry Allowed)</span>
                        </div>
                      )}
                  </div>
                );
              })()}

              <div className="p-3.5 sm:p-4 rounded-2xl bg-[#060b0e] border border-slate-800 space-y-2.5 text-xs">
                <div className="flex items-center justify-between flex-wrap gap-x-3 gap-y-0.5">
                  <span className="text-slate-400">Member</span>
                  <span className="font-extrabold text-white text-right">
                    {checkInResult.member?.name} (#{checkInResult.member?.rollNo})
                  </span>
                </div>
                {checkInResult.alreadyVisitedToday && checkInResult.previousSession && (
                  <div className="flex items-center justify-between flex-wrap gap-x-3 gap-y-0.5">
                    <span className="text-rose-300 font-semibold">Today&apos;s Completed Visit</span>
                    <span className="font-bold text-slate-200 text-right">
                      In {checkInResult.previousSession.inTimeLabel} → Out{' '}
                      {checkInResult.previousSession.outTimeLabel} (Resets 12:00 AM)
                    </span>
                  </div>
                )}
                {checkInResult.timeLabel && !checkInResult.alreadyVisitedToday && (
                  <div className="flex items-center justify-between flex-wrap gap-x-3 gap-y-0.5">
                    <span className="text-slate-400 flex items-center gap-1">
                      <LogIn className="w-3.5 h-3.5 text-emerald-400" /> Check-In Time (IN)
                    </span>
                    <span className="font-bold text-emerald-300 text-right">
                      {checkInResult.timeLabel} • {checkInResult.dateKey}
                    </span>
                  </div>
                )}
                {checkInResult.access === 'GRANTED' && (
                  <div className="flex items-center justify-between flex-wrap gap-x-3 gap-y-0.5">
                    <span className="text-slate-400 flex items-center gap-1">
                      <LogOut className="w-3.5 h-3.5 text-cyan-400" /> Check-Out Time (OUT)
                    </span>
                    <span
                      className={`font-bold text-right ${
                        checkInResult.checkOutTimeLabel ? 'text-cyan-300' : 'text-amber-300'
                      }`}
                    >
                      {checkInResult.checkOutTimeLabel
                        ? `${checkInResult.checkOutTimeLabel}${
                            checkInResult.durationLabel ? ` (${checkInResult.durationLabel})` : ''
                          }`
                        : 'In Gym (Tap OUT when leaving)'}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between flex-wrap gap-x-3 gap-y-0.5">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-cyan-400" /> Plan &amp; Expiry
                  </span>
                  <span className="font-semibold text-slate-200 text-right">
                    {checkInResult.member?.planName} (
                    {checkInResult.member?.daysLeft > 0 ? `${checkInResult.member.daysLeft}d left` : 'Expired'})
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
                  <RefreshCw className="w-3.5 h-3.5" /> Back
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
            <form onSubmit={handleFormSubmit} className="space-y-4">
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
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    if (submitError) setSubmitError('');
                  }}
                  className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Any shift time before <strong className="text-slate-300">12:00 AM</strong> (1 visit/day) — tap{' '}
                  <strong className="text-emerald-400">IN</strong> on entry &amp;{' '}
                  <strong className="text-cyan-400">OUT</strong> when leaving.
                </p>
              </div>

              {/* Live auto-detected session status banner */}
              {(isCheckingStatus || liveStatus) && (
                <div
                  className={`p-3 rounded-2xl border text-xs flex items-center justify-between gap-2 ${
                    isCurrentlyInGym
                      ? 'bg-cyan-500/10 border-cyan-500/35 text-cyan-200'
                      : liveStatus?.sessionStatus === 'CHECKED_OUT'
                      ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                      : 'bg-[#060b0e] border-slate-800 text-slate-300'
                  }`}
                >
                  {isCheckingStatus && !liveStatus ? (
                    <span className="inline-flex items-center gap-2 text-slate-400">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                      Checking today&apos;s IN / OUT status...
                    </span>
                  ) : isCurrentlyInGym ? (
                    <div>
                      <p className="font-extrabold text-cyan-300 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" /> Already Checked In at {liveStatus.checkInTimeLabel}
                      </p>
                      <p className="text-[11px] text-slate-300 mt-0.5">
                        {liveStatus.name} (#{liveStatus.rollNo}) • Tap <strong className="text-cyan-300">OUT</strong> below when leaving.
                      </p>
                    </div>
                  ) : liveStatus?.sessionStatus === 'CHECKED_OUT' ? (
                    <div>
                      <p className="font-extrabold text-amber-300">
                        Visited Today: In {liveStatus.checkInTimeLabel} → Out {liveStatus.checkOutTimeLabel}
                        {liveStatus.durationLabel ? ` (${liveStatus.durationLabel})` : ''}
                      </p>
                      <p className="text-[11px] text-slate-300 mt-0.5">
                        {liveStatus.name} (#{liveStatus.rollNo}) • Daily limit (1/day) done — resets after 12:00 AM. Contact gym owner for extra entry.
                      </p>
                    </div>
                  ) : (
                    <div>
                      <p className="font-bold text-white">
                        {liveStatus.name} (#{liveStatus.rollNo}) • Not Checked In Yet
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Ready to mark Check-In (IN) for today.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {submitError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-semibold">
                  {submitError}
                </div>
              )}

              {/* Primary + Secondary IN / OUT Action Buttons (auto-prioritized based on live status) */}
              {isCurrentlyInGym ? (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={Boolean(submittingAction)}
                    onClick={() => submitAttendanceAction('OUT')}
                    className="w-full py-3.5 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 text-[#060b0e] font-extrabold rounded-xl text-sm transition-colors shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2"
                  >
                    {submittingAction === 'OUT' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" /> Saving Check-Out...
                      </>
                    ) : (
                      <>
                        <LogOut className="w-4 h-4" /> OUT — Check Out Now
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(submittingAction)}
                    onClick={() => submitAttendanceAction('IN')}
                    className="w-full py-2.5 bg-[#060b0e] hover:bg-slate-900 border border-slate-800 text-slate-300 font-bold rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5"
                  >
                    {submittingAction === 'IN' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <LogIn className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    IN (Check Status — Already Checked In)
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={Boolean(submittingAction)}
                    onClick={() => submitAttendanceAction('IN')}
                    className="py-3.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-[#060b0e] font-extrabold rounded-xl text-sm transition-colors shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2"
                  >
                    {submittingAction === 'IN' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" /> Checking In...
                      </>
                    ) : (
                      <>
                        <LogIn className="w-4 h-4" /> Check In (IN)
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(submittingAction)}
                    onClick={() => submitAttendanceAction('OUT')}
                    className="py-3.5 bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-60 border border-cyan-500/35 text-cyan-300 font-extrabold rounded-xl text-sm transition-colors flex items-center justify-center gap-2"
                  >
                    {submittingAction === 'OUT' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" /> Checking Out...
                      </>
                    ) : (
                      <>
                        <LogOut className="w-4 h-4" /> Check Out (OUT)
                      </>
                    )}
                  </button>
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
