const axios = require('axios');

class WhatsAppService {
  /**
   * Format phone number to international standard (E.164 without '+')
   * e.g. "9876543210" -> "919876543210"
   */
  formatPhone(phone) {
    let clean = String(phone || '').replace(/[^0-9]/g, '');
    if (clean.length === 10) {
      clean = '91' + clean; // Default to India country code 91
    }
    return clean;
  }

  /**
   * Send 6-Digit OTP via WhatsApp
   */
  async sendOtpMessage(phone, otp) {
    const formattedPhone = this.formatPhone(phone);
    const message = `🔐 *GymCentric Login Verification*\n\nYour 6-digit OTP is: *${otp}*\n\nValid for 5 minutes. Do not share this code with anyone.`;

    if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
      console.log(`\n========================================`);
      console.log(`[WHATSAPP SERVICE] OTP Dispatch to ${formattedPhone}`);
      console.log(`OTP Code: ${otp}`);
      console.log(`========================================\n`);
    }

    // If Meta Cloud API is configured in .env, send live WhatsApp message
    if (process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) {
      try {
        const url = `${process.env.WHATSAPP_API_URL || 'https://graph.facebook.com/v21.0'}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
        const templateName = (process.env.WHATSAPP_OTP_TEMPLATE || '').trim();
        const templateComponents = [
          {
            type: 'body',
            parameters: [{ type: 'text', text: String(otp) }]
          }
        ];
        if (process.env.WHATSAPP_OTP_BUTTON === 'true') {
          templateComponents.push({
            type: 'button',
            sub_type: 'url',
            index: '0',
            parameters: [{ type: 'text', text: String(otp) }]
          });
        }
        const payload = templateName
          ? {
              messaging_product: 'whatsapp',
              recipient_type: 'individual',
              to: formattedPhone,
              type: 'template',
              template: {
                name: templateName,
                language: { code: process.env.WHATSAPP_TEMPLATE_LANG || 'en_US' },
                components: templateComponents
              }
            }
          : {
              messaging_product: 'whatsapp',
              recipient_type: 'individual',
              to: formattedPhone,
              type: 'text',
              text: { body: message }
            };

        await axios.post(url, payload, {
          headers: {
            Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
            'Content-Type': 'application/json'
          }
        });
        return { success: true, mode: 'API_DISPATCH' };
      } catch (err) {
        const metaError = err.response?.data?.error?.message || err.response?.data || err.message;
        console.error('[WhatsApp API Error]:', metaError);
        return { success: true, mode: 'CONSOLE_FALLBACK', error: String(metaError) };
      }
    }

    return { success: true, mode: 'DEVELOPMENT_SIMULATION' };
  }

  /**
   * Send Expiry / Renewal Reminder to Gym Member (3d, 2d, 1d, or Expired)
   */
  async sendExpiryReminder(phone, memberName, daysLeft, gymName, milestone = null) {
    const formattedPhone = this.formatPhone(phone);
    if (!formattedPhone || formattedPhone.length < 10) {
      return { success: false, mode: 'INVALID_PHONE' };
    }

    const resolvedMilestone =
      milestone || (daysLeft <= 0 ? 'EXPIRED' : daysLeft === 1 ? '1D' : daysLeft === 2 ? '2D' : '3D');

    let statusPhrase = `ends in ${daysLeft} days`;
    let text = `🔔 *Membership Renewal Reminder*\n\nHi ${memberName}, your subscription at *${gymName}* ends in *${daysLeft} days*. Please renew your plan to avoid interruption.`;

    if (resolvedMilestone === 'EXPIRED' || daysLeft <= 0) {
      statusPhrase = 'has expired';
      text = `⚠️ *Membership Expired*\n\nHi ${memberName}, your subscription at *${gymName}* has *expired*. Please renew your subscription to continue gym access.`;
    } else if (resolvedMilestone === '1D' || daysLeft === 1) {
      statusPhrase = 'ends in 1 day';
      text = `⏳ *Membership Expiring Tomorrow*\n\nHi ${memberName}, your subscription at *${gymName}* ends in *1 day*. Please renew your subscription today.`;
    } else if (resolvedMilestone === '2D' || daysLeft === 2) {
      statusPhrase = 'ends in 2 days';
      text = `🔔 *Membership Expiry Reminder*\n\nHi ${memberName}, your subscription at *${gymName}* ends in *2 days*. Please renew your subscription soon.`;
    } else if (resolvedMilestone === '3D' || daysLeft === 3) {
      statusPhrase = 'ends in 3 days';
      text = `🔔 *Membership Expiry Reminder*\n\nHi ${memberName}, your subscription at *${gymName}* ends in *3 days*. Please renew your subscription to stay active.`;
    }

    console.log(`[WhatsApp Reminder - ${resolvedMilestone}]: To ${formattedPhone} (${memberName}) — ${statusPhrase}`);

    if (process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) {
      try {
        const url = `${process.env.WHATSAPP_API_URL || 'https://graph.facebook.com/v21.0'}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
        const templateName = (process.env.WHATSAPP_REMINDER_TEMPLATE || '').trim();
        const payload = templateName
          ? {
              messaging_product: 'whatsapp',
              recipient_type: 'individual',
              to: formattedPhone,
              type: 'template',
              template: {
                name: templateName,
                language: { code: process.env.WHATSAPP_TEMPLATE_LANG || 'en_US' },
                components: [
                  {
                    type: 'body',
                    parameters: [
                      { type: 'text', text: String(memberName || 'Member') },
                      { type: 'text', text: String(gymName || 'Gym') },
                      { type: 'text', text: statusPhrase }
                    ]
                  }
                ]
              }
            }
          : {
              messaging_product: 'whatsapp',
              recipient_type: 'individual',
              to: formattedPhone,
              type: 'text',
              text: { body: text }
            };

        await axios.post(url, payload, {
          headers: {
            Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
            'Content-Type': 'application/json'
          }
        });
        return { success: true, mode: 'API_DISPATCH', milestone: resolvedMilestone };
      } catch (err) {
        const metaError = err.response?.data?.error?.message || err.response?.data || err.message;
        console.error('[WhatsApp Reminder API Error]:', metaError);
        return { success: true, mode: 'CONSOLE_FALLBACK', error: String(metaError), milestone: resolvedMilestone };
      }
    }

