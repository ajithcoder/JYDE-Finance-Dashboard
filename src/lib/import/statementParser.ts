import Papa from 'papaparse';
import * as pdfjsLib from 'pdfjs-dist';
import { BankTransaction, TransactionType } from '../../types/domain';
import {
  parseGermanAmountToMinor,
  parseGermanOrIsoDate,
} from '../formatting/germanFormat';

// Configure PDF.js worker via Vite-resolved module URL when running in browser
if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();
}

export interface CsvColumnMapping {
  transactionDate: string;
  bookingDate?: string;
  description: string;
  counterparty?: string;
  reference?: string;
  amount: string;
  direction?: string; // Optional Soll/Haben column
}

export interface ParsedStatementRow {
  rowIndex: number;
  raw: Record<string, string>;
  transactionDate?: string;
  bookingDate?: string;
  description: string;
  counterparty?: string;
  reference?: string;
  amountMinor?: number;
  type?: TransactionType;
  fingerprint?: string;
  looseKey?: string;
  validationStatus: 'valid' | 'invalid';
  duplicateStatus: 'none' | 'exact' | 'possible';
  matchedTransactionId?: string;
  errorMessage?: string;
  selectedForImport: boolean;
}

export interface ParsedCsvPreview {
  headers: string[];
  delimiter: ';' | ',';
  rows: Record<string, string>[];
  suggestedMapping: CsvColumnMapping;
  reportedBalanceMinor?: number;
  reportedBalanceDate?: string;
}

export function normalizeTextForFingerprint(value?: string): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministic, synchronous 64-bit hex fingerprint using FNV-1a dual-pass
 * yielding a 16+ char alphanumeric ID safe for Firestore document IDs (`^[a-zA-Z0-9_-]+$`).
 */
export function computeDeterministicHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `fp_${part1}${part2}`;
}

export function computeTransactionFingerprint(params: {
  transactionDate: string;
  bookingDate?: string;
  amountMinor: number;
  type: TransactionType;
  description: string;
  counterparty?: string;
  reference?: string;
  rowOccurrenceIndex?: number;
}): string {
  const canonical = [
    params.transactionDate.trim(),
    (params.bookingDate ?? '').trim(),
    String(params.amountMinor),
    params.type,
    normalizeTextForFingerprint(params.description),
    normalizeTextForFingerprint(params.counterparty),
    normalizeTextForFingerprint(params.reference),
    String(params.rowOccurrenceIndex ?? 0),
  ].join('|');

  return computeDeterministicHash(canonical);
}

export function computeLooseDuplicateKey(params: {
  transactionDate: string;
  amountMinor: number;
  type: TransactionType;
  description: string;
}): string {
  return [
    params.transactionDate.trim(),
    String(params.amountMinor),
    params.type,
    normalizeTextForFingerprint(params.description),
  ].join('|');
}

export function inferVolksbankMapping(headers: string[]): CsvColumnMapping {
  const findHeader = (candidates: string[]): string | undefined => {
    for (const candidate of candidates) {
      const found = headers.find((h) => h.toLowerCase().includes(candidate));
      if (found) return found;
    }
    return undefined;
  };

  return {
    transactionDate:
      findHeader(['valuta', 'wertstellung', 'wert', 'transactiondate', 'datum', 'buchungstag', 'bu-tag']) ??
      headers[0] ??
      '',
    bookingDate: findHeader(['buchungstag', 'bu-tag', 'butag', 'bookingdate', 'buchungsdatum']),
    description:
      findHeader(['verwendungszweck', 'buchungstext', 'vorgang', 'description', 'beschreibung']) ??
      headers[1] ??
      '',
    counterparty: findHeader([
      'name zahlungsbeteiligter',
      'begünstigter',
      'auftraggeber',
      'empfänger',
      'empfaenger',
      'counterparty',
    ]),
    reference: findHeader(['kundenreferenz', 'mandatsreferenz', 'referenz', 'eref', 'reference']),
    amount:
      findHeader(['betrag', 'umsatz', 'amount']) ??
      headers[headers.length - 1] ??
      '',
    direction: findHeader(['soll/haben', 'soll / haben', 'sh', 'direction', 'type']),
  };
}

