const cron = require('node-cron');
const Member = require('../models/Member');
const Payment = require('../models/Payment');
const SaasPayment = require('../models/SaasPayment');
const GymLedgerEntry = require('../models/GymLedgerEntry');
const Attendance = require('../models/Attendance');

function getEndOfMonthDate(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 1, 0, 0, 0, 0);
}

function getStartOfMonthDate(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0);
}

async function runRetentionCleanup() {
  try {
    const now = new Date();
    const oneYearAgo = new Date(now);
    oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

    const startOfCurrentMonth = getStartOfMonthDate(now);

    // Sync any members whose expiryDate has already passed to EXPIRED (members are NOT auto-deleted)
    await Member.updateMany(
      { status: 'ACTIVE', expiryDate: { $lt: now } },
      { $set: { status: 'EXPIRED' } }
    );

    const [deletedMemberPayments, deletedSaasPayments, deletedLedger, deletedAttendance] = await Promise.all([
      Payment.deleteMany({ paymentDate: { $lt: oneYearAgo } }),
      SaasPayment.deleteMany({ paymentDate: { $lt: oneYearAgo } }),
      GymLedgerEntry.deleteMany({ paymentDate: { $lt: startOfCurrentMonth } }),
      Attendance.deleteMany({ checkedInAt: { $lt: oneYearAgo } })
    ]);

    if (
      deletedMemberPayments.deletedCount ||
      deletedSaasPayments.deletedCount ||
      deletedLedger.deletedCount ||
      deletedAttendance.deletedCount
    ) {
      console.log(
        `[Retention Cleanup] Removed: ${deletedMemberPayments.deletedCount} member payments (>1yr), ` +
          `${deletedSaasPayments.deletedCount} SaaS payments (>1yr), ` +
          `${deletedLedger.deletedCount} monthly ledger entries (previous month), ` +
          `${deletedAttendance.deletedCount} attendance records (>1yr)`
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
  getEndOfMonthDate,
  getStartOfMonthDate,
  runRetentionCleanup,
  maybeRunRetentionCleanup,
  startCleanupCron
};