    return { success: true, mode: 'DEVELOPMENT_SIMULATION', milestone: resolvedMilestone };
  }

  /**
   * Shared helper to dispatch a text WhatsApp message (Cloud API when configured, simulation otherwise)
   */
  async _dispatchAttendanceText(formattedPhone, text, logLabel) {
    console.log(`[WhatsApp ${logLabel}]: To ${formattedPhone}`);

    if (process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) {
      try {
        const url = `${process.env.WHATSAPP_API_URL || 'https://graph.facebook.com/v21.0'}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
        await axios.post(
          url,
          {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: formattedPhone,
            type: 'text',
            text: { body: text }
          },
          {
            headers: {
              Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
              'Content-Type': 'application/json'
            }
          }
        );
        return { success: true, mode: 'API_DISPATCH' };
      } catch (err) {
        const metaError = err.response?.data?.error?.message || err.response?.data || err.message;
        console.error(`[WhatsApp ${logLabel} API Error]:`, metaError);
        return {
          success: false,
          mode: 'API_ERROR',
          error: typeof metaError === 'string' ? metaError : JSON.stringify(metaError)
        };
      }
    }

    return { success: true, mode: 'DEVELOPMENT_SIMULATION' };
  }

  /**
   * Send Attendance Confirmation Message to Gym Member on WhatsApp
   */
  async sendAttendanceConfirmation({
    phone,
    gymName,
    memberName,
    rollNo,
    shift,
    planName,
    timeLabel,
    dateLabel,
    daysLeft,
    shiftWarning = ''
  }) {
    const formattedPhone = this.formatPhone(phone);
    if (!formattedPhone || formattedPhone.length < 10) {
      return {
        success: false,
        mode: 'INVALID_PHONE',
        error: 'Member must have a valid 10+ digit WhatsApp phone number before marking attendance.'
      };
    }

    const lines = [
      `✅ *Attendance Marked — ${gymName || 'GymCentric'}*`,
      ``,
      `Hi *${memberName}* (#${rollNo}), your gym attendance has been marked.`,
      ``,
      `⏰ *Time:* ${timeLabel} (${dateLabel})`,
      `🏋️ *Shift:* ${shift || 'MORNING'}`,
      planName ? `📋 *Plan:* ${planName}${Number(daysLeft) > 0 ? ` (${daysLeft}d left)` : ''}` : null,
      shiftWarning ? `⚠️ *Note:* ${shiftWarning}` : null,
      ``,
      `Have a great workout! 💪`
    ].filter(Boolean);

    return this._dispatchAttendanceText(
      formattedPhone,
      lines.join('\n'),
      `Attendance (${memberName} #${rollNo} at ${timeLabel})`
    );
  }

  /**
   * Send Attendance Removal / Mistake Correction Notice to Gym Member on WhatsApp
   */
  async sendAttendanceCancellation({
    phone,
    gymName,
    memberName,
    rollNo,
    shift,
    timeLabel,
    dateLabel
  }) {
    const formattedPhone = this.formatPhone(phone);
    if (!formattedPhone || formattedPhone.length < 10) {
      return {
        success: false,
        mode: 'INVALID_PHONE',
        error: 'Member must have a valid 10+ digit WhatsApp phone number to send cancellation notice.'
      };
    }

    const lines = [
      `⚠️ *Attendance Removed — ${gymName || 'GymCentric'}*`,
      ``,
      `Hi *${memberName}* (#${rollNo}), an attendance entry marked by mistake has been removed from your record.`,
      ``,
      `⏰ *Removed Time:* ${timeLabel} (${dateLabel})`,
      shift ? `🏋️ *Shift:* ${shift}` : null,
      ``,
      `This update was made by your gym owner for accurate attendance history.`
    ].filter(Boolean);

    return this._dispatchAttendanceText(
      formattedPhone,
      lines.join('\n'),
      `Attendance Cancellation (${memberName} #${rollNo} at ${timeLabel})`
    );
  }
}

module.exports = new WhatsAppService();
