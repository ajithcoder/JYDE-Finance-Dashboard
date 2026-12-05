import { TransactionType } from '../../types/domain';

const EUR_FORMATTER = new Intl.NumberFormat('de-DE', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formats integer cents (`amountMinor`) as German EUR currency (e.g. `1.234,56 €`).
 */
export function formatEurMinor(
  amountMinor: number,
  options?: { signed?: boolean; type?: TransactionType }
): string {
  const safeMinor = Number.isFinite(amountMinor) ? Math.round(amountMinor) : 0;
  let signedMinor = safeMinor;
  if (options?.type === 'expense') {
    signedMinor = -Math.abs(safeMinor);
  } else if (options?.type === 'income') {
    signedMinor = Math.abs(safeMinor);
  }

  const formatted = EUR_FORMATTER.format(Math.abs(signedMinor) / 100);
  if (signedMinor < 0) return `-${formatted}`;
  if (options?.signed && signedMinor > 0) return `+${formatted}`;
  return formatted;
}

/**
 * Formats an ISO `YYYY-MM-DD` date string into German `DD.MM.YYYY`.
 */
export function formatDateDe(isoDate?: string | null): string {
  if (!isoDate) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

/**
 * Formats an ISO timestamp string into German `DD.MM.YYYY, HH:mm`.
 */
export function formatTimestampDe(isoTimestamp?: string | null): string {
  if (!isoTimestamp) return '—';
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return isoTimestamp;
  return new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

/**
 * Parses a German or standard decimal amount string into integer cents and transaction type.
 * Rejects malformed inputs, NaN, and more than 2 decimal places without silently rounding.
 */
export function parseGermanAmountToMinor(
  rawInput: string,
  explicitDirection?: string
): { ok: true; amountMinor: number; type: TransactionType; normalizedDisplay: string } | { ok: false; error: string } {
  const trimmed = rawInput.replace(/[€\s\u00A0]/g, '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Amount is empty.' };
  }

  let negative = false;
  let unsigned = trimmed;
  let inlineDirection: 'H' | 'S' | null = null;

  if (/[Hh]$/.test(unsigned)) {
    inlineDirection = 'H';
    unsigned = unsigned.slice(0, -1);
  } else if (/[Ss]$/.test(unsigned)) {
    inlineDirection = 'S';
    unsigned = unsigned.slice(0, -1);
  }

  if (unsigned.startsWith('-')) {
    negative = true;
    unsigned = unsigned.slice(1);
  } else if (unsigned.startsWith('+')) {
    unsigned = unsigned.slice(1);
  } else if (unsigned.endsWith('-')) {
    negative = true;
    unsigned = unsigned.slice(0, -1);
  }

  if (inlineDirection === 'S') {
    negative = true;
  } else if (inlineDirection === 'H') {
    negative = false;
  }

  if (explicitDirection) {
    const dir = explicitDirection.trim().toUpperCase();
    if (dir === 'S' || dir === 'SOLL' || dir === 'DEBIT' || dir === 'D') {
      negative = true;
    } else if (dir === 'H' || dir === 'HABEN' || dir === 'CREDIT' || dir === 'C') {
      negative = false;
    }
  }

  if (!/^[0-9.,]+$/.test(unsigned)) {
    return { ok: false, error: `Unsupported characters in amount "${rawInput}".` };
  }

  const lastComma = unsigned.lastIndexOf(',');
  const lastDot = unsigned.lastIndexOf('.');
  let normalizedNumeric = unsigned;

  if (lastComma !== -1 && lastDot !== -1) {
    // Both separators present: whichever comes last is decimal separator
    if (lastComma > lastDot) {
      // German style: 1.234,56
      if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$/.test(unsigned)) {
        return { ok: false, error: `Invalid German amount format "${rawInput}".` };
      }
      normalizedNumeric = unsigned.replace(/\./g, '').replace(',', '.');
    } else {
      // English style: 1,234.56
      if (!/^\d{1,3}(,\d{3})*(\.\d{1,2})?$/.test(unsigned)) {
        return { ok: false, error: `Invalid amount format "${rawInput}".` };
      }
      normalizedNumeric = unsigned.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    // Only comma: decimal comma (e.g. 1234,56 or 45,5)
    if (!/^\d+(,\d{1,2})?$/.test(unsigned)) {
      return { ok: false, error: `Amount "${rawInput}" has invalid comma decimals.` };
    }
    normalizedNumeric = unsigned.replace(',', '.');
  } else if (lastDot !== -1) {
    // Only dot: could be thousands separator (1.250) or decimal dot (45.50)
    if (/^\d{1,3}(\.\d{3})+$/.test(unsigned)) {
      normalizedNumeric = unsigned.replace(/\./g, '');
    } else if (/^\d+(\.\d{1,2})?$/.test(unsigned)) {
      normalizedNumeric = unsigned;
    } else {
      return { ok: false, error: `Amount "${rawInput}" has ambiguous or excessive decimal places.` };
    }
  }

  const parts = normalizedNumeric.split('.');
  const whole = Number(parts[0]);
  const fracStr = (parts[1] ?? '').padEnd(2, '0');
  const cents = Number(fracStr);

  if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(cents)) {
    return { ok: false, error: `Amount "${rawInput}" exceeds safe limits.` };
  }

  const amountMinor = whole * 100 + cents;
  if (amountMinor <= 0 || amountMinor > 1_000_000_000) {
    return { ok: false, error: 'Amount must be greater than 0,00 € and within limits.' };
  }

  const type: TransactionType = negative ? 'expense' : 'income';
  return {
    ok: true,
    amountMinor,
    type,
    normalizedDisplay: formatEurMinor(amountMinor, { type }),
  };
}

/**
 * Parses German (`DD.MM.YYYY`, `DD.MM.YY`) or ISO (`YYYY-MM-DD`) date strings strictly,
 * validating calendar days including leap years.
 */
export function parseGermanOrIsoDate(
  rawDate: string
): { ok: true; isoDate: string } | { ok: false; error: string } {
  const trimmed = rawDate.trim();
  if (!trimmed) {
    return { ok: false, error: 'Date is required.' };
  }

  let year: number;
  let month: number;
  let day: number;

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  const deLongMatch = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(trimmed);
  const deShortMatch = /^(\d{1,2})\.(\d{1,2})\.(\d{2})$/.exec(trimmed);

  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (deLongMatch) {
    day = Number(deLongMatch[1]);
    month = Number(deLongMatch[2]);
    year = Number(deLongMatch[3]);
  } else if (deShortMatch) {
    day = Number(deShortMatch[1]);
    month = Number(deShortMatch[2]);
    year = 2000 + Number(deShortMatch[3]);
  } else {
    return { ok: false, error: `Unrecognized date format "${rawDate}". Expected DD.MM.YYYY or YYYY-MM-DD.` };
  }

  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1990 || year > 2100) {
    return { ok: false, error: `Calendar date out of range in "${rawDate}".` };
  }

  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return { ok: false, error: `Invalid calendar day "${rawDate}".` };
  }

  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return { ok: true, isoDate: `${year}-${mm}-${dd}` };
}

