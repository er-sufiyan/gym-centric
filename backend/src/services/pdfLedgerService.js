const PDFDocument = require('pdfkit');

/**
 * Generates an A4 portrait PDF of a gym's current calendar-month Fee Ledger.
 */
function generateFeeLedgerPdf(data = {}) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 40,
        info: {
          Title: `Fee Ledger - ${data.monthLabel || 'Monthly'}`,
          Author: data.gymName || 'GymCentric'
        }
      });

      const chunks = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const left = 40;
      const right = doc.page.width - 40;
      const pageWidth = right - left;
      const pageBottom = doc.page.height - 70;
      let pageNumber = 1;

      const drawFooter = () => {
        const footerY = doc.page.height - 54;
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
            `${data.gymName || 'Gym'} • Fee Ledger (${data.monthStartLabel || ''} – ${data.monthEndLabel || ''})`,
            left,
            footerY,
            { width: pageWidth - 70, lineBreak: false, ellipsis: true }
          );

        doc
          .font('Helvetica-Bold')
          .fontSize(7.5)
          .fillColor('#475569')
          .text(`Page ${pageNumber}`, right - 60, footerY, {
            width: 60,
            align: 'right',
            lineBreak: false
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

      // Top Dark Header Banner
      doc.rect(0, 0, doc.page.width, 94).fill('#0f172a');

      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor('#22d3ee')
        .text('GYM OWNER BILLING • 1-MONTH FEE LEDGER', left, 20, {
          characterSpacing: 1
        });

      doc
        .font('Helvetica-Bold')
        .fontSize(17)
        .fillColor('#ffffff')
        .text(data.gymName || 'GymCentric Gym', left, 35, { width: pageWidth - 190 });

      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#94a3b8')
        .text(
          `${data.city || 'India'} • Statement Period: ${data.monthStartLabel || ''} to ${data.monthEndLabel || ''}`,
          left,
          58,
          { width: pageWidth - 190 }
        );

      // Month badge on header right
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
        .text('FEE STATEMENT', right - 155, 30, { width: 145, align: 'right' });

      doc
        .font('Helvetica-Bold')
        .fontSize(12)
        .fillColor('#ffffff')
        .text(data.monthLabel || 'Current Month', right - 155, 43, {
          width: 145,
          align: 'right'
        });

      // Info Note Strip
      let y = 108;
      doc
        .roundedRect(left, y, pageWidth, 28, 5)
        .fill('#f0f9ff')
        .strokeColor('#bae6fd')
        .lineWidth(0.75)
        .stroke();

      doc
        .font('Helvetica')
        .fontSize(7.6)
        .fillColor('#0369a1')
        .text(
          `Official member fee collections for ${data.monthLabel || 'this month'}. • Generated: ${data.generatedAtLabel || ''}`,
          left + 10,
          y + 10,
          { width: pageWidth - 20, lineBreak: false, ellipsis: true }
        );

      // Summary KPI Cards
      y += 38;
      const summary = data.summary || {};
      const formatInr = (num) => `Rs. ${Number(num || 0).toLocaleString('en-IN')}`;
      const cards = [
        { label: 'TOTAL COLLECTED', value: formatInr(summary.totalAmount), accent: '#059669' },
        { label: 'CASH INCOME', value: formatInr(summary.cashTotal), accent: '#0284c7' },
        { label: 'UPI INCOME', value: formatInr(summary.upiTotal), accent: '#7c3aed' },
        { label: 'TRANSACTIONS', value: String(summary.count ?? 0), accent: '#d97706' }
      ];

      const cardGap = 10;
      const cardWidth = (pageWidth - cardGap * 3) / 4;
      cards.forEach((card, idx) => {
        const cx = left + idx * (cardWidth + cardGap);
        doc
          .roundedRect(cx, y, cardWidth, 48, 5)
          .fill('#f8fafc')
          .strokeColor('#e2e8f0')
          .lineWidth(0.75)
          .stroke();

        doc
          .font('Helvetica-Bold')
          .fontSize(7)
          .fillColor('#64748b')
          .text(card.label, cx + 10, y + 9, { width: cardWidth - 20, lineBreak: false });

        doc
          .font('Helvetica-Bold')
          .fontSize(13)
          .fillColor(card.accent)
          .text(card.value, cx + 10, y + 23, { width: cardWidth - 20, lineBreak: false, ellipsis: true });
      });

      y += 62;

      // Table Header & Rows
      const drawTableHeader = (startY) => {
        doc.rect(left, startY, pageWidth, 24).fill('#0f172a');
        doc.font('Helvetica-Bold').fontSize(8).fillColor('#ffffff');
        doc.text('Receipt #', left + 8, startY + 8, { width: 64, lineBreak: false });
        doc.text('Date', left + 74, startY + 8, { width: 64, lineBreak: false });
        doc.text('Member Name', left + 140, startY + 8, { width: 120, lineBreak: false });
        doc.text('Roll No', left + 262, startY + 8, { width: 46, lineBreak: false });
        doc.text('Plan', left + 310, startY + 8, { width: 88, lineBreak: false });
        doc.text('Mode', left + 400, startY + 8, { width: 42, lineBreak: false });
        doc.text('Amount', left + 444, startY + 8, { width: pageWidth - 452, align: 'right', lineBreak: false });
        return startY + 24;
      };

      doc
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .fillColor('#0f172a')
        .text(`Member Fee Transactions (${data.monthStartLabel || ''} – ${data.monthEndLabel || ''})`, left, y);
      y += 18;
      y = drawTableHeader(y);

      const rows = Array.isArray(data.rows) ? data.rows : [];
      if (rows.length === 0) {
        doc
          .rect(left, y, pageWidth, 32)
          .fill('#f8fafc')
          .strokeColor('#e2e8f0')
          .lineWidth(0.5)
          .stroke();
        doc
          .font('Helvetica')
          .fontSize(8.5)
          .fillColor('#64748b')
          .text('No fee transactions recorded in this calendar month.', left + 10, y + 11, {
            width: pageWidth - 20,
            align: 'center'
          });
      } else {
        rows.forEach((row, idx) => {
          if (y + 22 > pageBottom) {
            y = startNewPage();
            y = drawTableHeader(y);
          }

          const rowBg = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
          doc.rect(left, y, pageWidth, 21).fill(rowBg);
          doc
            .moveTo(left, y + 21)
            .lineTo(right, y + 21)
            .strokeColor('#e2e8f0')
            .lineWidth(0.4)
            .stroke();

          doc
            .font('Helvetica-Bold')
            .fontSize(8)
            .fillColor('#0f172a')
            .text(row.receiptNo || '--', left + 8, y + 7, { width: 62, ellipsis: true, lineBreak: false });

          doc
            .font('Helvetica')
            .fontSize(8)
            .fillColor('#475569')
            .text(row.dateLabel || '--', left + 74, y + 7, { width: 62, ellipsis: true, lineBreak: false });

          doc
            .font('Helvetica-Bold')
            .fontSize(8)
            .fillColor('#0f172a')
            .text(row.memberName || 'Member', left + 140, y + 7, { width: 118, ellipsis: true, lineBreak: false });

          doc
            .font('Helvetica')
            .fontSize(8)
            .fillColor('#475569')
            .text(row.rollNo ? `#${row.rollNo}` : '--', left + 262, y + 7, { width: 44, ellipsis: true, lineBreak: false });

          doc
            .font('Helvetica')
            .fontSize(8)
            .fillColor('#475569')
            .text(row.planName || 'Membership', left + 310, y + 7, { width: 86, ellipsis: true, lineBreak: false });

          const isUpi = String(row.mode || '').toUpperCase() === 'UPI';
          doc
            .font('Helvetica-Bold')
            .fontSize(7.5)
            .fillColor(isUpi ? '#7c3aed' : '#0284c7')
            .text(String(row.mode || 'CASH').toUpperCase(), left + 400, y + 7, { width: 42, lineBreak: false });

          doc
            .font('Helvetica-Bold')
            .fontSize(8)
            .fillColor('#059669')
            .text(formatInr(row.amount), left + 444, y + 7, {
              width: pageWidth - 452,
              align: 'right',
              lineBreak: false
            });

          y += 21;
        });

        // Total summary footer bar right below the table
        y = ensureSpace(y, 28);
        doc.rect(left, y, pageWidth, 24).fill('#e0f2fe');
        doc
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .fillColor('#0f172a')
          .text(`TOTAL (${rows.length} ${rows.length === 1 ? 'Receipt' : 'Receipts'})`, left + 8, y + 8, {
            width: 300,
            lineBreak: false
          });
        doc
          .font('Helvetica-Bold')
          .fontSize(9)
          .fillColor('#0369a1')
          .text(formatInr(summary.totalAmount), left + 360, y + 8, {
            width: pageWidth - 368,
            align: 'right',
            lineBreak: false
          });
      }

      drawFooter();
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

module.exports = { generateFeeLedgerPdf };
