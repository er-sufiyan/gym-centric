const mongoose = require('mongoose');

const memberSchema = new mongoose.Schema(
  {
    gymId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Gym',
      required: true,
      index: true
    },
    rollNo: {
      type: String,
      required: [true, 'Roll number is required'],
      trim: true
    },
    name: {
      type: String,
      required: [true, 'Member name is required'],
      trim: true
    },
    phone: {
      type: String,
      required: [true, 'Member phone number is required'],
      trim: true
    },
    email: {
      type: String,
      trim: true,
      default: ''
    },
    photoUrl: {
      type: String,
      default: ''
    },
    photoFileId: {
      type: String,
      default: ''
    },
    admittedDate: {
      type: Date,
      default: Date.now
    },
    shift: {
      type: String,
      enum: ['MORNING', 'EVENING'],
      required: [true, 'Shift slot is required']
    },
    shiftTime: {
      type: String,
      default: ''
    },
    planName: {
      type: String,
      required: true
    },
    planPrice: {
      type: Number,
      required: true
    },
    planDurationDays: {
      type: Number,
      default: 30
    },
    planStartedAt: {
      type: Date,
      default: null
    },
    expiryDate: {
      type: Date,
      required: true
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'EXPIRED', 'INACTIVE'],
      default: 'ACTIVE'
    },
    expiredAt: {
      type: Date,
      default: null
    },
    lastReminderMilestone: {
      type: String,
      enum: ['3D', '2D', '1D', 'EXPIRED', null],
      default: null
    },
    lastReminderSentAt: {
      type: Date,
      default: null
    },
    lastInteractionDate: {
      type: Date,
      default: Date.now
    },
    totalCheckIns: {
      type: Number,
      default: 0
    },
    rank: {
      type: Number,
      default: null
    },
    uniqueQrCode: {
      type: String,
      unique: true,
      index: true
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true
    },
    deletedAt: {
      type: Date,
      default: null,
      index: true
    }
  },
  { timestamps: true }
);

// Members are retained until moved to 30-day Trash and either purged after 30 days or permanently deleted
memberSchema.index({ gymId: 1, rollNo: 1 }, { unique: true });
memberSchema.index({ gymId: 1, phone: 1 });
memberSchema.index({ gymId: 1, status: 1, expiryDate: 1 });
memberSchema.index({ gymId: 1, isDeleted: 1, deletedAt: 1 });

module.exports = mongoose.model('Member', memberSchema);
