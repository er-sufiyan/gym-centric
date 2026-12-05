const cron = require('node-cron');
const Member = require('../models/Member');
const Payment = require('../models/Payment');
const SaasPayment = require('../models/SaasPayment');
const GymLedgerEntry = require('../models/GymLedgerEntry');
const Attendance = require('../models/Attendance');
const AuditLog = require('../models/AuditLog');

const TRASH_RETENTION_DAYS = 30;
const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;

function getIstMonthKeyParts(date = new Date()) {
  const dateKey = new Date(date).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const [yearStr, monthStr] = dateKey.split('-');
  return { year: Number(yearStr), month: Number(monthStr) };
}

function getStartOfMonthDate(date = new Date()) {
  const { year, month } = getIstMonthKeyParts(date);
  return new Date(`${year}-${String(month).padStart(2, '0')}-01T00:00:00+05:30`);
}

function getEndOfMonthDate(date = new Date()) {
  const { year, month } = getIstMonthKeyParts(date);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return new Date(`${nextYear}-${String(nextMonth).padStart(2, '0')}-01T00:00:00+05:30`);
}

/**
 * Permanently deletes one or more members and ALL associated billing, ledger,
 * attendance, and ImageKit photo records from the database.
 */
async function permanentlyDeleteMembers(
  membersList = [],
  { actorRole = 'GYM_OWNER', details = 'Member & all billing records permanently deleted' } = {}
) {
  const docs = (Array.isArray(membersList) ? membersList : [membersList]).filter((m) => m?._id);
  if (docs.length === 0) return 0;

  const memberIds = docs.map((m) => m._id);
  const photoFileIds = docs.map((m) => m.photoFileId).filter(Boolean);
  const { deleteImageKitFiles } = require('./imagekitService');

  await Promise.all([
    Payment.deleteMany({ memberId: { $in: memberIds } }),
    GymLedgerEntry.deleteMany({ memberId: { $in: memberIds } }),
    Attendance.deleteMany({ memberId: { $in: memberIds } }),
    photoFileIds.length > 0 ? deleteImageKitFiles(photoFileIds).catch(() => {}) : Promise.resolve(),
    Member.deleteMany({ _id: { $in: memberIds } }),
    AuditLog.insertMany(
      docs.map((m) => ({
        gymId: m.gymId,
        actorRole,
        action: 'MEMBER_DELETED',
        memberId: String(m._id),
        memberName: m.name || '',
        rollNo: m.rollNo || '',
        details
      }))
    ).catch(() => {})
  ]);

  return docs.length;
}

async function purgeExpiredTrashedMembers(now = new Date()) {
  const cutoff = new Date(now.getTime() - TRASH_RETENTION_MS);
  const expiredDocs = await Member.find({
    isDeleted: true,
    deletedAt: { $ne: null, $lte: cutoff }
  })
    .select('_id gymId name rollNo photoFileId')
    .lean();

  if (expiredDocs.length === 0) return 0;

  return permanentlyDeleteMembers(expiredDocs, {
    actorRole: 'SUPER_ADMIN',
    details: `Auto-deleted permanently after ${TRASH_RETENTION_DAYS}-day Trash period`
  });
}

async function runRetentionCleanup() {
  try {
    const now = new Date();
    const oneYearAgo = new Date(now);
    oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

    const startOfCurrentMonth = getStartOfMonthDate(now);

    // Sync any non-trashed members whose expiryDate has already passed to EXPIRED
    await Member.updateMany(
      { isDeleted: { $ne: true }, status: 'ACTIVE', expiryDate: { $lt: now } },
      { $set: { status: 'EXPIRED' } }
    );

    const [
      deletedMemberPayments,
      deletedSaasPayments,
      deletedLedger,
      deletedAttendance,
      purgedTrashCount
    ] = await Promise.all([
      Payment.deleteMany({ paymentDate: { $lt: oneYearAgo } }),
      SaasPayment.deleteMany({ paymentDate: { $lt: oneYearAgo } }),
      GymLedgerEntry.deleteMany({ paymentDate: { $lt: startOfCurrentMonth } }),
      Attendance.deleteMany({ checkedInAt: { $lt: oneYearAgo } }),
      purgeExpiredTrashedMembers(now)
    ]);

    if (
      deletedMemberPayments.deletedCount ||
      deletedSaasPayments.deletedCount ||
      deletedLedger.deletedCount ||
      deletedAttendance.deletedCount ||
      purgedTrashCount
    ) {
      console.log(
        `[Retention Cleanup] Removed: ${deletedMemberPayments.deletedCount} member payments (>1yr), ` +
          `${deletedSaasPayments.deletedCount} SaaS payments (>1yr), ` +
          `${deletedLedger.deletedCount} monthly ledger entries (previous month), ` +
          `${deletedAttendance.deletedCount} attendance records (>1yr), ` +
          `${purgedTrashCount} trashed members (>30d)`
      );
    }
  } catch (err) {
    console.error('[Retention Cleanup Error]:', err.message);
  }
}

function startCleanupCron() {
  // Run daily at 00:10 AM
  cron.schedule('10 0 * * *', () => {
    runRetentionCleanup();
  });
}

let lastCleanupRunAt = 0;
let inFlightCleanup = null;

/**
 * Throttled retention cleanup for serverless /bootstrap calls so 5 cleanup
 * write queries don't execute on every dashboard login or refresh.
 */
async function maybeRunRetentionCleanup(minIntervalMs = 6 * 60 * 60 * 1000) {
  const now = Date.now();
  if (now - lastCleanupRunAt < minIntervalMs) {
    return;
  }
  if (!inFlightCleanup) {
    inFlightCleanup = runRetentionCleanup()
      .then(() => {
        lastCleanupRunAt = Date.now();
      })
      .finally(() => {
        inFlightCleanup = null;
      });
  }
  await inFlightCleanup;
}

module.exports = {
  TRASH_RETENTION_DAYS,
  TRASH_RETENTION_MS,
  getEndOfMonthDate,
  getStartOfMonthDate,
  permanentlyDeleteMembers,
  purgeExpiredTrashedMembers,
  runRetentionCleanup,
  maybeRunRetentionCleanup,
  startCleanupCron
};
