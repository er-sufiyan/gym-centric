const PDFDocument = require('pdfkit');

/**
 * Generates an A4 portrait PDF archive of a gym's calendar-month Attendance Register
 * (from the 1st of the month to the end of the month) for the gym owner's offline records.
 */
function generateMonthlyAttendancePdf(data = {}) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 40,
        info: {
          Title: `Attendance Register - ${data.monthLabel || 'Monthly'}`,
          Author: data.gymName || 'FitEntry Gym Management'
        }
      });

      const chunks = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const left = 40;
      const right = doc.page.width - 40;
      const pageWidth = right - left;
      const pageBottom = doc.page.height - 48;

      let pageNumber = 1;

      const drawFooter = () => {
        const footerY = doc.page.height - 32;
        doc
          .moveTo(left, footerY - 6)
          .lineTo(right, footerY - 6)
          .strokeColor('#cbd5e1')
          .lineWidth(0.5)
          .stroke();

        doc
          .font('Helvetica')
          .fontSize(7.5)
          .fillColor('#64748b')
          .text(
            `${data.gymName || 'Gym'} • Owner Offline Attendance Archive (${data.monthStartLabel || ''} – ${data.monthEndLabel || ''})`,
            left,
            footerY,
            { width: pageWidth - 65 }
          );

        doc
          .font('Helvetica-Bold')
          .fontSize(7.5)
          .fillColor('#475569')
          .text(`Page ${pageNumber}`, right - 60, footerY, {
            width: 60,
            align: 'right'
          });
      };

      const startNewPage = () => {
        drawFooter();
        doc.addPage();
        pageNumber += 1;
        return 42;
      };

      const ensureSpace = (currentY, neededHeight) => {
        if (currentY + neededHeight > pageBottom) {
          return startNewPage();
        }
        return currentY;
      };

      // ── Top Dark Header Banner ───────────────────────────────
      doc.rect(0, 0, doc.page.width, 94).fill('#0f172a');

      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor('#22d3ee')
        .text('PRO+ ATTENDANCE ARCHIVE • OFFLINE OWNER RECORD', left, 20, {
          characterSpacing: 1
        });

      doc
        .font('Helvetica-Bold')
        .fontSize(17)
        .fillColor('#ffffff')
        .text(data.gymName || 'FitEntry Gym', left, 35, { width: pageWidth - 190 });

      const isDaily = Boolean(data.isDaily);

      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#94a3b8')
        .text(
          isDaily
            ? `${data.city || 'India'} • Single-Day Attendance Sheet (${data.monthStartLabel || ''})`
            : `${data.city || 'India'} • Calendar Period: ${data.monthStartLabel || ''} to ${data.monthEndLabel || ''}`,
          left,
          58,
          { width: pageWidth - 190 }
        );

      // Month / Daily badge on header right
      doc
        .roundedRect(right - 165, 22, 165, 48, 6)
        .fill('#164e63')
        .strokeColor('#06b6d4')
        .lineWidth(0.75)
        .stroke();

      doc
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .fillColor('#a5f3fc')
        .text(isDaily ? 'DAILY REPORT' : 'CALENDAR MONTH', right - 155, 30, { width: 145, align: 'right' });

      doc
        .font('Helvetica-Bold')
        .fontSize(12)
        .fillColor('#ffffff')
        .text(data.monthLabel || 'Current Month', right - 155, 43, {
          width: 145,
          align: 'right'
        });

      // ── Info Note Strip ──────────────────────────────────────
      let y = 108;
      doc
        .roundedRect(left, y, pageWidth, 28, 5)
        .fill('#f0f9ff')
        .strokeColor('#bae6fd')
        .lineWidth(0.75)
        .stroke();

      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#0369a1')
        .text(
          isDaily
            ? `Daily Attendance Sheet for ${data.monthStartLabel || ''}. Member plan-cycle attendance remains separate. Generated: ${data.generatedAtLabel || ''}`
            : `Owner monthly register runs 1st to month-end (resets next 1st). Member plan-cycle attendance remains separate. Generated: ${data.generatedAtLabel || ''}`,
          left + 10,
          y + 9,
          { width: pageWidth - 20 }
        );

      // ── Summary KPI Cards ────────────────────────────────────
      y += 38;
      const summary = data.summary || {};
      const cards = [
        { label: 'GRANTED CHECK-INS', value: String(summary.grantedCount ?? 0), accent: '#059669' },
        { label: 'MEMBERS ATTENDED', value: String(summary.uniqueMembers ?? 0), accent: '#0284c7' },
        {
          label: 'MORNING / EVENING',
          value: `${summary.morningCount ?? 0} / ${summary.eveningCount ?? 0}`,
          accent: '#7c3aed'
        },
        { label: 'DENIED SCANS', value: String(summary.deniedCount ?? 0), accent: '#e11d48' }
      ];

      const cardGap = 10;
      const cardW = (pageWidth - cardGap * 3) / 4;
      cards.forEach((card, idx) => {
        const cx = left + idx * (cardW + cardGap);
        doc
          .roundedRect(cx, y, cardW, 46, 6)
          .fill('#f8fafc')
          .strokeColor('#cbd5e1')
          .lineWidth(0.75)
          .stroke();

        doc
          .font('Helvetica-Bold')
          .fontSize(7)
          .fillColor('#64748b')
          .text(card.label, cx + 8, y + 8, { width: cardW - 16 });

        doc
          .font('Helvetica-Bold')
          .fontSize(14)
          .fillColor(card.accent)
          .text(card.value, cx + 8, y + 21, { width: cardW - 16 });
      });

      y += 60;

      // ── Peak Gym Hours (Daily PDF only; Month PDF stays strictly Member Days Attended) ──
      const activeHourSlots = isDaily
        ? (Array.isArray(data.hourlyStats) ? data.hourlyStats : []).filter((h) => Number(h.count) > 0)
        : [];
      if (activeHourSlots.length > 0) {
        const topSlots = [...activeHourSlots].sort((a, b) => a.hour - b.hour).slice(0, 12);
        const maxHourCount = Math.max(1, ...topSlots.map((s) => s.count));
        const rushBoxH = 38 + Math.ceil(topSlots.length / 2) * 16;
        y = ensureSpace(y, rushBoxH + 10);

        doc
          .roundedRect(left, y, pageWidth, rushBoxH, 6)
          .fill('#f8fafc')
          .strokeColor('#cbd5e1')
          .lineWidth(0.75)
          .stroke();

        doc
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .fillColor('#0f172a')
          .text(
            `Peak Gym Hours (Rush Time) • Peak: ${summary.peakHourLabel || 'N/A'}`,
            left + 10,
            y + 8
          );

        const colWidth = (pageWidth - 30) / 2;
        const barMaxW = colWidth - 105;
        topSlots.forEach((slot, idx) => {
          const col = idx % 2;
          const row = Math.floor(idx / 2);
          const sx = left + 10 + col * (colWidth + 10);
          const sy = y + 26 + row * 16;
          const fillW = Math.max(4, Math.round((slot.count / maxHourCount) * barMaxW));

          doc.font('Helvetica').fontSize(7.5).fillColor('#334155').text(slot.label, sx, sy, { width: 68 });
          doc.rect(sx + 70, sy + 2, barMaxW, 7).fill('#e2e8f0');
          doc.rect(sx + 70, sy + 2, fillW, 7).fill(slot.hour < 13 ? '#059669' : '#0284c7');
          doc
            .font('Helvetica-Bold')
            .fontSize(7.5)
            .fillColor('#0f172a')
            .text(String(slot.count), sx + colWidth - 28, sy, { width: 28, align: 'right' });
        });

        y += rushBoxH + 12;
      }

      // ── Section 1: Member Summary Table ──────────────────────
      const drawMemberSummaryHeader = (startY) => {
        doc
          .font('Helvetica-Bold')
          .fontSize(9.5)
          .fillColor('#0f172a')
          .text(
            isDaily
              ? `1. Member Summary (${data.monthStartLabel || ''})`
              : `Members Monthly Days Attended (${data.monthStartLabel || ''} – ${data.monthEndLabel || ''})`,
            left,
            startY
          );

        const headerY = startY + 16;
        doc.rect(left, headerY, pageWidth, 20).fill('#0f172a');
        doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#e2e8f0');
        doc.text('#', left + 6, headerY + 6, { width: 22 });
        doc.text('Member Name', left + 30, headerY + 6, { width: 125 });
        doc.text('Roll No', left + 160, headerY + 6, { width: 55 });
        doc.text('Shift', left + 220, headerY + 6, { width: 55 });
        doc.text('Plan', left + 280, headerY + 6, { width: 90 });
        doc.text('Days', left + 375, headerY + 6, { width: 42, align: 'right' });
        doc.text('Check-Ins', left + 422, headerY + 6, { width: 48, align: 'right' });
        doc.text('Last Visit', left + 474, headerY + 6, { width: pageWidth - 480, align: 'right' });
        return headerY + 20;
      };

      const memberRows = Array.isArray(data.memberSummary) ? data.memberSummary : [];
      y = ensureSpace(y, 64);
      y = drawMemberSummaryHeader(y);

      if (memberRows.length === 0) {
        doc
          .rect(left, y, pageWidth, 24)
          .fill('#f8fafc')
          .strokeColor('#e2e8f0')
          .lineWidth(0.5)
          .stroke();
        doc
          .font('Helvetica')
          .fontSize(8.5)
          .fillColor('#64748b')
          .text('No granted member check-ins recorded during this calendar month.', left + 10, y + 7);
        y += 32;
      } else {
        memberRows.forEach((m, index) => {
          if (y + 20 > pageBottom) {
            y = startNewPage();
            y = drawMemberSummaryHeader(y);
          }

          doc.rect(left, y, pageWidth, 19).fill(index % 2 === 0 ? '#ffffff' : '#f8fafc');
          doc
            .moveTo(left, y + 19)
            .lineTo(right, y + 19)
            .strokeColor('#e2e8f0')
            .lineWidth(0.4)
            .stroke();

          doc.font('Helvetica').fontSize(8).fillColor('#475569');
          doc.text(String(index + 1), left + 6, y + 5, { width: 22 });
          doc
            .font('Helvetica-Bold')
            .fillColor('#0f172a')
            .text(String(m.memberName || 'Member').slice(0, 24), left + 30, y + 5, { width: 125 });
          doc
            .font('Helvetica')
            .fillColor('#334155')
            .text(`#${m.rollNo || '--'}`, left + 160, y + 5, { width: 55 });
          doc.text(String(m.shift || '--'), left + 220, y + 5, { width: 55 });
          doc.text(String(m.planName || '--').slice(0, 18), left + 280, y + 5, { width: 90 });
          doc
            .font('Helvetica-Bold')
            .fillColor(Number(m.daysPresent ?? 0) > 0 ? '#059669' : '#64748b')
            .text(`${m.daysPresent ?? 0} ${Number(m.daysPresent ?? 0) === 1 ? 'Day' : 'Days'}`, left + 375, y + 5, {
              width: 42,
              align: 'right'
            });
          doc
            .font('Helvetica-Bold')
            .fillColor('#0284c7')
            .text(String(m.totalCheckIns ?? 0), left + 422, y + 5, { width: 48, align: 'right' });
          doc
            .font('Helvetica')
            .fillColor('#475569')
            .text(String(m.lastVisitLabel || '--'), left + 474, y + 5, {
              width: pageWidth - 480,
              align: 'right'
            });

          y += 19;
        });
        y += 16;
      }

      // ── Section 2: Chronological Attendance Log (Daily PDF Only) ──
      const logs = Array.isArray(data.logs) ? data.logs : [];
      if (isDaily) {
        const drawLogHeader = (startY) => {
          doc
            .font('Helvetica-Bold')
            .fontSize(9.5)
            .fillColor('#0f172a')
            .text(
              `2. Chronological Check-In Register (${logs.length} ${logs.length === 1 ? 'record' : 'records'})`,
              left,
              startY
            );

          const headerY = startY + 16;
          doc.rect(left, headerY, pageWidth, 20).fill('#0f172a');
          doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#e2e8f0');
          doc.text('Date', left + 6, headerY + 6, { width: 78 });
          doc.text('Time', left + 88, headerY + 6, { width: 54 });
          doc.text('Member Name', left + 146, headerY + 6, { width: 120 });
          doc.text('Roll', left + 270, headerY + 6, { width: 46 });
          doc.text('Shift', left + 320, headerY + 6, { width: 52 });
          doc.text('Source', left + 376, headerY + 6, { width: 66 });
          doc.text('Status', left + 446, headerY + 6, { width: pageWidth - 452, align: 'right' });
          return headerY + 20;
        };

        y = ensureSpace(y, 64);
        y = drawLogHeader(y);

        if (logs.length === 0) {
          doc
            .rect(left, y, pageWidth, 24)
            .fill('#f8fafc')
            .strokeColor('#e2e8f0')
            .lineWidth(0.5)
            .stroke();
          doc
            .font('Helvetica')
            .fontSize(8.5)
            .fillColor('#64748b')
            .text('No attendance scan records found for this date.', left + 10, y + 7);
        } else {
          logs.forEach((log, index) => {
            if (y + 19 > pageBottom) {
              y = startNewPage();
              y = drawLogHeader(y);
            }

            const isGranted = log.status === 'GRANTED';
            doc.rect(left, y, pageWidth, 18).fill(index % 2 === 0 ? '#ffffff' : '#f8fafc');
            doc
              .moveTo(left, y + 18)
              .lineTo(right, y + 18)
              .strokeColor('#e2e8f0')
              .lineWidth(0.4)
              .stroke();

            doc.font('Helvetica').fontSize(7.8).fillColor('#334155');
            doc.text(`${log.dateLabel || log.dateKey || '--'} (${log.dayName || ''})`, left + 6, y + 5, {
              width: 78
            });
            doc
              .font('Helvetica-Bold')
              .fillColor('#0f172a')
              .text(String(log.timeLabel || '--'), left + 88, y + 5, { width: 54 });
            doc
              .font('Helvetica-Bold')
              .text(String(log.memberName || 'Member').slice(0, 23), left + 146, y + 5, { width: 120 });
            doc
              .font('Helvetica')
              .fillColor('#475569')
              .text(`#${log.rollNo || '--'}`, left + 270, y + 5, { width: 46 });
            doc.text(String(log.shift || '--'), left + 320, y + 5, { width: 52 });
            doc.text(String(log.source || '--').replace(/_/g, ' '), left + 376, y + 5, { width: 66 });
            doc
              .font('Helvetica-Bold')
              .fillColor(isGranted ? '#059669' : '#e11d48')
              .text(String(log.status || '--'), left + 446, y + 5, {
                width: pageWidth - 452,
                align: 'right'
              });

            y += 18;
          });
        }
      }

      drawFooter();
      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

module.exports = {
  generateMonthlyAttendancePdf
};
