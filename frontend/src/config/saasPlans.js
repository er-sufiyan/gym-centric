export const SAAS_PRICING = {
  BASE: {
    '10_DAYS': 0,
    '1_MONTH': 999,
    '3_MONTHS': 2799,
    '6_MONTHS': 5199,
    '1_YEAR': 9990
  },
  PRO: {
    '10_DAYS': 0,
    '1_MONTH': 1599,
    '3_MONTHS': 4499,
    '6_MONTHS': 8399,
    '1_YEAR': 15990
  },
  'PRO+': {
    '10_DAYS': 0,
    '1_MONTH': 2499,
    '3_MONTHS': 6999,
    '6_MONTHS': 12999,
    '1_YEAR': 24990
  }
};

export const SAAS_DURATION_MONTHS = {
  '10_DAYS': 0,
  '1_MONTH': 1,
  '3_MONTHS': 3,
  '6_MONTHS': 6,
  '1_YEAR': 12
};

export const SAAS_DURATION_LABELS = {
  '10_DAYS': '10-Day Free Trial',
  '1_MONTH': 'Monthly',
  '3_MONTHS': '3 Months',
  '6_MONTHS': '6 Months',
  '1_YEAR': 'Yearly (2 Months Free)'
};

export const SAAS_PLAN_LIST = [
  {
    id: 'BASE',
    name: 'BASE',
    badge: '',
    memberLimit: 200,
    shortTag: '200 Members • Billing',
    tagline: 'Basic member register & receipts',
    features: [
      'Up to 200 Members',
      '1-Month Fee Ledger & PDF/CSV Export',
      'WhatsApp & Email Fee Receipts',
      '30-Day Recycle Bin (Trash)'
    ],
    missing: [
      'No Digital QR Member Pass',
      'No Expiry WhatsApp Reminders',
      'No Live Mobile QR Attendance'
    ]
  },
  {
    id: 'PRO',
    name: 'PRO',
    badge: 'MOST POPULAR',
    memberLimit: 500,
    shortTag: '500 Members • QR & Reminders',
    tagline: 'Grow renewals with QR pass & automated reminders',
    features: [
      'Up to 500 Members (2.5x Base)',
      'Digital Member QR Pass & Desk Scanner',
      'Auto-Written 3d / 2d / 1d Expiry Reminders',
      'WhatsApp Member Broadcasts & Offers',
      'Everything in BASE'
    ],
    missing: ['No Self-Scan QR Attendance & Kiosk']
  },
  {
    id: 'PRO+',
    name: 'PRO+',
    badge: 'BEST VALUE',
    memberLimit: 800,
    shortTag: '800 Members • Full Attendance OS',
    tagline: 'Complete hands-free gym automation & rush analytics',
    features: [
      'Up to 800 Members (4x Base)',
      'Wall QR Mobile Attendance (IN / OUT)',
      'Reception Desk Kiosk Mode + Audio Chimes',
      'Peak-Hour Rush Heatmap & Streaks',
      '7-Day Absence Alerts & Attendance PDFs',
      'Everything in PRO'
    ],
    missing: []
  }
];

export function getSaasPrice(plan, duration) {
  return SAAS_PRICING[plan]?.[duration] ?? 0;
}

export function getSaasSavings(plan, duration) {
  const months = SAAS_DURATION_MONTHS[duration] || 0;
  if (months <= 1) return 0;
  const monthlyPrice = SAAS_PRICING[plan]?.['1_MONTH'] || 0;
  const actualPrice = SAAS_PRICING[plan]?.[duration] || 0;
  return Math.max(0, monthlyPrice * months - actualPrice);
}
