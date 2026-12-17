import type { PDFFont } from 'pdf-lib';
import type { VaultIou } from '../types/phoenix';
import { formatMoney } from '../utils/vaultHelpers.ts';

export interface GenerateIouPdfParams {
  iou: VaultIou;
  signerName: string;
  signatureDataUrl: string;
  remainingAmount: number;
  paidAmount: number;
}

const UNICODE_REPLACEMENTS: Record<string, string> = {
  '\u2014': '--',
  '\u2013': '-',
  '\u2018': "'",
  '\u2019': "'",
  '\u201C': '"',
  '\u201D': '"',
  '\u2022': '*',
  '\u2026': '...',
  '\u00A0': ' ',
  '\u200B': '',
  '\u200E': '',
  '\u200F': '',
};

/**
 * Sanitizes text for pdf-lib StandardFonts (WinAnsi encoding) so non-Latin
 * characters never throw at drawText time.
 */
function toWinAnsi(raw: string): { text: string; stripped: boolean } {
  let out = '';
  let stripped = false;
  for (const ch of raw) {
    if (ch in UNICODE_REPLACEMENTS) {
      out += UNICODE_REPLACEMENTS[ch];
      continue;
    }
    const code = ch.charCodeAt(0);
    if (
      ch.length === 1 &&
      ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff))
    ) {
      out += ch;
    } else if (ch === '\t') {
      out += '  ';
    } else if (ch === '\n' || ch === '\r') {
      out += ' ';
    } else {
      stripped = true;
    }
  }
  return { text: out.replace(/\s+/g, ' ').trim(), stripped };
}

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  if (!text) return [];
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
        current = word;
      } else {
        // Hard-break very long tokens
        let chunk = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function truncateToWidth(text: string, font: PDFFont, fontSize: number, maxWidth: number): string {
  if (!text || font.widthOfTextAtSize(text, fontSize) <= maxWidth) return text;
  const ellipsis = '...';
  if (font.widthOfTextAtSize(ellipsis, fontSize) >= maxWidth) return ellipsis;
  let end = text.length;
  while (end > 0 && font.widthOfTextAtSize(`${text.slice(0, end).trimEnd()}${ellipsis}`, fontSize) > maxWidth) {
    end -= 1;
  }
  return `${text.slice(0, end).trimEnd()}${ellipsis}`;
}

function decodePngDataUrl(dataUrl: string): Uint8Array | null {
  const trimmed = dataUrl.trim();
  const match = trimmed.match(/^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const b64 = match[1].replace(/\s+/g, '');
  if (!b64) return null;
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.length > 0 ? bytes : null;
  } catch {
    return null;
  }
}

export async function generateIouPdf(params: GenerateIouPdfParams): Promise<Uint8Array> {
  const { iou, signerName, signatureDataUrl, remainingAmount, paidAmount } = params;
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');

  const pdfDoc = await PDFDocument.create();
  const pageWidth = 595.28; // A4
  const pageHeight = 841.89;
  const margin = 48;
  const contentWidth = pageWidth - margin * 2;
  const page = pdfDoc.addPage([pageWidth, pageHeight]);

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontOblique = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  const nowIso = new Date().toISOString();
  const signedDate = nowIso.slice(0, 10);

  const slate900 = rgb(0.06, 0.09, 0.16);
  const slate700 = rgb(0.2, 0.25, 0.33);
  const slate500 = rgb(0.39, 0.45, 0.55);
  const slate200 = rgb(0.8, 0.84, 0.88);
  const slate50 = rgb(0.97, 0.98, 0.99);
  const gold = rgb(0.85, 0.47, 0.02);
  const emerald = rgb(0.02, 0.59, 0.41);
  const emeraldBg = rgb(0.92, 0.99, 0.96);
  const amberBg = rgb(1.0, 0.97, 0.92);
  const white = rgb(1, 1, 1);

  let anyStripped = false;
  const safe = (raw: string, fallback = ''): string => {
    const res = toWinAnsi(raw);
    if (res.stripped) anyStripped = true;
    return res.text || fallback;
  };

  // Header bar
  const headerHeight = 96;
  page.drawRectangle({
    x: 0,
    y: pageHeight - headerHeight,
    width: pageWidth,
    height: headerHeight,
    color: slate900,
  });
  page.drawRectangle({
    x: 0,
    y: pageHeight - headerHeight - 4,
    width: pageWidth,
    height: 4,
    color: gold,
  });

  page.drawText('ACKNOWLEDGMENT OF DEBT (I.O.U.)', {
    x: margin,
    y: pageHeight - 48,
    size: 18,
    font: fontBold,
    color: white,
  });
  page.drawText('PROJECT PHOENIX  |  THE VAULT', {
    x: margin,
    y: pageHeight - 68,
    size: 9,
    font: fontRegular,
    color: rgb(0.75, 0.8, 0.87),
  });

  const refText = `REF: ${safe(iou.id, 'IOU')}`;
  const dateText = `ISSUED: ${safe(iou.date, signedDate)}`;
  page.drawText(refText, {
    x: pageWidth - margin - fontBold.widthOfTextAtSize(refText, 9),
    y: pageHeight - 46,
    size: 9,
    font: fontBold,
    color: rgb(0.95, 0.8, 0.48),
  });
  page.drawText(dateText, {
    x: pageWidth - margin - fontRegular.widthOfTextAtSize(dateText, 9),
    y: pageHeight - 62,
    size: 9,
    font: fontRegular,
    color: rgb(0.75, 0.8, 0.87),
  });

  let y = pageHeight - headerHeight - 38;

  // Status badge
  const isPaid = iou.paid || remainingAmount <= 0;
  const badgeLabel = isPaid ? 'PAID IN FULL' : 'OPEN BALANCE';
  const badgeWidth = fontBold.widthOfTextAtSize(badgeLabel, 9.5) + 22;
  page.drawRectangle({
    x: margin,
    y: y - 4,
    width: badgeWidth,
    height: 22,
    color: isPaid ? emeraldBg : amberBg,
    borderColor: isPaid ? emerald : gold,
    borderWidth: 1,
  });
  page.drawText(badgeLabel, {
    x: margin + 11,
    y: y + 3,
    size: 9.5,
    font: fontBold,
    color: isPaid ? emerald : gold,
  });

  const directionLabel =
    iou.direction === 'i_owe' ? 'TYPE: PERSONAL OBLIGATION (I OWE)' : 'TYPE: RECEIVABLE (OWED TO ME)';
  page.drawText(directionLabel, {
    x: pageWidth - margin - fontBold.widthOfTextAtSize(directionLabel, 8.5),
    y: y + 3,
    size: 8.5,
    font: fontBold,
    color: slate500,
  });

  y -= 34;

  // Party & declaration block
  const cleanSigner = safe(signerName, 'Signer');
  const cleanPerson = safe(iou.personName, 'Counterparty');
  const debtor = iou.direction === 'i_owe' ? cleanSigner : cleanPerson;
  const creditor = iou.direction === 'i_owe' ? cleanPerson : cleanSigner;

  const colWidth = (contentWidth - 16) / 2;
  const partyBoxHeight = 64;

  page.drawRectangle({
    x: margin,
    y: y - partyBoxHeight,
    width: colWidth,
    height: partyBoxHeight,
    color: slate50,
    borderColor: slate200,
    borderWidth: 1,
  });
  page.drawText('DEBTOR (BORROWER)', {
    x: margin + 14,
    y: y - 20,
    size: 8,
    font: fontBold,
    color: slate500,
  });
  const partyNameMaxWidth = colWidth - 28;
  page.drawText(truncateToWidth(debtor, fontBold, 13, partyNameMaxWidth), {
    x: margin + 14,
    y: y - 42,
    size: 13,
    font: fontBold,
    color: slate900,
  });

  const rightColX = margin + colWidth + 16;
  page.drawRectangle({
    x: rightColX,
    y: y - partyBoxHeight,
    width: colWidth,
    height: partyBoxHeight,
    color: slate50,
    borderColor: slate200,
    borderWidth: 1,
  });
  page.drawText('CREDITOR (LENDER)', {
    x: rightColX + 14,
    y: y - 20,
    size: 8,
    font: fontBold,
    color: slate500,
  });
  page.drawText(truncateToWidth(creditor, fontBold, 13, partyNameMaxWidth), {
    x: rightColX + 14,
    y: y - 42,
    size: 13,
    font: fontBold,
    color: slate900,
  });

  y -= partyBoxHeight + 22;

  const origFormatted = formatMoney(iou.amount, iou.currency);
  const paidFormatted = formatMoney(paidAmount, iou.currency);
  const remFormatted = formatMoney(remainingAmount, iou.currency);

  const declaration =
    iou.direction === 'i_owe'
      ? `I, ${cleanSigner}, hereby acknowledge and confirm that I owe ${cleanPerson} the principal sum of ${origFormatted}, as documented in this statement. ${isPaid ? 'This obligation has been settled in full.' : `The remaining unpaid balance as of ${signedDate} is ${remFormatted}.`}`
      : `This statement records that ${cleanPerson} owes ${cleanSigner} the principal sum of ${origFormatted}. ${isPaid ? 'This receivable has been settled in full.' : `The remaining unpaid balance as of ${signedDate} is ${remFormatted}.`} Verified and signed below by ${cleanSigner}.`;

  const declLines = wrapText(declaration, fontRegular, 10.5, contentWidth);
  for (const line of declLines) {
    page.drawText(line, { x: margin, y, size: 10.5, font: fontRegular, color: slate700 });
    y -= 16;
  }

  y -= 14;

  // Amount summary box
  const summaryRows: Array<{ label: string; value: string; highlight?: boolean }> = [
    { label: 'Original Amount', value: origFormatted },
    { label: 'Paid to Date', value: paidFormatted },
    { label: 'Remaining Balance', value: remFormatted, highlight: true },
    { label: 'Currency', value: iou.currency },
    { label: 'Date Issued', value: safe(iou.date, signedDate) },
  ];
  if (iou.dueDate && iou.dueDate.trim()) {
    summaryRows.push({ label: 'Due Date', value: safe(iou.dueDate) });
  }
  if (iou.paid && iou.paidAt) {
    summaryRows.push({ label: 'Settled On', value: safe(iou.paidAt.slice(0, 10)) });
  }

  const rowHeight = 24;
  const summaryBoxHeight = summaryRows.length * rowHeight + 28;
  page.drawRectangle({
    x: margin,
    y: y - summaryBoxHeight,
    width: contentWidth,
    height: summaryBoxHeight,
    color: slate50,
    borderColor: slate200,
    borderWidth: 1,
  });
  page.drawText('FINANCIAL SUMMARY', {
    x: margin + 16,
    y: y - 18,
    size: 8.5,
    font: fontBold,
    color: slate500,
  });

  let rowY = y - 40;
  for (let i = 0; i < summaryRows.length; i += 1) {
    const row = summaryRows[i];
    if (i > 0) {
      page.drawLine({
        start: { x: margin + 16, y: rowY + 14 },
        end: { x: pageWidth - margin - 16, y: rowY + 14 },
        thickness: 0.5,
        color: slate200,
      });
    }
    page.drawText(row.label, {
      x: margin + 16,
      y: rowY,
      size: row.highlight ? 11 : 10,
      font: row.highlight ? fontBold : fontRegular,
      color: row.highlight ? slate900 : slate700,
    });
    const valFont = row.highlight ? fontBold : fontRegular;
    const valSize = row.highlight ? 12 : 10;
    const valColor = row.highlight ? (isPaid ? emerald : slate900) : slate900;
    page.drawText(row.value, {
      x: pageWidth - margin - 16 - valFont.widthOfTextAtSize(row.value, valSize),
      y: rowY,
      size: valSize,
      font: valFont,
      color: valColor,
    });
    rowY -= rowHeight;
  }

  y -= summaryBoxHeight + 22;

  // Purpose / Notes section
  if (iou.note && iou.note.trim()) {
    const cleanNote = safe(iou.note, '(See original record)');
    const noteLines = wrapText(cleanNote, fontRegular, 10, contentWidth).slice(0, 6);
    page.drawText('PURPOSE / NOTES', {
      x: margin,
      y,
      size: 8.5,
      font: fontBold,
      color: slate500,
    });
    y -= 16;
    for (const line of noteLines) {
      page.drawText(line, { x: margin, y, size: 10, font: fontRegular, color: slate700 });
      y -= 15;
    }
    y -= 12;
  }

  // Partial payment history table
  if (Array.isArray(iou.payments) && iou.payments.length > 0) {
    const minContentY = 202;
    const headerChrome = 16 + 18; // title + table header
    const rowStep = 17;
    const totalPayments = iou.payments.length;
    const fitsAll = y - headerChrome - (totalPayments - 1) * rowStep >= minContentY;
    const maxVisible = fitsAll
      ? totalPayments
      : Math.max(0, Math.floor((y - headerChrome - minContentY) / rowStep));
    if (maxVisible > 0) {
      page.drawText('PAYMENT HISTORY', {
        x: margin,
        y,
        size: 8.5,
        font: fontBold,
        color: slate500,
      });
      y -= 16;

      // Table header
      page.drawRectangle({
        x: margin,
        y: y - 4,
        width: contentWidth,
        height: 18,
        color: rgb(0.92, 0.94, 0.96),
      });
      page.drawText('DATE', { x: margin + 8, y: y + 1, size: 8, font: fontBold, color: slate700 });
      page.drawText('AMOUNT', { x: margin + 105, y: y + 1, size: 8, font: fontBold, color: slate700 });
      page.drawText('NOTE', { x: margin + 230, y: y + 1, size: 8, font: fontBold, color: slate700 });
      y -= 18;

      const visiblePayments = iou.payments.slice(0, maxVisible);
      for (const p of visiblePayments) {
        page.drawText(safe(p.date, '-'), {
          x: margin + 8,
          y,
          size: 9,
          font: fontRegular,
          color: slate700,
        });
        page.drawText(formatMoney(p.amount, iou.currency), {
          x: margin + 105,
          y,
          size: 9,
          font: fontBold,
          color: slate900,
        });
        const pNote = safe(p.note ?? '-', '-');
        const trimmedNote = wrapText(pNote, fontRegular, 9, contentWidth - 238)[0] ?? '-';
        page.drawText(trimmedNote, {
          x: margin + 230,
          y,
          size: 9,
          font: fontRegular,
          color: slate500,
        });
        y -= rowStep;
      }

      if (iou.payments.length > maxVisible) {
        const extra = iou.payments.length - maxVisible;
        page.drawText(`...and ${extra} additional payment${extra === 1 ? '' : 's'}.`, {
          x: margin + 8,
          y,
          size: 8.5,
          font: fontOblique,
          color: slate500,
        });
        y -= 16;
      }
      y -= 10;
    }
  }

  if (anyStripped) {
    const disclaimer = 'Note: Some non-Latin characters were omitted due to standard PDF font limits.';
    page.drawText(disclaimer, {
      x: margin,
      y: 58,
      size: 8,
      font: fontOblique,
      color: slate500,
    });
  }

  // Signature block anchored near bottom
  const sigLineY = 104;
  const sigBoxWidth = 220;
  const sigBoxHeight = 68;

  page.drawText('SIGNATURE', {
    x: margin,
    y: sigLineY + sigBoxHeight + 10,
    size: 8.5,
    font: fontBold,
    color: slate500,
  });

  const pngBytes = decodePngDataUrl(signatureDataUrl);
  if (pngBytes) {
    try {
      const pngImage = await pdfDoc.embedPng(pngBytes);
      const dims = pngImage.scale(1);
      if (dims.width > 0 && dims.height > 0) {
        const scale = Math.min(sigBoxWidth / dims.width, sigBoxHeight / dims.height);
        const drawW = dims.width * scale;
        const drawH = dims.height * scale;
        page.drawImage(pngImage, {
          x: margin,
          y: sigLineY + 4,
          width: drawW,
          height: drawH,
        });
      }
    } catch {
      // Ignore malformed signature PNG; line and printed name still render cleanly
    }
  }

  page.drawLine({
    start: { x: margin, y: sigLineY },
    end: { x: margin + sigBoxWidth + 20, y: sigLineY },
    thickness: 1,
    color: slate700,
  });
  page.drawText(cleanSigner, {
    x: margin,
    y: sigLineY - 15,
    size: 10,
    font: fontBold,
    color: slate900,
  });
  page.drawText(`Signed on ${signedDate}`, {
    x: margin,
    y: sigLineY - 28,
    size: 8.5,
    font: fontRegular,
    color: slate500,
  });

  // Footer
  page.drawLine({
    start: { x: margin, y: 52 },
    end: { x: pageWidth - margin, y: 52 },
    thickness: 0.5,
    color: slate200,
  });
  const footerLeft = `Document ID: ${safe(iou.id, 'IOU')}`;
  const footerRight = `Generated: ${nowIso}`;
  page.drawText(footerLeft, { x: margin, y: 38, size: 7.5, font: fontRegular, color: slate500 });
  page.drawText(footerRight, {
    x: pageWidth - margin - fontRegular.widthOfTextAtSize(footerRight, 7.5),
    y: 38,
    size: 7.5,
    font: fontRegular,
    color: slate500,
  });

  return pdfDoc.save();
}

export async function shareOrDownloadPdf(
  pdfBytes: Uint8Array,
  filename: string,
  title: string,
  text?: string
): Promise<'shared' | 'downloaded'> {
  const safeName = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  const safeBytes = new Uint8Array(pdfBytes);

  if (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function') {
    const file = new File([safeBytes], safeName, { type: 'application/pdf' });
    let canShareFiles = false;
    try {
      canShareFiles = navigator.canShare({ files: [file] });
    } catch {
      canShareFiles = false;
    }
    if (canShareFiles) {
      try {
        await navigator.share({
          files: [file],
          title,
          ...(text ? { text } : {}),
        });
        return 'shared';
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          throw err;
        }
        // Fall through to download fallback for non-cancel share failures
      }
    }
  }

  const blob = new Blob([safeBytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}
