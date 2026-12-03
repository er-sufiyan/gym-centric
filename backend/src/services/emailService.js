const nodemailer = require('nodemailer');

function escapeHtml(val = '') {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHeaderText(val = '') {
  return String(val || '').replace(/[\r\n"]/g, ' ').trim();
}

class EmailService {
  createTransporter() {
    const user = (process.env.SMTP_USER || '').trim();
    const pass = (process.env.SMTP_PASS || '').trim();
    if (!user || !pass) return null;

    const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
    const port = Number(process.env.SMTP_PORT || 465);
    const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465;

    return nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass }
    });
  }

  /**
   * Send 6-Digit OTP to Registered Gym Owner Email
   */
  async sendOtpEmail(toEmail, otp, gymName = 'GymCentric', ownerName = 'Gym Owner') {
    const cleanEmail = String(toEmail || '').trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { success: false, mode: 'NO_EMAIL' };
    }

    const transporter = this.createTransporter();
    if (!transporter) {
      if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
        console.log(`[EMAIL SERVICE - SIMULATION] OTP ${otp} for ${cleanEmail} (${gymName})`);
      }
      return { success: true, mode: 'DEVELOPMENT_SIMULATION' };
    }

    const fromAddress = (process.env.SMTP_FROM || process.env.SMTP_USER).trim();
    const safeOwnerName = escapeHtml(ownerName);
    const safeGymName = escapeHtml(gymName);
    const safeOtp = escapeHtml(otp);

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#060b0e; color:#e2e8f0; padding:32px 20px;">
        <div style="max-width:480px; margin:0 auto; background:#0b1418; border:1px solid #1e293b; border-radius:20px; padding:28px;">
          <div style="font-size:18px; font-weight:800; color:#ffffff; margin-bottom:4px;">
            GymCentric<span style="color:#22d3ee;">.</span>
          </div>
          <div style="font-size:11px; letter-spacing:2px; text-transform:uppercase; color:#94a3b8; margin-bottom:20px;">
            Gym Owner Login Verification
          </div>
          <p style="font-size:14px; color:#cbd5e1; line-height:1.5; margin:0 0 16px;">
            Hi <strong>${safeOwnerName}</strong>, use this 6-digit OTP to sign in and manage <strong>${safeGymName}</strong>:
          </p>
          <div style="background:#060b0e; border:1px solid rgba(34,211,238,0.4); border-radius:14px; padding:18px; text-align:center; margin:20px 0;">
            <span style="font-size:32px; font-weight:900; letter-spacing:8px; color:#22d3ee;">${safeOtp}</span>
          </div>
          <p style="font-size:12px; color:#94a3b8; margin:0;">
            This code expires in <strong>5 minutes</strong>. Do not share it with anyone.
          </p>
        </div>
      </div>
    `;

    try {
      await transporter.sendMail({
        from: `"GymCentric" <${fromAddress}>`,
        to: cleanEmail,
        subject: `GymCentric OTP: ${safeHeaderText(otp)} (Valid for 5 minutes)`,
        text: `Hi ${ownerName}, your 6-digit GymCentric OTP for ${gymName} is ${otp}. Valid for 5 minutes.`,
        html
      });
      return { success: true, mode: 'EMAIL_DISPATCH' };
    } catch (err) {
      console.error('[Email OTP Error]:', err.message);
      return { success: true, mode: 'CONSOLE_FALLBACK', error: err.message };
    }
  }

  /**
   * Send Automatic Expiry / Renewal Reminder Email to Gym Member
   */
  async sendExpiryReminderEmail(toEmail, memberName, daysLeft, gymName = 'GymCentric', milestone = null) {
    const cleanEmail = String(toEmail || '').trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { success: false, mode: 'NO_EMAIL' };
    }

    const resolvedMilestone =
      milestone || (daysLeft <= 0 ? 'EXPIRED' : daysLeft === 1 ? '1D' : daysLeft === 2 ? '2D' : '3D');

    let badge = 'EXPIRING SOON';
    let headline = `Your subscription ends in ${daysLeft} days`;
    let accent = '#f59e0b';

    if (resolvedMilestone === 'EXPIRED' || daysLeft <= 0) {
      badge = 'SUBSCRIPTION EXPIRED';
      headline = 'Your subscription has expired';
      accent = '#f43f5e';
    } else if (resolvedMilestone === '1D' || daysLeft === 1) {
      badge = '1 DAY LEFT';
      headline = 'Your subscription ends in 1 day';
      accent = '#f59e0b';
    } else if (resolvedMilestone === '2D' || daysLeft === 2) {
      badge = '2 DAYS LEFT';
      headline = 'Your subscription ends in 2 days';
      accent = '#22d3ee';
    } else if (resolvedMilestone === '3D' || daysLeft === 3) {
      badge = '3 DAYS LEFT';
      headline = 'Your subscription ends in 3 days';
      accent = '#22d3ee';
    }

    const transporter = this.createTransporter();
    if (!transporter) {
      console.log(`[EMAIL REMINDER - SIMULATION] (${resolvedMilestone}) ${cleanEmail} — ${headline}`);
      return { success: true, mode: 'DEVELOPMENT_SIMULATION' };
    }

    const fromAddress = (process.env.SMTP_FROM || process.env.SMTP_USER).trim();
    const safeGymName = escapeHtml(gymName);
    const safeMemberName = escapeHtml(memberName);
    const safeHeadline = escapeHtml(headline);
    const headerGymName = safeHeaderText(gymName);
    const text = `Hi ${memberName}, ${headline} at ${gymName}. Please renew your subscription to continue uninterrupted gym access.`;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#060b0e; color:#e2e8f0; padding:32px 20px;">
        <div style="max-width:480px; margin:0 auto; background:#0b1418; border:1px solid #1e293b; border-radius:20px; padding:28px;">
          <div style="font-size:18px; font-weight:800; color:#ffffff; margin-bottom:4px;">
            ${safeGymName}<span style="color:#22d3ee;">.</span>
          </div>
          <div style="display:inline-block; margin-top:6px; padding:4px 10px; border-radius:999px; font-size:10px; font-weight:800; letter-spacing:1.5px; color:${accent}; border:1px solid ${accent};">
            ${badge}
          </div>
          <h2 style="font-size:20px; font-weight:800; color:#ffffff; margin:18px 0 10px;">
            ${safeHeadline}
          </h2>
          <p style="font-size:14px; color:#cbd5e1; line-height:1.55; margin:0 0 16px;">
            Hi <strong>${safeMemberName}</strong>, please renew your gym subscription at <strong>${safeGymName}</strong> to keep your membership active without interruption.
          </p>
          <p style="font-size:12px; color:#94a3b8; margin:0;">
            Visit the gym desk or contact your gym owner to renew your plan.
          </p>
        </div>
      </div>
    `;

    try {
      await transporter.sendMail({
        from: `"${headerGymName}" <${fromAddress}>`,
        to: cleanEmail,
        subject: `${headerGymName}: ${safeHeaderText(headline)} — Please renew`,
        text,
        html
      });
      return { success: true, mode: 'EMAIL_DISPATCH' };
    } catch (err) {
      console.error('[Email Reminder Error]:', err.message);
      return { success: true, mode: 'CONSOLE_FALLBACK', error: err.message };
    }
  }

  /**
   * Send PDF Billing Receipt / Status Notice to Member Email
   */
  async sendReceiptEmail(toEmail, opts, pdfBuffer, pdfFilename = 'Receipt.pdf') {
    const cleanEmail = String(toEmail || '').trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { success: false, mode: 'NO_EMAIL' };
    }

    const transporter = this.createTransporter();
    if (!transporter) {
      console.log(`[EMAIL RECEIPT - SIMULATION] ${pdfFilename} -> ${cleanEmail}`);
      return { success: true, mode: 'DEVELOPMENT_SIMULATION' };
    }

    const fromAddress = (process.env.SMTP_FROM || process.env.SMTP_USER).trim();
    const gymName = safeHeaderText(opts.gymName || 'GymCentric');
    const isStatusChange =
      opts.type === 'STATUS_CHANGE_ACTIVE' || opts.type === 'STATUS_CHANGE_EXPIRED';
    const subject = isStatusChange
      ? `${gymName}: Membership Status Update (${opts.type === 'STATUS_CHANGE_ACTIVE' ? 'ACTIVE' : 'INACTIVE'})`
      : `${gymName}: Official Fee Receipt #${safeHeaderText(opts.receiptNo || '')}`;

    const text = isStatusChange
      ? `Hi ${opts.memberName}, your membership status at ${gymName} has been updated. Please see the attached PDF notice.`
      : `Hi ${opts.memberName}, thank you for your payment of Rs. ${Number(opts.amount || 0).toLocaleString('en-IN')} (${opts.mode || 'CASH'}) at ${gymName}. Please find your official PDF receipt attached.`;

    try {
      await transporter.sendMail({
        from: `"${gymName}" <${fromAddress}>`,
        to: cleanEmail,
        subject,
        text,
        attachments: pdfBuffer
          ? [
              {
                filename: pdfFilename,
                content: pdfBuffer,
                contentType: 'application/pdf'
              }
            ]
          : []
      });
      return { success: true, mode: 'EMAIL_PDF_DISPATCH' };
    } catch (err) {
      console.error('[Email Receipt Error]:', err.message);
      return { success: false, mode: 'EMAIL_ERROR', error: err.message };
    }
  }
}

module.exports = new EmailService();
