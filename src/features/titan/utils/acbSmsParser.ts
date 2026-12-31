export interface ParsedAcbSms {
  raw: string;
  transferDate: string;
  accountNumber: string;
  amount: number | null;
  senderCompany: string;
  content: string;
  invoiceNumber: string;
}

function parseVnOrUsIntegerAmount(rawDigits: string): number | null {
  const cleaned = rawDigits.trim();
  if (!cleaned) return null;
  // Handle optional decimal suffix like ".00" or ",00" if strictly 1-2 digits after last separator
  const withoutTrailingZeroDec = cleaned.replace(/[.,]0{1,2}$/, '');
  const digitsOnly = withoutTrailingZeroDec.replace(/\D/g, '');
  if (!digitsOnly) return null;
  const num = Number(digitsOnly);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function extractInvoiceNumber(searchArea: string): string {
  const hdMatch =
    /(?:\b(?:SO\s+)?(?:HD|HĐ|HOA\s*DON|HÓA\s*ĐƠN)(?:\s*SO|\s*GTGT|\s*VAT)?\s*[:#.-]?\s*)(\d{1,12})\b/iu.exec(
      searchArea
    ) ?? /\bH[DĐ](\d{1,12})\b/i.exec(searchArea);
  return hdMatch?.[1] ?? '';
}

/**
 * Parses tab-separated (or multi-space-separated) ACB bank statement rows such as:
 * "30/12/2026\t14:03\tACB\t188533919\tTiền vào\t825.000\t3.207.718.935\tCT TNHH CN CHINH XAC CHI SIEU VIET NAM\tCT TNHH CN CHINH XAC CHI SIEU VIET NAM CHUYEN TIEN CTY TITAN GD 6364BFTVGLUGV6NM 301226-14:03:24"
 */
function parseAcbStatementRow(rawLine: string): ParsedAcbSms | null {
  const trimmed = rawLine.trim();
  if (!trimmed) return null;

  const tabCols = trimmed.split('\t').map((c) => c.trim());
  const cols =
    tabCols.length >= 6
      ? tabCols
      : /\bACB\b/i.test(trimmed) && /\d{1,2}\/\d{1,2}\/\d{4}/.test(trimmed)
        ? trimmed.split(/\s{2,}/).map((c) => c.trim())
        : null;

  if (cols && cols.length >= 6) {
    const looksLikeDate = /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(cols[0] ?? '');
    const looksLikeTime = /^\d{1,2}:\d{2}(?::\d{2})?$/.test(cols[1] ?? '');
    const looksLikeAcb = /^ACB$/i.test(cols[2] ?? '');
    const looksLikeAccount = /^\d{5,20}$/.test(cols[3] ?? '');
    if (looksLikeDate && (looksLikeTime || looksLikeAcb || looksLikeAccount)) {
      const datePart = cols[0] ?? '';
      const timePart = looksLikeTime ? cols[1] ?? '' : '';
      const transferDate = [datePart, timePart].filter(Boolean).join(' ');
      const accountNumber = cols[3] ?? '';
      // col[4] = "Tiền vào" (or direction label), col[5] = amount, col[6] = balance (ignored)
      const amountRaw =
        /^\d[\d.,]*$/.test(cols[5] ?? '')
          ? cols[5] ?? ''
          : /^\d[\d.,]*$/.test(cols[4] ?? '')
            ? cols[4] ?? ''
            : '';
      const amount = amountRaw ? parseVnOrUsIntegerAmount(amountRaw) : null;
      const senderCompany = (cols[7] ?? '').trim();
      const content = cols.slice(8).join(' ').trim();
      return {
        raw: trimmed,
        transferDate,
        accountNumber,
        amount,
        senderCompany,
        content,
        invoiceNumber: extractInvoiceNumber(content || trimmed),
      };
    }
  }

  // Fallback for collapsed single-space copy-paste of statement row:
  // "30/12/2026 14:03 ACB 188533919 Tiền vào 825.000 3.207.718.935 COMPANY CONTENT"
  const flatMatch =
    /^(\d{1,2}\/\d{1,2}\/\d{4})\s+(\d{1,2}:\d{2}(?::\d{2})?)\s+ACB\s+(\d{5,20})\s+(?:Tiền\s*vào|Tien\s*vao|Tiền\s*ra|Tien\s*ra|\+|-)?\s*([\d.,]+)\s+[\d.,]+\s+(.+)$/iu.exec(
      trimmed.replace(/\s+/g, ' ')
    );
  if (flatMatch) {
    const rest = (flatMatch[5] ?? '').trim();
    const contentSplitIdx = rest.search(/\b(?:CHUYEN\s*TIEN|THANH\s*TOAN|CK|TT\s|GD\s)/i);
    const senderCompany =
      contentSplitIdx > 0 ? rest.slice(0, contentSplitIdx).trim() : rest;
    const content = rest;
    return {
      raw: trimmed,
      transferDate: `${flatMatch[1]} ${flatMatch[2]}`,
      accountNumber: flatMatch[3] ?? '',
      amount: parseVnOrUsIntegerAmount(flatMatch[4] ?? ''),
      senderCompany,
      content,
      invoiceNumber: extractInvoiceNumber(content),
    };
  }

  return null;
}

/**
 * Parses Vietnamese ACB bank transfer notification SMS messages such as:
 * "ACB: TK 188533919(VND) + 320,144,000 luc 08:05 09/10/2026. So du 2,175,355,772. GD: CTY TNHH SX & TM THEP TAY NAM-THANH TOAN TIEN HANG HD 3045"
 * as well as tab-separated ACB bank statement rows.
 */
export function parseAcbSms(rawInput: string): ParsedAcbSms | null {
  // Check structured tab-separated / statement row format before collapsing whitespace
  const statementParsed = parseAcbStatementRow(rawInput);
  if (statementParsed) return statementParsed;

  const raw = rawInput.replace(/\s+/g, ' ').trim();
  if (!raw) return null;

  // 1) Amount: digits right after '+'
  const amountMatch = /\+\s*([\d.,]+)/.exec(raw);
  const amount = amountMatch?.[1] ? parseVnOrUsIntegerAmount(amountMatch[1]) : null;

  // 2) Account number: after "TK"
  const accountMatch = /\bTK\s*:?\s*(\d{5,20})/i.exec(raw);
  const accountNumber = accountMatch?.[1] ?? '';

  // 3) Transfer date/time
  let transferDate = '';
  const lucMatch = /luc\s+(\d{1,2}:\d{2}(?::\d{2})?)\s+(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(raw);
  if (lucMatch?.[1] && lucMatch[2]) {
    transferDate = `${lucMatch[2]} ${lucMatch[1]}`;
  } else {
    const dateTimeMatch = /(\d{1,2}\/\d{1,2}\/\d{4})\s+(\d{1,2}:\d{2}(?::\d{2})?)/.exec(raw);
    if (dateTimeMatch?.[1] && dateTimeMatch[2]) {
      transferDate = `${dateTimeMatch[1]} ${dateTimeMatch[2]}`;
    } else {
      const dateOnlyMatch = /(\d{1,2}\/\d{1,2}\/\d{4})/.exec(raw);
      if (dateOnlyMatch?.[1]) {
        transferDate = dateOnlyMatch[1];
      }
    }
  }

  // 4) Transfer content: after "GD:"
  const gdMatch = /\bGD\s*:\s*(.+)$/i.exec(raw);
  const content = (gdMatch?.[1] ?? '').trim().replace(/\.+$/, '').trim();

  // 5) Sender company: text before first '-' (or '/' fallback) inside content
  let senderCompany = '';
  if (content) {
    const dashIdx = content.indexOf('-');
    if (dashIdx > 0) {
      senderCompany = content.slice(0, dashIdx).trim();
    } else {
      const slashIdx = content.indexOf('/');
      senderCompany = (slashIdx > 0 ? content.slice(0, slashIdx) : content).trim();
    }
  }

  // 6) Invoice number: extract digits after HD / HĐ / HOA DON
  const invoiceNumber = extractInvoiceNumber(content || raw);

  return {
    raw,
    transferDate,
    accountNumber,
    amount,
    senderCompany,
    content,
    invoiceNumber,
  };
}

/**
 * Splits a multi-line text containing one or more ACB SMS messages or bank statement rows
 * (separated by newlines or repeated "ACB:" prefixes) and returns all meaningfully parsed entries.
 */
export function parseAcbSmsList(rawInput: string): ParsedAcbSms[] {
  const normalized = rawInput.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const rawSegments: string[] = [];
  for (const line of normalized.split('\n')) {
    const trimmedLine = line.trim();
    if (!trimmedLine) continue;
    // Also split if user pasted multiple "ACB:" messages on the same line
    const parts = trimmedLine.split(/(?=\bACB\s*:)/i);
    for (const part of parts) {
      const cleaned = part.trim();
      if (cleaned) rawSegments.push(cleaned);
    }
  }

  const results: ParsedAcbSms[] = [];
  for (const seg of rawSegments) {
    const parsed = parseAcbSms(seg);
    if (!parsed) continue;
    const hasMeaningfulField =
      parsed.amount !== null ||
      Boolean(parsed.accountNumber) ||
      Boolean(parsed.transferDate) ||
      Boolean(parsed.content) ||
      Boolean(parsed.senderCompany);
    if (hasMeaningfulField) {
      results.push(parsed);
    }
  }
  return results;
}