/**
 * Formats statement transaction lines for display:
 * ignores bank booking prefixes (Line 1), displays Line 2 (counterparty),
 * and optionally Line 3+ (purpose / Verwendungszweck) when distinct.
 */
export function getStatementDisplayLines(tx: {
  counterparty?: string | null;
  description: string;
}): { primaryLine: string; secondaryLine?: string } {
  const line2 = (tx.counterparty ?? '').trim();
  const cleanedDescription = tx.description
    .replace(/^(?:DA-)?GUTSCHRIFT(?:\s+PN:\d+)?(?:\s*·\s*)?/i, '')
    .replace(
      /^(?:LASTSCHRIFT|UEBERWEISUNG|ÜBERWEISUNG|DAUERAUFTRAG|ENTGELT\s+KONTOFÜHRUNG)(?:\s+PN:\d+)?(?:\s*·\s*)?/i,
      ''
    )
    .trim();

  if (line2) {
    const hasDistinctLine3 =
      cleanedDescription.length > 0 &&
      cleanedDescription.toLowerCase() !== line2.toLowerCase();
    return {
      primaryLine: line2,
      secondaryLine: hasDistinctLine3 ? cleanedDescription : undefined,
    };
  }

  return {
    primaryLine: cleanedDescription || tx.description.trim(),
    secondaryLine: undefined,
  };
}

