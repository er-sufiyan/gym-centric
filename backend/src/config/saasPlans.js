const SAAS_DURATION_DAYS = {
  '10_DAYS': 10,
  '1_MONTH': 30,
  '3_MONTHS': 90,
  '6_MONTHS': 180,
  '1_YEAR': 365
};

const SAAS_PRICING = {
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

const SAAS_MEMBER_LIMITS = {
  BASE: 200,
  PRO: 500,
  'PRO+': 800
};

function resolveSaasPlan(plan, fallback = 'PRO') {
  return ['BASE', 'PRO', 'PRO+'].includes(plan) ? plan : fallback;
}

function resolveSaasDuration(duration, fallback = '1_MONTH') {
  return SAAS_DURATION_DAYS[duration] ? duration : fallback;
}

function getSaasDurationDays(duration) {
  return SAAS_DURATION_DAYS[resolveSaasDuration(duration)] || 30;
}

function getSaasPrice(plan, duration) {
  const safePlan = resolveSaasPlan(plan);
  const safeDuration = resolveSaasDuration(duration);
  return SAAS_PRICING[safePlan]?.[safeDuration] ?? 0;
}

function getMemberLimit(plan) {
  return SAAS_MEMBER_LIMITS[resolveSaasPlan(plan, 'BASE')] || 200;
}

module.exports = {
  SAAS_DURATION_DAYS,
  SAAS_PRICING,
  SAAS_MEMBER_LIMITS,
  resolveSaasPlan,
  resolveSaasDuration,
  getSaasDurationDays,
  getSaasPrice,
  getMemberLimit
};