export function parseCsvContent(
  csvText: string,
  preferredDelimiter: 'auto' | ';' | ',' = 'auto'
): ParsedCsvPreview {
  const firstLine = csvText.split(/\r?\n/)[0] ?? '';
  const semicolonCount = (firstLine.match(/;/g) ?? []).length;
  const commaCount = (firstLine.match(/,/g) ?? []).length;

  const delimiter: ';' | ',' =
    preferredDelimiter === 'auto'
      ? semicolonCount >= commaCount
        ? ';'
        : ','
      : preferredDelimiter;

  const parsed = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    delimiter,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });

  const headers = (parsed.meta.fields ?? []).filter(Boolean);
  const rows = (parsed.data ?? []).filter((row) =>
    Object.values(row).some((val) => String(val ?? '').trim() !== '')
  );

  // Best-effort scan for explicit Volksbank closing balance metadata row if present
  let reportedBalanceMinor: number | undefined;
  let reportedBalanceDate: string | undefined;

  const balanceRow = rows.find((r) => {
    const joined = Object.values(r).join(' ').toLowerCase();
    return joined.includes('endsaldo') || joined.includes('schlusssaldo');
  });
  if (balanceRow) {
    const vals = Object.values(balanceRow);
    for (const v of vals) {
      const parsedAmt = parseGermanAmountToMinor(String(v ?? ''));
      if (parsedAmt.ok) {
        reportedBalanceMinor =
          parsedAmt.type === 'expense' ? -parsedAmt.amountMinor : parsedAmt.amountMinor;
      }
      const parsedDt = parseGermanOrIsoDate(String(v ?? ''));
      if (parsedDt.ok) {
        reportedBalanceDate = parsedDt.isoDate;
      }
    }
  }

  return {
    headers,
    delimiter,
    rows,
    suggestedMapping: inferVolksbankMapping(headers),
    reportedBalanceMinor,
    reportedBalanceDate,
  };
}

export function evaluateMappedRows(
  rawRows: Record<string, string>[],
  mapping: CsvColumnMapping,
  existingTransactions: BankTransaction[]
): ParsedStatementRow[] {
  const existingByFingerprint = new Map<string, BankTransaction>();
  const existingByLooseKey = new Map<string, BankTransaction>();

  for (const tx of existingTransactions) {
    existingByFingerprint.set(tx.externalFingerprint, tx);
    const loose = computeLooseDuplicateKey({
      transactionDate: tx.transactionDate,
      amountMinor: tx.amountMinor,
      type: tx.type,
      description: tx.description,
    });
    existingByLooseKey.set(loose, tx);
  }

  const seenFingerprintsInBatch = new Map<string, number>();

  return rawRows.map((raw, idx) => {
    const rawTxDate = String(raw[mapping.transactionDate] ?? '').trim();
    const rawBookingDate = mapping.bookingDate
      ? String(raw[mapping.bookingDate] ?? '').trim()
      : '';
    const description = String(raw[mapping.description] ?? '').trim();
    const counterparty = mapping.counterparty
      ? String(raw[mapping.counterparty] ?? '').trim()
      : '';
    const reference = mapping.reference
      ? String(raw[mapping.reference] ?? '').trim()
      : '';
    const rawAmount = String(raw[mapping.amount] ?? '').trim();
    const rawDirection = mapping.direction
      ? String(raw[mapping.direction] ?? '').trim()
      : undefined;

    const errors: string[] = [];
    const txDateRes = parseGermanOrIsoDate(rawTxDate);
    if (!txDateRes.ok) errors.push(txDateRes.error);

    let bookingIso: string | undefined;
    if (rawBookingDate) {
      const bRes = parseGermanOrIsoDate(rawBookingDate);
      if (bRes.ok) {
        bookingIso = bRes.isoDate;
      } else {
        errors.push(`Booking date: ${bRes.error}`);
      }
    }

    if (!description) {
      errors.push('Description is required.');
    }

    const amtRes = parseGermanAmountToMinor(rawAmount, rawDirection);
    if (!amtRes.ok) {
      errors.push(amtRes.error);
    }

    if (errors.length > 0 || !txDateRes.ok || !amtRes.ok) {
      return {
        rowIndex: idx + 1,
        raw,
        description: description || '(Missing description)',
        counterparty: counterparty || undefined,
        reference: reference || undefined,
        validationStatus: 'invalid',
        duplicateStatus: 'none',
        errorMessage: errors.join(' '),
        selectedForImport: false,
      };
    }

    // Track occurrence count within same file so two genuine recurring entries in one file aren't collapsed
    const baseKey = [
      txDateRes.isoDate,
      bookingIso ?? '',
      amtRes.amountMinor,
      amtRes.type,
      normalizeTextForFingerprint(description),
      normalizeTextForFingerprint(counterparty),
      normalizeTextForFingerprint(reference),
    ].join('|');
    const occIndex = seenFingerprintsInBatch.get(baseKey) ?? 0;
    seenFingerprintsInBatch.set(baseKey, occIndex + 1);

    const fingerprint = computeTransactionFingerprint({
      transactionDate: txDateRes.isoDate,
      bookingDate: bookingIso,
      amountMinor: amtRes.amountMinor,
      type: amtRes.type,
      description,
      counterparty: counterparty || undefined,
      reference: reference || undefined,
      rowOccurrenceIndex: occIndex,
    });

    const looseKey = computeLooseDuplicateKey({
      transactionDate: txDateRes.isoDate,
      amountMinor: amtRes.amountMinor,
      type: amtRes.type,
      description,
    });

    const exactMatch = existingByFingerprint.get(fingerprint);
    if (exactMatch) {
      return {
        rowIndex: idx + 1,
        raw,
        transactionDate: txDateRes.isoDate,
        bookingDate: bookingIso,
        description,
        counterparty: counterparty || undefined,
        reference: reference || undefined,
        amountMinor: amtRes.amountMinor,
        type: amtRes.type,
        fingerprint,
        looseKey,
        validationStatus: 'valid',
        duplicateStatus: 'exact',
        matchedTransactionId: exactMatch.id,
        selectedForImport: false,
      };
    }

    const possibleMatch = existingByLooseKey.get(looseKey);
    if (possibleMatch) {
      return {
        rowIndex: idx + 1,
        raw,
        transactionDate: txDateRes.isoDate,
        bookingDate: bookingIso,
        description,
        counterparty: counterparty || undefined,
        reference: reference || undefined,
        amountMinor: amtRes.amountMinor,
        type: amtRes.type,
        fingerprint,
        looseKey,
        validationStatus: 'valid',
        duplicateStatus: 'possible',
        matchedTransactionId: possibleMatch.id,
        selectedForImport: true, // Let user inspect and decide
      };
    }

    return {
      rowIndex: idx + 1,
      raw,
      transactionDate: txDateRes.isoDate,
      bookingDate: bookingIso,
      description,
      counterparty: counterparty || undefined,
      reference: reference || undefined,
      amountMinor: amtRes.amountMinor,
      type: amtRes.type,
      fingerprint,
      looseKey,
      validationStatus: 'valid',
      duplicateStatus: 'none',
      selectedForImport: true,
    };
  });
}

