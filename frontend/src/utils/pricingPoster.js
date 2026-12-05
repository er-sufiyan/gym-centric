import { SAAS_PLAN_LIST, SAAS_PRICING, getSaasSavings } from '../config/saasPlans';

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapTextLines(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Render a high-resolution (1200x1560) GymCentric SaaS Pricing Poster PNG Blob
 * synced directly from SAAS_PRICING & SAAS_PLAN_LIST.
 */
export async function generatePricingPosterBlob({ supportWhatsApp = '' } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 1560;
  const ctx = canvas.getContext('2d');

  // Deep dark background
  ctx.fillStyle = '#060b0e';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle top radial glow
  const glow = ctx.createRadialGradient(600, 140, 40, 600, 140, 560);
  glow.addColorStop(0, 'rgba(34, 211, 238, 0.14)');
  glow.addColorStop(0.5, 'rgba(16, 185, 129, 0.06)');
  glow.addColorStop(1, 'rgba(6, 11, 14, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, canvas.width, 720);

  // Outer frame
  drawRoundedRect(ctx, 36, 36, 1128, 1488, 36);
  ctx.fillStyle = '#0b1418';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1e293b';
  ctx.stroke();

  // Top gradient bar
  drawRoundedRect(ctx, 36, 36, 1128, 14, 7);
  const topGrad = ctx.createLinearGradient(36, 36, 1164, 36);
  topGrad.addColorStop(0, '#06b6d4');
  topGrad.addColorStop(0.5, '#22d3ee');
  topGrad.addColorStop(1, '#10b981');
  ctx.fillStyle = topGrad;
  ctx.fill();

  // Brand header
  ctx.textAlign = 'center';
  ctx.fillStyle = '#22d3ee';
  ctx.font = 'bold 20px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('GYMCENTRIC • SMART GYM OS', 600, 102);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 54px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('All-in-One Gym Management Plans', 600, 165);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 23px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('Automated Billing, Digital QR Passes & Hands-Free Member Attendance', 600, 206);

  // 10-Day Free Trial Highlight Banner
  drawRoundedRect(ctx, 210, 236, 780, 56, 28);
  ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#10b981';
  ctx.stroke();

  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 24px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('START WITH A 10-DAY FREE TRIAL (₹0) — ZERO RISK', 600, 272);

  // 3 Plan Cards
  const cardWidth = 336;
  const cardGap = 24;
  const startX = 72;
  const cardY = 336;
  const cardH = 540;

  SAAS_PLAN_LIST.forEach((plan, idx) => {
    const cx = startX + idx * (cardWidth + cardGap);
    const isPro = plan.id === 'PRO';
    const isProPlus = plan.id === 'PRO+';
    const accent = isProPlus ? '#34d399' : isPro ? '#22d3ee' : '#94a3b8';
    const borderCol = isProPlus ? '#10b981' : isPro ? '#06b6d4' : '#1e293b';
    const bgCol = isProPlus ? 'rgba(16, 185, 129, 0.08)' : isPro ? 'rgba(6, 182, 212, 0.08)' : '#060b0e';

    drawRoundedRect(ctx, cx, cardY, cardWidth, cardH, 24);
    ctx.fillStyle = bgCol;
    ctx.fill();
    ctx.lineWidth = isPro || isProPlus ? 3 : 2;
    ctx.strokeStyle = borderCol;
    ctx.stroke();

    // Badge pill on PRO & PRO+
    if (plan.badge) {
      drawRoundedRect(ctx, cx + 68, cardY - 18, 200, 36, 18);
      ctx.fillStyle = isProPlus ? '#10b981' : '#22d3ee';
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#060b0e';
      ctx.font = 'bold 16px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText(plan.badge, cx + cardWidth / 2, cardY + 6);
    }

    // Plan name & member cap
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(plan.name, cx + 24, cardY + 64);

    ctx.textAlign = 'right';
    ctx.fillStyle = accent;
    ctx.font = 'bold 18px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(`Up to ${plan.memberLimit} Members`, cx + cardWidth - 24, cardY + 60);

    // Monthly & Yearly highlight price
    const monthly = SAAS_PRICING[plan.id]['1_MONTH'];
    const yearly = SAAS_PRICING[plan.id]['1_YEAR'];
    const yearlySave = getSaasSavings(plan.id, '1_YEAR');

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(`₹${monthly.toLocaleString()}`, cx + 24, cardY + 124);

    const priceW = ctx.measureText(`₹${monthly.toLocaleString()}`).width;
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 18px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText('/ month', cx + 32 + priceW, cardY + 122);

    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 17px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(`Yearly: ₹${yearly.toLocaleString()} (Save ₹${yearlySave.toLocaleString()})`, cx + 24, cardY + 156);

    // Divider
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + 24, cardY + 178);
    ctx.lineTo(cx + cardWidth - 24, cardY + 178);
    ctx.stroke();

    // Features list
    let fy = cardY + 214;
    plan.features.slice(0, 5).forEach((feat) => {
      ctx.fillStyle = accent;
      ctx.font = 'bold 19px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText('✓', cx + 24, fy);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 17px system-ui, -apple-system, Segoe UI, sans-serif';
      const lines = wrapTextLines(ctx, feat, cardWidth - 76);
      lines.forEach((line, li) => {
        ctx.fillText(line, cx + 52, fy + li * 22);
      });
      fy += lines.length * 22 + 12;
    });

    // Missing items on BASE/PRO
    if (plan.missing.length > 0 && fy < cardY + cardH - 42) {
      plan.missing.slice(0, 2).forEach((miss) => {
        ctx.fillStyle = '#64748b';
        ctx.font = 'bold 17px system-ui, -apple-system, Segoe UI, sans-serif';
        ctx.fillText('✕', cx + 24, fy);
        ctx.font = '500 16px system-ui, -apple-system, Segoe UI, sans-serif';
        ctx.fillText(miss, cx + 52, fy);
        fy += 28;
      });
    }
  });

  // Full Pricing Comparison Table
  const tableX = 72;
  const tableY = 910;
  const tableW = 1056;
  const rowH = 74;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('Complete Pricing & Multi-Month Savings', tableX, tableY);

  const headerY = tableY + 24;
  drawRoundedRect(ctx, tableX, headerY, tableW, 56, 14);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.stroke();

  const colCenters = [tableX + 140, tableX + 430, tableX + 685, tableX + 940];
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 19px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('DURATION', tableX + 28, headerY + 35);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('BASE (200)', colCenters[1], headerY + 35);
  ctx.fillStyle = '#22d3ee';
  ctx.fillText('PRO • MOST POPULAR', colCenters[2], headerY + 35);
  ctx.fillStyle = '#34d399';
  ctx.fillText('PRO+ • BEST VALUE', colCenters[3], headerY + 35);

  const rows = [
    { key: '1_MONTH', label: 'Monthly (30 Days)' },
    { key: '3_MONTHS', label: '3 Months' },
    { key: '6_MONTHS', label: '6 Months' },
    { key: '1_YEAR', label: 'Yearly (2 Months Free)' }
  ];

  rows.forEach((row, rIdx) => {
    const ry = headerY + 66 + rIdx * (rowH + 8);
    const isYearly = row.key === '1_YEAR';

    drawRoundedRect(ctx, tableX, ry, tableW, rowH, 14);
    ctx.fillStyle = isYearly ? 'rgba(16, 185, 129, 0.08)' : '#060b0e';
    ctx.fill();
    ctx.strokeStyle = isYearly ? 'rgba(16, 185, 129, 0.45)' : '#1e293b';
    ctx.lineWidth = isYearly ? 2.5 : 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = isYearly ? '#34d399' : '#ffffff';
    ctx.font = 'bold 21px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(row.label, tableX + 28, ry + 45);

    ['BASE', 'PRO', 'PRO+'].forEach((planId, pIdx) => {
      const price = SAAS_PRICING[planId][row.key];
      const save = getSaasSavings(planId, row.key);
      const cx = colCenters[pIdx + 1];

      ctx.textAlign = 'center';
      ctx.fillStyle = planId === 'PRO+' ? '#34d399' : planId === 'PRO' ? '#22d3ee' : '#e2e8f0';
      ctx.font = 'bold 26px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText(`₹${price.toLocaleString()}`, cx, save > 0 ? ry + 36 : ry + 46);

      if (save > 0) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 15px system-ui, -apple-system, Segoe UI, sans-serif';
        ctx.fillText(`Save ₹${save.toLocaleString()}`, cx, ry + 59);
      }
    });
  });

  // Footer CTA
  const footerY = 1396;
  drawRoundedRect(ctx, 72, footerY, 1056, 86, 20);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 25px system-ui, -apple-system, Segoe UI, sans-serif';
  const contactText = supportWhatsApp
    ? `Start Your 10-Day Free Trial Today • WhatsApp: ${supportWhatsApp}`
    : 'Start Your 10-Day Free Trial Today — Register Online in 60 Seconds';
  ctx.fillText(contactText, 600, footerY + 38);

  ctx.fillStyle = '#22d3ee';
  ctx.font = 'bold 17px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('GymCentric Smart Gym OS • PRO (Most Popular) • PRO+ (Best Value)', 600, footerY + 67);

  return await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
