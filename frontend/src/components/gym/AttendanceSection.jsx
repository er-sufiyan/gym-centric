import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  ShieldAlert
} from 'lucide-react';
import MemberAvatar from '../common/MemberAvatar';
import {
  apiGetGymAttendance,
  apiRegenerateAttendanceQr,
  apiMemberCheckIn
} from '../../services/api';

function getTodayDateKey() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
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
  onSelectMember,
  onRenewMember,
  lastDeskScan,
  showToast,
  onCountChange
}) {
  const [selectedDate, setSelectedDate] = useState(getTodayDateKey);
  const [shiftFilter, setShiftFilter] = useState('ALL');
  const [searchText, setSearchText] = useState('');
  const [qrToken, setQrToken] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [logs, setLogs] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [manualRoll, setManualRoll] = useState('');
  const [isMarkingManual, setIsMarkingManual] = useState(false);
  const [loadError, setLoadError] = useState('');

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
        setQrToken(res.attendanceQrToken || '');
        const list = Array.isArray(res.logs) ? res.logs : [];
        setLogs(list);
        onCountChange?.(list.filter((l) => l.status === 'GRANTED').length);
        setLoadError('');
      } catch (err) {
        if (!silent) setLoadError(err?.message || 'Failed to load attendance data.');
      } finally {
        if (!silent) setIsLoading(false);
      }
    },
    [dbConnected, gymProfile?.id, selectedDate, onCountChange]
  );

  useEffect(() => {
    fetchAttendanceData();
  }, [fetchAttendanceData]);

  // Auto-refresh every 15 seconds while viewing Attendance tab so phone QR scans appear live
  useEffect(() => {
    if (!dbConnected || !gymProfile?.id) return undefined;
    const timer = setInterval(() => {
      fetchAttendanceData({ silent: true });
    }, 15000);
    return () => clearInterval(timer);
  }, [dbConnected, gymProfile?.id, fetchAttendanceData]);

  // Merge desk scan updates immediately into the visible list
  useEffect(() => {
    if (!lastDeskScan?.attendanceRecord) return;
    const rec = lastDeskScan.attendanceRecord;
    if (selectedDate !== 'ALL' && rec.dateKey !== selectedDate) return;
    setLogs((prev) => (prev.some((item) => item.id === rec.id) ? prev : [rec, ...prev]));
  }, [lastDeskScan, selectedDate]);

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
    setIsRegenerating(true);
    try {
      const res = await apiRegenerateAttendanceQr(gymProfile.id);
      setQrToken(res.attendanceQrToken || '');
      showToast?.('New Attendance QR generated. Old printed QR codes are now deactivated.');
    } catch (err) {
      showToast?.(err?.message || 'Failed to regenerate QR.');
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleManualMark = async (e) => {
    e.preventDefault();
    const cleaned = manualRoll.trim().replace(/^#/, '');
    if (!cleaned || !gymProfile?.id || !dbConnected) return;
    setIsMarkingManual(true);
    try {
      const res = await apiMemberCheckIn(gymProfile.id, {
        rollNo: cleaned,
        source: 'MANUAL'
      });
      if (res.member) {
        setMembers?.((prev) => prev.map((m) => (m.id === res.member.id ? res.member : m)));
      }
      if (res.attendanceRecord && (selectedDate === 'ALL' || res.attendanceRecord.dateKey === selectedDate)) {
        setLogs((prev) => [res.attendanceRecord, ...prev]);
      }
      setManualRoll('');
      showToast?.(
        res.access === 'GRANTED'
          ? `Attendance saved for ${res.member?.name} (#${res.member?.rollNo}) at ${res.attendanceRecord?.timeLabel}.`
          : `Access denied for #${cleaned}: ${res.reason}.`
      );
    } catch (err) {
      showToast?.(err?.message || `No member found for Roll No. #${cleaned}`);
    } finally {
      setIsMarkingManual(false);
    }
  };

  const filteredLogs = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return logs.filter((log) => {
      const matchesShift = shiftFilter === 'ALL' || log.shift === shiftFilter;
      const matchesQuery =
        !q ||
        String(log.memberName || '').toLowerCase().includes(q) ||
        String(log.rollNo || '').toLowerCase().includes(q);
      return matchesShift && matchesQuery;
    });
  }, [logs, shiftFilter, searchText]);

  const grantedCount = useMemo(() => logs.filter((l) => l.status === 'GRANTED').length, [logs]);
  const deniedCount = useMemo(() => logs.filter((l) => l.status === 'DENIED').length, [logs]);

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
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 glass-card rounded-2xl p-6 flex flex-col sm:flex-row items-center gap-6">
          <div className="bg-white p-3 rounded-2xl shadow-lg flex-shrink-0">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt="Gym Attendance QR Code" className="w-40 h-40" />
            ) : (
              <div className="w-40 h-40 flex items-center justify-center text-xs text-slate-500 text-center px-2">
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
                Print or display this QR code at your gym entrance. Members scan it using their{' '}
                <strong className="text-slate-200">phone camera</strong> (no login or app needed) and their exact check-in time is saved automatically.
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
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#060b0e] hover:bg-slate-900 border border-slate-800 text-slate-300 hover:text-white font-semibold rounded-xl text-xs transition-colors"
                title="Generate a fresh QR token and invalidate old printed QRs"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRegenerating ? 'animate-spin' : ''}`} /> Reset QR
              </button>
            </div>
          </div>
        </div>

        {/* Right: Quick Desk Check-In + Summary */}
        <div className="lg:col-span-5 glass-card rounded-2xl p-6 flex flex-col justify-between gap-4">
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="p-3 rounded-xl bg-[#060b0e] border border-slate-800">
              <p className="text-[10px] font-bold text-slate-400 uppercase">Present</p>
              <p className="text-xl font-black text-emerald-400 mt-0.5">{grantedCount}</p>
            </div>
            <div className="p-3 rounded-xl bg-[#060b0e] border border-slate-800">
              <p className="text-[10px] font-bold text-slate-400 uppercase">Denied</p>
              <p className="text-xl font-black text-rose-400 mt-0.5">{deniedCount}</p>
            </div>
            <div className="p-3 rounded-xl bg-[#060b0e] border border-slate-800">
              <p className="text-[10px] font-bold text-slate-400 uppercase">Total Scans</p>
              <p className="text-xl font-black text-cyan-300 mt-0.5">{logs.length}</p>
            </div>
          </div>

          <form onSubmit={handleManualMark} className="space-y-2">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Quick Desk Check-In (Roll No.)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Enter Roll No. (e.g. 101)"
                value={manualRoll}
                onChange={(e) => setManualRoll(e.target.value)}
                className="flex-1 bg-[#060b0e] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={!dbConnected || isMarkingManual}
                className="px-3.5 py-2 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 text-[#060b0e] font-extrabold rounded-xl text-xs inline-flex items-center gap-1.5"
              >
                <UserCheck className="w-3.5 h-3.5" /> {isMarkingManual ? '...' : 'Mark'}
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
        <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 flex-shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Saved Attendance Register Table */}
      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold tracking-[0.18em] uppercase text-cyan-400">
              Saved Check-In Time Log
            </p>
            <h3 className="text-sm font-bold text-white mt-0.5">
              Attendance Register ({filteredLogs.length})
            </h3>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search name or #roll"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                className="bg-[#060b0e] border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 w-44"
              />
            </div>

            <div className="flex items-center gap-1.5 bg-[#060b0e] border border-slate-800 rounded-xl px-2.5 py-1 text-xs">
              <Calendar className="w-3.5 h-3.5 text-emerald-400" />
              <input
                type="date"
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
                {selectedDate === 'ALL' ? 'All Dates' : 'Show All'}
              </button>
            </div>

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

        {filteredLogs.length === 0 ? (
          <div className="text-center py-12 px-4 text-xs text-slate-500">
            {isLoading
              ? 'Loading attendance records...'
              : 'No attendance records found for this date/filter. Members can scan the QR code above with their phone camera.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#060b0e]/70 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800/80">
                <tr>
                  <th className="py-3 px-6">Member</th>
                  <th className="py-3 px-6">Shift</th>
                  <th className="py-3 px-6">Saved Time &amp; Date</th>
                  <th className="py-3 px-6">Method</th>
                  <th className="py-3 px-6 text-right">Access</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredLogs.map((log) => {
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
                            <p className="text-[11px] text-slate-500">{log.planName || '-'}</p>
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
                        <p className="font-bold text-emerald-300">{log.timeLabel}</p>
                        <p className="text-[10px] text-slate-500">{log.dateKey}</p>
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
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            log.status === 'GRANTED'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-400'
                          }`}
                        >
                          {log.status}
                        </span>
                        {log.reason && <p className="text-[10px] text-slate-500 mt-0.5">{log.reason}</p>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
