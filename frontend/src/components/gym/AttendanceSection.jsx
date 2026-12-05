import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  QrCode,
  Download,
  Copy,
  CheckCircle2,
  RefreshCw,
  Clock,
  Calendar,
  Camera,
  UserCheck,
  Search,
  Smartphone,
  ShieldAlert,
  AlertTriangle,
  Flame,
  MessageCircle,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  BarChart3,
  Trash2,
  LogIn,
  LogOut,
  X
} from 'lucide-react';
import MemberAvatar from '../common/MemberAvatar';
import MonthlyResetBanner from '../common/MonthlyResetBanner';
import { getCalendarMonthWindow } from '../../utils/billingCycle';
import { buildAbsentFollowUpUrl } from '../../utils/whatsapp';
import {
  apiGetGymAttendance,
  apiRegenerateAttendanceQr,
  downloadMonthlyAttendancePdf
} from '../../services/api';

function getTodayDateKey() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function getCurrentIstTimeInput() {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(new Date());
}

function isLogCheckedOut(log) {
  return Boolean(log?.isCheckedOut || log?.checkedOutAt || log?.checkOutTimeLabel);
}

function playAttendanceChime(kind = 'GRANTED') {
  if (typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const tones =
      kind === 'DENIED'
        ? [
            { freq: 240, start: 0, dur: 0.16, type: 'sawtooth' },
            { freq: 180, start: 0.17, dur: 0.22, type: 'sawtooth' }
          ]
        : kind === 'WARN'
        ? [
            { freq: 587.33, start: 0, dur: 0.11, type: 'triangle' },
            { freq: 493.88, start: 0.13, dur: 0.18, type: 'triangle' }
          ]
        : [
            { freq: 587.33, start: 0, dur: 0.11, type: 'sine' },
            { freq: 880, start: 0.12, dur: 0.2, type: 'sine' }
          ];

    tones.forEach(({ freq, start, dur, type }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.001, now + start);
      gain.gain.exponentialRampToValueAtTime(0.18, now + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    });
    setTimeout(() => ctx.close().catch(() => {}), 700);
  } catch {
    // Audio playback may be blocked until first user gesture
  }
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function downloadAttendancePosterPng({ gymName, qrDataUrl }) {
  if (!qrDataUrl) return;
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 1180;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#060b0e';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  drawRoundedRect(ctx, 44, 44, 812, 1092, 40);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#1e293b';
  ctx.stroke();

  drawRoundedRect(ctx, 44, 44, 812, 16, 8);
  ctx.fillStyle = '#10b981';
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(String(gymName || 'GYMCENTRIC').toUpperCase(), 450, 145);

  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 24px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('MOBILE QR ATTENDANCE CHECK-IN', 450, 195);

  drawRoundedRect(ctx, 175, 250, 550, 550, 32);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  const qrImg = await new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = qrDataUrl;
  });
  ctx.drawImage(qrImg, 210, 285, 480, 480);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 28px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('How to Mark Your Attendance:', 450, 875);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 23px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('1. Open your phone Camera or QR Scanner', 450, 930);
  ctx.fillText('2. Scan this QR code & open the link', 450, 972);
  ctx.fillText('3. Enter Roll No. or Mobile — time saves automatically!', 450, 1014);

  ctx.fillStyle = '#475569';
  ctx.font = '600 18px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('Powered by GymCentric PRO+ Attendance', 450, 1095);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${String(gymName || 'gym').replace(/\s+/g, '-').toLowerCase()}-attendance-qr.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function AttendanceSection({
  gymProfile,
  members = [],
  setMembers,
  dbConnected = false,
  onOpenDeskScanner,
  onRequestAttendanceMark,
  onRemoveAttendance,
  onCheckOutAttendance,
  onSelectMember,
  onRenewMember,
  lastDeskScan,
  clearedMemberSignal,
  removedAttendanceSignal,
  updatedAttendanceSignal,
  showToast,
  onCountChange,
  onTodayAttendanceSync
}) {
  const todayDateKey = getTodayDateKey();
  const [selectedDate, setSelectedDate] = useState(getTodayDateKey);
  const [checkOutModal, setCheckOutModal] = useState(null); // { entry, memberObj }
  const [checkOutTimeInput, setCheckOutTimeInput] = useState(getCurrentIstTimeInput);
  const [checkOutError, setCheckOutError] = useState('');
  const [isSavingCheckOut, setIsSavingCheckOut] = useState(false);
  const [viewMode, setViewMode] = useState('logs'); // 'logs' | 'ingym' | 'out' | 'monthly' | 'absent'
  const [kioskFeedFilter, setKioskFeedFilter] = useState('ALL'); // 'ALL' | 'IN_GYM' | 'OUT'
  const [shiftFilter, setShiftFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'GRANTED' | 'DENIED'
  const [searchText, setSearchText] = useState('');
  const [qrToken, setQrToken] = useState(() => gymProfile?.attendanceQrToken || '');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [confirmResetQr, setConfirmResetQr] = useState(false);
  const [logs, setLogs] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [manualRoll, setManualRoll] = useState('');
  const [manualTime, setManualTime] = useState(getCurrentIstTimeInput);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isDownloadingDailyPdf, setIsDownloadingDailyPdf] = useState(false);
  const [calendarMonthMeta, setCalendarMonthMeta] = useState(null);
  const [hourlyStats, setHourlyStats] = useState([]);
  const [peakHour, setPeakHour] = useState(null);
  const [isKioskOpen, setIsKioskOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [kioskClock, setKioskClock] = useState(() =>
    new Date().toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    })
  );
  const prevLatestLogIdRef = useRef('');
  const [loadError, setLoadError] = useState('');

  const calendarMonthInfo = useMemo(() => {
    const localWindow = getCalendarMonthWindow();
    return {
      ...localWindow,
      ...(calendarMonthMeta || {})
    };
  }, [calendarMonthMeta]);

  useEffect(() => {
    if (gymProfile?.attendanceQrToken) {
      setQrToken(gymProfile.attendanceQrToken);
    }
    setConfirmResetQr(false);
  }, [gymProfile?.id, gymProfile?.attendanceQrToken]);

  const attendanceUrl = useMemo(() => {
    if (!gymProfile?.id || !qrToken || typeof window === 'undefined') return '';
    return `${window.location.origin}/attendance?gym=${encodeURIComponent(gymProfile.id)}&token=${encodeURIComponent(qrToken)}`;
  }, [gymProfile?.id, qrToken]);

  const fetchAttendanceData = useCallback(
    async ({ silent = false } = {}) => {
      if (!dbConnected || !gymProfile?.id) return;
      if (!silent) setIsLoading(true);
      try {
        const res = await apiGetGymAttendance(gymProfile.id, selectedDate);
        if (res.attendanceQrToken) setQrToken(res.attendanceQrToken);
        if (res.calendarMonth) setCalendarMonthMeta(res.calendarMonth);
        if (Array.isArray(res.hourlyStats)) setHourlyStats(res.hourlyStats);
        if (res.peakHour !== undefined) setPeakHour(res.peakHour || null);
        const list = Array.isArray(res.logs) ? res.logs : [];
        if (
          silent &&
          isKioskOpen &&
          soundEnabled &&
          list.length > 0 &&
          prevLatestLogIdRef.current &&
          list[0].id !== prevLatestLogIdRef.current
        ) {
          const newest = list[0];
          playAttendanceChime(
            newest.status === 'DENIED' ? 'DENIED' : newest.shiftMismatch ? 'WARN' : 'GRANTED'
          );
        }
        if (list.length > 0) {
          prevLatestLogIdRef.current = list[0].id;
        }
        setLogs(list);
        const grantedList = list.filter((l) => l.status === 'GRANTED');
        if (typeof res.todayGrantedCount === 'number') {
          onCountChange?.(res.todayGrantedCount);
        } else if (selectedDate === getTodayDateKey()) {
          onCountChange?.(grantedList.length);
        }
        if (selectedDate === getTodayDateKey()) {
          onTodayAttendanceSync?.(grantedList);
        }
        setLoadError('');
      } catch (err) {
        if (!silent) setLoadError(err?.message || 'Failed to load attendance data.');
      } finally {
        if (!silent) setIsLoading(false);
      }
    },
    [dbConnected, gymProfile?.id, selectedDate, isKioskOpen, soundEnabled, onCountChange, onTodayAttendanceSync]
  );

  useEffect(() => {
    fetchAttendanceData();
  }, [fetchAttendanceData]);

  // Auto-refresh every 5s in Reception Desk Kiosk Mode, 15s otherwise
  useEffect(() => {
    if (!dbConnected || !gymProfile?.id) return undefined;
    const timer = setInterval(
      () => {
        fetchAttendanceData({ silent: true });
      },
      isKioskOpen ? 5000 : 15000
    );
    return () => clearInterval(timer);
  }, [dbConnected, gymProfile?.id, isKioskOpen, fetchAttendanceData]);

  useEffect(() => {
    if (!isKioskOpen) return undefined;
    const clockTimer = setInterval(() => {
      setKioskClock(
        new Date().toLocaleTimeString('en-IN', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true
        })
      );
    }, 1000);
    return () => clearInterval(clockTimer);
  }, [isKioskOpen]);

  // Merge desk scan updates immediately into the visible list
  useEffect(() => {
    if (!lastDeskScan?.attendanceRecord) return;
    const rec = lastDeskScan.attendanceRecord;
    if (soundEnabled && !lastDeskScan.alreadyMarked) {
      playAttendanceChime(
        rec.status === 'DENIED' ? 'DENIED' : rec.shiftMismatch ? 'WARN' : 'GRANTED'
      );
    }
    if (selectedDate !== 'ALL' && rec.dateKey !== selectedDate) return;
    prevLatestLogIdRef.current = rec.id;
    setLogs((prev) => {
      const mId = String(rec.memberId || '');
      const cleaned = prev.filter((item) => {
        if (item.id === rec.id) return false;
        // One status per day: if GRANTED arrives, clear same-day DENIED; if DENIED arrives, replace older DENIED
        if (String(item.memberId || '') === mId && item.dateKey === rec.dateKey && item.status === 'DENIED') {
          return false;
        }
        return true;
      });
      return [rec, ...cleaned];
    });
  }, [lastDeskScan, selectedDate, soundEnabled]);

  // Clear old attendance logs immediately when a member renews or buys a new plan
  useEffect(() => {
    if (!clearedMemberSignal?.memberId) return;
    const clearedId = String(clearedMemberSignal.memberId);
    const todayKey = getTodayDateKey();
    setLogs((prev) => {
      const next = prev.filter((item) => String(item.memberId) !== clearedId);
      onCountChange?.(next.filter((l) => l.status === 'GRANTED' && l.dateKey === todayKey).length);
      return next;
    });
  }, [clearedMemberSignal, onCountChange]);

  // Remove mistakenly marked log immediately once WhatsApp cancellation confirmation finishes
  useEffect(() => {
    if (!removedAttendanceSignal?.id) return;
    setLogs((prev) => prev.filter((item) => item.id !== removedAttendanceSignal.id));
    if (Array.isArray(removedAttendanceSignal.hourlyStats)) {
      setHourlyStats(removedAttendanceSignal.hourlyStats);
    }
    if (removedAttendanceSignal.peakHour !== undefined) {
      setPeakHour(removedAttendanceSignal.peakHour || null);
    }
  }, [removedAttendanceSignal]);

  // Update log row live when owner saves a manual check-out
  useEffect(() => {
    const rec = updatedAttendanceSignal?.record;
    if (!rec?.id) return;
    setLogs((prev) => prev.map((item) => (item.id === rec.id ? { ...item, ...rec } : item)));
  }, [updatedAttendanceSignal]);

  const openManualCheckOutModal = (entry, memberObj = null) => {
    if (!entry?.id || !onCheckOutAttendance) return;
    setCheckOutModal({ entry, memberObj });
    setCheckOutTimeInput(getCurrentIstTimeInput());
    setCheckOutError('');
  };

  const handleConfirmManualCheckOut = async (e) => {
    e.preventDefault();
    if (!checkOutModal?.entry || !onCheckOutAttendance) return;
    setCheckOutError('');
    setIsSavingCheckOut(true);
    try {
      await onCheckOutAttendance(checkOutModal.entry, checkOutModal.memberObj, checkOutTimeInput);
      setCheckOutModal(null);
    } catch (err) {
      setCheckOutError(err?.message || 'Failed to save manual check-out.');
    } finally {
      setIsSavingCheckOut(false);
    }
  };

  useEffect(() => {
    let active = true;
    if (!attendanceUrl) {
      setQrDataUrl('');
      return undefined;
    }
    QRCode.toDataURL(attendanceUrl, {
      width: 360,
      margin: 1,
      color: { dark: '#020617', light: '#ffffff' }
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [attendanceUrl]);

  const handleCopyLink = async () => {
    if (!attendanceUrl) return;
    try {
      await navigator.clipboard.writeText(attendanceUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
      showToast?.('Mobile check-in link copied.');
    } catch {
      showToast?.('Could not copy link automatically.');
    }
  };

  const handleRegenerateQr = async () => {
    if (!dbConnected || !gymProfile?.id) return;
    if (!confirmResetQr) {
      setConfirmResetQr(true);
      setTimeout(() => setConfirmResetQr(false), 6000);
      return;
    }
    setConfirmResetQr(false);
    setIsRegenerating(true);
    try {
      const res = await apiRegenerateAttendanceQr(gymProfile.id);
      if (res.attendanceQrToken) {
        setQrToken(res.attendanceQrToken);
      }
      showToast?.('New Entrance QR generated. Replace your printed wall poster with this new QR.');
    } catch (err) {
      showToast?.(err?.message || 'Failed to regenerate QR.');
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleManualMark = (e) => {
    e.preventDefault();
    const cleaned = manualRoll.trim().replace(/^#/, '');
    if (!cleaned) return;
    const matched = members.find(
      (m) => String(m.rollNo || '').trim().toLowerCase() === cleaned.toLowerCase()
    );
    if (!matched) {
      showToast?.(`No member found for Roll No. #${cleaned}`);
      return;
    }
    if (onRequestAttendanceMark) {
      onRequestAttendanceMark(matched, {
        source: 'MANUAL',
        customTime: manualTime,
        onSuccess: () => setManualRoll('')
      });
    }
  };

  const handleQuickMarkAbsentMember = (member) => {
    if (!member?.id) return;
    if (onRequestAttendanceMark) {
      onRequestAttendanceMark(member, {
        source: 'MANUAL',
        customTime: manualTime
      });
    }
  };

  const triggerAttendancePdfDownload = async (dateKey = '') => {
    if (!dbConnected || !gymProfile?.id) {
      showToast?.('Connect to backend database to export Attendance PDF.');
      return;
    }
    const isDaily = Boolean(dateKey);
    if (isDaily) setIsDownloadingDailyPdf(true);
    else setIsDownloadingPdf(true);

    try {
      const { blobUrl, fileName } = await downloadMonthlyAttendancePdf(gymProfile.id, dateKey);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
      showToast?.(
        isDaily
          ? `Attendance PDF for ${dateKey} downloaded.`
          : `${calendarMonthInfo.monthLabel} Attendance PDF downloaded for offline records.`
      );
    } catch (err) {
      showToast?.(err?.message || 'Failed to download attendance PDF.');
    } finally {
      if (isDaily) setIsDownloadingDailyPdf(false);
      else setIsDownloadingPdf(false);
    }
  };

  const handleDownloadMonthlyPdf = () => triggerAttendancePdfDownload('');
  const handleDownloadDailyPdf = () =>
    triggerAttendancePdfDownload(
      selectedDate && selectedDate !== 'ALL' ? selectedDate : getTodayDateKey()
    );

  const matchesSearchAndShift = useCallback(
    (item, nameField = 'memberName') => {
      const q = searchText.trim().toLowerCase();
      const matchesShift = shiftFilter === 'ALL' || item.shift === shiftFilter;
      const matchesQuery =
        !q ||
        String(item[nameField] || '').toLowerCase().includes(q) ||
        String(item.rollNo || '').toLowerCase().includes(q);
      return matchesShift && matchesQuery;
    },
    [shiftFilter, searchText]
  );

  const filteredLogs = useMemo(
    () =>
      logs.filter((log) => {
        const matchesStatus = statusFilter === 'ALL' || log.status === statusFilter;
        return matchesStatus && matchesSearchAndShift(log, 'memberName');
      }),
    [logs, statusFilter, matchesSearchAndShift]
  );

  const filteredInGymLogs = useMemo(
    () =>
      logs.filter(
        (log) =>
          log.status === 'GRANTED' &&
          !isLogCheckedOut(log) &&
          log.dateKey === todayDateKey &&
          matchesSearchAndShift(log, 'memberName')
      ),
    [logs, todayDateKey, matchesSearchAndShift]
  );

  const filteredOutLogs = useMemo(
    () =>
      logs.filter(
        (log) =>
          log.status === 'GRANTED' &&
          isLogCheckedOut(log) &&
          matchesSearchAndShift(log, 'memberName')
      ),
    [logs, matchesSearchAndShift]
  );

  const displayedLogs =
    viewMode === 'ingym'
      ? filteredInGymLogs
      : viewMode === 'out'
      ? filteredOutLogs
      : filteredLogs;

  const filteredMonthlyMembers = useMemo(
    () => members.filter((m) => matchesSearchAndShift(m, 'name')),
    [members, matchesSearchAndShift]
  );

  const activeNotMarkedMembers = useMemo(() => {
    return members
      .filter((m) => {
        const isActive = m.status === 'ACTIVE' && Number(m.daysLeft ?? 0) > 0;
        if (!isActive || m.todayCheckedIn) return false;
        return matchesSearchAndShift(m, 'name');
      })
      .sort(
        (a, b) =>
          (b.daysSinceLastAttendance ?? b.attendanceSummary?.daysSinceLastAttendance ?? 0) -
          (a.daysSinceLastAttendance ?? a.attendanceSummary?.daysSinceLastAttendance ?? 0)
      );
  }, [members, matchesSearchAndShift]);

  const maxHourlyCount = useMemo(
    () => Math.max(1, ...(hourlyStats || []).map((s) => Number(s.count) || 0)),
    [hourlyStats]
  );

  const totalNotMarkedActiveCount = useMemo(
    () => members.filter((m) => m.status === 'ACTIVE' && Number(m.daysLeft ?? 0) > 0 && !m.todayCheckedIn).length,
    [members]
  );

  const grantedCount = useMemo(() => logs.filter((l) => l.status === 'GRANTED').length, [logs]);
  const inGymTodayCount = useMemo(() => {
    if (selectedDate === todayDateKey || selectedDate === 'ALL') {
      return logs.filter(
        (l) => l.status === 'GRANTED' && !isLogCheckedOut(l) && l.dateKey === todayDateKey
      ).length;
    }
    return members.filter((m) => m.todayCheckedIn && !m.todayCheckOutTime).length;
  }, [logs, members, selectedDate, todayDateKey]);
  const checkedOutCount = useMemo(
    () => logs.filter((l) => l.status === 'GRANTED' && isLogCheckedOut(l)).length,
    [logs]
  );
  const kioskInGymCount = useMemo(
    () => logs.filter((l) => l.status === 'GRANTED' && !isLogCheckedOut(l)).length,
    [logs]
  );
  const kioskFilteredLogs = useMemo(() => {
    if (kioskFeedFilter === 'IN_GYM') {
      return logs.filter((l) => l.status === 'GRANTED' && !isLogCheckedOut(l));
    }
    if (kioskFeedFilter === 'OUT') {
      return logs.filter((l) => l.status === 'GRANTED' && isLogCheckedOut(l));
    }
    return logs;
  }, [logs, kioskFeedFilter]);
  const deniedCount = useMemo(() => logs.filter((l) => l.status === 'DENIED').length, [logs]);
  const morningCount = useMemo(
    () => logs.filter((l) => l.status === 'GRANTED' && l.shift === 'MORNING').length,
    [logs]
  );
  const eveningCount = useMemo(
    () => logs.filter((l) => l.status === 'GRANTED' && l.shift === 'EVENING').length,
    [logs]
  );

  const findMemberObj = (log) =>
    members.find((m) => m.id === log.memberId || m.rollNo === log.rollNo) || {
      id: log.memberId,
      name: log.memberName,
      rollNo: log.rollNo,
      phone: log.phone,
      shift: log.shift,
      planName: log.planName
    };

  return (
    <div className="space-y-5">
      {/* Top Row: Owner's Printable Mobile QR Card + Desk Tools */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <div className="lg:col-span-7 glass-card rounded-2xl p-4 sm:p-6 flex flex-col sm:flex-row items-center gap-5 sm:gap-6">
          <div className="bg-white p-3 rounded-2xl shadow-lg flex-shrink-0">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt="Gym Attendance QR Code" className="w-36 h-36 sm:w-40 sm:h-40" />
            ) : (
              <div className="w-36 h-36 sm:w-40 sm:h-40 flex items-center justify-center text-xs text-slate-500 text-center px-2">
                {dbConnected ? 'Generating QR...' : 'Connect backend for live QR'}
              </div>
            )}
          </div>

          <div className="flex-1 space-y-3 text-center sm:text-left">
            <div>
              <p className="text-[10px] font-bold tracking-[0.18em] uppercase text-emerald-400 flex items-center justify-center sm:justify-start gap-1.5">
                <Smartphone className="w-3.5 h-3.5" /> PRO+ Mobile Camera QR Attendance
              </p>
              <h3 className="text-lg font-extrabold text-white mt-0.5">
                {gymProfile?.gymName} Check-In QR
              </h3>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Print and stick this QR code <strong className="text-white">once</strong> at your gym entrance. It stays{' '}
                <strong className="text-emerald-300">permanent every day &amp; every month</strong> until you manually reset it — members scan with their phone camera and check-in time saves automatically.
              </p>
            </div>

            <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
              <button
                type="button"
                disabled={!qrDataUrl}
                onClick={() => downloadAttendancePosterPng({ gymName: gymProfile?.gymName, qrDataUrl })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-[#060b0e] font-extrabold rounded-xl text-xs transition-colors"
              >
                <Download className="w-3.5 h-3.5" /> Download Poster
              </button>

              <button
                type="button"
                disabled={!attendanceUrl}
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#060b0e] hover:bg-slate-900 border border-slate-800 text-cyan-300 font-bold rounded-xl text-xs transition-colors"
              >
                {copiedLink ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedLink ? 'Copied' : 'Copy Link'}
              </button>

              <button
                type="button"
                disabled={!dbConnected || isRegenerating}
                onClick={handleRegenerateQr}
                className={`inline-flex items-center gap-1.5 px-3 py-2 border font-semibold rounded-xl text-xs transition-colors ${
                  confirmResetQr
                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-200 hover:bg-rose-500/30 font-extrabold'
                    : 'bg-[#060b0e] hover:bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
                }`}
                title="Only use if you want to deactivate your existing printed wall QR and generate a new one"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRegenerating ? 'animate-spin' : ''}`} />
                {confirmResetQr ? 'Confirm Reset Wall QR?' : 'Reset QR'}
              </button>
              {confirmResetQr && (
                <button
                  type="button"
                  onClick={() => setConfirmResetQr(false)}
                  className="px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-400 hover:text-white text-xs font-semibold"
                >
                  Cancel
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setSelectedDate(getTodayDateKey());
                  setIsKioskOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 font-bold rounded-xl text-xs transition-colors"
                title="Launch full-screen reception desk kiosk with audio chime"
              >
                <Maximize2 className="w-3.5 h-3.5" /> Kiosk Mode
              </button>

              <button
                type="button"
                onClick={() => setSoundEnabled((prev) => !prev)}
                className={`p-2 rounded-xl border text-xs transition-colors ${
                  soundEnabled
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-[#060b0e] border-slate-800 text-slate-500'
                }`}
                title={soundEnabled ? 'Check-in Audio Chime On' : 'Check-in Audio Chime Muted'}
              >
                {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>

        {/* Right: Quick Desk Check-In + Summary */}
        <div className="lg:col-span-5 glass-card rounded-2xl p-4 sm:p-6 flex flex-col justify-between gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-center">
            <button
              type="button"
              onClick={() => {
                setViewMode('logs');
                setStatusFilter('ALL');
              }}
              className={`p-2.5 rounded-xl bg-[#060b0e] border transition-colors ${
                viewMode === 'logs' && statusFilter !== 'DENIED'
                  ? 'border-emerald-500/45'
                  : 'border-slate-800 hover:border-emerald-500/35'
              }`}
              title="View all attendance logs"
            >
              <p className="text-[10px] font-bold text-slate-400 uppercase">Present</p>
              <p className="text-lg font-black text-emerald-400 mt-0.5">{grantedCount}</p>
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedDate(getTodayDateKey());
                setViewMode('ingym');
              }}
              className={`p-2.5 rounded-xl bg-[#060b0e] border transition-colors ${
                viewMode === 'ingym'
                  ? 'border-emerald-400/60 bg-emerald-500/10'
                  : 'border-slate-800 hover:border-emerald-500/40'
              }`}
              title="View members currently inside the gym right now"
            >
              <p className="text-[10px] font-bold text-emerald-300 uppercase flex items-center justify-center gap-1">
                <LogIn className="w-3 h-3" /> In Gym
              </p>
              <p className="text-lg font-black text-emerald-300 mt-0.5">{inGymTodayCount}</p>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('out')}
              className={`p-2.5 rounded-xl bg-[#060b0e] border transition-colors ${
                viewMode === 'out'
                  ? 'border-cyan-400/60 bg-cyan-500/10'
                  : 'border-slate-800 hover:border-cyan-500/40'
              }`}
              title="View members who have already checked out"
            >
              <p className="text-[10px] font-bold text-cyan-300 uppercase flex items-center justify-center gap-1">
                <LogOut className="w-3 h-3" /> Out
              </p>
              <p className="text-lg font-black text-cyan-300 mt-0.5">{checkedOutCount}</p>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('absent')}
              className={`p-2.5 rounded-xl bg-[#060b0e] border transition-colors ${
                viewMode === 'absent'
                  ? 'border-amber-400/60 bg-amber-500/10'
                  : 'border-slate-800 hover:border-amber-500/40'
              }`}
              title="View active members not marked today"
            >
              <p className="text-[10px] font-bold text-slate-400 uppercase">Not Marked</p>
              <p className="text-lg font-black text-amber-300 mt-0.5">{totalNotMarkedActiveCount}</p>
            </button>
            <div className="p-2.5 rounded-xl bg-[#060b0e] border border-slate-800">
              <p className="text-[10px] font-bold text-slate-400 uppercase">AM / PM</p>
              <p className="text-lg font-black text-cyan-300 mt-0.5">
                {morningCount} / {eveningCount}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setViewMode('logs');
                setStatusFilter('DENIED');
              }}
              className={`p-2.5 rounded-xl bg-[#060b0e] border transition-colors ${
                viewMode === 'logs' && statusFilter === 'DENIED'
                  ? 'border-rose-500/50 bg-rose-500/10'
                  : 'border-slate-800 hover:border-rose-500/40'
              }`}
              title="View denied access attempts"
            >
              <p className="text-[10px] font-bold text-slate-400 uppercase">Denied</p>
              <p className="text-lg font-black text-rose-400 mt-0.5">{deniedCount}</p>
            </button>
          </div>

          <form onSubmit={handleManualMark} className="space-y-2">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Quick Desk Check-In (Roll No. + Choose Time)
            </label>
            <div className="flex flex-wrap sm:flex-nowrap gap-2">
              <input
                type="text"
                placeholder="Roll No. (e.g. 101)"
                value={manualRoll}
                onChange={(e) => setManualRoll(e.target.value)}
                className="flex-1 min-w-[110px] bg-[#060b0e] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
              <input
                type="time"
                value={manualTime}
                onChange={(e) => setManualTime(e.target.value)}
                className="bg-[#060b0e] border border-slate-800 rounded-xl px-2.5 py-2 text-xs font-semibold text-emerald-300 focus:outline-none focus:border-emerald-500"
                title="Choose check-in time"
              />
              <button
                type="submit"
                className="px-3.5 py-2 bg-cyan-400 hover:bg-cyan-300 text-[#060b0e] font-extrabold rounded-xl text-xs inline-flex items-center gap-1.5"
              >
                <UserCheck className="w-3.5 h-3.5" /> Mark
              </button>
              <button
                type="button"
                onClick={onOpenDeskScanner}
                className="px-3 py-2 bg-[#060b0e] hover:bg-slate-900 border border-slate-800 text-slate-200 font-bold rounded-xl text-xs inline-flex items-center gap-1"
                title="Scan a member's pass with desk camera"
              >
                <Camera className="w-3.5 h-3.5 text-cyan-400" />
              </button>
            </div>
            <p className="text-[10px] text-slate-500">
              WhatsApp attendance confirmation opens before saving — cancelling does not mark attendance.
            </p>
          </form>
        </div>
      </div>

      {/* Latest Desk Scan Banner (if used) */}
      {lastDeskScan && (
        <div
          className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            lastDeskScan.access === 'GRANTED'
              ? 'bg-emerald-500/10 border-emerald-500/35'
              : 'bg-rose-500/10 border-rose-500/35'
          }`}
        >
          <div className="flex items-center gap-3">
            <MemberAvatar member={lastDeskScan.member} className="w-10 h-10 rounded-xl border border-slate-700" />
            <div className="text-xs">
              <p className="font-extrabold text-white">
                {lastDeskScan.access === 'GRANTED' ? 'Check-In Granted' : 'Access Denied'} — {lastDeskScan.member.name} (#
                {lastDeskScan.member.rollNo})
              </p>
              <p className="text-slate-300 text-[11px]">
                {lastDeskScan.member.shift} • {lastDeskScan.member.planName} •{' '}
                {lastDeskScan.member.daysLeft > 0 ? `${lastDeskScan.member.daysLeft}d left` : 'Expired'}
              </p>
              {lastDeskScan.attendanceRecord?.shiftMismatch && lastDeskScan.attendanceRecord?.shiftWarning && (
                <p className="text-[11px] text-amber-300 font-semibold mt-0.5 inline-flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 text-amber-400" />
                  {lastDeskScan.attendanceRecord.shiftWarning}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {lastDeskScan.access === 'DENIED' && (
              <button
                type="button"
                onClick={() => onRenewMember?.(lastDeskScan.member)}
                className="px-3 py-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[#060b0e] font-extrabold text-xs"
              >
                Renew Now
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectMember?.(lastDeskScan.member)}
              className="px-3 py-1.5 rounded-xl bg-[#060b0e] border border-slate-800 text-slate-200 font-semibold text-xs"
            >
              View Profile
            </button>
          </div>
        </div>
      )}

      {loadError && (
        <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 flex-shrink-0" />
            <span>{loadError}</span>
          </span>
          <button
            type="button"
            onClick={() => fetchAttendanceData()}
            className="px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-100 font-bold text-[11px] flex-shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Peak Hour Heatmap / Rush Chart (Monthly Calendar Distribution) */}
      {hourlyStats.length > 0 && (
        <div className="glass-card rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-cyan-500/15 text-cyan-300 flex items-center justify-center flex-shrink-0">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-extrabold text-white uppercase tracking-wider">
                  Peak Hour Rush Heatmap ({calendarMonthInfo.monthStartLabel} – {calendarMonthInfo.monthEndLabel})
                </h3>
                <p className="text-[11px] text-slate-400">
                  Hourly gym traffic density (5 AM – 10 PM IST) to help plan trainer &amp; equipment capacity.
                </p>
              </div>
            </div>
            {peakHour ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-extrabold self-start sm:self-center">
                Peak Rush: {peakHour.label} ({peakHour.count} {peakHour.count === 1 ? 'check-in' : 'check-ins'})
              </span>
            ) : (
              <span className="text-[11px] text-slate-500">No check-ins recorded this month yet</span>
            )}
          </div>

          <div className="grid grid-cols-6 sm:grid-cols-9 gap-1.5 items-end pt-1">
            {hourlyStats.map((slot) => {
              const ratio = slot.count > 0 ? slot.count / maxHourlyCount : 0;
              const isPeak = peakHour && peakHour.hour === slot.hour;
              const barColor =
                slot.count === 0
                  ? 'bg-slate-800/70'
                  : isPeak
                  ? 'bg-emerald-400 shadow-sm shadow-emerald-400/40'
                  : ratio >= 0.65
                  ? 'bg-cyan-400'
                  : ratio >= 0.35
                  ? 'bg-cyan-500/70'
                  : 'bg-emerald-500/50';
              const heightPx = slot.count === 0 ? 6 : Math.max(10, Math.round(ratio * 46));
              const shortHour = slot.hour < 12 ? `${slot.hour}a` : slot.hour === 12 ? '12p' : `${slot.hour - 12}p`;

              return (
                <div
                  key={slot.hour}
                  title={`${slot.label}: ${slot.count} check-ins (AM: ${slot.morningCount}, PM: ${slot.eveningCount})`}
                  className="flex flex-col items-center gap-1 p-1.5 rounded-lg bg-[#060b0e] border border-slate-800/80"
                >
                  <span className="text-[9px] font-bold text-slate-400">{slot.count}</span>
                  <div className="w-full h-12 flex items-end justify-center">
                    <div
                      className={`w-full rounded-t ${barColor} transition-all`}
                      style={{ height: `${heightPx}px` }}
                    />
                  </div>
                  <span className={`text-[9px] font-bold ${isPeak ? 'text-emerald-300' : 'text-slate-500'}`}>
                    {shortHour}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Pre-Month-End Reminder Banner to Save Attendance PDF Offline */}
      <MonthlyResetBanner
        variant="attendance"
        monthLabel={calendarMonthInfo.monthLabel}
        onDownloadPdf={handleDownloadMonthlyPdf}
        isDownloading={isDownloadingPdf}
      />

      {/* Saved Attendance Register Table */}
      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-800/80 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div>
              <p className="text-[10px] font-bold tracking-[0.18em] uppercase text-cyan-400">
                {viewMode === 'logs'
                  ? `Owner Month: ${calendarMonthInfo.monthStartLabel} – ${calendarMonthInfo.monthEndLabel}`
                  : viewMode === 'ingym'
                  ? `Live Floor Status • Today (${todayDateKey})`
                  : viewMode === 'out'
                  ? `Completed Sessions • ${
                      selectedDate === 'ALL'
                        ? `${calendarMonthInfo.monthStartLabel} – ${calendarMonthInfo.monthEndLabel}`
                        : selectedDate
                    }`
                  : viewMode === 'absent'
                  ? 'Active Members Pending Today'
                  : 'Member Plan-Cycle Attendance History'}
              </p>
              <h3 className="text-sm font-bold text-white mt-0.5">
                {viewMode === 'logs'
                  ? `Attendance Register (${filteredLogs.length})`
                  : viewMode === 'ingym'
                  ? `Currently In Gym (${filteredInGymLogs.length})`
                  : viewMode === 'out'
                  ? `Checked Out Members (${filteredOutLogs.length})`
                  : viewMode === 'absent'
                  ? `Not Marked Today (${activeNotMarkedMembers.length})`
                  : `Plan Attendance Summary (${filteredMonthlyMembers.length})`}
              </h3>
              <p className="text-[10px] text-slate-400 mt-0.5">
                {viewMode === 'logs'
                  ? `Calendar month resets on ${calendarMonthInfo.nextMonthStartLabel}. Download PDF for offline records (member plan cycles stay separate).`
                  : viewMode === 'ingym'
                  ? 'Members who checked in today and are still inside the gym. Tap Out when they leave.'
                  : viewMode === 'out'
                  ? 'Members who have already checked out with recorded exit time and workout duration.'
                  : viewMode === 'absent'
                  ? 'Active members who have not scanned QR or checked in today. Click Mark Present to record arrival.'
                  : 'Tracks each member based on their selected plan start & duration, unaffected by calendar month resets.'}
              </p>
            </div>

            <div className="flex items-center bg-[#060b0e] p-1 rounded-xl border border-slate-800 text-xs self-start flex-wrap gap-0.5">
              <button
                type="button"
                onClick={() => setViewMode('logs')}
                className={`px-3 py-1 rounded-lg font-bold text-[11px] transition-colors ${
                  viewMode === 'logs'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                Daily Log
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedDate(getTodayDateKey());
                  setViewMode('ingym');
                }}
                className={`px-3 py-1 rounded-lg font-bold text-[11px] transition-colors inline-flex items-center gap-1 ${
                  viewMode === 'ingym'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                <LogIn className="w-3 h-3" /> In Gym ({inGymTodayCount})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('out')}
                className={`px-3 py-1 rounded-lg font-bold text-[11px] transition-colors inline-flex items-center gap-1 ${
                  viewMode === 'out'
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                <LogOut className="w-3 h-3" /> Out ({checkedOutCount})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('absent')}
                className={`px-3 py-1 rounded-lg font-bold text-[11px] transition-colors ${
                  viewMode === 'absent'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                Not Marked ({totalNotMarkedActiveCount})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('monthly')}
                className={`px-3 py-1 rounded-lg font-bold text-[11px] transition-colors ${
                  viewMode === 'monthly'
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                Plan Summary
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative w-full sm:w-44">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search name or #roll"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                className="bg-[#060b0e] border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 w-full"
              />
            </div>

            {(viewMode === 'logs' || viewMode === 'out') && (
              <div className="flex items-center justify-between sm:justify-start gap-1.5 bg-[#060b0e] border border-slate-800 rounded-xl px-2.5 py-1 text-xs w-full sm:w-auto">
                <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                <input
                  type="date"
                  min={calendarMonthInfo.monthStartKey}
                  max={calendarMonthInfo.monthEndKey}
                  value={selectedDate === 'ALL' ? '' : selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value || getTodayDateKey())}
                  className="bg-transparent text-xs text-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setSelectedDate(selectedDate === 'ALL' ? getTodayDateKey() : 'ALL')}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                    selectedDate === 'ALL'
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {selectedDate === 'ALL' ? 'Full Month' : 'This Month'}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleDownloadDailyPdf}
              disabled={isDownloadingDailyPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 font-bold text-[11px] transition-colors disabled:opacity-60"
              title={`Download attendance PDF for ${selectedDate && selectedDate !== 'ALL' ? selectedDate : 'today'}`}
            >
              <Download className={`w-3.5 h-3.5 ${isDownloadingDailyPdf ? 'animate-bounce' : ''}`} />
              <span>
                {isDownloadingDailyPdf
                  ? 'PDF...'
                  : selectedDate && selectedDate !== 'ALL' && selectedDate !== getTodayDateKey()
                  ? 'Day PDF'
                  : 'Today PDF'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleDownloadMonthlyPdf}
              disabled={isDownloadingPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 font-bold text-[11px] transition-colors disabled:opacity-60"
              title={`Download ${calendarMonthInfo.monthLabel} Attendance History PDF`}
            >
              <Download className={`w-3.5 h-3.5 ${isDownloadingPdf ? 'animate-bounce' : ''}`} />
              <span>{isDownloadingPdf ? 'PDF...' : 'Month PDF'}</span>
            </button>

            <div className="flex items-center bg-[#060b0e] p-1 rounded-xl border border-slate-800 text-xs">
              {['ALL', 'MORNING', 'EVENING'].map((sh) => (
                <button
                  key={sh}
                  type="button"
                  onClick={() => setShiftFilter(sh)}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[10px] transition-colors ${
                    shiftFilter === sh
                      ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  {sh}
                </button>
              ))}
            </div>

            {viewMode === 'logs' && (
              <div className="flex items-center bg-[#060b0e] p-1 rounded-xl border border-slate-800 text-xs">
                {['ALL', 'GRANTED', 'DENIED'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2 py-1 rounded-lg font-bold text-[10px] transition-colors ${
                      statusFilter === st
                        ? st === 'DENIED'
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                          : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        : 'text-slate-400 hover:text-white border border-transparent'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => fetchAttendanceData()}
              disabled={isLoading}
              className="p-2 rounded-xl bg-[#060b0e] border border-slate-800 text-slate-300 hover:text-white"
              title="Refresh Attendance Log"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {viewMode === 'absent' ? (
          activeNotMarkedMembers.length === 0 ? (
            <div className="text-center py-12 px-4 text-xs text-emerald-400 font-semibold">
              All filtered active members have checked in today!
            </div>
          ) : (
            <>
              <div className="md:hidden divide-y divide-slate-800/70">
                {activeNotMarkedMembers.map((m) => {
                  const daysMissing = m.daysSinceLastAttendance ?? m.attendanceSummary?.daysSinceLastAttendance ?? 0;
                  const isSevenPlus = daysMissing >= 7;
                  const waCheckInUrl = buildAbsentFollowUpUrl(
                    m,
                    gymProfile?.gymName || 'GymCentric',
                    daysMissing
                  );
                  return (
                    <div
                      key={m.id}
                      onClick={() => onSelectMember?.(m)}
                      className="p-4 space-y-2.5 text-xs hover:bg-amber-500/[0.04] cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <MemberAvatar member={m} className="w-9 h-9 rounded-xl border border-slate-700 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="font-bold text-white flex items-center gap-1.5 flex-wrap">
                              <span className="truncate">{m.name}</span>
                              <span className="text-[10px] bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded">
                                #{m.rollNo}
                              </span>
                              {isSevenPlus && (
                                <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/35 text-rose-300 font-extrabold">
                                  <AlertTriangle className="w-2.5 h-2.5" /> {daysMissing}d Absent
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-slate-500">{m.phone} • {m.shift}</p>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between flex-wrap gap-2 text-[11px] text-slate-400 bg-[#060b0e] p-2.5 rounded-xl border border-slate-800/80">
                        <span>{m.planName} ({m.daysLeft}d left)</span>
                        <span>Last: {m.attendanceSummary?.lastCheckInDate || m.lastInteractionDate || '--'}</span>
                      </div>
                      <div className="flex items-center gap-2 pt-0.5" onClick={(e) => e.stopPropagation()}>
                        {isSevenPlus && waCheckInUrl && (
                          <a
                            href={waCheckInUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 font-bold text-[11px]"
                          >
                            <MessageCircle className="w-3.5 h-3.5" /> Check-In
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleQuickMarkAbsentMember(m)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#060b0e] font-extrabold text-[11px]"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          Mark Present
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                <thead className="bg-[#060b0e]/70 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800/80">
                  <tr>
                    <th className="py-3 px-6">Member</th>
                    <th className="py-3 px-6">Shift</th>
                    <th className="py-3 px-6">Plan &amp; Validity</th>
                    <th className="py-3 px-6">Last Check-In</th>
                    <th className="py-3 px-6 text-right">Quick Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {activeNotMarkedMembers.map((m) => {
                    const daysMissing = m.daysSinceLastAttendance ?? m.attendanceSummary?.daysSinceLastAttendance ?? 0;
                    const isSevenPlus = daysMissing >= 7;
                    const waCheckInUrl = buildAbsentFollowUpUrl(
                      m,
                      gymProfile?.gymName || 'GymCentric',
                      daysMissing
                    );
                    return (
                      <tr
                        key={m.id}
                        onClick={() => onSelectMember?.(m)}
                        className="hover:bg-amber-500/[0.04] transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-6">
                          <div className="flex items-center gap-3">
                            <MemberAvatar member={m} className="w-9 h-9 rounded-xl border border-slate-700" />
                            <div>
                              <p className="font-bold text-white flex items-center gap-1.5 flex-wrap">
                                <span>{m.name}</span>
                                <span className="text-[10px] bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded">
                                  #{m.rollNo}
                                </span>
                                {isSevenPlus && (
                                  <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/35 text-rose-300 font-extrabold">
                                    <AlertTriangle className="w-2.5 h-2.5" /> {daysMissing}d Absent
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-slate-500">{m.phone}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-6">
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 bg-[#060b0e] px-2.5 py-1 rounded-lg border border-slate-800">
                            <Clock className="w-3 h-3 text-cyan-400" />
                            {m.shift}
                          </span>
                        </td>
                        <td className="py-3.5 px-6">
                          <p className="font-semibold text-white">{m.planName}</p>
                          <p className="text-[10px] text-slate-400">{m.daysLeft}d left • Valid until {m.expiryDate}</p>
                        </td>
                        <td className="py-3.5 px-6 text-slate-400">
                          <p className="font-semibold text-slate-300">
                            {m.attendanceSummary?.lastCheckInDate || m.lastInteractionDate || m.admittedDate || '--'}
                          </p>
                          {m.attendanceSummary && (
                            <p className={`text-[10px] ${isSevenPlus ? 'text-rose-300 font-bold' : 'text-cyan-300'}`}>
                              {m.attendanceSummary.daysAttendedInMonth}/{m.attendanceSummary.cycleDays}d this month
                              {daysMissing > 0 ? ` • ${daysMissing}d gap` : ''}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-6 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1.5">
                            {isSevenPlus && waCheckInUrl && (
                              <a
                                href={waCheckInUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-200 font-bold text-[11px]"
                                title={`Send friendly WhatsApp check-in (${daysMissing} days missing)`}
                              >
                                <MessageCircle className="w-3.5 h-3.5" /> Check-In
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => handleQuickMarkAbsentMember(m)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#060b0e] font-extrabold text-[11px]"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              Mark Present
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </>
          )
        ) : viewMode === 'monthly' ? (
          filteredMonthlyMembers.length === 0 ? (
            <div className="text-center py-12 px-4 text-xs text-slate-500">
              No members match this filter.
            </div>
          ) : (
            <>
              <div className="md:hidden divide-y divide-slate-800/70">
                {filteredMonthlyMembers.map((m) => {
                  const summary = m.attendanceSummary;
                  const daysCame = summary?.daysAttendedInMonth || 0;
                  const cycleDays = summary?.cycleDays || 30;
                  const pct = Math.min(100, Math.round((daysCame / Math.max(1, cycleDays)) * 100));
                  return (
                    <div
                      key={m.id}
                      onClick={() => onSelectMember?.(m)}
                      className="p-4 space-y-2.5 text-xs hover:bg-cyan-500/[0.04] cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <MemberAvatar member={m} className="w-9 h-9 rounded-xl border border-slate-700 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="font-bold text-white flex items-center gap-1.5 flex-wrap">
                              <span className="truncate">{m.name}</span>
                              <span className="text-[10px] bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded">
                                #{m.rollNo}
                              </span>
                            </p>
                            <p className="text-[11px] text-slate-400 mt-0.5">{m.planName} • {m.shift}</p>
                          </div>
                        </div>
                        {m.todayCheckedIn ? (
                          m.todayCheckOutTime ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-300 flex-shrink-0">
                              Out {m.todayCheckOutTime}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 flex-shrink-0">
                              In {m.todayCheckInTime}
                            </span>
                          )
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-400 flex-shrink-0">
                            Not Marked
                          </span>
                        )}
                      </div>

                      {summary && (
                        <div className="p-2.5 rounded-xl bg-[#060b0e] border border-slate-800/80 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-extrabold text-emerald-300">
                            <span>{daysCame} / {cycleDays} Days ({pct}%)</span>
                            <span className="text-[10px] text-cyan-300 font-semibold">
                              {summary.cycleStartDate} → {summary.cycleEndDate}
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div className="h-full bg-emerald-400 rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                <thead className="bg-[#060b0e]/70 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800/80">
                  <tr>
                    <th className="py-3 px-6">Member</th>
                    <th className="py-3 px-6">Plan &amp; Admitted On</th>
                    <th className="py-3 px-6">Plan Month Cycle (30d)</th>
                    <th className="py-3 px-6">Days Attended</th>
                    <th className="py-3 px-6 text-right">Today</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredMonthlyMembers.map((m) => {
                    const summary = m.attendanceSummary;
                    const daysCame = summary?.daysAttendedInMonth || 0;
                    const cycleDays = summary?.cycleDays || 30;
                    const pct = Math.min(100, Math.round((daysCame / Math.max(1, cycleDays)) * 100));
                    return (
                      <tr
                        key={m.id}
                        onClick={() => onSelectMember?.(m)}
                        className="hover:bg-cyan-500/[0.04] transition-colors cursor-pointer"
                        title="Click to see full day-by-day 1-month attendance history"
                      >
                        <td className="py-3.5 px-6">
                          <div className="flex items-center gap-3">
                            <MemberAvatar member={m} className="w-9 h-9 rounded-xl border border-slate-700" />
                            <div>
                              <p className="font-bold text-white flex items-center gap-1.5 flex-wrap">
                                <span>{m.name}</span>
                                <span className="text-[10px] bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded">
                                  #{m.rollNo}
                                </span>
                                {(summary?.currentStreak || 0) >= 2 && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 font-bold">
                                    <Flame className="w-2.5 h-2.5" /> {summary.currentStreak}d
                                  </span>
                                )}
                                {m.status === 'ACTIVE' && Number(m.daysLeft ?? 0) > 0 && (summary?.daysSinceLastAttendance ?? 0) >= 7 && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold">
                                    {summary.daysSinceLastAttendance}d gap
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-slate-500">{m.shift}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-6">
                          <p className="font-semibold text-white">{m.planName}</p>
                          <p className="text-[10px] text-slate-400">Admitted: {m.admittedDate}</p>
                        </td>
                        <td className="py-3.5 px-6">
                          {summary ? (
                            <div className="space-y-1">
                              <p className="font-semibold text-cyan-300">
                                {summary.cycleStartDate} → {summary.cycleEndDate}
                              </p>
                              <p className="text-[10px] text-slate-500">
                                {summary.totalPlanMonths > 1
                                  ? `Month ${summary.currentMonthIndex} of ${summary.totalPlanMonths} (${summary.cycleDays}d)`
                                  : `${summary.cycleDays}-day plan cycle`}
                              </p>
                              {Array.isArray(summary.months) && summary.months.length > 1 && (
                                <div className="flex items-center gap-1 flex-wrap pt-0.5">
                                  {summary.months.map((mo) => (
                                    <span
                                      key={mo.monthIndex}
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                        mo.status === 'CURRENT'
                                          ? 'bg-emerald-500/20 text-emerald-300'
                                          : mo.status === 'COMPLETED'
                                          ? 'bg-cyan-500/15 text-cyan-300'
                                          : 'bg-slate-800 text-slate-500'
                                      }`}
                                    >
                                      M{mo.monthIndex}: {mo.status === 'UPCOMING' ? 'Soon' : `${mo.daysCame}/${mo.daysInMonth}d`}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-500">-</span>
                          )}
                        </td>
                        <td className="py-3.5 px-6 min-w-[160px]">
                          <div className="flex items-center justify-between text-[11px] font-extrabold text-emerald-300 mb-1">
                            <span>
                              {daysCame} / {cycleDays} Days
                            </span>
                            <span className="text-[10px] text-slate-400">{pct}%</span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-emerald-400 rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          {m.todayCheckedIn ? (
                            m.todayCheckOutTime ? (
                              <span
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-300"
                                title={m.todayDurationLabel ? `Workout duration: ${m.todayDurationLabel}` : undefined}
                              >
                                In {m.todayCheckInTime} → Out {m.todayCheckOutTime}
                              </span>
                            ) : (
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300">
                                  In Gym • {m.todayCheckInTime}
                                </span>
                                {m.todayAttendance?.[0]?.id && onCheckOutAttendance && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openManualCheckOutModal(m.todayAttendance[0], m);
                                    }}
                                    className="px-2 py-0.5 rounded-full bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/35 text-cyan-200 text-[10px] font-bold inline-flex items-center gap-1"
                                    title="Member forgot to tap OUT? Fill manual check-out time"
                                  >
                                    <LogOut className="w-2.5 h-2.5" /> Out
                                  </button>
                                )}
                              </div>
                            )
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-400">
                              Not Marked
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </>
          )
        ) : displayedLogs.length === 0 ? (
          <div className="text-center py-12 px-4 text-xs text-slate-500">
            {isLoading
              ? 'Loading attendance records...'
              : viewMode === 'ingym'
              ? 'No members are currently inside the gym right now.'
              : viewMode === 'out'
              ? 'No checked-out sessions found for this date/filter yet.'
              : 'No attendance records found for this date/filter. Members can scan the QR code above with their phone camera.'}
          </div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-slate-800/70">
              {displayedLogs.map((log) => {
                const memberObj = findMemberObj(log);
                return (
                  <div
                    key={log.id}
                    onClick={() => onSelectMember?.(memberObj)}
                    className="p-4 space-y-2.5 text-xs hover:bg-cyan-500/[0.04] cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <MemberAvatar member={memberObj} className="w-9 h-9 rounded-xl border border-slate-700 flex-shrink-0" />
                        <div className="min-w-0">
                          <p className="font-bold text-white truncate">
                            {log.memberName}{' '}
                            <span className="text-[10px] bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded ml-1">
                              #{log.rollNo}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {log.shift} • {log.planName || '-'}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold flex-shrink-0 ${
                          log.status === 'GRANTED'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-400'
                        }`}
                      >
                        {log.status}
                      </span>
                    </div>

                    <div className="flex items-center justify-between flex-wrap gap-2 bg-[#060b0e] p-2.5 rounded-xl border border-slate-800/80">
                      <div>
                        <p className="font-bold text-emerald-300 text-[11px]">
                          In: {log.timeLabel}
                          {log.checkOutTimeLabel ? (
                            <span className="text-cyan-300"> → Out: {log.checkOutTimeLabel}</span>
                          ) : log.status === 'GRANTED' && log.dateKey === todayDateKey ? (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[9px] font-extrabold">
                              IN GYM
                            </span>
                          ) : log.status === 'GRANTED' ? (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 text-[9px] font-extrabold">
                              Out: Null
                            </span>
                          ) : null}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {log.dateKey} •{' '}
                          {log.source === 'MOBILE_QR' ? 'Mobile QR' : log.source === 'MANUAL' ? 'Manual' : 'Desk Scan'}
                          {log.durationLabel ? ` • ${log.durationLabel}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                        {log.status === 'GRANTED' && !log.checkOutTimeLabel && onCheckOutAttendance && (
                          <button
                            type="button"
                            onClick={() => openManualCheckOutModal(log, memberObj)}
                            className="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 text-[10px] font-bold inline-flex items-center gap-1"
                          >
                            <LogOut className="w-3 h-3" /> Out
                          </button>
                        )}
                        {log.status === 'GRANTED' && onRemoveAttendance && (
                          <button
                            type="button"
                            onClick={() => onRemoveAttendance(log, memberObj)}
                            className="p-1.5 rounded-lg bg-[#0b1418] border border-slate-800 text-slate-400 hover:text-rose-300"
                            title="Remove attendance"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
              <thead className="bg-[#060b0e]/70 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800/80">
                <tr>
                  <th className="py-3 px-6">Member</th>
                  <th className="py-3 px-6">Shift</th>
                  <th className="py-3 px-6">In / Out Time &amp; Date</th>
                  <th className="py-3 px-6">Method</th>
                  <th className="py-3 px-6 text-right">Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {displayedLogs.map((log) => {
                  const memberObj = findMemberObj(log);
                  return (
                    <tr
                      key={log.id}
                      onClick={() => onSelectMember?.(memberObj)}
                      className="hover:bg-cyan-500/[0.04] transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-6">
                        <div className="flex items-center gap-3">
                          <MemberAvatar member={memberObj} className="w-9 h-9 rounded-xl border border-slate-700" />
                          <div>
                            <p className="font-bold text-white">
                              {log.memberName}{' '}
                              <span className="text-[10px] bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded ml-1">
                                #{log.rollNo}
                              </span>
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {log.planName || '-'}
                              {memberObj?.attendanceSummary
                                ? ` • ${memberObj.attendanceSummary.daysAttendedInMonth}/${memberObj.attendanceSummary.cycleDays}d this plan month`
                                : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-6">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 bg-[#060b0e] px-2.5 py-1 rounded-lg border border-slate-800">
                          <Clock className="w-3 h-3 text-cyan-400" />
                          {log.shift}
                        </span>
                      </td>
                      <td className="py-3.5 px-6">
                        <p className="font-bold text-emerald-300">
                          In: {log.timeLabel}
                          {log.checkOutTimeLabel ? (
                            <span className="text-cyan-300"> → Out: {log.checkOutTimeLabel}</span>
                          ) : log.status === 'GRANTED' && log.dateKey === todayDateKey ? (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[9px] font-extrabold">
                              IN GYM
                            </span>
                          ) : log.status === 'GRANTED' ? (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 text-[9px] font-extrabold">
                              Out: Null
                            </span>
                          ) : null}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {log.dateKey}
                          {log.durationLabel ? ` • ${log.durationLabel}` : ''}
                        </p>
                      </td>
                      <td className="py-3.5 px-6">
                        <span className="px-2 py-0.5 rounded-md bg-slate-800/80 text-slate-300 text-[10px] font-semibold">
                          {log.source === 'MOBILE_QR'
                            ? 'Mobile QR'
                            : log.source === 'MANUAL'
                            ? 'Manual'
                            : 'Desk Scan'}
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              log.status === 'GRANTED'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-400'
                            }`}
                          >
                            {log.status}
                          </span>
                          {log.status === 'GRANTED' && !log.checkOutTimeLabel && onCheckOutAttendance && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openManualCheckOutModal(log, memberObj);
                              }}
                              className="px-2 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 text-[10px] font-bold inline-flex items-center gap-1 transition-colors"
                              title="Member forgot to check out? Fill manual OUT time"
                            >
                              <LogOut className="w-3 h-3" /> Out
                            </button>
                          )}
                          {log.status === 'GRANTED' && onRemoveAttendance && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onRemoveAttendance(log, memberObj);
                              }}
                              className="p-1.5 rounded-lg bg-[#060b0e] hover:bg-rose-500/15 border border-slate-800 hover:border-rose-500/35 text-slate-400 hover:text-rose-300 transition-colors"
                              title="Remove mistakenly marked attendance & send WhatsApp notice"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        {log.shiftMismatch && (
                          <p className="text-[10px] text-amber-300 font-semibold mt-0.5 flex items-center justify-end gap-1">
                            <AlertTriangle className="w-3 h-3" /> Wrong shift slot
                          </p>
                        )}
                        {log.reason && <p className="text-[10px] text-slate-500 mt-0.5">{log.reason}</p>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {/* Reception Desk Kiosk Mode Overlay */}
      {isKioskOpen && (
        <div className="fixed inset-0 z-50 bg-[#060b0e] text-slate-100 flex flex-col p-3.5 sm:p-6 overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 flex items-center justify-center flex-shrink-0">
                <QrCode className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-400">
                  Reception Desk Kiosk Mode • Auto-Sync Every 5s
                </p>
                <h2 className="text-base sm:text-lg font-extrabold text-white">{gymProfile?.gymName} Check-In</h2>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="px-3 py-1.5 rounded-xl bg-[#0b1418] border border-slate-800 font-mono text-xs font-bold text-cyan-300">
                {kioskClock} IST
              </span>
              <span className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs font-extrabold text-emerald-300">
                In Gym: {kioskInGymCount}
              </span>
              <span className="px-3 py-1.5 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-xs font-extrabold text-cyan-300">
                Out: {checkedOutCount}
              </span>
              <span className="px-3 py-1.5 rounded-xl bg-[#0b1418] border border-slate-800 text-xs font-bold text-slate-300">
                Present Today: {grantedCount}
              </span>
              <button
                type="button"
                onClick={() => setSoundEnabled((prev) => !prev)}
                className={`p-2 rounded-xl border text-xs ${
                  soundEnabled
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : 'bg-[#0b1418] border-slate-800 text-slate-400'
                }`}
                title={soundEnabled ? 'Mute Audio Chime' : 'Enable Audio Chime'}
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setIsKioskOpen(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs"
              >
                <Minimize2 className="w-4 h-4" /> Exit Kiosk
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-6 flex-1">
            {/* Left: Large Scannable Entrance QR + Roll No. Entry */}
            <div className="lg:col-span-5 glass-card rounded-3xl p-4 sm:p-6 flex flex-col items-center justify-center text-center space-y-5">
              <div className="bg-white p-3 sm:p-4 rounded-3xl shadow-2xl">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt="Kiosk Attendance QR" className="w-48 h-48 sm:w-64 sm:h-64" />
                ) : (
                  <div className="w-48 h-48 sm:w-64 sm:h-64 flex items-center justify-center text-slate-500 text-xs">
                    Generating Entrance QR...
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-white">Scan with Mobile Camera</h3>
                <p className="text-xs text-slate-400 max-w-xs mx-auto">
                  Point any phone camera at this QR code, enter Roll No. or mobile number, and check in instantly.
                </p>
              </div>

              <form onSubmit={handleManualMark} className="w-full max-w-md flex flex-wrap sm:flex-nowrap gap-2">
                <input
                  type="text"
                  placeholder="Roll No. (e.g. 101)"
                  value={manualRoll}
                  onChange={(e) => setManualRoll(e.target.value)}
                  className="flex-1 min-w-[120px] bg-[#060b0e] border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
                <input
                  type="time"
                  value={manualTime}
                  onChange={(e) => setManualTime(e.target.value)}
                  className="bg-[#060b0e] border border-slate-700 rounded-xl px-3 py-2.5 text-xs font-bold text-emerald-300 focus:outline-none focus:border-emerald-500"
                  title="Choose check-in time"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-[#060b0e] font-extrabold rounded-xl text-xs"
                >
                  Mark
                </button>
                <button
                  type="button"
                  onClick={onOpenDeskScanner}
                  className="px-3.5 py-2.5 bg-[#060b0e] border border-slate-700 text-cyan-300 rounded-xl text-xs"
                  title="Open Camera Pass Scanner"
                >
                  <Camera className="w-4 h-4" />
                </button>
              </form>
            </div>

            {/* Right: Live Recent Arrivals Feed */}
            <div className="lg:col-span-7 glass-card rounded-3xl p-4 sm:p-6 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-400">Live Desk Feed</p>
                  <h3 className="text-base font-extrabold text-white mt-0.5">
                    {kioskFeedFilter === 'IN_GYM'
                      ? `Currently In Gym (${kioskInGymCount})`
                      : kioskFeedFilter === 'OUT'
                      ? `Already Checked Out (${checkedOutCount})`
                      : 'Recent Check-Ins Today'}
                  </h3>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center bg-[#060b0e] p-1 rounded-xl border border-slate-800 text-xs">
                    {[
                      { id: 'ALL', label: `All (${logs.length})` },
                      { id: 'IN_GYM', label: `In Gym (${kioskInGymCount})` },
                      { id: 'OUT', label: `Out (${checkedOutCount})` }
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setKioskFeedFilter(tab.id)}
                        className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-colors ${
                          kioskFeedFilter === tab.id
                            ? tab.id === 'OUT'
                              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                              : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'text-slate-400 hover:text-white border border-transparent'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  {peakHour && (
                    <span className="text-xs font-bold text-slate-300 bg-[#060b0e] border border-slate-800 px-3 py-1 rounded-xl">
                      Peak Hour: <strong className="text-emerald-300">{peakHour.label}</strong>
                    </span>
                  )}
                </div>
              </div>

              <div className="divide-y divide-slate-800/70 overflow-y-auto flex-1 max-h-[65vh] mt-2">
                {kioskFilteredLogs.length === 0 ? (
                  <div className="py-20 text-center text-sm text-slate-500">
                    {kioskFeedFilter === 'IN_GYM'
                      ? 'No members are currently inside the gym right now.'
                      : kioskFeedFilter === 'OUT'
                      ? 'No members have checked out yet today.'
                      : 'Waiting for members to scan QR or enter Roll No...'}
                  </div>
                ) : (
                  kioskFilteredLogs.slice(0, kioskFeedFilter === 'ALL' ? 15 : 30).map((log, idx) => {
                    const mObj = findMemberObj(log);
                    return (
                      <div
                        key={log.id}
                        className={`py-3.5 px-3 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 ${
                          idx === 0 ? 'bg-emerald-500/[0.06]' : ''
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <MemberAvatar member={mObj} className="w-11 h-11 rounded-xl border border-slate-700 flex-shrink-0" />
                          <div className="min-w-0">
                            <p className="font-extrabold text-sm text-white truncate">
                              {log.memberName}{' '}
                              <span className="text-xs font-bold text-slate-400">#{log.rollNo}</span>
                            </p>
                            <div className="flex items-center gap-2 text-[11px] text-slate-400 flex-wrap mt-0.5">
                              <span>{log.shift}</span>
                              <span>• {log.planName || 'Member'}</span>
                              {mObj?.attendanceSummary && (
                                <span className="text-cyan-300 font-semibold">
                                  • {mObj.attendanceSummary.daysAttendedInMonth}/{mObj.attendanceSummary.cycleDays}d
                                </span>
                              )}
                              {log.shiftMismatch && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold text-[10px]">
                                  <AlertTriangle className="w-3 h-3" /> Shift Mismatch
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="sm:text-right flex-shrink-0 flex items-center justify-between sm:justify-end gap-2">
                          <div>
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                                log.status === 'GRANTED'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-rose-500/20 text-rose-400'
                              }`}
                            >
                              {log.status}
                            </span>
                            <p className="text-xs font-bold text-slate-300 mt-1">
                              In {log.timeLabel}
                              {log.checkOutTimeLabel ? (
                                <span className="text-cyan-300"> → Out {log.checkOutTimeLabel}</span>
                              ) : log.status === 'GRANTED' && log.dateKey !== todayDateKey ? (
                                <span className="text-slate-500"> • Out: Null</span>
                              ) : null}
                            </p>
                          </div>
                          {log.status === 'GRANTED' && !log.checkOutTimeLabel && onCheckOutAttendance && (
                            <button
                              type="button"
                              onClick={() => openManualCheckOutModal(log, mObj)}
                              className="px-2.5 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                              title="Fill manual check-out time"
                            >
                              <LogOut className="w-3.5 h-3.5" /> Out
                            </button>
                          )}
                          {log.status === 'GRANTED' && onRemoveAttendance && (
                            <button
                              type="button"
                              onClick={() => onRemoveAttendance(log, mObj)}
                              className="p-2 rounded-xl bg-[#060b0e] hover:bg-rose-500/15 border border-slate-800 hover:border-rose-500/35 text-slate-400 hover:text-rose-300 transition-colors"
                              title="Remove mistakenly marked attendance & notify member on WhatsApp"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Manual Check-Out Modal for Owners (when member forgets to tap OUT) */}
      {checkOutModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-[#0b1418] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <LogOut className="w-4 h-4 text-cyan-400" />
                <h4 className="text-sm font-extrabold text-white">Manual Check-Out (OUT)</h4>
              </div>
              <button
                type="button"
                onClick={() => setCheckOutModal(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmManualCheckOut} className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-[#060b0e] border border-slate-800 space-y-1">
                <p className="font-bold text-white">
                  {checkOutModal.memberObj?.name || checkOutModal.entry.memberName}{' '}
                  <span className="text-slate-400">
                    (#{checkOutModal.memberObj?.rollNo || checkOutModal.entry.rollNo})
                  </span>
                </p>
                <p className="text-[11px] text-emerald-300 font-semibold">
                  Checked In: {checkOutModal.entry.timeLabel} • {checkOutModal.entry.dateKey}
                </p>
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                  Select Check-Out Time (IST)
                </label>
                <input
                  type="time"
                  required
                  value={checkOutTimeInput}
                  onChange={(e) => setCheckOutTimeInput(e.target.value)}
                  className="w-full bg-[#060b0e] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-400"
                />
                <p className="text-[10px] text-slate-500 mt-1.5">
                  Daily checkout window resets at 12:00 AM midnight. Past missed check-outs show as{' '}
                  <span className="text-slate-300 font-semibold">Out: Null</span> until filled.
                </p>
              </div>

              {checkOutError && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 font-semibold">
                  {checkOutError}
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCheckOutModal(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingCheckOut}
                  className="flex-1 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 text-[#060b0e] font-extrabold inline-flex items-center justify-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {isSavingCheckOut ? 'Saving...' : 'Save Check-Out'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