export interface PdfExtractionResult {
  extractedText: string;
  pageCount: number;
  isLikelyScanned: boolean;
  detectedRows: Record<string, string>[];
  openingBalanceMinor?: number;
  openingBalanceDate?: string;
  reportedBalanceMinor?: number;
  reportedBalanceDate?: string;
  carryForwardMinor?: number;
  warningMessage?: string;
}

function resolvePartialGermanDate(rawDate: string, statementYear: number): string {
  const full = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(rawDate.trim());
  if (full) {
    return `${full[1].padStart(2, '0')}.${full[2].padStart(2, '0')}.${full[3]}`;
  }
  const shortDot = /^(\d{1,2})\.(\d{1,2})\.?$/.exec(rawDate.trim());
  if (shortDot) {
    return `${shortDot[1].padStart(2, '0')}.${shortDot[2].padStart(2, '0')}.${statementYear}`;
  }
  return rawDate.trim();
}

/**
 * Parses visual text lines from a Volksbank Germany Kontoauszug PDF,
 * handling `Bu-Tag`, `Wert`, `Vorgang`, multi-line counterparty + Verwendungszweck,
 * wrapped `EREF:` references, `H`/`S` credit/debit suffixes, and opening/closing balances.
 */
export function parseVolksbankPdfLines(
  lines: string[],
  fallbackYear: number = new Date().getFullYear()
): {
  detectedRows: Record<string, string>[];
  openingBalanceMinor?: number;
  openingBalanceDate?: string;
  reportedBalanceMinor?: number;
  reportedBalanceDate?: string;
  carryForwardMinor?: number;
} {
  let statementYear = fallbackYear;
  let openingBalanceMinor: number | undefined;
  let openingBalanceDate: string | undefined;
  let reportedBalanceMinor: number | undefined;
  let reportedBalanceDate: string | undefined;
  let carryForwardMinor: number | undefined;

  for (const line of lines) {
    const alterMatch =
      /alter\s+kontostand\s+vom\s+(\d{2}\.\d{2}\.\d{4})\s+(-?\d{1,3}(?:\.\d{3})*,\d{2}\s*[HhSs]?)/i.exec(
        line
      );
    if (alterMatch) {
      const dt = parseGermanOrIsoDate(alterMatch[1]);
      const amt = parseGermanAmountToMinor(alterMatch[2]);
      if (dt.ok) {
        openingBalanceDate = dt.isoDate;
        statementYear = Number(dt.isoDate.slice(0, 4));
      }
      if (amt.ok) {
        openingBalanceMinor = amt.type === 'expense' ? -amt.amountMinor : amt.amountMinor;
      }
    }

    const neuerMatch =
      /(?:neuer\s+kontostand|endsaldo|schlusssaldo)\s+(?:vom|per)?\s*(\d{2}\.\d{2}\.\d{4})?\s*(-?\d{1,3}(?:\.\d{3})*,\d{2}\s*[HhSs]?)/i.exec(
        line
      );
    if (neuerMatch) {
      if (neuerMatch[1]) {
        const dt = parseGermanOrIsoDate(neuerMatch[1]);
        if (dt.ok) {
          reportedBalanceDate = dt.isoDate;
          statementYear = Number(dt.isoDate.slice(0, 4));
        }
      }
      const amt = parseGermanAmountToMinor(neuerMatch[2]);
      if (amt.ok) {
        reportedBalanceMinor = amt.type === 'expense' ? -amt.amountMinor : amt.amountMinor;
      }
    }

    const carryMatch =
      /übertrag\s+auf\s+blatt\s+\d+\s+(-?\d{1,3}(?:\.\d{3})*,\d{2}\s*[HhSs]?)/i.exec(line);
    if (carryMatch) {
      const amt = parseGermanAmountToMinor(carryMatch[1]);
      if (amt.ok) {
        carryForwardMinor = amt.type === 'expense' ? -amt.amountMinor : amt.amountMinor;
      }
    }
  }

  // Fallback year scan from any DD.MM.YYYY on page if no balance header matched
  if (statementYear === fallbackYear) {
    for (const line of lines) {
      const yrMatch = /\b\d{2}\.\d{2}\.(\d{4})\b/.exec(line);
      if (yrMatch) {
        statementYear = Number(yrMatch[1]);
        break;
      }
    }
  }

  // Match Volksbank header lines: "02.10. 02.10. DA-GUTSCHRIFT PN:931 10,00 H"
  // or single-date lines: "02.10.2023 GUTSCHRIFT ... 10,00 H"
  const twoDateHeaderRegex =
    /^(\d{2}\.\d{2}\.(?:\d{4})?)\s+(\d{2}\.\d{2}\.(?:\d{4})?)\s+(.+?)\s+(-?\d{1,3}(?:\.\d{3})*,\d{2}\s*[HhSs]?)$/;
  const oneDateHeaderRegex =
    /^(\d{2}\.\d{2}\.\d{4})\s+(.+?)\s+(-?\d{1,3}(?:\.\d{3})*,\d{2}\s*[HhSs]?)$/;

  const isStopLine = (line: string): boolean =>
    /^(?:übertrag\s+auf\s+blatt|neuer\s+kontostand|alter\s+kontostand|bitte\s+beachten\s+sie|bu-tag\s+wert|iban:|bic:|kontoauszug)/i.test(
      line.trim()
    );

  interface StagedEntry {
    bookingDate: string;
    valueDate: string;
    vorgang: string;
    amountRaw: string;
    extraLines: string[];
  }

  const entries: StagedEntry[] = [];
  let current: StagedEntry | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (isStopLine(line)) {
      if (current) {
        entries.push(current);
        current = null;
      }
      continue;
    }

    const m2 = twoDateHeaderRegex.exec(line);
    if (m2) {
      if (current) entries.push(current);
      current = {
        bookingDate: resolvePartialGermanDate(m2[1], statementYear),
        valueDate: resolvePartialGermanDate(m2[2], statementYear),
        vorgang: m2[3].trim(),
        amountRaw: m2[4].trim(),
        extraLines: [],
      };
      continue;
    }

    const m1 = oneDateHeaderRegex.exec(line);
    if (m1) {
      if (current) entries.push(current);
      const d = resolvePartialGermanDate(m1[1], statementYear);
      current = {
        bookingDate: d,
        valueDate: d,
        vorgang: m1[2].trim(),
        amountRaw: m1[3].trim(),
        extraLines: [],
      };
      continue;
    }

    if (current) {
      current.extraLines.push(line);
    }
  }
  if (current) entries.push(current);

  const detectedRows: Record<string, string>[] = entries.map((entry) => {
    const counterparty = entry.extraLines[0] ?? '';
    // Rejoin wrapped lines safely without introducing artificial spaces inside split EREF tokens
    const detailText = entry.extraLines
      .slice(1)
      .reduce((acc, next) => {
        if (!acc) return next;
        if (acc.endsWith('.') || acc.endsWith('-') || acc.endsWith(':') || /EREF:\s*\S+$/i.test(acc) && /^[A-Z0-9.]+$/.test(next)) {
          return `${acc}${next}`;
        }
        return `${acc} ${next}`;
      }, '')
      .trim();

    const erefMatch = /\bEREF:\s*([A-Za-z0-9._-]+)/i.exec(detailText);
    const reference = erefMatch ? erefMatch[1] : '';
    // Ignore Line 1 (entry.vorgang); use Line 3+ (detailText) when available, else Line 2 (counterparty)
    const description = detailText || counterparty || entry.vorgang;

    return {
      Buchungstag: entry.bookingDate,
      Valuta: entry.valueDate,
      'Name Zahlungsbeteiligter': counterparty,
      Verwendungszweck: description,
      Kundenreferenz: reference,
      Betrag: entry.amountRaw,
    };
  });

  return {
    detectedRows,
    openingBalanceMinor,
    openingBalanceDate,
    reportedBalanceMinor,
    reportedBalanceDate,
    carryForwardMinor,
  };
}

