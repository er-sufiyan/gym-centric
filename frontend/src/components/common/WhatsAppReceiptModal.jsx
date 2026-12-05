import React, { useEffect, useState } from 'react';
import { X, Send, CheckCircle2, Copy, Receipt, MessageCircle, Sparkles, ShieldCheck, Download, Share2, Mail, Loader2, Clock } from 'lucide-react';
import { fetchReceiptPdfBlob, generateReceiptPdfFromData, apiSendReceiptEmail } from '../../services/api';

function sanitizePhoneForWa(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

function getCurrentIstTimeInput() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(new Date());
  return parts;
}

function formatTimeInput12h(hhmm = '') {
  const match = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return hhmm || 'Now';
  const h24 = Number(match[1]);
  const m = match[2];
  const suffix = h24 >= 12 ? 'pm' : 'am';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${m} ${suffix}`;
}

export default function WhatsAppReceiptModal({
  isOpen,
  onClose,
  receipt,
  onSent,
  onConfirmSend,
  requireSendToSave = false,
  gymId
}) {
  const [copied, setCopied] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [emailSuccess, setEmailSuccess] = useState('');
  const [pdfError, setPdfError] = useState('');
  const [attendanceTime, setAttendanceTime] = useState(() => receipt?.customTime || getCurrentIstTimeInput());

  useEffect(() => {
    if (isOpen && receipt) {
      setAttendanceTime(receipt.customTime || getCurrentIstTimeInput());
      setPdfError('');
      setEmailSuccess('');
    }
  }, [isOpen, receipt?.customTime, receipt?.rollNo, receipt?.type]);

  if (!isOpen || !receipt) return null;

  const isSaas = receipt.type === 'SAAS' || receipt.type === 'SAAS_WELCOME' || receipt.type === 'SAAS_ACTIVE_PLAN';
  const isWelcome = receipt.type === 'MEMBER_WELCOME' || receipt.type === 'SAAS_WELCOME';
  const isPlanSummary = receipt.type === 'SAAS_ACTIVE_PLAN';
  const isAttendance = receipt.type === 'ATTENDANCE';
  const isAttendanceCancel = receipt.type === 'ATTENDANCE_CANCEL';
  const receiptId = receipt.receiptNo || receipt.invoiceNo || `RCP-${Math.floor(1000 + Math.random() * 9000)}`;

  let messageLines = [];

  if (isAttendanceCancel) {
    messageLines = [
      `⚠️ *Attendance Removed — ${receipt.gymName}*`,
      ``,
      `Hi *${receipt.recipientName}* (#${receipt.rollNo}), an attendance entry marked by mistake has been removed from your record.`,
      ``,
      `⏰ *Removed Time:* ${receipt.removedTimeLabel || 'Today'} (${receipt.date})`,
      receipt.shift ? `🏋️ *Shift:* ${receipt.shift}` : null,
      ``,
      `This update was made by your gym owner for accurate attendance history.`
    ].filter((line) => line !== null);
  } else if (isAttendance) {
    const formattedTime = formatTimeInput12h(attendanceTime);
    messageLines = [
      `✅ *Attendance Marked — ${receipt.gymName}*`,
      ``,
      `Hi *${receipt.recipientName}* (#${receipt.rollNo}), your gym attendance has been marked.`,
      ``,
      `⏰ *Check-In Time:* ${formattedTime} (${receipt.date})`,
      receipt.shift ? `🏋️ *Shift:* ${receipt.shift}` : null,
      receipt.planName ? `📋 *Plan:* ${receipt.planName}${receipt.daysLeft > 0 ? ` (${receipt.daysLeft}d left)` : ''}` : null,
      receipt.planDaysLabel ? `📅 *Plan Progress:* ${receipt.planDaysLabel}` : null,
      ``,
      `Have a great workout! 💪`
    ].filter((line) => line !== null);
  } else if (receipt.type === 'SAAS_ACTIVE_PLAN') {
    messageLines = [
      `📋 *GymCentric — Active SaaS Plan Details*`,
      ``,
      `🏋️ *Gym:* ${receipt.gymName} (${receipt.gymId})`,
      `👤 *Owner:* ${receipt.recipientName}`,
      `📞 *Phone:* ${receipt.recipientPhone}`,
      receipt.address ? `📍 *Address:* ${receipt.address}` : null,
      `🚀 *Active Plan:* ${receipt.planName}`,
      `📊 *Status:* ${receipt.status}`,
      receipt.validUntil ? `✅ *Valid Until:* ${receipt.validUntil} (${receipt.daysLeft > 0 ? `${receipt.daysLeft} days left` : 'Expired'})` : null,
      receipt.activeMembersCount !== undefined ? `👥 *Active Members:* ${receipt.activeMembersCount}` : null,
      ``,
      `Powered by GymCentric Smart Gym OS`
    ].filter((line) => line !== null);
  } else if (receipt.type === 'MEMBER_WELCOME') {
    messageLines = [
      `👋 *Welcome to ${receipt.gymName}, ${receipt.recipientName}!*`,
      `Your gym membership is now *ACTIVE*. Here are your details:`,
      ``,
      `🆔 *Member ID:* #${receipt.rollNo}`,
      `📋 *Plan:* ${receipt.planName}`,
      `⏰ *Shift:* ${receipt.shift}`,
      `📅 *Admitted On:* ${receipt.date}`,
      receipt.validUntil ? `✅ *Valid Until:* ${receipt.validUntil}` : null,
      `🧾 *Receipt:* #${receiptId} • ₹${Number(receipt.amount).toLocaleString()} (${receipt.mode})`,
      ``,
      `See you on the floor! Stay strong 💪`
    ].filter((line) => line !== null);
  } else if (receipt.type === 'SAAS_WELCOME') {
    messageLines = [
      `👋 *Welcome to GymCentric Smart Gym OS, ${receipt.recipientName}!*`,
      `Your gym workspace for *${receipt.gymName}* is now *ACTIVE*.`,
      ``,
      `🆔 *Gym ID:* ${receipt.gymId}`,
      `🏋️ *Gym Name:* ${receipt.gymName}`,
      receipt.address ? `📍 *Address:* ${receipt.address}` : null,
      `🚀 *SaaS Plan:* ${receipt.planName}`,
      receipt.validUntil ? `✅ *Valid Until:* ${receipt.validUntil}` : null,
      `🧾 *Invoice:* #${receiptId} • ₹${Number(receipt.amount).toLocaleString()} (${receipt.mode})`,
      ``,
      `You can now log in using your registered phone number via WhatsApp 2FA.`
    ].filter((line) => line !== null);
  } else if (receipt.type === 'SAAS') {
    messageLines = [
      `*GymCentric Platform — SaaS Payment Receipt*`,
      `Receipt No: #${receiptId}`,
      `Gym ID: ${receipt.gymId || '-'}`,
      `Gym: ${receipt.gymName}`,
      `Owner: ${receipt.recipientName}`,
      `Plan: ${receipt.planName}`,
      `Amount Paid: ₹${Number(receipt.amount).toLocaleString()} (${receipt.mode})`,
      `Date: ${receipt.date}`,
      receipt.validUntil ? `Valid Until: ${receipt.validUntil}` : null,
      `Thank you for partnering with GymCentric!`
    ].filter(Boolean);
  } else {
    messageLines = [
      `*${receipt.gymName} — Fee Payment Receipt*`,
      `Receipt No: #${receiptId}`,
      `Member ID: #${receipt.rollNo}`,
      `Member: ${receipt.recipientName}`,
      `Plan: ${receipt.planName}`,
      `Amount Paid: ₹${Number(receipt.amount).toLocaleString()} (${receipt.mode})`,
      `Date: ${receipt.date}`,
      receipt.validUntil ? `Valid Until: ${receipt.validUntil}` : null,
      ``,
      `Thank you for training with ${receipt.gymName}!`
    ].filter(Boolean);
  }

  const formattedMessage = messageLines.join('\n');
  const waPhone = sanitizePhoneForWa(receipt.recipientPhone);
  const waUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(formattedMessage)}`;

  const handleCopy = () => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(formattedMessage);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadPdf = async () => {
    if (!gymId) {
      setPdfError('Gym context not available for PDF generation.');
      return;
    }
    setIsDownloadingPdf(true);
    setPdfError('');
    try {
      const blobUrl = await generateReceiptPdfFromData(gymId, {
        receiptNo: receiptId,
        gymName: receipt.gymName,
        gymId: receipt.gymId || '',
        ownerName: receipt.recipientName,
        memberName: receipt.recipientName,
        rollNo: receipt.rollNo || '',
        phone: receipt.recipientPhone || '',
        planName: receipt.planName,
        amount: receipt.amount,
        mode: receipt.mode,
        date: receipt.date,
        shift: receipt.shift || '',
        validUntil: receipt.validUntil || '',
        type: receipt.type || 'MEMBER'
      });

      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `Receipt-${receiptId}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    } catch (err) {
      console.error('[PDF Download Error]:', err);
      setPdfError(err.message || 'Failed to generate PDF');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleSharePdf = async () => {
    if (!gymId) {
      setPdfError('Gym context not available for PDF sharing.');
      return;
    }
    setIsDownloadingPdf(true);
    setPdfError('');
    try {
      const blob = await fetchReceiptPdfBlob(gymId, {
        receiptNo: receiptId,
        gymName: receipt.gymName,
        gymId: receipt.gymId || '',
        ownerName: receipt.recipientName,
        memberName: receipt.recipientName,
        rollNo: receipt.rollNo || '',
        phone: receipt.recipientPhone || '',
        planName: receipt.planName,
        amount: receipt.amount,
        mode: receipt.mode,
        date: receipt.date,
        shift: receipt.shift || '',
        validUntil: receipt.validUntil || '',
        type: receipt.type || 'MEMBER'
      });

      const fileName = `Receipt-${receiptId}.pdf`;
      const pdfFile = new File([blob], fileName, { type: 'application/pdf' });

      if (navigator?.canShare && navigator.canShare({ files: [pdfFile] })) {
        await navigator.share({
          files: [pdfFile],
          title: `${receipt.gymName} Receipt #${receiptId}`,
          text: `Fee receipt #${receiptId} for ${receipt.recipientName}`
        });
      } else {
        // Fallback for desktop browsers that don't support file sharing
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(blobUrl);
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        console.error('[PDF Share Error]:', err);
        setPdfError(err.message || 'Failed to share PDF');
      }
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleSendEmail = async () => {
    if (!gymId) {
      setPdfError('Gym context not available for sending email.');
      return;
    }
    if (!receipt.recipientEmail || !receipt.recipientEmail.includes('@')) {
      setPdfError('No email saved for this member. Click Edit on the member to add their email.');
      return;
    }
    setIsSendingEmail(true);
    setPdfError('');
    setEmailSuccess('');
    try {
      const res = await apiSendReceiptEmail(gymId, {
        email: receipt.recipientEmail,
        receiptNo: receiptId,
        gymName: receipt.gymName,
        gymId: receipt.gymId || '',
        ownerName: receipt.recipientName,
        memberName: receipt.recipientName,
        rollNo: receipt.rollNo || '',
        phone: receipt.recipientPhone || '',
        planName: receipt.planName,
        amount: receipt.amount,
        mode: receipt.mode,
        date: receipt.date,
        shift: receipt.shift || '',
        validUntil: receipt.validUntil || '',
        type: receipt.type || 'MEMBER'
      });
      setEmailSuccess(res.message || `PDF receipt sent to ${receipt.recipientEmail}`);
    } catch (err) {
      setPdfError(err?.message || 'Failed to send email receipt.');
    } finally {
      setIsSendingEmail(false);
    }
  };

  const handleSendWhatsApp = async () => {
    setPdfError('');
    if ((isAttendance || isAttendanceCancel) && (!waPhone || waPhone.length < 10)) {
      setPdfError('Valid 10+ digit member WhatsApp phone number is required before updating attendance.');
      return;
    }
    if (isAttendance && !attendanceTime) {
      setPdfError('Please select the attendance check-in time first.');
      return;
    }

    if (onConfirmSend) {
      setIsSending(true);
      try {
        await onConfirmSend(isAttendance ? attendanceTime : undefined);
      } catch (err) {
        setPdfError(err?.message || 'Could not complete save. Please check details and try again.');
        setIsSending(false);
        return;
      }
      setIsSending(false);
    }

    if (waPhone.length >= 10) {
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    }
    if (onSent) {
      onSent(
        isAttendanceCancel
          ? `Attendance removed & WhatsApp notice sent to ${receipt.recipientName}.`
          : isAttendance
          ? `Attendance marked at ${formatTimeInput12h(attendanceTime)} & WhatsApp sent to ${receipt.recipientName}.`
          : isPlanSummary
          ? `Active plan details sent via WhatsApp to ${receipt.recipientName} (${receipt.recipientPhone}).`
          : `${isWelcome ? 'WhatsApp welcome greeting' : 'WhatsApp receipt'} #${receiptId} sent to ${receipt.recipientName} (${receipt.recipientPhone}).`
      );
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
      <div className="bg-[#0b1418] border border-slate-800 rounded-3xl w-full max-w-md max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-6 py-4 border-b border-slate-800/80 bg-[#081014] flex-shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 flex-shrink-0">
              {isAttendance ? (
                <Clock className="w-4 h-4" />
              ) : isPlanSummary ? (
                <ShieldCheck className="w-4 h-4" />
              ) : isWelcome ? (
                <Sparkles className="w-4 h-4" />
              ) : (
                <MessageCircle className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold tracking-[0.18em] uppercase text-cyan-400 truncate">
                {isAttendanceCancel
                  ? 'Attendance Removal Notice'
                  : isAttendance
                  ? 'WhatsApp Attendance Confirmation'
                  : isPlanSummary
                  ? 'Active Plan Summary'
                  : isWelcome
                  ? 'WhatsApp Welcome Greeting'
                  : 'WhatsApp Receipt'}
              </p>
              <h3 className="text-sm font-bold text-white truncate">
                {isAttendanceCancel
                  ? 'Send Removal Notice & Delete Entry'
                  : isAttendance
                  ? 'Choose Time & Send Attendance Message'
                  : isPlanSummary
                  ? 'Send Active Plan Details on WhatsApp'
                  : receipt.type === 'SAAS_WELCOME'
                  ? 'Greet New Gym Owner on WhatsApp'
                  : receipt.type === 'MEMBER_WELCOME'
                  ? 'Greet New Member on WhatsApp'
                  : isSaas
                  ? 'Send SaaS Receipt to Gym Owner'
                  : 'Send Fee Receipt to Member'}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800/60 flex-shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary Card */}
        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
          <div className="p-3.5 sm:p-4 rounded-2xl bg-[#060b0e] border border-slate-800 space-y-2 text-xs">
            <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-slate-800/80">
              <span className="flex items-center gap-1.5 font-bold text-cyan-300">
                <Receipt className="w-3.5 h-3.5 flex-shrink-0" />{' '}
                {isAttendanceCancel
                  ? `Cancel Entry • ${receipt.date}`
                  : isAttendance
                  ? `Attendance • ${receipt.date}`
                  : isPlanSummary
                  ? receipt.gymName
                  : `#${receiptId}`}
              </span>
              <span className="text-[11px] text-slate-400">
                {isAttendanceCancel
                  ? receipt.removedTimeLabel
                  : isAttendance
                  ? formatTimeInput12h(attendanceTime)
                  : receipt.date || receipt.validUntil}
              </span>
            </div>

            <div className="flex items-center justify-between flex-wrap gap-x-3 gap-y-0.5">
              <span className="text-slate-400">{isSaas ? 'Gym Owner' : 'Member'}</span>
              <span className="font-bold text-white text-right">
                {receipt.recipientName}
                {receipt.rollNo ? ` (#${receipt.rollNo})` : receipt.gymId ? ` (${receipt.gymId})` : ''}
              </span>
            </div>

            <div className="flex items-center justify-between flex-wrap gap-x-3 gap-y-0.5">
              <span className="text-slate-400">WhatsApp Number</span>
              <span className="font-semibold text-emerald-400 text-right">{receipt.recipientPhone || 'Not provided'}</span>
            </div>

            <div className="flex items-center justify-between flex-wrap gap-x-3 gap-y-0.5">
              <span className="text-slate-400">Plan</span>
              <span className="font-semibold text-slate-200 text-right">{receipt.planName}</span>
            </div>

            {receipt.shift && (
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Shift</span>
                <span className="font-semibold text-cyan-300">
                  {receipt.shift}
                </span>
              </div>
            )}

            {receipt.validUntil && (
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Valid Until</span>
                <span className="font-semibold text-cyan-300">{receipt.validUntil}</span>
              </div>
            )}

            {!isPlanSummary && !isAttendance && !isAttendanceCancel && receipt.amount !== undefined && (
              <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                <span className="text-slate-300 font-bold">Amount Paid ({receipt.mode})</span>
                <span className="text-base font-extrabold text-emerald-400">
                  ₹{Number(receipt.amount).toLocaleString()}
                </span>
              </div>
            )}

            {isAttendance && (
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
                <label className="text-slate-300 font-bold flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-emerald-400" /> Choose Time (IST)
                </label>
                <input
                  type="time"
                  value={attendanceTime}
                  onChange={(e) => setAttendanceTime(e.target.value)}
                  className="bg-[#0b1418] border border-emerald-500/40 rounded-lg px-2.5 py-1 text-xs font-bold text-emerald-300 focus:outline-none focus:border-emerald-400"
                />
              </div>
            )}
          </div>

          {/* Notice badge */}
          <div
            className={`flex items-center gap-2 px-3 py-2 rounded-xl border ${
              requireSendToSave
                ? 'bg-amber-500/10 border-amber-500/30'
                : 'bg-emerald-500/10 border-emerald-500/20'
            }`}
          >
            <CheckCircle2
              className={`w-3.5 h-3.5 flex-shrink-0 ${
                requireSendToSave ? 'text-amber-400' : 'text-emerald-400'
              }`}
            />
            <span
              className={`text-[10px] font-semibold ${
                requireSendToSave ? 'text-amber-300' : 'text-emerald-300'
              }`}
            >
              {isAttendanceCancel && requireSendToSave
                ? 'Mandatory WhatsApp notice: Click "Send on WhatsApp & Remove" to inform the member and delete this mistaken entry. Cancelling keeps it.'
                : isAttendance && requireSendToSave
                ? 'Mandatory WhatsApp check: Click "Send via WhatsApp & Mark" to save attendance. Cancelling will NOT mark attendance.'
                : requireSendToSave
                ? 'Review receipt before saving. Click "Send via WhatsApp" to send & complete save — closing will cancel without saving.'
                : 'Receipt ready to send via WhatsApp or download as PDF.'}
            </span>
          </div>

          {/* WhatsApp Message Preview */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                WhatsApp Message Preview
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
              >
                {copied ? <CheckCircle2 className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copied ? 'Copied' : 'Copy Text'}
              </button>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-[11px] leading-relaxed text-slate-300 bg-[#060b0e] border border-slate-800 rounded-xl p-3 max-h-44 overflow-y-auto">
              {formattedMessage}
            </pre>
          </div>

          {/* PDF / Email feedback */}
          {emailSuccess && (
            <div className="p-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold">
              {emailSuccess}
            </div>
          )}
          {pdfError && (
            <div className="p-2 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[11px] font-semibold">
              {pdfError}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            {/* Download, Share PDF, & Email Buttons */}
            {!isPlanSummary && !isAttendance && !isAttendanceCancel && (
              <div className={`grid gap-2 ${!requireSendToSave ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2'}`}>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={isDownloadingPdf || isSending}
                  className="py-2.5 px-3 bg-[#060b0e] hover:bg-slate-900 border border-cyan-500/30 text-cyan-300 font-bold rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  {isDownloadingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  {isDownloadingPdf ? 'Generating...' : 'Download PDF'}
                </button>
                <button
                  type="button"
                  onClick={handleSharePdf}
                  disabled={isDownloadingPdf || isSending}
                  className="py-2.5 px-3 bg-[#060b0e] hover:bg-slate-900 border border-emerald-500/30 text-emerald-300 font-bold rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5 disabled:opacity-60"
                  title="One-tap share PDF directly to WhatsApp on mobile"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Share PDF
                </button>
                {!requireSendToSave && (
                  <button
                    type="button"
                    onClick={handleSendEmail}
                    disabled={isSendingEmail || isSending}
                    className="col-span-2 sm:col-span-1 py-2.5 px-3 bg-[#060b0e] hover:bg-slate-900 border border-violet-500/30 text-violet-300 font-bold rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5 disabled:opacity-60"
                    title={receipt.recipientEmail ? `Send PDF to ${receipt.recipientEmail}` : 'Add email on member to send'}
                  >
                    {isSendingEmail ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Mail className="w-3.5 h-3.5" />
                    )}
                    {isSendingEmail ? 'Sending...' : 'Send Email'}
                  </button>
                )}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSending}
                className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl text-xs transition-colors disabled:opacity-60"
              >
                {requireSendToSave ? 'Cancel' : 'Close'}
              </button>
              <button
                type="button"
                onClick={handleSendWhatsApp}
                disabled={isSending}
                className="flex-1 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-[#060b0e] font-extrabold rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-500/20 disabled:opacity-60"
              >
                {isSending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}{' '}
                {isSending
                  ? 'Saving & Sending...'
                  : isAttendanceCancel
                  ? 'Send on WhatsApp & Remove'
                  : isAttendance
                  ? 'Send on WhatsApp & Mark'
                  : isPlanSummary
                  ? 'Send Active Plan'
                  : isWelcome
                  ? 'Send Greeting on WhatsApp'
                  : 'Send via WhatsApp'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
