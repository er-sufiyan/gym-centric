import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, Send, QrCode, Calendar, Clock, Download, Share2, CheckCircle2, XCircle, Flame } from 'lucide-react';
import { buildWhatsAppUrl } from '../../utils/whatsapp';
import MemberAvatar, { getMemberInitials, sanitizeSafePhotoUrl } from './MemberAvatar';
import AttendanceMiniGrid from './AttendanceMiniGrid';

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function loadCorsSafeAvatar(photoUrl) {
  const safeUrl = sanitizeSafePhotoUrl(photoUrl);
  if (!safeUrl) return null;

  if (safeUrl.startsWith('data:')) {
    try {
      return { img: await loadImageElement(safeUrl), objectUrl: '' };
    } catch {
      return null;
    }
  }

  // Fetch via CORS into a local blob URL so browser image cache never taints canvas.toBlob()
  try {
    const res = await fetch(safeUrl, { mode: 'cors', cache: 'no-store' });
    if (!res.ok) return null;
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    try {
      const img = await loadImageElement(objectUrl);
      return { img, objectUrl };
    } catch {
      URL.revokeObjectURL(objectUrl);
      return null;
    }
  } catch {
    return null;
  }
}

async function buildPassCardPng({ gymName, member, qrCodeValue, qrDataUrl }) {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 1040;
  const ctx = canvas.getContext('2d');

  // Background
  ctx.fillStyle = '#060b0e';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Card surface
  drawRoundedRect(ctx, 36, 36, 648, 968, 36);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1e293b';
  ctx.stroke();

  // Top emerald accent bar
  drawRoundedRect(ctx, 36, 36, 648, 12, 6);
  ctx.fillStyle = '#10b981';
  ctx.fill();

  // Gym Name
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(String(gymName || 'GYMCENTRIC').toUpperCase(), 360, 96);

  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 18px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('DIGITAL MEMBERSHIP PASS', 360, 128);

  // Divider
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(80, 152);
  ctx.lineTo(640, 152);
  ctx.stroke();

  // Member Photo / Initials Avatar (124x124 rounded square)
  const avatarX = 298;
  const avatarY = 172;
  const avatarSize = 124;
  const loadedAvatar = await loadCorsSafeAvatar(member.photoUrl);

  drawRoundedRect(ctx, avatarX, avatarY, avatarSize, avatarSize, 26);
  ctx.fillStyle = '#0b1418';
  ctx.fill();

  if (loadedAvatar?.img) {
    const img = loadedAvatar.img;
    ctx.save();
    drawRoundedRect(ctx, avatarX, avatarY, avatarSize, avatarSize, 26);
    ctx.clip();
    // Object-cover center crop
    const scale = Math.max(avatarSize / img.width, avatarSize / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const dx = avatarX + (avatarSize - drawW) / 2;
    const dy = avatarY + (avatarSize - drawH) / 2;
    ctx.drawImage(img, dx, dy, drawW, drawH);
    ctx.restore();
    if (loadedAvatar.objectUrl) {
      URL.revokeObjectURL(loadedAvatar.objectUrl);
    }
  } else {
    ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
    ctx.fill();
    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 42px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(getMemberInitials(member.name), 360, avatarY + avatarSize / 2 + 2);
    ctx.textBaseline = 'alphabetic';
  }

  drawRoundedRect(ctx, avatarX, avatarY, avatarSize, avatarSize, 26);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#10b981';
  ctx.stroke();

  // Member Name, Roll No, Phone
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 36px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(String(member.name || 'Member'), 360, 342);

  // Roll No pill
  const rollText = `Roll No: #${member.rollNo}`;
  drawRoundedRect(ctx, 250, 360, 220, 40, 20);
  ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
  ctx.fill();
  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 20px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(rollText, 360, 387);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 22px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(`Phone: ${member.phone || '-'}`, 360, 434);

  // White QR container
  drawRoundedRect(ctx, 185, 462, 350, 350, 28);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  if (qrDataUrl) {
    const qrImg = await loadImageElement(qrDataUrl);
    ctx.drawImage(qrImg, 210, 487, 300, 300);
  }

  // Pass Code below QR
  ctx.fillStyle = '#64748b';
  ctx.font = '600 17px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(qrCodeValue, 360, 846);

  // Bottom details box
  drawRoundedRect(ctx, 72, 872, 576, 108, 22);
  ctx.fillStyle = '#060b0e';
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 16px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('SHIFT & PLAN', 102, 910);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(`${member.shift} • ${member.planName}`, 102, 944);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 16px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('VALID UNTIL', 618, 910);
  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 24px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(String(member.expiryDate || '-'), 618, 944);

  return await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

export default function QrPassModal({ isOpen, onClose, member, gymProfile, showAttendanceStatus = false }) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [passCardUrl, setPassCardUrl] = useState('');
  const [passCardBlob, setPassCardBlob] = useState(null);
  const [actionHint, setActionHint] = useState('');

  const qrCodeValue = member
    ? member.uniqueQrCode || `GYM-${String(gymProfile?.id || '').slice(-4)}-${member.rollNo}`
    : '';

  const gymName = gymProfile?.gymName || 'GymCentric Gym';

  useEffect(() => {
    let active = true;
    let createdObjectUrl = '';

    if (!isOpen || !member || !qrCodeValue) {
      setQrDataUrl('');
      setPassCardUrl('');
      setPassCardBlob(null);
      setActionHint('');
      return;
    }

    QRCode.toDataURL(qrCodeValue, {
      width: 300,
      margin: 1,
      color: {
        dark: '#020617',
        light: '#ffffff'
      }
    })
      .then(async (url) => {
        if (!active) return;
        setQrDataUrl(url);
        const blob = await buildPassCardPng({ gymName, member, qrCodeValue, qrDataUrl: url });
        if (!active || !blob) return;
        createdObjectUrl = URL.createObjectURL(blob);
        setPassCardBlob(blob);
        setPassCardUrl(createdObjectUrl);
      })
      .catch(() => {
        if (active) {
          setQrDataUrl('');
          setPassCardUrl('');
          setPassCardBlob(null);
        }
      });

    return () => {
      active = false;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [
    isOpen,
    member?.id,
    member?.name,
    member?.phone,
    member?.photoUrl,
    member?.expiryDate,
    member?.shift,
    member?.planName,
    member?.status,
    qrCodeValue,
    gymName
  ]);

  if (!isOpen || !member) return null;

  // Clean ASCII/Markdown text (no surrogate emojis that turn into diamond ? on Windows WhatsApp)
  const passMessage = [
    `*${gymName} — Digital Membership Pass*`,
    ``,
    `• *Name:* ${member.name}`,
    `• *Roll No:* #${member.rollNo}`,
    `• *Phone:* ${member.phone}`,
    `• *Pass Code:* ${qrCodeValue}`,
    `• *Shift:* ${member.shift}`,
    `• *Plan:* ${member.planName}`,
    `• *Valid Until:* ${member.expiryDate}`,
    ``,
    `Show your Roll No #${member.rollNo} or QR pass card at gym check-in.`
  ].join('\n');

  const waUrl = buildWhatsAppUrl(member.phone, passMessage);

  const canShareFile =
    typeof navigator !== 'undefined' &&
    typeof File !== 'undefined' &&
    Boolean(passCardBlob) &&
    Boolean(navigator.canShare) &&
    navigator.canShare({
      files: [new File([passCardBlob], `pass-${member.rollNo}.png`, { type: 'image/png' })]
    });

  const handleShareCardWithFile = async () => {
    if (!passCardBlob) return;
    try {
      const file = new File([passCardBlob], `${gymName.replace(/\s+/g, '-').toLowerCase()}-pass-${member.rollNo}.png`, {
        type: 'image/png'
      });
      await navigator.share({
        title: `${gymName} Pass #${member.rollNo}`,
        text: passMessage,
        files: [file]
      });
      onClose();
    } catch {
      // User cancelled share sheet
    }
  };

  const handleSendWhatsApp = async () => {
    if (passCardBlob && navigator?.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': passCardBlob })]);
        setActionHint('QR Pass image copied! Press Ctrl+V in WhatsApp chat to attach the card.');
      } catch {
        setActionHint('WhatsApp opened with full details. Use Download Pass Card to attach the QR image.');
      }
    }
    if (waUrl) {
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-sm max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Pass Top Bar */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-slate-800 bg-slate-950/50 flex-shrink-0">
          <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
            <QrCode className="w-3.5 h-3.5" /> Digital Membership Pass
          </span>
          <button onClick={onClose} className="text-slate-400 hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Digital Pass Card Body */}
        <div className="p-4 sm:p-6 text-center overflow-y-auto flex-1">
          {/* Gym Header */}
          <div className="pb-4 border-b border-slate-800/80">
            <h4 className="text-base font-extrabold text-white uppercase tracking-wider">{gymName}</h4>
            <p className="text-[10px] text-slate-400 mt-0.5">Verified Smart Pass • Powered by GymCentric</p>
          </div>

          {/* Member Photo & Name */}
          <div className="my-5 flex flex-col items-center">
            <div className="relative">
              <MemberAvatar
                member={member}
                className="w-20 h-20 rounded-2xl border-2 border-emerald-500/50 shadow-lg"
                fallbackClassName="bg-emerald-500/10 border-emerald-500/40 text-emerald-300 text-xl font-black"
              />
              <span className="absolute -bottom-1.5 -right-1.5 bg-emerald-500 text-slate-950 text-[10px] font-black px-1.5 py-0.5 rounded-md shadow">
                #{member.rollNo}
              </span>
            </div>

            <h3 className="text-lg font-bold text-white mt-3">{member.name}</h3>
            <p className="text-xs text-slate-400">{member.phone}</p>
            <div className="flex items-center justify-center gap-1.5 mt-2 flex-wrap">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                  member.status === 'ACTIVE'
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : member.status === 'INACTIVE'
                    ? 'bg-slate-700/40 text-slate-300 border border-slate-600/40'
                    : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                }`}
              >
                {member.status === 'INACTIVE' ? 'PAUSED' : member.status}
              </span>
              {showAttendanceStatus && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    member.todayCheckedIn
                      ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                      : 'bg-amber-500/10 text-amber-300 border border-amber-500/30'
                  }`}
                >
                  {member.todayCheckedIn ? (
                    <>
                      <CheckCircle2 className="w-3 h-3" />{' '}
                      {member.todayCheckOutTime
                        ? `In ${member.todayCheckInTime} → Out ${member.todayCheckOutTime}`
                        : `In Gym (${member.todayCheckInTime})`}
                    </>
                  ) : (
                    <>
                      <XCircle className="w-3 h-3" /> Not Marked Today
                    </>
                  )}
                </span>
              )}
            </div>
          </div>

          {/* Real Scannable QR Code */}
          <div className="bg-white p-3 rounded-2xl inline-flex flex-col items-center shadow-inner mb-2">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt={`QR Pass for ${member.name}`} className="w-36 h-36" />
            ) : (
              <div className="w-36 h-36 flex items-center justify-center text-xs text-slate-500">
                Generating QR...
              </div>
            )}
          </div>
          <p className="text-[10px] font-mono text-slate-400 mb-4 break-all">{qrCodeValue}</p>

          {/* Pass Details Pill */}
          <div className="grid grid-cols-2 gap-2 text-left bg-slate-950 p-3 rounded-xl border border-slate-800 text-xs mb-3">
            <div>
              <p className="text-[10px] text-slate-500 uppercase font-semibold flex items-center gap-1">
                <Clock className="w-3 h-3 text-emerald-400" /> Shift Slot
              </p>
              <p className="font-bold text-white mt-0.5">{member.shift}</p>
            </div>
            <div>
              <p className="text-[10px] text-slate-500 uppercase font-semibold flex items-center gap-1">
                <Calendar className="w-3 h-3 text-emerald-400" /> Valid Until
              </p>
              <p className="font-bold text-white mt-0.5">{member.expiryDate}</p>
              <p
                className={`text-[10px] font-semibold mt-0.5 ${
                  member.daysLeft <= 0
                    ? 'text-rose-400'
                    : member.daysLeft <= 3
                    ? 'text-amber-400'
                    : 'text-emerald-300'
                }`}
              >
                {member.daysLeft > 0 ? `${member.daysLeft}d left • ${member.planName}` : `Expired • ${member.planName}`}
              </p>
            </div>
          </div>

          {showAttendanceStatus && member.attendanceSummary && (
            <div className="text-left bg-slate-950 p-3 rounded-xl border border-slate-800 text-xs mb-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] text-slate-400 uppercase font-bold">
                    1-Month Attendance ({member.attendanceSummary.planName})
                  </p>
                  <p className="text-[10px] text-cyan-300 font-semibold mt-0.5">
                    {member.attendanceSummary.totalPlanMonths > 1
                      ? `Month ${member.attendanceSummary.currentMonthIndex}/${member.attendanceSummary.totalPlanMonths}: `
                      : 'Plan Cycle: '}
                    {member.attendanceSummary.cycleStartDate} → {member.attendanceSummary.cycleEndDate}
                  </p>
                </div>
                <span className="px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-extrabold text-[11px] flex-shrink-0">
                  {member.attendanceSummary.daysAttendedInMonth} / {member.attendanceSummary.cycleDays}d
                </span>
              </div>

              <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-400 rounded-full transition-all"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (member.attendanceSummary.daysAttendedInMonth /
                          Math.max(1, member.attendanceSummary.cycleDays)) *
                          100
                      )
                    )}%`
                  }}
                />
              </div>

              {Array.isArray(member.attendanceSummary.months) && member.attendanceSummary.months.length > 1 && (
                <div className="grid grid-cols-3 gap-1.5 pt-1">
                  {member.attendanceSummary.months.map((mo) => (
                    <div
                      key={mo.monthIndex}
                      className={`px-2 py-1.5 rounded-lg border text-[10px] ${
                        mo.status === 'CURRENT'
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : mo.status === 'COMPLETED'
                          ? 'bg-cyan-500/10 border-cyan-500/25 text-cyan-200'
                          : 'bg-slate-900/60 border-slate-800 text-slate-500'
                      }`}
                    >
                      <p className="font-bold">{mo.label}</p>
                      <p className="font-semibold mt-0.5">
                        {mo.status === 'UPCOMING' ? 'Upcoming' : `${mo.daysCame}/${mo.daysInMonth}d`}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {(() => {
                const activeMo =
                  member.attendanceSummary.months?.find((mo) => mo.status === 'CURRENT') ||
                  member.attendanceSummary.months?.[0];
                return (
                  <div className="pt-1 space-y-1.5">
                    {(member.attendanceSummary.currentStreak || 0) >= 2 && (
                      <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-extrabold">
                        <Flame className="w-3 h-3 text-amber-400" />
                        {member.attendanceSummary.currentStreak} Day Streak
                      </div>
                    )}
                    <AttendanceMiniGrid
                      compact
                      startKey={activeMo?.startKey}
                      daysInMonth={activeMo?.daysInMonth || member.attendanceSummary.cycleDays}
                      history={member.attendanceSummary.history}
                      todayKey={member.attendanceSummary.todayKey}
                    />
                  </div>
                );
              })()}

              {Array.isArray(member.attendanceSummary.history) && member.attendanceSummary.history.length > 0 ? (
                <div className="max-h-24 overflow-y-auto space-y-1 pr-1 pt-0.5">
                  {member.attendanceSummary.history.map((h) => (
                    <div
                      key={h.id}
                      className="flex items-center justify-between text-[10px] px-2 py-1 rounded-lg bg-slate-900/90 text-slate-300"
                    >
                      <span className="font-semibold">
                        {h.dayName ? `${h.dayName}, ` : ''}
                        {h.dateLabel || h.dateKey}
                      </span>
                      <span className="text-emerald-300 font-bold">{h.timeLabel}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[10px] text-slate-500">No check-ins recorded in this plan month yet.</p>
              )}
            </div>
          )}

          {actionHint && (
            <div className="mb-3 p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-medium flex items-start gap-1.5 text-left">
              <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
              <span>{actionHint}</span>
            </div>
          )}

          {/* Action Buttons */}
          <div className="space-y-2">
            {canShareFile && (
              <button
                type="button"
                onClick={handleShareCardWithFile}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl text-xs transition-colors shadow-lg shadow-emerald-500/20"
              >
                <Share2 className="w-3.5 h-3.5" /> Share QR Card + Details to WhatsApp
              </button>
            )}

            {waUrl ? (
              <button
                type="button"
                onClick={handleSendWhatsApp}
                className={`w-full flex items-center justify-center gap-2 py-2.5 px-4 font-bold rounded-xl text-xs transition-colors ${
                  canShareFile
                    ? 'bg-slate-950 hover:bg-slate-800 border border-emerald-500/40 text-emerald-300'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/20'
                }`}
              >
                <Send className="w-3.5 h-3.5" /> Send Pass to Member via WhatsApp
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="w-full py-2.5 px-4 bg-slate-800 text-slate-400 font-bold rounded-xl text-xs cursor-not-allowed"
              >
                Invalid Member Phone Number
              </button>
            )}

            {passCardUrl && (
              <a
                href={passCardUrl}
                download={`member-${member.rollNo}-qr-pass.png`}
                className="w-full flex items-center justify-center gap-2 py-2 px-4 bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-200 font-semibold rounded-xl text-xs transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-cyan-400" /> Download Pass Card (Name, Roll No, QR)
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
