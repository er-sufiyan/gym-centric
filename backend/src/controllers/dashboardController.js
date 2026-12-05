const crypto = require('crypto');
const Gym = require('../models/Gym');
const GymPlan = require('../models/GymPlan');
const Member = require('../models/Member');
const Payment = require('../models/Payment');
const SaasPayment = require('../models/SaasPayment');
const GymLedgerEntry = require('../models/GymLedgerEntry');
const PlatformSettings = require('../models/PlatformSettings');
const AuditLog = require('../models/AuditLog');
const Attendance = require('../models/Attendance');
const {
  TRASH_RETENTION_DAYS,
  TRASH_RETENTION_MS,
  getStartOfMonthDate,
  getEndOfMonthDate,
  permanentlyDeleteMembers,
  runRetentionCleanup,
  maybeRunRetentionCleanup
} = require('../services/cleanupService');
// Heavy PDF/ImageKit/Email modules are lazy-loaded in the handlers that use them to speed up serverless cold starts.

async function getPlatformSettingsPayload() {
  const settings = await PlatformSettings.findOne({ key: 'default' });
  const supportWhatsApp = (settings?.supportWhatsApp || process.env.PLATFORM_WHATSAPP_NUMBER || '').trim();
  return { supportWhatsApp };
}

function formatDisplayDate(date) {
  if (!date) return '';
  return new Date(date)
    .toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    .replace(/ /g, '-');
}

/**
 * Send a raw binary PDF buffer with headers hardened for serverless/CDN proxies.
 */
function sendPdfBufferResponse(res, pdfBuffer, fileName) {
  const safeName = String(fileName || 'document.pdf').replace(/"/g, '');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.setHeader('Content-Length', pdfBuffer.length);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
  return res.status(200).end(pdfBuffer);
}

function calcDaysLeft(targetDate) {
  if (!targetDate) return 0;
  const diff = new Date(targetDate).getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

function getInitials(name = '') {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || 'GY'
  );
}

function serializeGym(g) {
  const isSubscriptionActive =
    g.status !== 'BLOCKED' && Boolean(g.validUntil) && new Date(g.validUntil) >= new Date();
  return {
    id: String(g._id),
    gymName: g.gymName,
    ownerName: g.ownerName,
    phone: g.phone,
    email: g.email || '',
    city: g.city || 'India',
    address: g.address || g.city || 'India',
    joinedDate: formatDisplayDate(g.joinedDate || g.createdAt),
    logoInitial: getInitials(g.gymName),
    saasPlan: g.saasPlan,
    attendanceQrToken: g.attendanceQrToken || '',
    validUntil: formatDisplayDate(g.validUntil),
    daysLeft: calcDaysLeft(g.validUntil),
    status: g.status,
    isSubscriptionActive
  };
}

const LEGACY_DUMMY_PHOTO_URLS = new Set([
  'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&h=150&fit=crop&crop=faces',
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&h=150&fit=crop&crop=faces'
]);

function sanitizeMemberPhotoUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || LEGACY_DUMMY_PHOTO_URLS.has(trimmed)) return '';
  return trimmed;
}

function getIstDateKey(date = new Date()) {
  return new Date(date).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function getIstCalendarMonthRange(referenceDate = new Date()) {
  const dateKey = getIstDateKey(referenceDate);
  const [yearStr, monthStr, dayStr] = dateKey.split('-');
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;
  const day = Number(dayStr);
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();

  const monthStartDate = new Date(Date.UTC(year, monthIndex, 1));
  const monthEndDate = new Date(Date.UTC(year, monthIndex, lastDay));
  const nextMonthStartDate = new Date(Date.UTC(year, monthIndex + 1, 1));

  const monthLabel = monthStartDate.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC'
  });
  const shortLabel = monthStartDate.toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  });
  const monthStartLabel = monthStartDate.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  });
  const monthEndLabel = monthEndDate.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  });
  const nextMonthStartLabel = nextMonthStartDate.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  });

  return {
    todayKey: dateKey,
    year,
    month: monthIndex + 1,
    lastDay,
    daysUntilReset: Math.max(0, lastDay - day),
    monthStartKey: `${yearStr}-${monthStr}-01`,
    monthEndKey: `${yearStr}-${monthStr}-${String(lastDay).padStart(2, '0')}`,
    monthLabel,
    shortLabel,
    monthStartLabel,
    monthEndLabel,
    nextMonthStartLabel
  };
}

function formatAttendanceTime(date = new Date()) {
  return new Date(date).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

function formatDurationMinutes(startDate, endDate) {
  if (!startDate || !endDate) return '';
  const diffMs = new Date(endDate).getTime() - new Date(startDate).getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) return '';
  const totalMins = Math.max(1, Math.round(diffMs / 60000));
  if (totalMins < 60) return `${totalMins}m`;
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

function formatAttendanceDayName(date = new Date()) {
  return new Date(date).toLocaleDateString('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short'
  });
}

function getIstHour(date = new Date()) {
  const hourStr = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hour12: false
  }).format(new Date(date));
  return Number(hourStr) % 24;
}

function evaluateShiftWindow(memberShift = 'MORNING', checkedInAt = new Date()) {
  const hour = getIstHour(checkedInAt);
  const shift = String(memberShift || 'MORNING').toUpperCase();
  if (shift === 'MORNING' && (hour >= 13 || hour < 4)) {
    return {
      shiftMismatch: true,
      shiftWarning: `Morning shift member checked in during Evening hours (${formatAttendanceTime(checkedInAt)})`
    };
  }
  if (shift === 'EVENING' && hour >= 4 && hour < 13) {
    return {
      shiftMismatch: true,
      shiftWarning: `Evening shift member checked in during Morning hours (${formatAttendanceTime(checkedInAt)})`
    };
  }
  return { shiftMismatch: false, shiftWarning: '' };
}