export function groupPdfTextItemsIntoLines(
  rawItems: ReadonlyArray<{ str?: string; transform?: number[] }>,
  yTolerance: number = 3
): string[] {
  const positioned: Array<{ x: number; y: number; str: string }> = [];
  for (const item of rawItems) {
    if (!item.str || !item.str.trim()) continue;
    const transform = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
    positioned.push({
      x: Number(transform[4] ?? 0),
      y: Number(transform[5] ?? 0),
      str: item.str,
    });
  }

  // Sort top-to-bottom (descending Y), then left-to-right (ascending X)
  positioned.sort((a, b) => (b.y !== a.y ? b.y - a.y : a.x - b.x));

  const groups: Array<{ y: number; items: Array<{ x: number; str: string }> }> = [];
  for (const item of positioned) {
    const existing = groups.find((g) => Math.abs(g.y - item.y) <= yTolerance);
    if (existing) {
      existing.items.push({ x: item.x, str: item.str });
    } else {
      groups.push({ y: item.y, items: [{ x: item.x, str: item.str }] });
    }
  }

  const lines: string[] = [];
  for (const group of groups) {
    group.items.sort((a, b) => a.x - b.x);
    const lineText = group.items
      .map((i) => i.str)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (lineText) lines.push(lineText);
  }
  return lines;
}

