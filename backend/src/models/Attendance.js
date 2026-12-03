const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema(
  {
    gymId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Gym',
      required: true,
      index: true
    },
    memberId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Member',
      required: true,
      index: true
    },
    memberName: {
      type: String,
      required: true,
      trim: true
    },
    rollNo: {
      type: String,
      required: true,
      trim: true
    },
    phone: {
      type: String,
      default: '',
      trim: true
    },
    shift: {
      type: String,
      enum: ['MORNING', 'EVENING'],
      default: 'MORNING'
    },
    planName: {
      type: String,
      default: ''
    },
    dateKey: {
      type: String,
      required: true,
      index: true
    },
    checkedInAt: {
      type: Date,
      default: Date.now,
      index: true
    },
    checkedOutAt: {
      type: Date,
      default: null
    },
    source: {
      type: String,
      enum: ['MOBILE_QR', 'OWNER_SCAN', 'MANUAL'],
      default: 'MOBILE_QR'
    },
    checkOutSource: {
      type: String,
      enum: ['', 'MOBILE_QR', 'OWNER_SCAN', 'MANUAL'],
      default: ''
    },
    status: {
      type: String,
      enum: ['GRANTED', 'DENIED'],
      default: 'GRANTED'
    },
    shiftMismatch: {
      type: Boolean,
      default: false
    },
    shiftWarning: {
      type: String,
      default: ''
    },
    reason: {
      type: String,
      default: ''
    }
  },
  { timestamps: true }
);

attendanceSchema.index({ gymId: 1, dateKey: -1, checkedInAt: -1 });
attendanceSchema.index({ gymId: 1, memberId: 1, dateKey: 1, checkedInAt: -1 });

module.exports = mongoose.model('Attendance', attendanceSchema);