function shiftIstDateKey(dateKey, deltaDays) {
  const [y, m, d] = String(dateKey || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function diffIstDateKeys(fromKey, toKey) {
  const [fy, fm, fd] = String(fromKey || '').split('-').map(Number);
  const [ty, tm, td] = String(toKey || '').split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return 0;
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  return Math.round((toMs - fromMs) / (24 * 60 * 60 * 1000));
}

function formatHourSlotLabel(hour) {
  const fmt = (h) => {
    const normalized = ((h % 24) + 24) % 24;
    if (normalized === 0) return '12 AM';
    if (normalized < 12) return `${normalized} AM`;
    if (normalized === 12) return '12 PM';
    return `${normalized - 12} PM`;
  };
  return `${fmt(hour)}–${fmt(hour + 1)}`;
}

function buildHourlyRushStats(grantedDocs = []) {
  const buckets = new Map();
  // Seed prime gym operating hours 5 AM .. 10 PM so chart always displays continuous timeline
  for (let h = 5; h <= 22; h += 1) {
    buckets.set(h, { hour: h, label: formatHourSlotLabel(h), count: 0, morningCount: 0, eveningCount: 0 });
  }

  grantedDocs.forEach((doc) => {
    const h = getIstHour(doc.checkedInAt);
    if (!buckets.has(h)) {
      buckets.set(h, { hour: h, label: formatHourSlotLabel(h), count: 0, morningCount: 0, eveningCount: 0 });
    }
    const item = buckets.get(h);
    item.count += 1;
    if (doc.shift === 'EVENING') item.eveningCount += 1;
    else item.morningCount += 1;
  });

  const hourlyStats = Array.from(buckets.values()).sort((a, b) => a.hour - b.hour);
  let peakHour = null;
  hourlyStats.forEach((slot) => {
    if (slot.count > 0 && (!peakHour || slot.count > peakHour.count)) {
      peakHour = { hour: slot.hour, label: slot.label, count: slot.count };
    }
  });

  return { hourlyStats, peakHour };
}

function inferPlanDurationDays(member, planDurationLookup = {}) {
  if (Number(member.planDurationDays) > 0) return Number(member.planDurationDays);
  const name = String(member.planName || '').trim();
  if (name && Number(planDurationLookup[name]) > 0) return Number(planDurationLookup[name]);
  const lower = name.toLowerCase();
  const yrMatch = lower.match(/(\d+)\s*(year|yr)/);
  if (yrMatch) return Number(yrMatch[1]) * 365;
  const moMatch = lower.match(/(\d+)\s*(month|mo)/);
  if (moMatch) return Number(moMatch[1]) * 30;
  const dayMatch = lower.match(/(\d+)\s*(day|d\b)/);
  if (dayMatch) return Number(dayMatch[1]);
  return 30;
}

function computeMemberAttendanceSummary(m, memberAttendanceLogs = [], planDurationLookup = {}) {
  const durationDays = inferPlanDurationDays(m, planDurationLookup);
  const expiry = m.expiryDate ? new Date(m.expiryDate) : new Date();
  const admitted = new Date(m.admittedDate || m.createdAt || Date.now());
  const msPerDay = 24 * 60 * 60 * 1000;

  let planStart;
  if (m.planStartedAt && new Date(m.planStartedAt).getTime() < expiry.getTime()) {
    planStart = new Date(m.planStartedAt);
  } else if (admitted.getTime() < expiry.getTime()) {
    const spanFromAdmitted = Math.round((expiry.getTime() - admitted.getTime()) / msPerDay);
    planStart = spanFromAdmitted <= durationDays + 2 ? admitted : new Date(expiry.getTime() - durationDays * msPerDay);
  } else {
    planStart = new Date(expiry.getTime() - durationDays * msPerDay);
  }

  const totalSpanDays = Math.max(1, Math.round((expiry.getTime() - planStart.getTime()) / msPerDay));
  const totalPlanMonths = durationDays <= 35 ? 1 : Math.max(1, Math.round(durationDays / 30));
  const nowMs = Date.now();
  const daysSinceStart = Math.floor((nowMs - planStart.getTime()) / msPerDay);
  const activeMonthIdx = Math.max(
    0,
    Math.min(totalPlanMonths - 1, Math.floor(Math.max(0, daysSinceStart) / 30))
  );

  const planStartKey = getIstDateKey(planStart);
  const planEndKey = getIstDateKey(expiry);
  const todayKey = getIstDateKey();

  const grantedLogs = (Array.isArray(memberAttendanceLogs) ? memberAttendanceLogs : []).filter(
    (l) => !l.status || l.status === 'GRANTED'
  );

  const todayLogs = grantedLogs.filter((l) => l.dateKey === todayKey);
  const planLogs = grantedLogs.filter((l) => l.dateKey >= planStartKey && l.dateKey <= planEndKey);

  const months = Array.from({ length: totalPlanMonths }, (_, idx) => {
    const mStart = new Date(planStart.getTime() + idx * 30 * msPerDay);
    const rawEnd = new Date(planStart.getTime() + (idx + 1) * 30 * msPerDay);
    const mEnd = idx === totalPlanMonths - 1 || rawEnd.getTime() > expiry.getTime() ? expiry : rawEnd;
    const mDays = Math.max(1, Math.round((mEnd.getTime() - mStart.getTime()) / msPerDay));
    const mStartKey = getIstDateKey(mStart);
    const mEndKey = getIstDateKey(mEnd);
    const mLogs = grantedLogs.filter((l) => l.dateKey >= mStartKey && l.dateKey <= mEndKey);
    const mDaysCame = new Set(mLogs.map((l) => l.dateKey)).size;

    let monthStatus = 'UPCOMING';
    if (idx < activeMonthIdx || (nowMs > expiry.getTime() && idx === activeMonthIdx)) {
      monthStatus = 'COMPLETED';
    } else if (idx === activeMonthIdx) {
      monthStatus = 'CURRENT';
    }

    return {
      monthIndex: idx + 1,
      label: `Month ${idx + 1}`,
      startDate: formatDisplayDate(mStart),
      endDate: formatDisplayDate(mEnd),
      startKey: mStartKey,
      endKey: mEndKey,
      daysInMonth: mDays,
      daysCame: mDaysCame,
      totalScans: mLogs.length,
      status: monthStatus,
      history: monthStatus === 'UPCOMING' ? [] : mLogs
    };
  });

  const currentMonth = months[activeMonthIdx] || months[0];
  const daysAttendedInPlan = new Set(planLogs.map((l) => l.dateKey)).size;

  // Consecutive check-in streak & absence gap
  const attendedSet = new Set(planLogs.map((l) => l.dateKey));
  const yesterdayKey = shiftIstDateKey(todayKey, -1);
  let streakCursor = attendedSet.has(todayKey)
    ? todayKey
    : attendedSet.has(yesterdayKey)
    ? yesterdayKey
    : '';
  let currentStreak = 0;
  while (streakCursor && attendedSet.has(streakCursor) && currentStreak < 366) {
    currentStreak += 1;
    streakCursor = shiftIstDateKey(streakCursor, -1);
  }

  const sortedAttendedKeys = Array.from(attendedSet).sort();
  const lastCheckInDateKey = sortedAttendedKeys.length > 0 ? sortedAttendedKeys[sortedAttendedKeys.length - 1] : '';
  const absenceAnchorKey = lastCheckInDateKey || planStartKey;
  const daysSinceLastAttendance = Math.max(0, diffIstDateKeys(absenceAnchorKey, todayKey));

  return {
    todayLogs,
    summary: {
      planName: m.planName,
      admittedDate: formatDisplayDate(admitted),
      planStartDate: formatDisplayDate(planStart),
      planEndDate: formatDisplayDate(expiry),
      planDurationDays: durationDays,
      todayKey,
      currentMonthIndex: currentMonth.monthIndex,
      totalPlanMonths,
      cycleStartDate: currentMonth.startDate,
      cycleEndDate: currentMonth.endDate,
      cycleDays: currentMonth.daysInMonth,
      daysAttendedInMonth: currentMonth.daysCame,
      totalScansInMonth: currentMonth.totalScans,
      daysAttendedInPlan,
      currentStreak,
      lastCheckInDate: lastCheckInDateKey ? formatDisplayDate(new Date(`${lastCheckInDateKey}T00:00:00+05:30`)) : '',
      daysSinceLastAttendance,
      isAbsentAlert: daysSinceLastAttendance >= 7,
      history: currentMonth.history,
      months
    }
  };
}

function serializeMember(m, memberAttendanceLogs = [], planDurationLookup = {}) {
  const daysLeft = calcDaysLeft(m.expiryDate);
  let effectiveStatus = m.status || 'ACTIVE';
  if (effectiveStatus === 'ACTIVE' && daysLeft <= 0) {
    effectiveStatus = 'EXPIRED';
  } else if (effectiveStatus === 'EXPIRED' && daysLeft > 0) {
    // Legacy manually-deactivated records had status='EXPIRED' even with days left
    effectiveStatus = 'INACTIVE';
  }

  const lastInteract = m.lastInteractionDate || m.updatedAt || m.createdAt;
  const daysSinceInteraction = Math.max(0, Math.floor((Date.now() - new Date(lastInteract).getTime()) / (1000 * 60 * 60 * 24)));
  const isActuallyExpired = effectiveStatus === 'EXPIRED' && daysLeft <= 0;
  const isLeastInteract =
    isActuallyExpired && (daysLeft <= -3 || daysSinceInteraction >= 25 || (m.totalCheckIns || 0) <= 5);

  const { todayLogs, summary } = computeMemberAttendanceSummary(m, memberAttendanceLogs, planDurationLookup);
  const latestToday = todayLogs[0] || null;

  return {
    id: String(m._id),
    gymId: String(m.gymId),
    rollNo: m.rollNo,
    name: m.name,
    phone: m.phone,
    email: m.email || '',
    photoUrl: sanitizeMemberPhotoUrl(m.photoUrl),
    admittedDate: formatDisplayDate(m.admittedDate || m.createdAt),
    shift: m.shift,
    planName: m.planName,
    planPrice: m.planPrice,
    planDurationDays: summary.planDurationDays,
    expiryDate: formatDisplayDate(m.expiryDate),
    daysLeft,
    status: effectiveStatus,
    lastInteractionDate: formatDisplayDate(lastInteract),
    daysSinceInteraction,
    totalCheckIns: m.totalCheckIns || 0,
    todayCheckedIn: todayLogs.length > 0,
    todayCheckInTime: latestToday?.timeLabel || '',
    todayCheckOutTime: latestToday?.checkOutTimeLabel || '',
    todayDurationLabel: latestToday?.durationLabel || '',
    todaySessionStatus:
      todayLogs.length === 0
        ? 'NOT_MARKED'
        : latestToday?.checkedOutAt
        ? 'CHECKED_OUT'
        : 'IN_GYM',
    todayCheckInSource: latestToday?.source || '',
    todayAttendance: todayLogs,
    currentStreak: summary.currentStreak,
    daysSinceLastAttendance: summary.daysSinceLastAttendance,
    isAbsentAlert: summary.isAbsentAlert,
    attendanceSummary: summary,
    isLeastInteract,
    lastReminderMilestone: m.lastReminderMilestone || null,
    lastReminderSentAt: m.lastReminderSentAt ? formatDisplayDate(m.lastReminderSentAt) : '',
    uniqueQrCode: m.uniqueQrCode || `GYM-${String(m.gymId).slice(-4)}-${m.rollNo}`,
    rank: m.rank || null
  };
}

function serializeTrashedMember(m) {
  const deletedMs = m.deletedAt ? new Date(m.deletedAt).getTime() : Date.now();
  const purgeMs = deletedMs + TRASH_RETENTION_MS;
  const msLeft = Math.max(0, purgeMs - Date.now());
  const trashDaysLeft = Math.ceil(msLeft / (24 * 60 * 60 * 1000));
  return {
    id: String(m._id),
    rollNo: m.rollNo,
    name: m.name,
    phone: m.phone,
    email: m.email || '',
    photoUrl: m.photoUrl || '',
    shift: m.shift,
    planName: m.planName,
    planPrice: m.planPrice,
    status: m.status,
    deletedAt: formatDisplayDate(new Date(deletedMs)),
    deletedAtIso: new Date(deletedMs).toISOString(),
    permanentDeleteAt: formatDisplayDate(new Date(purgeMs)),
    trashDaysLeft
  };
}

function serializePlan(p) {
  return {
    id: String(p._id),
    name: p.name,
    price: p.price,
    durationDays: p.durationDays
  };
}

function serializePayment(p) {
  return {
    id: String(p._id),
    receiptNo: p.receiptNo || `RCP-${String(p._id).slice(-4).toUpperCase()}`,
    memberId: String(p.memberId),
    memberName: p.memberName,
    rollNo: p.rollNo,
    amount: p.amount,
    mode: p.mode,
    planName: p.planName || p.notes,
    date: formatDisplayDate(p.paymentDate || p.createdAt)
  };
}

function serializeSaasPayment(p) {
  return {
    id: String(p._id),
    gymId: String(p.gymId),
    gymName: p.gymName,
    ownerName: p.ownerName,
    amount: p.amount,
    mode: p.mode,
    date: formatDisplayDate(p.paymentDate || p.createdAt),
    invoiceNo: p.invoiceNo,
    notes: p.notes
  };
}

/**
 * Compute Super Admin per-gym member counts and 8-day active trend inside MongoDB
 * so /bootstrap never pulls 10,000+ member documents into Node memory.
 */
async function computeSuperAdminMemberSummary(gymDocs, now) {
  const msPerDay = 24 * 60 * 60 * 1000;
  const sevenDaysLater = new Date(now.getTime() + 7 * msPerDay);

  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const trendDays = Array.from({ length: 8 }, (_, idx) => {
    const day = new Date(todayStart);
    day.setDate(todayStart.getDate() - (7 - idx));
    const dayEnd = new Date(day);
    dayEnd.setHours(23, 59, 59, 999);
    return {
      key: `day_${idx}`,
      label: day.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
      day,
      dayEnd
    };
  });

  const activeGymObjectIds = gymDocs.filter((g) => g.status === 'ACTIVE').map((g) => g._id);
  const trendGroupSpec = { _id: null };
  trendDays.forEach((td) => {
    trendGroupSpec[td.key] = {
      $sum: {
        $cond: [
          {
            $and: [
              { $lte: [{ $ifNull: ['$admittedDate', '$createdAt'] }, td.dayEnd] },
              { $gte: ['$expiryDate', td.day] }
            ]
          },
          1,
          0
        ]
      }
    };
  });

  const [statsRows, trendAggRows] = await Promise.all([
    Member.aggregate([
      { $match: { isDeleted: { $ne: true } } },
      {
        $group: {
          _id: '$gymId',
          total: { $sum: 1 },
          active: {
            $sum: {
              $cond: [
                { $and: [{ $eq: ['$status', 'ACTIVE'] }, { $gt: ['$expiryDate', now] }] },
                1,
                0
              ]
            }
          },
          expiring: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$status', 'ACTIVE'] },
                    { $gt: ['$expiryDate', now] },
                    { $lte: ['$expiryDate', sevenDaysLater] }
                  ]
                },
                1,
                0
              ]
            }
          },
          blocked: {
            $sum: {
              $cond: [
                { $or: [{ $ne: ['$status', 'ACTIVE'] }, { $lte: ['$expiryDate', now] }] },
                1,
                0
              ]
            }
          }
        }
      }
    ]),
    activeGymObjectIds.length > 0
      ? Member.aggregate([
          {
            $match: {
              gymId: { $in: activeGymObjectIds },
              isDeleted: { $ne: true },
              status: 'ACTIVE',
              expiryDate: { $gte: trendDays[0].day }
            }
          },
          { $group: trendGroupSpec }
        ])
      : Promise.resolve([])
  ]);

  const statsMap = {};
  statsRows.forEach((row) => {
    statsMap[String(row._id)] = {
      active: row.active || 0,
      expiring: row.expiring || 0,
      blocked: row.blocked || 0,
      total: row.total || 0
    };
  });

  const trendRow = trendAggRows[0] || {};
  const hasAnyMembers = statsRows.some((r) => (r.total || 0) > 0);
  const platformTrend = hasAnyMembers
    ? trendDays.map((td) => ({ label: td.label, value: trendRow[td.key] || 0 }))
    : [];

  return { statsMap, platformTrend };
}

/**
 * GET /api/dashboard/bootstrap
 */