/**
 * Best-effort browser-local PDF text extraction using PDF.js.
 * Reconstructs visual lines via Y-coordinates so multi-line Volksbank Kontoauszug PDFs
 * parse cleanly without external uploads or AI transmission.
 */
export async function extractPdfStatementLocally(
  file: File
): Promise<PdfExtractionResult> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const allLines: string[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const pageLines = groupPdfTextItemsIntoLines(
      content.items as ReadonlyArray<{ str?: string; transform?: number[] }>
    );
    allLines.push(...pageLines);
  }

  const extractedText = allLines.join('\n');
  const isLikelyScanned = extractedText.trim().length < 30;

  if (isLikelyScanned) {
    return {
      extractedText,
      pageCount: pdf.numPages,
      isLikelyScanned: true,
      detectedRows: [],
      warningMessage:
        'No extractable text layer was detected. This PDF appears to be scanned; select a text-based PDF statement or record entries manually.',
    };
  }

  const parsed = parseVolksbankPdfLines(allLines);

  return {
    extractedText,
    pageCount: pdf.numPages,
    isLikelyScanned: false,
    detectedRows: parsed.detectedRows,
    openingBalanceMinor: parsed.openingBalanceMinor,
    openingBalanceDate: parsed.openingBalanceDate,
    reportedBalanceMinor: parsed.reportedBalanceMinor,
    reportedBalanceDate: parsed.reportedBalanceDate,
    carryForwardMinor: parsed.carryForwardMinor,
    warningMessage:
      parsed.detectedRows.length === 0
        ? 'PDF text was extracted, but no structured transaction lines matched automatically. Inspect the extracted text below or record entries manually.'
        : 'PDF extraction completed. Verify every date, counterparty, reference, and EUR amount before importing.',
  };
}