exports.getBootstrapData = async (req, res) => {
  try {
    const platformSettings = await getPlatformSettingsPayload();

    // Unauthenticated visitors only confirm DB status without exposing tenant/member records
    if (!req.gym) {
      return res.status(200).json({
        success: true,
        authenticated: false,
        data: {
          gyms: [],
          plansByGym: {},
          membersByGym: {},
          trashedMembersByGym: {},
          memberStatsByGym: {},
          memberPaymentsByGym: {},
          gymLedgerByGym: {},
          saasPayments: [],
          platformTrend: [],
          platformSettings
        }
      });
    }

    await maybeRunRetentionCleanup();

    const oneYearAgo = new Date();
    oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

    const now = new Date();
    const startOfMonth = getStartOfMonthDate(now);

    const isSuperAdmin = req.gym.role === 'SUPER_ADMIN';
    const gymFilter = isSuperAdmin ? { role: { $ne: 'SUPER_ADMIN' } } : { _id: req.gym._id };
    const scopedFilter = isSuperAdmin ? {} : { gymId: req.gym._id };

    const [gymDocs, planDocs, memberDocs, paymentDocs, ledgerDocs, saasDocs, yearlyAttendanceDocs] = await Promise.all([
      Gym.find(gymFilter).sort({ createdAt: 1 }).lean(),
      isSuperAdmin ? Promise.resolve([]) : GymPlan.find(scopedFilter).sort({ createdAt: 1 }).lean(),
      isSuperAdmin
        ? Promise.resolve([])
        : Member.find(scopedFilter).sort({ createdAt: -1 }).lean(),
      isSuperAdmin
        ? Promise.resolve([])
        : Payment.find({ ...scopedFilter, paymentDate: { $gte: oneYearAgo } }).sort({ paymentDate: -1 }).lean(),
      isSuperAdmin
        ? Promise.resolve([])
        : GymLedgerEntry.find({ ...scopedFilter, paymentDate: { $gte: startOfMonth } }).sort({ paymentDate: -1 }).lean(),
      isSuperAdmin
        ? SaasPayment.find({ paymentDate: { $gte: oneYearAgo } }).sort({ paymentDate: -1 }).lean()
        : Promise.resolve([]),
      isSuperAdmin || req.gym.saasPlan !== 'PRO+'
        ? Promise.resolve([])
        : Attendance.find({ ...scopedFilter, checkedInAt: { $gte: oneYearAgo }, status: 'GRANTED' })
            .select('memberId gymId memberName rollNo phone shift planName dateKey checkedInAt checkedOutAt source checkOutSource status shiftMismatch shiftWarning reason')
            .sort({ checkedInAt: -1 })
            .lean()
    ]);

    const attendanceByMember = {};
    yearlyAttendanceDocs.forEach((a) => {
      const mId = String(a.memberId);
      if (!attendanceByMember[mId]) attendanceByMember[mId] = [];
      attendanceByMember[mId].push(serializeAttendance(a));
    });

    const planDurationLookup = {};
    planDocs.forEach((p) => {
      planDurationLookup[p.name] = p.durationDays;
    });

    const gyms = gymDocs.map(serializeGym);
    const plansByGym = {};
    const membersByGym = {};
    const trashedMembersByGym = {};
    const memberStatsByGym = {};
    const memberPaymentsByGym = {};
    const gymLedgerByGym = {};

    gyms.forEach((g) => {
      plansByGym[g.id] = [];
      membersByGym[g.id] = [];
      trashedMembersByGym[g.id] = [];
      memberStatsByGym[g.id] = { active: 0, expiring: 0, blocked: 0, total: 0 };
      memberPaymentsByGym[g.id] = [];
      gymLedgerByGym[g.id] = [];
    });

    planDocs.forEach((p) => {
      const gId = String(p.gymId);
      if (!plansByGym[gId]) plansByGym[gId] = [];
      plansByGym[gId].push(serializePlan(p));
    });

    const trashedMemberIds = new Set();
    let platformTrend = [];
    if (isSuperAdmin) {
      const summary = await computeSuperAdminMemberSummary(gymDocs, now);
      Object.entries(summary.statsMap).forEach(([gId, stats]) => {
        memberStatsByGym[gId] = stats;
      });
      platformTrend = summary.platformTrend;
    } else {
      memberDocs.forEach((m) => {
        const gId = String(m.gymId);
        if (m.isDeleted) {
          trashedMemberIds.add(String(m._id));
          if (!trashedMembersByGym[gId]) trashedMembersByGym[gId] = [];
          trashedMembersByGym[gId].push(serializeTrashedMember(m));
          return;
        }

        if (!memberStatsByGym[gId]) {
          memberStatsByGym[gId] = { active: 0, expiring: 0, blocked: 0, total: 0 };
        }

        const daysLeft = calcDaysLeft(m.expiryDate);
        const isExpiredOrBlocked = m.status !== 'ACTIVE' || daysLeft <= 0;
        memberStatsByGym[gId].total += 1;
        if (isExpiredOrBlocked) {
          memberStatsByGym[gId].blocked += 1;
        } else {
          memberStatsByGym[gId].active += 1;
          if (daysLeft <= 7) {
            memberStatsByGym[gId].expiring += 1;
          }
        }

        if (!membersByGym[gId]) membersByGym[gId] = [];
        membersByGym[gId].push(serializeMember(m, attendanceByMember[String(m._id)] || [], planDurationLookup));
      });

      Object.keys(trashedMembersByGym).forEach((gId) => {
        trashedMembersByGym[gId].sort(
          (a, b) => new Date(b.deletedAtIso).getTime() - new Date(a.deletedAtIso).getTime()
        );
      });
    }

    paymentDocs.forEach((p) => {
      if (trashedMemberIds.has(String(p.memberId))) return;
      const gId = String(p.gymId);
      if (!memberPaymentsByGym[gId]) memberPaymentsByGym[gId] = [];
      memberPaymentsByGym[gId].push(serializePayment(p));
    });

    ledgerDocs.forEach((p) => {
      if (trashedMemberIds.has(String(p.memberId))) return;
      const gId = String(p.gymId);
      if (!gymLedgerByGym[gId]) gymLedgerByGym[gId] = [];
      gymLedgerByGym[gId].push(serializePayment(p));
    });

    const saasPayments = saasDocs.map(serializeSaasPayment);

    return res.status(200).json({
      success: true,
      data: {
        gyms,
        plansByGym,
        membersByGym,
        trashedMembersByGym,
        memberStatsByGym,
        memberPaymentsByGym,
        gymLedgerByGym,
        saasPayments,
        platformTrend,
        platformSettings
      }
    });
  } catch (error) {
    console.error('[Bootstrap Error]:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/dashboard/superadmin/gyms
 */
exports.createGymOwner = async (req, res) => {
  try {
    const {
      gymName,
      ownerName,
      phone,
      email,
      city,
      address,
      saasPlan = 'PRO',
      duration = '1_MONTH',
      paymentMode = 'UPI',
      password
    } = req.body || {};

    const cleanGymName = String(gymName || '').trim();
    const cleanOwnerName = String(ownerName || '').trim();
    const cleanPhone = String(phone || '').trim();
    const last10 = cleanPhone.replace(/\D/g, '').slice(-10);
    const cleanEmail = String(email || '').trim().toLowerCase();

    if (!cleanGymName || !cleanOwnerName || last10.length < 10) {
      return res.status(400).json({
        success: false,
        message: 'Gym Name, Owner Name, and a valid 10-digit phone number are required.'
      });
    }

    const existing = await Gym.findOne({
      $or: [
        { phone: cleanPhone },
        { phone: { $regex: `${last10.split('').join('[\\s-]*')}$` } }
      ]
    });
    if (existing) {
      return res.status(400).json({ success: false, message: 'A gym with this phone number already exists' });
    }

    if (cleanEmail) {
      const escapedEmail = cleanEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const existingEmail = await Gym.findOne({ email: { $regex: `^${escapedEmail}$`, $options: 'i' } });
      if (existingEmail) {
        return res.status(400).json({ success: false, message: 'A gym with this email already exists' });
      }
    }

    const formattedPhone = `+91 ${last10.slice(0, 5)} ${last10.slice(5)}`;
    const durationMap = { '10_DAYS': 10, '1_MONTH': 30, '3_MONTHS': 90, '6_MONTHS': 180, '1_YEAR': 365 };
    const priceMap = {
      BASE: { '10_DAYS': 0, '1_MONTH': 2000, '3_MONTHS': 5000, '6_MONTHS': 10000, '1_YEAR': 18000 },
      PRO: { '10_DAYS': 0, '1_MONTH': 3000, '3_MONTHS': 8000, '6_MONTHS': 15000, '1_YEAR': 26000 },
      'PRO+': { '10_DAYS': 0, '1_MONTH': 5000, '3_MONTHS': 12500, '6_MONTHS': 22500, '1_YEAR': 40000 }
    };
    const resolvedPlan = ['BASE', 'PRO', 'PRO+'].includes(saasPlan) ? saasPlan : 'PRO';
    const resolvedMode = String(paymentMode).toUpperCase() === 'CASH' ? 'CASH' : 'UPI';

    const days = durationMap[duration] || 30;
    const amount = priceMap[resolvedPlan]?.[duration] ?? 2000;
    const validUntil = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    const resolvedPassword =
      password && String(password).length >= 6
        ? String(password)
        : `otp_${last10}_${crypto.randomBytes(4).toString('hex')}`;

    const gym = await Gym.create({
      gymName: cleanGymName,
      ownerName: cleanOwnerName,
      phone: formattedPhone,
      email: cleanEmail,
      city: String(city || 'India').trim(),
      address: String(address || city || 'India').trim(),
      password: resolvedPassword,
      saasPlan: resolvedPlan,
      attendanceQrToken: crypto.randomBytes(12).toString('hex'),
      validUntil,
      status: 'ACTIVE',
      joinedDate: new Date()
    });

    const invoiceNo = `INV-${Math.floor(1000 + Math.random() * 9000)}`;
    const saasPay = await SaasPayment.create({
      gymId: gym._id,
      gymName: gym.gymName,
      ownerName: gym.ownerName,
      invoiceNo,
      amount,
      mode: resolvedMode,
      notes: `New ${resolvedPlan} Onboarding (${duration.replace('_', ' ')})`,
      paymentDate: new Date()
    });

    return res.status(201).json({
      success: true,
      gym: serializeGym(gym),
      plans: [],
      initialPayment: serializeSaasPayment(saasPay)
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * PATCH /api/dashboard/superadmin/gyms/:gymId/status
 */
exports.toggleGymStatus = async (req, res) => {
  try {
    const gym = await Gym.findById(req.params.gymId);
    if (!gym) return res.status(404).json({ success: false, message: 'Gym not found' });

    gym.status = gym.status === 'ACTIVE' ? 'BLOCKED' : 'ACTIVE';
    await gym.save({ validateBeforeSave: false });

    return res.status(200).json({ success: true, gym: serializeGym(gym) });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * DELETE /api/dashboard/superadmin/gyms/:gymId
 * Permanently deletes a BLOCKED gym and ALL related members, plans, payments, ledger, and SaaS billing data
 */
exports.deleteGymOwner = async (req, res) => {
  try {
    const gym = await Gym.findById(req.params.gymId);
    if (!gym) {
      return res.status(404).json({ success: false, message: 'Gym not found' });
    }

    if (gym.status !== 'BLOCKED') {
      return res.status(400).json({
        success: false,
        message: 'Only BLOCKED gyms can be permanently deleted. Block the gym first.'
      });
    }

    const memberDocsForFiles = await Member.find({ gymId: gym._id }).select('photoFileId');
    const memberFileIds = memberDocsForFiles.map((m) => m.photoFileId).filter(Boolean);

    const { deleteImageKitFiles } = require('../services/imagekitService');
    const [membersRes, plansRes, paymentsRes, saasRes, ledgerRes] = await Promise.all([
      Member.deleteMany({ gymId: gym._id }),
      GymPlan.deleteMany({ gymId: gym._id }),
      Payment.deleteMany({ gymId: gym._id }),
      SaasPayment.deleteMany({ gymId: gym._id }),
      GymLedgerEntry.deleteMany({ gymId: gym._id }),
      Attendance.deleteMany({ gymId: gym._id }),
      memberFileIds.length > 0 ? deleteImageKitFiles(memberFileIds) : Promise.resolve()
    ]);

    await Gym.findByIdAndDelete(gym._id);

    return res.status(200).json({
      success: true,
      deletedGymId: String(gym._id),
      deletedCounts: {
        members: membersRes.deletedCount || 0,
        plans: plansRes.deletedCount || 0,
        payments: paymentsRes.deletedCount || 0,
        saasPayments: saasRes.deletedCount || 0,
        ledgerEntries: ledgerRes.deletedCount || 0
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * PUT /api/dashboard/superadmin/gyms/:gymId/plan
 */
exports.updateGymPlan = async (req, res) => {
  try {
    const { saasPlan, duration = '1_MONTH', amount = 0, paymentMode = 'UPI' } = req.body || {};
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      return res.status(400).json({ success: false, message: 'A valid non-negative amount is required.' });
    }

    const gym = await Gym.findById(req.params.gymId);
    if (!gym) return res.status(404).json({ success: false, message: 'Gym not found' });

    const resolvedPlan = ['BASE', 'PRO', 'PRO+'].includes(saasPlan) ? saasPlan : gym.saasPlan;
    const durationMap = { '10_DAYS': 10, '1_MONTH': 30, '3_MONTHS': 90, '6_MONTHS': 180, '1_YEAR': 365 };
    const safeDuration = durationMap[duration] ? duration : '1_MONTH';
    const days = durationMap[safeDuration];
    const resolvedMode = String(paymentMode).toUpperCase() === 'CASH' ? 'CASH' : 'UPI';
    const nextExpiry = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

    gym.saasPlan = resolvedPlan;
    gym.status = 'ACTIVE';
    gym.validUntil = nextExpiry;
    await gym.save({ validateBeforeSave: false });

    const invoiceNo = `INV-${Math.floor(1000 + Math.random() * 9000)}`;
    const saasPay = await SaasPayment.create({
      gymId: gym._id,
      gymName: gym.gymName,
      ownerName: gym.ownerName,
      invoiceNo,
      amount: parsedAmount,
      mode: resolvedMode,
      notes: `${resolvedPlan} Plan (${safeDuration.replace('_', ' ')})`,
      paymentDate: new Date()
    });

    return res.status(200).json({
      success: true,
      gym: serializeGym(gym),
      payment: serializeSaasPayment(saasPay)
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/dashboard/superadmin/payments
 */
exports.recordSaasPayment = async (req, res) => {
  try {
    const { gymId, amount, mode = 'UPI', notes = 'Platform Subscription Fee' } = req.body || {};
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ success: false, message: 'A valid positive payment amount is required.' });
    }
    const resolvedMode = String(mode).toUpperCase() === 'CASH' ? 'CASH' : 'UPI';

    const gym = await Gym.findById(gymId);
    if (!gym) return res.status(404).json({ success: false, message: 'Gym not found' });

    const invoiceNo = `INV-${Math.floor(1000 + Math.random() * 9000)}`;
    const tx = await SaasPayment.create({
      gymId: gym._id,
      gymName: gym.gymName,
      ownerName: gym.ownerName,
      invoiceNo,
      amount: parsedAmount,
      mode: resolvedMode,
      notes,
      paymentDate: new Date()
    });

    return res.status(201).json({ success: true, payment: serializeSaasPayment(tx) });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * DELETE /api/dashboard/superadmin/payments/:paymentId
 */
exports.deleteSaasPayment = async (req, res) => {
  try {
    await SaasPayment.deleteOne({ _id: req.params.paymentId });
    return res.status(200).json({ success: true });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/dashboard/gyms/:gymId/members
 */
exports.createMember = async (req, res) => {
  try {
    const { gymId } = req.params;
    const {
      name,
      rollNo,
      phone,
      email = '',
      shift = 'MORNING',
      paymentMode = 'CASH',
      planName,
      planPrice,
      planDurationDays = 30,
      photoUrl,
      photoFileId = '',
      receiptNo: requestedReceiptNo = ''
    } = req.body;
    const resolvedPaymentMode = String(paymentMode).toUpperCase() === 'UPI' ? 'UPI' : 'CASH';

    if (!String(name || '').trim() || !String(rollNo || '').trim() || !String(phone || '').trim()) {
      return res.status(400).json({
        success: false,
        message: 'Member name, Roll No., and Phone number are required.'
      });
    }

    const [gymDoc, currentMemberCount] = await Promise.all([
      Gym.findById(gymId).select('saasPlan'),
      Member.countDocuments({ gymId, isDeleted: { $ne: true } })
    ]);
    if (!gymDoc) {
      return res.status(404).json({ success: false, message: 'Gym not found' });
    }
    const memberLimit = gymDoc.saasPlan === 'PRO+' ? 800 : gymDoc.saasPlan === 'PRO' ? 500 : 200;
    if (currentMemberCount >= memberLimit) {
      return res.status(403).json({
        success: false,
        code: 'MEMBER_LIMIT_REACHED',
        message: `Member limit reached (${currentMemberCount}/${memberLimit} on ${gymDoc.saasPlan} Plan). Delete expired members who have not renewed for a long time to free up space.`
      });
    }

    const resolvedPlanName = String(planName || '').trim() || '1 Month Standard';
    const resolvedPlanPrice = Number(planPrice) > 0 ? Number(planPrice) : 1200;
    const resolvedDurationDays = Number(planDurationDays) > 0 ? Number(planDurationDays) : 30;

    const existingRoll = await Member.findOne({ gymId, rollNo: rollNo.trim() }).select('_id isDeleted');
    if (existingRoll) {
      return res.status(400).json({
        success: false,
        message: existingRoll.isDeleted
          ? `Roll No. #${rollNo.trim()} is in Recently Deleted (Trash). Restore them or delete them permanently from Trash first.`
          : `Roll No. #${rollNo.trim()} already exists in this gym. Please use a different Roll No.`
      });
    }

    const expiryDate = new Date(Date.now() + resolvedDurationDays * 24 * 60 * 60 * 1000);
    const now = new Date();
    const cleanedReceiptNo = String(requestedReceiptNo || '').trim();
    const receiptNo = /^RCP-[A-Z0-9-]{3,16}$/i.test(cleanedReceiptNo)
      ? cleanedReceiptNo
      : `RCP-${Math.floor(1000 + Math.random() * 9000)}`;

    const gym = await Gym.findById(gymId).select('gymName');
    const { sendBillingNotification } = require('../services/billingNotificationService');
    const notif = await sendBillingNotification({
      type: 'MEMBER_WELCOME',
      phone: phone.trim(),
      email: String(email || '').trim(),
      gymName: gym?.gymName || 'GymCentric',
      memberName: name.trim(),
      rollNo: rollNo.trim(),
      planName: resolvedPlanName,
      amount: resolvedPlanPrice,
      mode: resolvedPaymentMode,
      date: formatDisplayDate(now),
      validUntil: formatDisplayDate(expiryDate),
      receiptNo,
      shift
    });

    if (!notif.success) {
      const status = notif.whatsapp?.mode === 'INVALID_PHONE' ? 400 : 502;
      return res.status(status).json({
        success: false,
        message: `Member not saved: WhatsApp notification failed (${notif.whatsapp?.error || 'Dispatch failed'}).`
      });
    }

    const member = await Member.create({
      gymId,
      rollNo: rollNo.trim(),
      name: name.trim(),
      phone: phone.trim(),
      email: String(email || '').trim(),
      photoUrl: sanitizeMemberPhotoUrl(photoUrl),
      photoFileId: String(photoFileId || '').trim(),
      admittedDate: now,
      shift,
      planName: resolvedPlanName,
      planPrice: resolvedPlanPrice,
      planDurationDays: resolvedDurationDays,
      planStartedAt: now,
      expiryDate,
      status: 'ACTIVE',
      lastInteractionDate: now,
      totalCheckIns: 0,
      uniqueQrCode: `GYM-${gymId.slice(-4)}-${rollNo.trim()}-${Date.now()}`
    });

    const [payment, ledgerEntry] = await Promise.all([
      Payment.create({
        gymId,
        memberId: member._id,
        receiptNo,
        memberName: member.name,
        rollNo: member.rollNo,
        planName: member.planName,
        amount: resolvedPlanPrice,
        mode: resolvedPaymentMode,
        notes: member.planName,
        paymentDate: now
      }),
      GymLedgerEntry.create({
        gymId,
        memberId: member._id,
        receiptNo,
        memberName: member.name,
        rollNo: member.rollNo,
        planName: member.planName,
        amount: resolvedPlanPrice,
        mode: resolvedPaymentMode,
        paymentDate: now,
        expiresAt: getEndOfMonthDate(now)
      }),
      AuditLog.create({
        gymId,
        actorRole: req.gym?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'GYM_OWNER',
        action: 'MEMBER_CREATED',
        memberId: String(member._id),
        memberName: member.name,
        rollNo: member.rollNo,
        amount: resolvedPlanPrice,
        mode: resolvedPaymentMode,
        details: `Admitted on ${resolvedPlanName} (${resolvedDurationDays}d)`
      }).catch(() => {})
    ]);

    const [memberLogs, planDurationLookup] = await Promise.all([
      fetchMemberAttendanceLogs(gymId, member._id),
      getGymPlanDurationLookup(gymId)
    ]);

    return res.status(201).json({
      success: true,
      member: serializeMember(member, memberLogs, planDurationLookup),
      payment: serializePayment(payment),
      ledgerEntry: serializePayment(ledgerEntry),
      notification: notif.whatsapp
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(400).json({
        success: false,
        message: `Roll No. #${String(req.body?.rollNo || '').trim()} already exists in this gym. Please use a different Roll No.`
      });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * PATCH /api/dashboard/gyms/:gymId/members/:memberId/status
 */
exports.toggleMemberStatus = async (req, res) => {
  try {
    const member = await Member.findOne({ _id: req.params.memberId, gymId: req.params.gymId, isDeleted: { $ne: true } });
    if (!member) return res.status(404).json({ success: false, message: 'Member not found' });

    const isCurrentlyActive = member.status === 'ACTIVE' && new Date(member.expiryDate) > new Date();
    const nextStatus = isCurrentlyActive ? 'INACTIVE' : 'ACTIVE';
    let nextExpiryDate = member.expiryDate;
    if (nextStatus === 'ACTIVE' && new Date(member.expiryDate) < new Date()) {
      nextExpiryDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    }

    const gym = await Gym.findById(req.params.gymId).select('gymName');
    const { sendBillingNotification } = require('../services/billingNotificationService');
    const notif = await sendBillingNotification({
      type: nextStatus === 'ACTIVE' ? 'STATUS_CHANGE_ACTIVE' : 'STATUS_CHANGE_EXPIRED',
      phone: member.phone,
      email: member.email || '',
      gymName: gym?.gymName || 'GymCentric',
      memberName: member.name,
      rollNo: member.rollNo,
      planName: member.planName,
      validUntil: formatDisplayDate(nextExpiryDate)
    });

    if (!notif.success) {
      const status = notif.whatsapp?.mode === 'INVALID_PHONE' ? 400 : 502;
      return res.status(status).json({
        success: false,
        message: `Status not updated: WhatsApp notification failed (${notif.whatsapp?.error || 'Dispatch failed'}).`
      });
    }

    member.status = nextStatus;
    if (member.status === 'ACTIVE') {
      member.lastInteractionDate = new Date();
      member.expiredAt = null;
      member.lastReminderMilestone = null;
      member.lastReminderSentAt = null;
      member.expiryDate = nextExpiryDate;
    } else {
      member.expiredAt = null;
    }
    await member.save();

    if (member.status === 'ACTIVE') {
      // Clear stale paused/expired denial from today once member is reactivated
      await Attendance.deleteMany({
        gymId: req.params.gymId,
        memberId: member._id,
        dateKey: getIstDateKey(),
        status: 'DENIED'
      });
    }

    AuditLog.create({
      gymId: req.params.gymId,
      actorRole: req.gym?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'GYM_OWNER',
      action: 'STATUS_CHANGED',
      memberId: String(member._id),
      memberName: member.name,
      rollNo: member.rollNo,
      details: `Status changed to ${member.status}`
    }).catch(() => {});

    const [memberLogs, planDurationLookup] = await Promise.all([
      fetchMemberAttendanceLogs(req.params.gymId, member._id),
      getGymPlanDurationLookup(req.params.gymId)
    ]);

    return res.status(200).json({
      success: true,
      member: serializeMember(member, memberLogs, planDurationLookup),
      notification: notif.whatsapp
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * DELETE /api/dashboard/gyms/:gymId/members/:memberId
 * Soft-deletes a member into 30-day Trash by default.
 * Pass ?permanent=true to permanently delete the member & all records immediately (before 30 days).
 */
exports.deleteMember = async (req, res) => {
  try {
    const { gymId, memberId } = req.params;
    const isPermanent =
      String(req.query?.permanent || '').toLowerCase() === 'true' ||
      Boolean(req.body?.permanent);

    const actorRole = req.gym?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'GYM_OWNER';

    if (isPermanent) {
      const target = await Member.findOne({ _id: memberId, gymId })
        .select('_id gymId name rollNo photoFileId')
        .lean();
      if (!target) {
        return res.status(404).json({ success: false, message: 'Member not found' });
      }

      await permanentlyDeleteMembers([target], {
        actorRole,
        details: 'Member & all billing records permanently deleted before 30-day expiry'
      });

      return res.status(200).json({
        success: true,
        permanent: true,
        deletedMemberId: memberId
      });
    }

    const now = new Date();
    const trashed = await Member.findOneAndUpdate(
      { _id: memberId, gymId, isDeleted: { $ne: true } },
      { $set: { isDeleted: true, deletedAt: now } },
      { new: true }
    );
    if (!trashed) {
      return res.status(404).json({ success: false, message: 'Member not found' });
    }

    AuditLog.create({
      gymId,
      actorRole,
      action: 'MEMBER_TRASHED',
      memberId: String(trashed._id),
      memberName: trashed.name,
      rollNo: trashed.rollNo,
      details: `Moved to ${TRASH_RETENTION_DAYS}-day Trash (auto-deletes on ${formatDisplayDate(
        new Date(now.getTime() + TRASH_RETENTION_MS)
      )})`
    }).catch(() => {});

    return res.status(200).json({
      success: true,
      trashed: true,
      deletedMemberId: memberId,
      trashedMember: serializeTrashedMember(trashed)
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/dashboard/gyms/:gymId/members/:memberId/restore
 * Restores a member from 30-day Trash back to the active gym directory
 */
exports.restoreMember = async (req, res) => {
  try {
    const { gymId, memberId } = req.params;
    const trashed = await Member.findOne({ _id: memberId, gymId, isDeleted: true });
    if (!trashed) {
      return res.status(404).json({ success: false, message: 'Member not found in Trash.' });
    }

    const deletedMs = trashed.deletedAt ? new Date(trashed.deletedAt).getTime() : 0;
    if (deletedMs && Date.now() - deletedMs >= TRASH_RETENTION_MS) {
      await permanentlyDeleteMembers([trashed], {
        actorRole: 'SUPER_ADMIN',
        details: `Auto-deleted permanently after ${TRASH_RETENTION_DAYS}-day Trash period`
      });
      return res.status(410).json({
        success: false,
        message: `30-day Trash window expired. ${trashed.name} (#${trashed.rollNo}) was permanently deleted.`
      });
    }

    const [gymDoc, currentMemberCount] = await Promise.all([
      Gym.findById(gymId).select('saasPlan'),
      Member.countDocuments({ gymId, isDeleted: { $ne: true } })
    ]);
    if (!gymDoc) {
      return res.status(404).json({ success: false, message: 'Gym not found' });
    }
    const memberLimit = gymDoc.saasPlan === 'PRO+' ? 800 : gymDoc.saasPlan === 'PRO' ? 500 : 200;
    if (currentMemberCount >= memberLimit) {
      return res.status(403).json({
        success: false,
        code: 'MEMBER_LIMIT_REACHED',
        message: `Member limit reached (${currentMemberCount}/${memberLimit} on ${gymDoc.saasPlan} Plan). Permanently delete another member first to restore.`
      });
    }

    trashed.isDeleted = false;
    trashed.deletedAt = null;
    await trashed.save();

    AuditLog.create({
      gymId,
      actorRole: req.gym?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'GYM_OWNER',
      action: 'MEMBER_RESTORED',
      memberId: String(trashed._id),
      memberName: trashed.name,
      rollNo: trashed.rollNo,
      details: 'Member restored from 30-day Trash'
    }).catch(() => {});

    const [memberLogs, planDurationLookup] = await Promise.all([
      fetchMemberAttendanceLogs(gymId, trashed._id),
      getGymPlanDurationLookup(gymId)
    ]);

    return res.status(200).json({
      success: true,
      restoredMemberId: memberId,
      member: serializeMember(trashed, memberLogs, planDurationLookup)
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/dashboard/gyms/:gymId/plans
 */
exports.createGymPlan = async (req, res) => {
  try {
    const { name, price, durationDays = 30 } = req.body || {};
    const cleanName = String(name || '').trim();
    const parsedPrice = Number(price);
    const parsedDays = Number(durationDays);
    if (!cleanName || !Number.isFinite(parsedPrice) || parsedPrice < 0 || !Number.isFinite(parsedDays) || parsedDays < 1) {
      return res.status(400).json({
        success: false,
        message: 'Plan name, valid non-negative price, and duration (at least 1 day) are required.'
      });
    }

    const plan = await GymPlan.create({
      gymId: req.params.gymId,
      name: cleanName,
      price: parsedPrice,
      durationDays: parsedDays
    });

    return res.status(201).json({ success: true, plan: serializePlan(plan) });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * DELETE /api/dashboard/gyms/:gymId/plans/:planId
 */
exports.deleteGymPlan = async (req, res) => {
  try {
    await GymPlan.deleteOne({ _id: req.params.planId, gymId: req.params.gymId });
    return res.status(200).json({ success: true });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/dashboard/gyms/:gymId/payments
 */
exports.recordMemberPayment = async (req, res) => {
  try {
    const { gymId } = req.params;
    const {
      memberId,
      amount,
      mode = 'CASH',
      extendDays = 30,
      notes = 'Membership Renewal',
      receiptNo: requestedReceiptNo = ''
    } = req.body || {};

    const parsedAmount = Number(amount);
    const parsedExtendDays = Number(extendDays);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || !Number.isFinite(parsedExtendDays) || parsedExtendDays < 1) {
      return res.status(400).json({
        success: false,
        message: 'Valid positive fee amount and extension days (at least 1) are required.'
      });
    }
    const resolvedMode = String(mode).toUpperCase() === 'UPI' ? 'UPI' : 'CASH';

    const member = await Member.findOne({ _id: memberId, gymId, isDeleted: { $ne: true } });
    if (!member) return res.status(404).json({ success: false, message: 'Member not found' });

    const now = new Date();
    const existingExpiry = member.expiryDate ? new Date(member.expiryDate) : now;
    // Stack new plan days onto remaining active days instead of overwriting them
    const baseDate = existingExpiry.getTime() > now.getTime() ? existingExpiry : now;
    const nextExpiry = new Date(baseDate.getTime() + parsedExtendDays * 24 * 60 * 60 * 1000);
    const cleanedReceiptNo = String(requestedReceiptNo || '').trim();
    const receiptNo = /^RCP-[A-Z0-9-]{3,16}$/i.test(cleanedReceiptNo)
      ? cleanedReceiptNo
      : `RCP-${Math.floor(1000 + Math.random() * 9000)}`;

    const gym = await Gym.findById(gymId).select('gymName');
    const { sendBillingNotification } = require('../services/billingNotificationService');
    const notif = await sendBillingNotification({
      type: 'MEMBER',
      phone: member.phone,
      email: member.email || '',
      gymName: gym?.gymName || 'GymCentric',
      memberName: member.name,
      rollNo: member.rollNo,
      planName: notes,
      amount: parsedAmount,
      mode: resolvedMode,
      date: formatDisplayDate(now),
      validUntil: formatDisplayDate(nextExpiry),
      receiptNo
    });

    if (!notif.success) {
      const status = notif.whatsapp?.mode === 'INVALID_PHONE' ? 400 : 502;
      return res.status(status).json({
        success: false,
        message: `Payment not saved: WhatsApp notification failed (${notif.whatsapp?.error || 'Dispatch failed'}).`
      });
    }

    member.status = 'ACTIVE';
    member.expiredAt = null;
    member.lastReminderMilestone = null;
    member.lastReminderSentAt = null;
    member.planName = notes;
    member.planPrice = parsedAmount;
    member.planDurationDays = parsedExtendDays > 0 ? parsedExtendDays : member.planDurationDays || 30;
    member.planStartedAt = now;
    member.expiryDate = nextExpiry;
    member.lastInteractionDate = now;
    member.totalCheckIns = 0;
    await member.save();

    const [payment, ledgerEntry] = await Promise.all([
      Payment.create({
        gymId,
        memberId: member._id,
        receiptNo,
        memberName: member.name,
        rollNo: member.rollNo,
        planName: notes,
        amount: parsedAmount,
        mode: resolvedMode,
        notes,
        paymentDate: now
      }),
      GymLedgerEntry.create({
        gymId,
        memberId: member._id,
        receiptNo,
        memberName: member.name,
        rollNo: member.rollNo,
        planName: notes,
        amount: parsedAmount,
        mode: resolvedMode,
        paymentDate: now,
        expiresAt: getEndOfMonthDate(now)
      }),
      Attendance.deleteMany({ gymId, memberId: member._id }),
      AuditLog.create({
        gymId,
        actorRole: req.gym?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'GYM_OWNER',
        action: 'PAYMENT_RECORDED',
        memberId: String(member._id),
        memberName: member.name,
        rollNo: member.rollNo,
        amount: parsedAmount,
        mode: resolvedMode,
        details: `Receipt #${receiptNo} • ${notes} (+${parsedExtendDays}d) • Attendance history reset for new plan`
      }).catch(() => {})
    ]);

    return res.status(201).json({
      success: true,
      member: serializeMember(member, []),
      payment: serializePayment(payment),
      ledgerEntry: serializePayment(ledgerEntry),
      notification: notif.whatsapp
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * PUT /api/dashboard/superadmin/settings
 */
exports.updatePlatformSettings = async (req, res) => {
  try {
    const rawPhone = String(req.body?.supportWhatsApp || '').trim();
    const digits = rawPhone.replace(/\D/g, '');
    if (rawPhone && digits.length < 10) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid WhatsApp phone number (at least 10 digits with country code if outside India).'
      });
    }

    const updated = await PlatformSettings.findOneAndUpdate(
      { key: 'default' },
      { key: 'default', supportWhatsApp: rawPhone },
      { upsert: true, new: true }
    );

    return res.status(200).json({
      success: true,
      platformSettings: {
        supportWhatsApp: updated.supportWhatsApp || ''
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * PATCH /api/dashboard/gyms/:gymId/members/:memberId/reminder
 */
exports.markMemberReminderSent = async (req, res) => {
  try {
    const { gymId, memberId } = req.params;
    const milestone = String(req.body?.milestone || '').toUpperCase();
    if (!['3D', '2D', '1D', 'EXPIRED'].includes(milestone)) {
      return res.status(400).json({ success: false, message: 'Invalid reminder milestone' });
    }

    const member = await Member.findOneAndUpdate(
      { _id: memberId, gymId, isDeleted: { $ne: true } },
      { lastReminderMilestone: milestone, lastReminderSentAt: new Date() },
      { new: true }
    );
    if (!member) {
      return res.status(404).json({ success: false, message: 'Member not found' });
    }

    const [memberLogs, planDurationLookup] = await Promise.all([
      fetchMemberAttendanceLogs(gymId, member._id),
      getGymPlanDurationLookup(gymId)
    ]);
    return res.status(200).json({ success: true, member: serializeMember(member, memberLogs, planDurationLookup) });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/dashboard/gyms/:gymId/imagekit-auth
 */
exports.getImageKitAuth = async (req, res) => {
  try {
    const { getUploadAuthParams } = require('../services/imagekitService');
    const auth = getUploadAuthParams();
    return res.status(200).json({ success: true, ...auth });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

function serializeAttendance(a) {
  const todayIstKey = getIstDateKey();
  const isMissedOut = Boolean(a.status === 'GRANTED' && !a.checkedOutAt && String(a.dateKey || '') < todayIstKey);
  return {
    id: String(a._id),
    gymId: String(a.gymId),
    memberId: String(a.memberId),
    memberName: a.memberName,
    rollNo: a.rollNo,
    phone: a.phone || '',
    shift: a.shift || 'MORNING',
    planName: a.planName || '',
    dateKey: a.dateKey,
    dateLabel: formatDisplayDate(a.checkedInAt),
    dayName: formatAttendanceDayName(a.checkedInAt),
    checkedInAt: a.checkedInAt,
    checkedOutAt: a.checkedOutAt || null,
    timeLabel: formatAttendanceTime(a.checkedInAt),
    checkOutTimeLabel: a.checkedOutAt ? formatAttendanceTime(a.checkedOutAt) : '',
    durationLabel: a.checkedInAt && a.checkedOutAt ? formatDurationMinutes(a.checkedInAt, a.checkedOutAt) : '',
    isCheckedOut: Boolean(a.checkedOutAt),
    missedCheckOut: isMissedOut,
    source: a.source || 'MOBILE_QR',
    checkOutSource: a.checkOutSource || '',
    status: a.status || 'GRANTED',
    shiftMismatch: Boolean(a.shiftMismatch),
    shiftWarning: a.shiftWarning || '',
    reason: a.reason || ''
  };
}

/**
 * Ensures each member has at most one clean daily status entry per dateKey:
 * if GRANTED exists for (memberId, dateKey), suppress earlier DENIED rows from the same day.
 */
function collapseSameDayAttendanceLogs(docs = []) {
  const grantedDayKeys = new Set();
  docs.forEach((d) => {
    if (d.status === 'GRANTED') {
      grantedDayKeys.add(`${String(d.memberId)}|${d.dateKey}`);
    }
  });
  const seenDeniedDayKeys = new Set();
  return docs.filter((d) => {
    if (d.status !== 'DENIED') return true;
    const key = `${String(d.memberId)}|${d.dateKey}`;
    if (grantedDayKeys.has(key)) return false;
    if (seenDeniedDayKeys.has(key)) return false;
    seenDeniedDayKeys.add(key);
    return true;
  });
}

async function ensureGymAttendanceToken(gym) {
  if (gym.attendanceQrToken && gym.attendanceQrToken.trim()) {
    return gym.attendanceQrToken.trim();
  }
  const generated = crypto.randomBytes(12).toString('hex');
  // Atomic set-if-empty guarantees concurrent requests never overwrite an already issued entrance QR
  const updated = await Gym.findOneAndUpdate(
    {
      _id: gym._id,
      $or: [
        { attendanceQrToken: '' },
        { attendanceQrToken: null },
        { attendanceQrToken: { $exists: false } }
      ]
    },
    { $set: { attendanceQrToken: generated } },
    { new: true }
  );
  if (updated?.attendanceQrToken) {
    gym.attendanceQrToken = updated.attendanceQrToken;
    return updated.attendanceQrToken.trim();
  }
  const fresh = await Gym.findById(gym._id).select('attendanceQrToken');
  return (fresh?.attendanceQrToken || generated).trim();
}

async function getGymPlanDurationLookup(gymId) {
  const plans = await GymPlan.find({ gymId }).select('name durationDays').lean();
  const lookup = {};
  plans.forEach((p) => {
    if (p.name && Number(p.durationDays) > 0) {
      lookup[p.name] = Number(p.durationDays);
    }
  });
  return lookup;
}

async function fetchMemberAttendanceLogs(gymId, memberId) {
  const oneYearAgo = new Date();
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
  const docs = await Attendance.find({
    gymId,
    memberId,
    checkedInAt: { $gte: oneYearAgo },
    status: 'GRANTED'
  })
    .select('memberId gymId memberName rollNo shift planName dateKey checkedInAt checkedOutAt source status shiftMismatch shiftWarning reason')
    .sort({ checkedInAt: -1 })
    .lean();
  return docs.map(serializeAttendance);
}

function resolveCheckInDateTime(customTime = '') {
  const realNow = new Date();
  const dateKey = getIstDateKey(realNow);
  const match = String(customTime || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) {
    return { checkInAt: realNow, dateKey, usedCustomTime: false };
  }
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return { checkInAt: realNow, dateKey, usedCustomTime: false };
  }
  const isoStr = `${dateKey}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+05:30`;
  const parsed = new Date(isoStr);
  if (Number.isNaN(parsed.getTime())) {
    return { checkInAt: realNow, dateKey, usedCustomTime: false };
  }
  return { checkInAt: parsed, dateKey, usedCustomTime: true };
}

async function processMemberAttendanceCheckIn({
  gymId,
  gymName = 'GymCentric',
  member,
  source = 'OWNER_SCAN',
  customTime = '',
  whatsappConfirmed = false,
  action = 'IN'
}) {
  const normalizedAction = String(action || 'IN').trim().toUpperCase() === 'OUT' ? 'OUT' : 'IN';
  const { checkInAt: now, dateKey } = resolveCheckInDateTime(source === 'MOBILE_QR' ? '' : customTime);
  const daysLeft = calcDaysLeft(member.expiryDate);
  const isExpiredByDate = daysLeft <= 0;

  if (normalizedAction === 'OUT') {
    const openRecord = await Attendance.findOne({
      gymId,
      memberId: member._id,
      dateKey,
      status: 'GRANTED',
      checkedOutAt: null
    }).sort({ checkedInAt: -1 });

    if (openRecord) {
      openRecord.checkedOutAt = now;
      openRecord.checkOutSource = source;
      await openRecord.save();

      member.lastInteractionDate = new Date();
      await member.save();

      return {
        access: 'GRANTED',
        action: 'OUT',
        alreadyMarked: false,
        notCheckedIn: false,
        alreadyCheckedOut: false,
        shiftMismatch: Boolean(openRecord.shiftMismatch),
        shiftWarning: openRecord.shiftWarning || '',
        reason: `Checked out at ${formatAttendanceTime(now)}`,
        member,
        record: openRecord
      };
    }

    const closedToday = await Attendance.findOne({
      gymId,
      memberId: member._id,
      dateKey,
      status: 'GRANTED',
      checkedOutAt: { $ne: null }
    }).sort({ checkedOutAt: -1 });

    return {
      access: 'NOT_CHECKED_IN',
      action: 'OUT',
      alreadyMarked: false,
      notCheckedIn: true,
      alreadyCheckedOut: Boolean(closedToday),
      shiftMismatch: false,
      shiftWarning: '',
      reason: closedToday
        ? `You already checked out today at ${formatAttendanceTime(closedToday.checkedOutAt)} (In: ${formatAttendanceTime(closedToday.checkedInAt)}).`
        : 'You are not checked in yet. Please tap IN first when you enter the gym.',
      member,
      record: closedToday || null
    };
  }

  if (member.status !== 'ACTIVE' || isExpiredByDate) {
    if (isExpiredByDate && member.status === 'ACTIVE') {
      member.status = 'EXPIRED';
      await member.save();
    }
    const reason = member.status === 'INACTIVE' ? 'Membership Paused' : 'Membership Expired';
    const record = await Attendance.findOneAndUpdate(
      { gymId, memberId: member._id, dateKey, status: 'DENIED' },
      {
        $set: {
          memberName: member.name,
          rollNo: member.rollNo,
          phone: member.phone || '',
          shift: member.shift || 'MORNING',
          planName: member.planName || '',
          checkedInAt: now,
          source,
          status: 'DENIED',
          reason
        }
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return {
      access: 'DENIED',
      action: 'IN',
      alreadyMarked: false,
      reason,
      member,
      record
    };
  }

  // Single query for today's GRANTED check-ins replaces 3 sequential round-trips
  const todayGrantedDocs = await Attendance.find({
    gymId,
    memberId: member._id,
    dateKey,
    status: 'GRANTED'
  }).sort({ checkedInAt: -1 });

  // Enforce 1 self-check-in per calendar day (resets after 12:00 AM IST) on Mobile QR.
  // Gym owner can still grant special manual/desk override if contacted by the member.
  if (source === 'MOBILE_QR') {
    const closedTodayRecord = todayGrantedDocs.find((d) => Boolean(d.checkedOutAt));

    if (closedTodayRecord) {
      const visitedHour = getIstHour(closedTodayRecord.checkedInAt);
      const sessionPeriod = visitedHour >= 4 && visitedHour < 13 ? 'morning' : 'earlier';
      const inTime = formatAttendanceTime(closedTodayRecord.checkedInAt);
      const outTime = formatAttendanceTime(closedTodayRecord.checkedOutAt);
      const deniedMsg = `You already came today (${sessionPeriod} at ${inTime}, Out: ${outTime}). Access Denied — contact your gym owner to access again. Your session resets after 12:00 AM.`;

      const recentDenied = await Attendance.findOne({
        gymId,
        memberId: member._id,
        dateKey,
        status: 'DENIED',
        checkedInAt: { $gte: new Date(now.getTime() - 10 * 60 * 1000) }
      }).sort({ checkedInAt: -1 });

      const deniedRecord =
        recentDenied ||
        (await Attendance.create({
          gymId,
          memberId: member._id,
          memberName: member.name,
          rollNo: member.rollNo,
          phone: member.phone || '',
          shift: member.shift || 'MORNING',
          planName: member.planName || '',
          dateKey,
          checkedInAt: now,
          source,
          status: 'DENIED',
          reason: `Already came ${sessionPeriod} (${inTime})`
        }));

      return {
        access: 'DENIED',
        action: 'IN',
        alreadyMarked: false,
        alreadyVisitedToday: true,
        previousSession: {
          inTimeLabel: inTime,
          outTimeLabel: outTime,
          durationLabel: formatDurationMinutes(closedTodayRecord.checkedInAt, closedTodayRecord.checkedOutAt)
        },
        reason: deniedMsg,
        member,
        record: deniedRecord
      };
    }
  }

  // Block duplicate check-in if member already checked in today and hasn't checked out yet
  const openTodayRecord = todayGrantedDocs.find((d) => !d.checkedOutAt);

  if (openTodayRecord) {
    return {
      access: 'GRANTED',
      action: 'IN',
      alreadyMarked: true,
      reason: `You already checked in at ${formatAttendanceTime(openTodayRecord.checkedInAt)}. Tap OUT when you leave (1 check-in/day, resets at 12:00 AM).`,
      member,
      record: openTodayRecord
    };
  }

  // Prevent accidental double-tap / duplicate desk scan within 10 minutes around the check-in timestamp
  const windowStartMs = now.getTime() - 10 * 60 * 1000;
  const windowEndMs = now.getTime() + 10 * 60 * 1000;
  const recentRecord = todayGrantedDocs.find((d) => {
    const t = new Date(d.checkedInAt).getTime();
    return t >= windowStartMs && t <= windowEndMs;
  });

  if (recentRecord) {
    return {
      access: 'GRANTED',
      action: 'IN',
      alreadyMarked: true,
      reason: `You already checked in recently at ${formatAttendanceTime(recentRecord.checkedInAt)}.`,
      member,
      record: recentRecord
    };
  }

  const { shiftMismatch, shiftWarning } = evaluateShiftWindow(member.shift || 'MORNING', now);

  // When owner marks attendance manually or at desk, WhatsApp message MUST be confirmed/sent before saving
  if (source !== 'MOBILE_QR') {
    if (!whatsappConfirmed) {
      return {
        access: 'BLOCKED',
        statusCode: 400,
        error: 'Attendance not marked: Please preview and send the WhatsApp attendance message first.'
      };
    }

    const whatsappService = require('../services/whatsappService');
    const waRes = await whatsappService.sendAttendanceConfirmation({
      phone: member.phone,
      gymName,
      memberName: member.name,
      rollNo: member.rollNo,
      shift: member.shift || 'MORNING',
      planName: member.planName || '',
      timeLabel: formatAttendanceTime(now),
      dateLabel: formatDisplayDate(now),
      daysLeft,
      shiftWarning
    });

    if (!waRes.success) {
      return {
        access: 'BLOCKED',
        statusCode: waRes.mode === 'INVALID_PHONE' ? 400 : 502,
        error: `Attendance not marked: WhatsApp message failed (${waRes.error || 'Dispatch failed'}).`
      };
    }
  }

  member.totalCheckIns = (member.totalCheckIns || 0) + 1;
  member.lastInteractionDate = new Date();
  await member.save();

  // Replace any earlier same-day DENIED entry so the member shows one clean GRANTED record for this day
  await Attendance.deleteMany({
    gymId,
    memberId: member._id,
    dateKey,
    status: 'DENIED'
  });

  const record = await Attendance.create({
    gymId,
    memberId: member._id,
    memberName: member.name,
    rollNo: member.rollNo,
    phone: member.phone || '',
    shift: member.shift || 'MORNING',
    planName: member.planName || '',
    dateKey,
    checkedInAt: now,
    source,
    status: 'GRANTED',
    shiftMismatch,
    shiftWarning,
    reason: source === 'MOBILE_QR' ? 'Mobile QR Check-In' : source === 'MANUAL' ? 'Manual Check-In' : 'Owner Scan'
  });

  return {
    access: 'GRANTED',
    action: 'IN',
    alreadyMarked: false,
    shiftMismatch,
    shiftWarning,
    reason: record.reason,
    member,
    record
  };
}

/**
 * POST /api/dashboard/gyms/:gymId/check-in
 */
exports.recordMemberCheckIn = async (req, res) => {
  try {
    const { gymId } = req.params;
    const {
      qrCode = '',
      memberId = '',
      rollNo = '',
      source = 'OWNER_SCAN',
      customTime = '',
      whatsappConfirmed = false,
      action = 'IN'
    } = req.body || {};

    const gym = await Gym.findById(gymId).select('saasPlan gymName');
    if (!gym) {
      return res.status(404).json({ success: false, message: 'Gym not found' });
    }
    if (gym.saasPlan !== 'PRO+') {
      return res.status(403).json({
        success: false,
        message: 'Attendance check-in is available on the PRO+ plan.'
      });
    }

    let member = null;
    if (memberId) {
      member = await Member.findOne({ _id: memberId, gymId, isDeleted: { $ne: true } });
    }
    if (!member && qrCode) {
      const cleanQr = String(qrCode).trim();
      member = await Member.findOne({ gymId, uniqueQrCode: cleanQr, isDeleted: { $ne: true } });
      if (!member && cleanQr.toUpperCase().startsWith('GYM-')) {
        const parts = cleanQr.split('-');
        const extractedRoll = parts[2] || '';
        if (extractedRoll) {
          member = await Member.findOne({ gymId, rollNo: extractedRoll, isDeleted: { $ne: true } });
        }
      }
    }
    if (!member && rollNo) {
      member = await Member.findOne({ gymId, rollNo: String(rollNo).trim(), isDeleted: { $ne: true } });
    }
    if (!member) {
      return res.status(404).json({ success: false, message: 'Member QR pass not found in this gym.' });
    }

    const safeSource = ['OWNER_SCAN', 'MANUAL'].includes(source) ? source : 'OWNER_SCAN';
    const result = await processMemberAttendanceCheckIn({
      gymId,
      gymName: gym.gymName || 'GymCentric',
      member,
      source: safeSource,
      customTime,
      whatsappConfirmed: Boolean(whatsappConfirmed),
      action
    });

    if (result.access === 'BLOCKED') {
      return res.status(result.statusCode || 400).json({
        success: false,
        message: result.error || 'Attendance could not be marked without WhatsApp notification.'
      });
    }

    const [memberLogs, planDurationLookup] = await Promise.all([
      fetchMemberAttendanceLogs(gymId, result.member._id),
      getGymPlanDurationLookup(gymId)
    ]);

    return res.status(200).json({
      success: true,
      access: result.access,
      action: result.action || 'IN',
      alreadyMarked: result.alreadyMarked,
      notCheckedIn: Boolean(result.notCheckedIn),
      alreadyCheckedOut: Boolean(result.alreadyCheckedOut),
      shiftMismatch: Boolean(result.record?.shiftMismatch),
      shiftWarning: result.record?.shiftWarning || '',
      reason: result.reason,
      member: serializeMember(result.member, memberLogs, planDurationLookup),
      attendanceRecord: result.record ? serializeAttendance(result.record) : null
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/dashboard/gyms/:gymId/attendance
 * Returns gym's attendance QR token + saved attendance logs for date (PRO+)
 */
exports.getGymAttendance = async (req, res) => {
  try {
    const { gymId } = req.params;
    const gym = await Gym.findById(gymId).select('saasPlan attendanceQrToken gymName').lean();
    if (!gym) return res.status(404).json({ success: false, message: 'Gym not found' });

    if (gym.saasPlan !== 'PRO+') {
      return res.status(403).json({
        success: false,
        message: 'Attendance QR & Register is available on the PRO+ plan.'
      });
    }

    const calendarMonth = getIstCalendarMonthRange();
    const requestedDate = String(req.query?.date || '').trim();
    const dateKey = requestedDate || calendarMonth.todayKey;

    const trashedIds = await Member.find({ gymId, isDeleted: true }).distinct('_id');
    const trashedExclude = trashedIds.length > 0 ? { memberId: { $nin: trashedIds } } : {};

    const logsQuery =
      dateKey === 'ALL'
        ? Attendance.find({
            gymId,
            ...trashedExclude,
            dateKey: { $gte: calendarMonth.monthStartKey, $lte: calendarMonth.monthEndKey }
          })
            .sort({ checkedInAt: -1 })
            .limit(2000)
            .lean()
        : dateKey >= calendarMonth.monthStartKey && dateKey <= calendarMonth.monthEndKey
        ? Attendance.find({ gymId, ...trashedExclude, dateKey }).sort({ checkedInAt: -1 }).limit(500).lean()
        : Promise.resolve([]);

    const [attendanceQrToken, rawDocs, todayCountFromDb, monthlyGrantedDocs] = await Promise.all([
      ensureGymAttendanceToken(gym),
      logsQuery,
      dateKey === calendarMonth.todayKey
        ? Promise.resolve(null)
        : Attendance.countDocuments({
            gymId,
            ...trashedExclude,
            dateKey: calendarMonth.todayKey,
            status: 'GRANTED'
          }),
      dateKey === 'ALL'
        ? Promise.resolve(null)
        : Attendance.find({
            gymId,
            ...trashedExclude,
            dateKey: { $gte: calendarMonth.monthStartKey, $lte: calendarMonth.monthEndKey },
            status: 'GRANTED'
          })
            .select('checkedInAt shift')
            .limit(5000)
            .lean()
    ]);

    const docs = collapseSameDayAttendanceLogs(rawDocs);

    const todayGrantedCount =
      dateKey === calendarMonth.todayKey
        ? docs.filter((d) => d.status === 'GRANTED').length
        : todayCountFromDb;

    const rushDocs =
      monthlyGrantedDocs === null ? docs.filter((d) => d.status === 'GRANTED') : monthlyGrantedDocs;

    const { hourlyStats, peakHour } = buildHourlyRushStats(rushDocs);

    return res.status(200).json({
      success: true,
      attendanceQrToken,
      dateKey,
      todayGrantedCount,
      calendarMonth,
      hourlyStats,
      peakHour,
      logs: docs.map(serializeAttendance)
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * PATCH /api/dashboard/gyms/:gymId/attendance/:attendanceId/check-out
 * Allows gym owner to manually fill/update check-out time if a member forgot to tap OUT (PRO+)
 */
exports.manualCheckOutAttendanceRecord = async (req, res) => {
  try {
    const { gymId, attendanceId } = req.params;
    const { customTime = '' } = req.body || {};

    const gym = await Gym.findById(gymId).select('saasPlan gymName');
    if (!gym) return res.status(404).json({ success: false, message: 'Gym not found' });
    if (gym.saasPlan !== 'PRO+') {
      return res.status(403).json({
        success: false,
        message: 'Attendance management is available on the PRO+ plan.'
      });
    }

    const record = await Attendance.findOne({ _id: attendanceId, gymId });
    if (!record) {
      return res.status(404).json({ success: false, message: 'Attendance record not found.' });
    }
    if (record.status !== 'GRANTED') {
      return res.status(400).json({
        success: false,
        message: 'Check-out can only be recorded for granted check-ins.'
      });
    }

    let checkOutDate = new Date();
    const cleanedTime = String(customTime || '').trim();
    if (cleanedTime) {
      const match = cleanedTime.match(/^(\d{1,2}):(\d{2})$/);
      if (!match) {
        return res.status(400).json({ success: false, message: 'Please provide a valid check-out time.' });
      }
      const hh = Number(match[1]);
      const mm = Number(match[2]);
      if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
        return res.status(400).json({ success: false, message: 'Please provide a valid check-out time.' });
      }
      const targetDateKey = record.dateKey || getIstDateKey(record.checkedInAt);
      const parsed = new Date(`${targetDateKey}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+05:30`);
      if (Number.isNaN(parsed.getTime())) {
        return res.status(400).json({ success: false, message: 'Invalid check-out time.' });
      }
      checkOutDate = parsed;
    }

    if (checkOutDate.getTime() < new Date(record.checkedInAt).getTime()) {
      return res.status(400).json({
        success: false,
        message: `Check-out time cannot be earlier than check-in time (${formatAttendanceTime(record.checkedInAt)}).`
      });
    }

    record.checkedOutAt = checkOutDate;
    record.checkOutSource = 'MANUAL';
    await record.save();

    const member = await Member.findOne({ _id: record.memberId, gymId });
    if (member) {
      member.lastInteractionDate = new Date();
      await member.save();
    }

    const [memberLogs, planDurationLookup] = await Promise.all([
      member ? fetchMemberAttendanceLogs(gymId, member._id) : Promise.resolve([]),
      getGymPlanDurationLookup(gymId)
    ]);

    return res.status(200).json({
      success: true,
      attendanceRecord: serializeAttendance(record),
      member: member ? serializeMember(member, memberLogs, planDurationLookup) : null
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * DELETE /api/dashboard/gyms/:gymId/attendance/:attendanceId
 * Removes a mistakenly marked attendance record after WhatsApp cancellation confirmation (PRO+)
 */
exports.deleteMemberAttendanceRecord = async (req, res) => {
  try {
    const { gymId, attendanceId } = req.params;
    const whatsappConfirmed = Boolean(req.body?.whatsappConfirmed || req.query?.whatsappConfirmed === 'true');

    const gym = await Gym.findById(gymId).select('saasPlan gymName');
    if (!gym) return res.status(404).json({ success: false, message: 'Gym not found' });
    if (gym.saasPlan !== 'PRO+') {
      return res.status(403).json({
        success: false,
        message: 'Attendance management is available on the PRO+ plan.'
      });
    }

    if (!whatsappConfirmed) {
      return res.status(400).json({
        success: false,
        message: 'Please confirm sending the WhatsApp removal notice to the member before deleting attendance.'
      });
    }

    const record = await Attendance.findOne({ _id: attendanceId, gymId });
    if (!record) {
      return res.status(404).json({ success: false, message: 'Attendance record not found.' });
    }

    const member = await Member.findOne({ _id: record.memberId, gymId });
    const targetPhone = member?.phone || record.phone || '';
    const timeLabel = formatAttendanceTime(record.checkedInAt);
    const dateLabel = formatDisplayDate(record.checkedInAt);

    if (record.status === 'GRANTED') {
      const whatsappService = require('../services/whatsappService');
      const waRes = await whatsappService.sendAttendanceCancellation({
        phone: targetPhone,
        gymName: gym.gymName || 'GymCentric',
        memberName: member?.name || record.memberName,
        rollNo: member?.rollNo || record.rollNo,
        shift: member?.shift || record.shift || 'MORNING',
        timeLabel,
        dateLabel
      });

      if (!waRes.success) {
        return res.status(waRes.mode === 'INVALID_PHONE' ? 400 : 502).json({
          success: false,
          message: `Attendance not removed: WhatsApp message failed (${waRes.error || 'Dispatch failed'}).`
        });
      }
    }

    await Attendance.deleteOne({ _id: record._id, gymId });

    if (member && record.status === 'GRANTED') {
      member.totalCheckIns = Math.max(0, (member.totalCheckIns || 0) - 1);
      await member.save();
    }

    AuditLog.create({
      gymId,
      actorRole: req.gym?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'GYM_OWNER',
      action: 'ATTENDANCE_REMOVED',
      memberId: String(record.memberId),
      memberName: member?.name || record.memberName,
      rollNo: member?.rollNo || record.rollNo,
      details: `Removed ${record.status} check-in from ${dateLabel} (${timeLabel}) & notified member via WhatsApp`
    }).catch(() => {});

    const calendarMonth = getIstCalendarMonthRange();
    const trashedIds = await Member.find({ gymId, isDeleted: true }).distinct('_id');
    const trashedExclude = trashedIds.length > 0 ? { memberId: { $nin: trashedIds } } : {};

    const [todayGrantedCount, monthlyGrantedDocs, memberLogs, planDurationLookup] = await Promise.all([
      Attendance.countDocuments({
        gymId,
        ...trashedExclude,
        dateKey: calendarMonth.todayKey,
        status: 'GRANTED'
      }),
      Attendance.find({
        gymId,
        ...trashedExclude,
        dateKey: { $gte: calendarMonth.monthStartKey, $lte: calendarMonth.monthEndKey },
        status: 'GRANTED'
      })
        .select('checkedInAt shift')
        .limit(5000),
      member ? fetchMemberAttendanceLogs(gymId, member._id) : Promise.resolve([]),
      getGymPlanDurationLookup(gymId)
    ]);

    const { hourlyStats, peakHour } = buildHourlyRushStats(monthlyGrantedDocs);

    return res.status(200).json({
      success: true,
      deletedAttendanceId: String(record._id),
      todayGrantedCount,
      hourlyStats,
      peakHour,
      member: member ? serializeMember(member, memberLogs, planDurationLookup) : null
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/dashboard/gyms/:gymId/attendance/pdf
 * Downloads the current calendar month (1st to month end) Attendance History PDF for owner's offline record (PRO+)
 */
exports.downloadMonthlyAttendancePdf = async (req, res) => {
  try {
    const { gymId } = req.params;
    const gym = await Gym.findById(gymId);
    if (!gym) return res.status(404).json({ success: false, message: 'Gym not found' });

    if (gym.saasPlan !== 'PRO+') {
      return res.status(403).json({
        success: false,
        message: 'Month-End Attendance PDF export is available on the PRO+ plan.'
      });
    }

    const calendarMonth = getIstCalendarMonthRange();
    const requestedDate = String(req.query?.date || '').trim();
    const isDaily = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate);

    const trashedIds = await Member.find({ gymId, isDeleted: true }).distinct('_id');
    const trashedExclude = trashedIds.length > 0 ? { memberId: { $nin: trashedIds } } : {};

    const query = isDaily
      ? { gymId, ...trashedExclude, dateKey: requestedDate }
      : { gymId, ...trashedExclude, dateKey: { $gte: calendarMonth.monthStartKey, $lte: calendarMonth.monthEndKey } };

    const [rawPdfDocs, allGymMembers] = await Promise.all([
      Attendance.find(query).sort({ checkedInAt: 1 }).limit(5000),
      isDaily
        ? Promise.resolve([])
        : Member.find({ gymId, isDeleted: { $ne: true } }).select('name rollNo shift planName')
    ]);

    const docs = collapseSameDayAttendanceLogs(rawPdfDocs);

    const grantedLogs = docs.filter((d) => d.status === 'GRANTED');
    const deniedLogs = docs.filter((d) => d.status === 'DENIED');

    const memberMap = new Map();
    let morningCount = 0;
    let eveningCount = 0;

    if (!isDaily && Array.isArray(allGymMembers)) {
      allGymMembers.forEach((mem) => {
        memberMap.set(String(mem._id), {
          memberName: mem.name || 'Member',
          rollNo: mem.rollNo || '--',
          shift: mem.shift || 'MORNING',
          planName: mem.planName || '--',
          distinctDays: new Set(),
          totalCheckIns: 0,
          lastCheckedInAt: null
        });
      });
    }

    grantedLogs.forEach((doc) => {
      if (doc.shift === 'EVENING') eveningCount += 1;
      else morningCount += 1;

      const key = String(doc.memberId);
      if (!memberMap.has(key)) {
        memberMap.set(key, {
          memberName: doc.memberName || 'Member',
          rollNo: doc.rollNo || '--',
          shift: doc.shift || 'MORNING',
          planName: doc.planName || '--',
          distinctDays: new Set(),
          totalCheckIns: 0,
          lastCheckedInAt: doc.checkedInAt
        });
      }
      const entry = memberMap.get(key);
      entry.distinctDays.add(doc.dateKey);
      entry.totalCheckIns += 1;
      if (!entry.lastCheckedInAt || new Date(doc.checkedInAt).getTime() > new Date(entry.lastCheckedInAt).getTime()) {
        entry.lastCheckedInAt = doc.checkedInAt;
      }
    });

    const memberSummary = Array.from(memberMap.values())
      .map((entry) => ({
        memberName: entry.memberName,
        rollNo: entry.rollNo,
        shift: entry.shift,
        planName: entry.planName,
        daysPresent: entry.distinctDays.size,
        totalCheckIns: entry.totalCheckIns,
        lastVisitLabel: entry.lastCheckedInAt ? `${formatDisplayDate(entry.lastCheckedInAt)}` : 'Not Visited'
      }))
      .sort((a, b) => b.daysPresent - a.daysPresent || b.totalCheckIns - a.totalCheckIns || a.memberName.localeCompare(b.memberName));

    const uniqueAttendedMembersCount = memberSummary.filter((m) => m.daysPresent > 0).length;

    const generatedAtLabel = `${formatDisplayDate(new Date())}, ${formatAttendanceTime(new Date())}`;
    const { hourlyStats, peakHour } = buildHourlyRushStats(grantedLogs);
    const dailyDisplayDate = isDaily
      ? formatDisplayDate(new Date(`${requestedDate}T00:00:00+05:30`))
      : '';

    const { generateMonthlyAttendancePdf } = require('../services/pdfAttendanceService');
    const pdfBuffer = await generateMonthlyAttendancePdf({
      gymName: gym.gymName,
      city: gym.city || 'India',
      isDaily,
      monthLabel: isDaily ? dailyDisplayDate : calendarMonth.monthLabel,
      monthStartLabel: isDaily ? dailyDisplayDate : calendarMonth.monthStartLabel,
      monthEndLabel: isDaily ? dailyDisplayDate : calendarMonth.monthEndLabel,
      generatedAtLabel,
      summary: {
        grantedCount: grantedLogs.length,
        uniqueMembers: uniqueAttendedMembersCount,
        morningCount,
        eveningCount,
        deniedCount: deniedLogs.length,
        peakHourLabel: peakHour ? `${peakHour.label} (${peakHour.count})` : 'N/A'
      },
      hourlyStats: isDaily ? hourlyStats : [],
      memberSummary,
      logs: isDaily ? docs.map(serializeAttendance) : []
    });

    const safeGymSlug = String(gym.gymName || 'gym')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'gym';

    const fileName = isDaily
      ? `attendance-${safeGymSlug}-${requestedDate}.pdf`
      : `attendance-${safeGymSlug}-${calendarMonth.monthStartKey}-to-${calendarMonth.monthEndKey}.pdf`;

    return sendPdfBufferResponse(res, pdfBuffer, fileName);
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/dashboard/gyms/:gymId/ledger/pdf
 * Downloads the current calendar-month Fee Ledger as an A4 PDF
 */
exports.downloadFeeLedgerPdf = async (req, res) => {
  try {
    const { gymId } = req.params;
    const gym = await Gym.findById(gymId);
    if (!gym) {
      return res.status(404).json({ success: false, message: 'Gym not found' });
    }

    const calendarMonth = getIstCalendarMonthRange();
    const monthStartDate = new Date(`${calendarMonth.monthStartKey}T00:00:00+05:30`);
    const ledgerDocs = await GymLedgerEntry.find({
      gymId,
      paymentDate: { $gte: monthStartDate }
    })
      .sort({ paymentDate: -1 })
      .limit(2000);

    let cashTotal = 0;
    let upiTotal = 0;
    const rows = ledgerDocs.map((entry) => {
      const amount = Number(entry.amount || 0);
      const mode = String(entry.mode || 'CASH').toUpperCase();
      if (mode === 'UPI') upiTotal += amount;
      else cashTotal += amount;

      return {
        receiptNo: entry.receiptNo || '',
        dateLabel: formatDisplayDate(entry.paymentDate || entry.createdAt),
        memberName: entry.memberName || 'Member',
        rollNo: entry.rollNo || '',
        planName: entry.planName || 'Membership',
        mode,
        amount
      };
    });

    const totalAmount = cashTotal + upiTotal;
    const generatedAtLabel = `${formatDisplayDate(new Date())}, ${formatAttendanceTime(new Date())} IST`;
    const { generateFeeLedgerPdf } = require('../services/pdfLedgerService');
    const pdfBuffer = await generateFeeLedgerPdf({
      gymName: gym.gymName,
      city: gym.city,
      monthLabel: calendarMonth.monthLabel,
      monthStartLabel: calendarMonth.monthStartLabel,
      monthEndLabel: calendarMonth.monthEndLabel,
      generatedAtLabel,
      summary: {
        totalAmount,
        cashTotal,
        upiTotal,
        count: rows.length
      },
      rows
    });

    const safeGymSlug =
      String(gym.gymName || 'gym')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'gym';

    return sendPdfBufferResponse(
      res,
      pdfBuffer,
      `${safeGymSlug}-Ledger-${calendarMonth.shortLabel.replace(/\s+/g, '-')}.pdf`
    );
  } catch (error) {
    console.error('[Fee Ledger PDF Error]:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/dashboard/gyms/:gymId/attendance/qr-regenerate
 * Rotates the gym's attendance QR token so old printed QRs stop working (PRO+)
 */
exports.regenerateAttendanceQr = async (req, res) => {
  try {
    const { gymId } = req.params;
    const gym = await Gym.findById(gymId);
    if (!gym) return res.status(404).json({ success: false, message: 'Gym not found' });

    if (gym.saasPlan !== 'PRO+') {
      return res.status(403).json({
        success: false,
        message: 'Attendance QR is available on the PRO+ plan.'
      });
    }

    const token = crypto.randomBytes(12).toString('hex');
    gym.attendanceQrToken = token;
    await gym.save({ validateBeforeSave: false });

    return res.status(200).json({
      success: true,
      attendanceQrToken: token
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/dashboard/public/attendance/gym-info?gymId=...&token=...
 * Public endpoint opened when a member scans the gym owner's QR code with their mobile phone camera
 */
async function findMemberByIdentifier(gymId, rawInput, { lean = false } = {}) {
  const normalizedRoll = String(rawInput || '').replace(/^#/, '').trim();
  const digits = String(rawInput || '').replace(/\D/g, '');
  const last10 = digits.slice(-10);

  let q = Member.findOne({ gymId, rollNo: normalizedRoll, isDeleted: { $ne: true } });
  if (lean) q = q.select('name rollNo status').lean();
  let member = await q;

  if (!member && last10.length === 10) {
    let q2 = Member.findOne({
      gymId,
      isDeleted: { $ne: true },
      $or: [
        { phone: rawInput },
        { phone: { $regex: `${last10.split('').join('[\\s-]*')}$` } }
      ]
    });
    if (lean) q2 = q2.select('name rollNo status').lean();
    member = await q2;
  }
  return member;
}

async function resolvePublicMemberSessionSummary(gymId, rawInput) {
  if (!rawInput) return null;
  const member = await findMemberByIdentifier(gymId, rawInput, { lean: true });
  if (!member) return null;

  const dateKey = getIstDateKey();
  const todayLatest = await Attendance.findOne({
    gymId,
    memberId: member._id,
    dateKey,
    status: 'GRANTED'
  })
    .select('checkedInAt checkedOutAt')
    .sort({ checkedInAt: -1 })
    .lean();

  const isCheckedInNow = Boolean(todayLatest && !todayLatest.checkedOutAt);
  const sessionStatus = isCheckedInNow
    ? 'IN_GYM'
    : todayLatest?.checkedOutAt
    ? 'CHECKED_OUT'
    : 'NOT_MARKED';

  return {
    name: member.name,
    rollNo: member.rollNo,
    status: member.status,
    sessionStatus,
    isCheckedInNow,
    checkInTimeLabel: todayLatest ? formatAttendanceTime(todayLatest.checkedInAt) : '',
    checkOutTimeLabel: todayLatest?.checkedOutAt ? formatAttendanceTime(todayLatest.checkedOutAt) : '',
    durationLabel:
      todayLatest?.checkedInAt && todayLatest?.checkedOutAt
        ? formatDurationMinutes(todayLatest.checkedInAt, todayLatest.checkedOutAt)
        : ''
  };
}

/**
 * GET /api/dashboard/public/attendance/gym-info?gymId=...&token=...(&identifier=...)
 * Public endpoint opened when a member scans the gym owner's QR code with their mobile phone camera.
 * Accepts optional saved identifier to return today's IN/OUT status in one single round-trip.
 */
exports.getPublicAttendanceGymInfo = async (req, res) => {
  try {
    const gymId = String(req.query?.gymId || '').trim();
    const token = String(req.query?.token || '').trim();
    const identifier = String(req.query?.identifier || '').trim();
    if (!gymId || !token) {
      return res.status(400).json({ success: false, message: 'Invalid attendance QR code.' });
    }

    const [gym, memberSummary] = await Promise.all([
      Gym.findById(gymId)
        .select('gymName city status validUntil saasPlan attendanceQrToken')
        .lean(),
      identifier ? resolvePublicMemberSessionSummary(gymId, identifier).catch(() => null) : Promise.resolve(null)
    ]);

    if (!gym || !gym.attendanceQrToken || gym.attendanceQrToken !== token) {
      return res.status(404).json({ success: false, message: 'This attendance QR code is invalid or has been reset by the gym owner.' });
    }
    if (gym.saasPlan !== 'PRO+') {
      return res.status(403).json({ success: false, message: 'QR attendance is not enabled for this gym.' });
    }
    const isActiveSub = gym.status === 'ACTIVE' && Boolean(gym.validUntil) && new Date(gym.validUntil) > new Date();
    if (!isActiveSub) {
      return res.status(403).json({ success: false, message: 'This gym workspace is currently paused.' });
    }

    return res.status(200).json({
      success: true,
      gym: {
        id: String(gym._id),
        gymName: gym.gymName,
        city: gym.city || 'India',
        logoInitial: getInitials(gym.gymName)
      },
      memberStatus: memberSummary
    });
  } catch (error) {
    return res.status(400).json({ success: false, message: 'Invalid attendance QR link.' });
  }
};

/**
 * GET /api/dashboard/public/attendance/member-status?gymId=...&token=...&identifier=...
 * Auto-detects whether a member is currently checked in (IN) or needs IN/OUT on Mobile QR screen
 */
exports.getPublicMemberAttendanceStatus = async (req, res) => {
  try {
    const cleanGymId = String(req.query?.gymId || '').trim();
    const cleanToken = String(req.query?.token || '').trim();
    const rawInput = String(req.query?.identifier || '').trim();

    if (!cleanGymId || !cleanToken || !rawInput) {
      return res.status(200).json({ success: true, found: false });
    }

    const [gym, memberSummary] = await Promise.all([
      Gym.findById(cleanGymId).select('saasPlan attendanceQrToken').lean(),
      resolvePublicMemberSessionSummary(cleanGymId, rawInput)
    ]);
    if (!gym || !gym.attendanceQrToken || gym.attendanceQrToken !== cleanToken || gym.saasPlan !== 'PRO+') {
      return res.status(200).json({ success: true, found: false });
    }

    if (!memberSummary) {
      return res.status(200).json({ success: true, found: false });
    }

    return res.status(200).json({
      success: true,
      found: true,
      member: memberSummary
    });
  } catch {
    return res.status(200).json({ success: true, found: false });
  }
};

/**
 * POST /api/dashboard/public/attendance/check-in
 * Public endpoint called when a member submits Roll No. or Phone after scanning the gym QR on their mobile
 */
exports.publicMobileCheckIn = async (req, res) => {
  try {
    const { gymId = '', token = '', identifier = '', rollNo = '', phone = '', action = 'IN' } = req.body || {};
    const cleanGymId = String(gymId || '').trim();
    const cleanToken = String(token || '').trim();
    const rawInput = String(identifier || rollNo || phone || '').trim();

    if (!cleanGymId || !cleanToken) {
      return res.status(400).json({ success: false, message: 'Invalid attendance QR code.' });
    }
    if (!rawInput) {
      return res.status(400).json({ success: false, message: 'Please enter your Roll No. or registered mobile number.' });
    }

    const [gym, member, planDurationLookup] = await Promise.all([
      Gym.findById(cleanGymId).select('gymName status validUntil saasPlan attendanceQrToken').lean(),
      findMemberByIdentifier(cleanGymId, rawInput),
      getGymPlanDurationLookup(cleanGymId)
    ]);

    if (!gym || !gym.attendanceQrToken || gym.attendanceQrToken !== cleanToken) {
      return res.status(404).json({ success: false, message: 'This attendance QR code is invalid or expired. Scan the latest QR at the gym.' });
    }
    if (gym.saasPlan !== 'PRO+') {
      return res.status(403).json({ success: false, message: 'QR attendance is not active on this gym plan.' });
    }
    const isActiveSub = gym.status === 'ACTIVE' && Boolean(gym.validUntil) && new Date(gym.validUntil) > new Date();
    if (!isActiveSub) {
      return res.status(403).json({ success: false, message: 'This gym workspace is currently paused.' });
    }

    if (!member) {
      return res.status(404).json({
        success: false,
        message: `No member found matching "${rawInput}" in ${gym.gymName}. Check your Roll No. or mobile number.`
      });
    }

    const result = await processMemberAttendanceCheckIn({
      gymId: gym._id,
      gymName: gym.gymName || 'GymCentric',
      member,
      source: 'MOBILE_QR',
      action
    });
    const memberLogs = await fetchMemberAttendanceLogs(gym._id, result.member._id);
    const serialized = serializeMember(result.member, memberLogs, planDurationLookup);
    const serializedRecord = result.record ? serializeAttendance(result.record) : null;

    return res.status(200).json({
      success: true,
      access: result.access,
      action: result.action || 'IN',
      alreadyMarked: Boolean(result.alreadyMarked),
      alreadyVisitedToday: Boolean(result.alreadyVisitedToday),
      previousSession: result.previousSession || null,
      notCheckedIn: Boolean(result.notCheckedIn),
      alreadyCheckedOut: Boolean(result.alreadyCheckedOut),
      shiftMismatch: Boolean(result.record?.shiftMismatch),
      shiftWarning: result.record?.shiftWarning || '',
      reason: result.reason,
      checkedInAt: serializedRecord?.checkedInAt || null,
      checkedOutAt: serializedRecord?.checkedOutAt || null,
      timeLabel: serializedRecord?.timeLabel || '',
      checkOutTimeLabel: serializedRecord?.checkOutTimeLabel || '',
      durationLabel: serializedRecord?.durationLabel || '',
      isCheckedOut: Boolean(serializedRecord?.isCheckedOut),
      dateKey: serializedRecord?.dateKey || getIstDateKey(),
      gymName: gym.gymName,
      member: {
        name: serialized.name,
        rollNo: serialized.rollNo,
        shift: serialized.shift,
        planName: serialized.planName,
        expiryDate: serialized.expiryDate,
        daysLeft: serialized.daysLeft,
        status: serialized.status,
        totalCheckIns: serialized.totalCheckIns,
        todaySessionStatus: serialized.todaySessionStatus,
        todayCheckInTime: serialized.todayCheckInTime,
        todayCheckOutTime: serialized.todayCheckOutTime,
        todayDurationLabel: serialized.todayDurationLabel,
        attendanceSummary: serialized.attendanceSummary
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/dashboard/gyms/:gymId/payments/:paymentId/receipt-pdf
 * Downloads a PDF receipt for a specific payment.
 */
exports.downloadReceiptPdf = async (req, res) => {
  try {
    const { gymId, paymentId } = req.params;

    const payment = await Payment.findOne({ _id: paymentId, gymId });
    if (!payment) {
      return res.status(404).json({ success: false, message: 'Payment not found' });
    }

    const [member, gym] = await Promise.all([
      Member.findById(payment.memberId),
      Gym.findById(gymId).select('gymName')
    ]);

    const receiptData = {
      receiptNo: payment.receiptNo || `RCP-${String(payment._id).slice(-4).toUpperCase()}`,
      gymName: gym?.gymName || 'GymCentric',
      memberName: payment.memberName,
      rollNo: payment.rollNo,
      phone: member?.phone || '',
      planName: payment.planName || payment.notes || 'Membership Fee',
      amount: payment.amount,
      mode: payment.mode,
      date: formatDisplayDate(payment.paymentDate || payment.createdAt),
      shift: member?.shift || '',
      validUntil: member ? formatDisplayDate(member.expiryDate) : '',
      type: 'MEMBER'
    };

    const { generateReceiptPdf } = require('../services/pdfReceiptService');
    const pdfBuffer = await generateReceiptPdf(receiptData);
    return sendPdfBufferResponse(res, pdfBuffer, `Receipt-${receiptData.receiptNo}.pdf`);
  } catch (error) {
    console.error('[Receipt PDF Error]:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/dashboard/gyms/:gymId/receipt-pdf
 * Generates a PDF receipt from request body data (for receipts not yet saved / frontend-only flows).
 */
exports.generateReceiptPdfFromBody = async (req, res) => {
  try {
    const {
      receiptNo,
      gymName,
      gymId,
      ownerName,
      memberName,
      rollNo,
      phone,
      planName,
      amount,
      mode,
      date,
      shift,
      validUntil,
      type
    } = req.body;

    if (!receiptNo || !memberName || !amount) {
      return res.status(400).json({
        success: false,
        message: 'receiptNo, memberName, and amount are required.'
      });
    }

    const { generateReceiptPdf } = require('../services/pdfReceiptService');
    const pdfBuffer = await generateReceiptPdf({
      receiptNo,
      gymName: gymName || 'GymCentric',
      gymId: gymId || '',
      ownerName: ownerName || memberName,
      memberName,
      rollNo: rollNo || '',
      phone: phone || '',
      planName: planName || 'Membership Fee',
      amount: Number(amount),
      mode: mode || 'CASH',
      date: date || formatDisplayDate(new Date()),
      shift: shift || '',
      validUntil: validUntil || '',
      type: type || 'MEMBER'
    });

    return sendPdfBufferResponse(res, pdfBuffer, `Receipt-${receiptNo}.pdf`);
  } catch (error) {
    console.error('[Receipt PDF Generate Error]:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * PUT /api/dashboard/gyms/:gymId/members/:memberId
 * Update member profile details (name, phone, optional email, shift, photo) without deleting/recreating
 */
exports.updateMember = async (req, res) => {
  try {
    const { gymId, memberId } = req.params;
    const { name, phone, email, shift, photoUrl, photoFileId } = req.body || {};

    const member = await Member.findOne({ _id: memberId, gymId, isDeleted: { $ne: true } });
    if (!member) {
      return res.status(404).json({ success: false, message: 'Member not found' });
    }

    if (name !== undefined && String(name).trim()) {
      member.name = String(name).trim();
    }
    if (phone !== undefined && String(phone).trim()) {
      member.phone = String(phone).trim();
    }
    if (email !== undefined) {
      member.email = String(email || '').trim();
    }
    if (shift && ['MORNING', 'EVENING'].includes(String(shift).toUpperCase())) {
      member.shift = String(shift).toUpperCase();
    }
    if (photoUrl !== undefined) {
      member.photoUrl = sanitizeMemberPhotoUrl(photoUrl);
    }
    if (photoFileId !== undefined) {
      const nextFileId = String(photoFileId || '').trim();
      if (member.photoFileId && member.photoFileId !== nextFileId) {
        const { deleteImageKitFiles } = require('../services/imagekitService');
        deleteImageKitFiles([member.photoFileId]).catch(() => {});
      }
      member.photoFileId = nextFileId;
    }

    await member.save();

    AuditLog.create({
      gymId,
      actorRole: req.gym?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'GYM_OWNER',
      action: 'MEMBER_UPDATED',
      memberId: String(member._id),
      memberName: member.name,
      rollNo: member.rollNo,
      details: `Updated profile (Shift: ${member.shift}${member.email ? `, Email: ${member.email}` : ''})`
    }).catch(() => {});

    const [memberLogs, planDurationLookup] = await Promise.all([
      fetchMemberAttendanceLogs(gymId, member._id),
      getGymPlanDurationLookup(gymId)
    ]);
    return res.status(200).json({ success: true, member: serializeMember(member, memberLogs, planDurationLookup) });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * GET /api/dashboard/gyms/:gymId/audit-logs
 * Returns recent tamper-proof billing & member activity logs for this gym
 */
exports.getAuditLogs = async (req, res) => {
  try {
    const { gymId } = req.params;
    const logs = await AuditLog.find({ gymId }).sort({ createdAt: -1 }).limit(100);
    return res.status(200).json({
      success: true,
      logs: logs.map((l) => ({
        id: String(l._id),
        actorRole: l.actorRole,
        action: l.action,
        memberId: l.memberId,
        memberName: l.memberName,
        rollNo: l.rollNo,
        amount: l.amount,
        mode: l.mode,
        details: l.details,
        createdAt: l.createdAt
      }))
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * POST /api/dashboard/gyms/:gymId/send-receipt-email
 * Sends a PDF receipt directly to the specified email address
 */
exports.sendReceiptEmail = async (req, res) => {
  try {
    const {
      email,
      receiptNo,
      gymName,
      gymId,
      ownerName,
      memberName,
      rollNo,
      phone,
      planName,
      amount,
      mode,
      date,
      shift,
      validUntil,
      type
    } = req.body || {};

    const cleanEmail = String(email || '').trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return res.status(400).json({ success: false, message: 'A valid member email address is required.' });
    }
    if (!receiptNo || !memberName) {
      return res.status(400).json({ success: false, message: 'receiptNo and memberName are required.' });
    }

    const { generateReceiptPdf } = require('../services/pdfReceiptService');
    const pdfBuffer = await generateReceiptPdf({
      receiptNo,
      gymName: gymName || 'GymCentric',
      gymId: gymId || '',
      ownerName: ownerName || memberName,
      memberName,
      rollNo: rollNo || '',
      phone: phone || '',
      planName: planName || 'Membership Fee',
      amount: Number(amount || 0),
      mode: mode || 'CASH',
      date: date || formatDisplayDate(new Date()),
      shift: shift || '',
      validUntil: validUntil || '',
      type: type || 'MEMBER'
    });

    const filename = `Receipt-${receiptNo}.pdf`;
    const emailService = require('../services/emailService');
    const result = await emailService.sendReceiptEmail(
      cleanEmail,
      {
        gymName: gymName || 'GymCentric',
        memberName,
        receiptNo,
        amount: Number(amount || 0),
        mode: mode || 'CASH',
        type: type || 'MEMBER'
      },
      pdfBuffer,
      filename
    );

    if (!result.success) {
      return res.status(502).json({
        success: false,
        message: result.error || 'Failed to send email receipt.'
      });
    }

    return res.status(200).json({
      success: true,
      mode: result.mode,
      message: `PDF receipt #${receiptNo} sent to ${cleanEmail}.`
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
