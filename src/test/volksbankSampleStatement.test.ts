import jsPDF from 'jspdf';
import * as pdfjsLegacy from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import {
  calculateProgrammeSummaries,
  calculateTotals,
  computeBankBalanceSummary,
  resolveDateRange,
  validateAllocationSet,
} from '../lib/calculations/financeMath';
import {
  formatDateDe,
  formatEurMinor,
  getStatementDisplayLines,
  parseGermanAmountToMinor,
} from '../lib/formatting/germanFormat';
import {
  evaluateMappedRows,
  groupPdfTextItemsIntoLines,
  inferVolksbankMapping,
  parseVolksbankPdfLines,
} from '../lib/import/statementParser';
import {
  Allocation,
  BankTransaction,
  OrganisationSettings,
  Programme,
} from '../types/domain';

/**
 * Verbatim line-level reconstruction of the attached Volksbank Germany Kontoauszug (2023):
 * Opening balance (29.09.2023): 4.049,19 H
 * 13 credit entries totalling 865,00 EUR
 * Carry-forward (Übertrag auf Blatt 2): 4.914,19 H
 */
const SAMPLE_STATEMENT_LINES: string[] = [
  'Bu-Tag Wert Vorgang',
  'alter Kontostand vom 29.09.2023 4.049,19 H',
  '02.10. 02.10. DA-GUTSCHRIFT PN:931 10,00 H',
  'KUNAL SENGUPTA',
  'FRIENDS OF JY',
  '02.10. 02.10. GUTSCHRIFT PN:931 10,00 H',
  'Anna Paul',
  'Jahresbeitrag JY Verein Mitglied',
  '02.10. 02.10. DA-GUTSCHRIFT PN:931 15,00 H',
  'Anthony Arvind Kishore Chand',
  '02.10. 02.10. DA-GUTSCHRIFT PN:931 20,00 H',
  'Jippy Jacob',
  'Nurses Ministry',
  '02.10. 02.10. DA-GUTSCHRIFT PN:931 30,00 H',
  'CHANCHAL JACOB',
  '02.10. 02.10. GUTSCHRIFT PN:931 100,00 H',
  'Anna Paul',
  'OCS contribution 2023',
  '02.10. 02.10. GUTSCHRIFT PN:931 120,00 H',
  'TREESA THOMAS',
  'OCS2023 EREF: MOB.272.UE.548947',
  '02.10. 02.10. GUTSCHRIFT PN:931 120,00 H',
  'JIPPY JACOB',
  'National Assembly 2023',
  '04.10. 03.10. DA-GUTSCHRIFT PN:931 30,00 H',
  'Clindo Devassy Kannanayikkal',
  'Spende',
  '04.10. 03.10. DA-GUTSCHRIFT PN:931 50,00 H',
  'Anilkumar Israel',
  'JY Contribution EREF: 000000009802',
  '04.10. 03.10. GUTSCHRIFT PN:931 120,00 H',
  'JIMMY PAZHAYAKADAVIL VARGHESE',
  'Dr Jimmy P Varghese JY OCS Spende 2023 EREF: MOB.276.U',
  'E.23880',
  '04.10. 04.10. GUTSCHRIFT PN:931 120,00 H',
  'Jacob, Abraham und Mercy',
  'OCS2023 Abraham Jacob Mr.',
  '04.10. 04.10. GUTSCHRIFT PN:931 120,00 H',
  'MARIA JOHNY',
  'OCS2023-MariaJonny EREF: MOB.276.UE.268635',
  'Übertrag auf Blatt 2 4.914,19 H',
  'Bitte beachten Sie die Hinweise auf der Rückseite oder am Ende des Dokuments',
];

describe('Real Volksbank Germany statement verification (29.09.2023 – 04.10.2023)', () => {
  it('parses German Haben (H) and Soll (S) amounts directly', () => {
    expect(parseGermanAmountToMinor('4.049,19 H')).toEqual({
      ok: true,
      amountMinor: 404919,
      type: 'income',
      normalizedDisplay: '4.049,19\u00a0€',
    });
    expect(parseGermanAmountToMinor('10,00 H')).toEqual({
      ok: true,
      amountMinor: 1000,
      type: 'income',
      normalizedDisplay: '10,00\u00a0€',
    });
    expect(parseGermanAmountToMinor('128,40 S')).toEqual({
      ok: true,
      amountMinor: 12840,
      type: 'expense',
      normalizedDisplay: '-128,40\u00a0€',
    });
  });

  it('extracts all 13 multi-line transactions, wrapped EREF references, and balances from the statement', () => {
    const parsed = parseVolksbankPdfLines(SAMPLE_STATEMENT_LINES);

    expect(parsed.openingBalanceDate).toBe('2023-09-29');
    expect(parsed.openingBalanceMinor).toBe(404919);
    expect(parsed.carryForwardMinor).toBe(491419);
    expect(parsed.detectedRows).toHaveLength(13);

    // Check first entry (Kunal Sengupta): Line 1 ignored, Line 2 in counterparty, Line 3 in Verwendungszweck
    expect(parsed.detectedRows[0]).toMatchObject({
      Buchungstag: '02.10.2023',
      Valuta: '02.10.2023',
      'Name Zahlungsbeteiligter': 'KUNAL SENGUPTA',
      Verwendungszweck: 'FRIENDS OF JY',
      Betrag: '10,00 H',
    });

    // Check row without optional Line 3 (Anthony Arvind Kishore Chand): Line 1 ignored, falls back to Line 2
    expect(parsed.detectedRows[2]).toMatchObject({
      'Name Zahlungsbeteiligter': 'Anthony Arvind Kishore Chand',
      Verwendungszweck: 'Anthony Arvind Kishore Chand',
      Betrag: '15,00 H',
    });

    // Check entry with distinct Bu-Tag (04.10.) vs Wert (03.10.) and wrapped EREF token
    expect(parsed.detectedRows[10]).toMatchObject({
      Buchungstag: '04.10.2023',
      Valuta: '03.10.2023',
      'Name Zahlungsbeteiligter': 'JIMMY PAZHAYAKADAVIL VARGHESE',
      Verwendungszweck: 'Dr Jimmy P Varghese JY OCS Spende 2023 EREF: MOB.276.UE.23880',
      Kundenreferenz: 'MOB.276.UE.23880',
      Betrag: '120,00 H',
    });

    // Check last entry (Maria Johny)
    expect(parsed.detectedRows[12]).toMatchObject({
      Buchungstag: '04.10.2023',
      Valuta: '04.10.2023',
      'Name Zahlungsbeteiligter': 'MARIA JOHNY',
      Verwendungszweck: 'OCS2023-MariaJonny EREF: MOB.276.UE.268635',
      Kundenreferenz: 'MOB.276.UE.268635',
      Betrag: '120,00 H',
    });

    // Verify display line formatting (Line 2 + optional Line 3, ignoring any legacy Line 1 prefix)
    expect(
      getStatementDisplayLines({
        counterparty: 'JIMMY PAZHAYAKADAVIL VARGHESE',
        description: 'Dr Jimmy P Varghese JY OCS Spende 2023 EREF: MOB.276.UE.23880',
      })
    ).toEqual({
      primaryLine: 'JIMMY PAZHAYAKADAVIL VARGHESE',
      secondaryLine: 'Dr Jimmy P Varghese JY OCS Spende 2023 EREF: MOB.276.UE.23880',
    });
    expect(
      getStatementDisplayLines({
        counterparty: 'Anthony Arvind Kishore Chand',
        description: 'DA-GUTSCHRIFT PN:931',
      })
    ).toEqual({
      primaryLine: 'Anthony Arvind Kishore Chand',
      secondaryLine: undefined,
    });
  });

  it('validates all 13 entries, assigns unique fingerprints, blocks re-import duplicates, and reconciles 4.049,19 € + 865,00 € = 4.914,19 €', () => {
    const parsed = parseVolksbankPdfLines(SAMPLE_STATEMENT_LINES);
    const headers = Object.keys(parsed.detectedRows[0]);
    const mapping = inferVolksbankMapping(headers);

    const evaluated = evaluateMappedRows(parsed.detectedRows, mapping, []);
    expect(evaluated.every((r) => r.validationStatus === 'valid')).toBe(true);
    expect(evaluated.every((r) => r.duplicateStatus === 'none')).toBe(true);
    expect(evaluated.every((r) => r.selectedForImport)).toBe(true);

    // Ensure all 13 fingerprints are distinct (even same-date same-amount donations from different members)
    const uniqueFps = new Set(evaluated.map((r) => r.fingerprint));
    expect(uniqueFps.size).toBe(13);

    // Materialize as stored BankTransactions
    const txs: BankTransaction[] = evaluated.map((row, idx) => ({
      id: `tx-stmt-${idx + 1}`,
      transactionDate: row.transactionDate!,
      bookingDate: row.bookingDate,
      description: row.description,
      counterparty: row.counterparty,
      reference: row.reference,
      amountMinor: row.amountMinor!,
      type: row.type!,
      currency: 'EUR',
      source: 'pdf',
      externalFingerprint: row.fingerprint!,
      allocationStatus: 'unallocated',
      createdAt: '2023-10-05T10:00:00Z',
      createdBy: 'test-admin',
      updatedAt: '2023-10-05T10:00:00Z',
      updatedBy: 'test-admin',
    }));

    // Re-importing the exact same statement must flag all 13 rows as exact duplicates
    const reimportCheck = evaluateMappedRows(parsed.detectedRows, mapping, txs);
    expect(reimportCheck.every((r) => r.duplicateStatus === 'exact')).toBe(true);
    expect(reimportCheck.every((r) => r.selectedForImport === false)).toBe(true);

    // Financial Totals: 10+10+15+20+30+100+120+120+30+50+120+120+120 = 865,00 EUR
    const totals = calculateTotals(txs);
    expect(totals.totalIncomeMinor).toBe(86500);
    expect(totals.totalExpenseMinor).toBe(0);
    expect(totals.netMovementMinor).toBe(86500);
    expect(totals.transactionCount).toBe(13);

    // Reconcile opening balance (4.049,19 € on 29.09.2023) + transactions = 4.914,19 € (Übertrag auf Blatt 2)
    const settings: OrganisationSettings = {
      organisationName: 'Jesus Youth Germany',
      currency: 'EUR',
      locale: 'de-DE',
      financialYearStartMonth: 1,
      reportingYear: 2023,
      defaultReportingPeriod: 'ytd',
      datePolicy: 'transactionDate',
      openingBalanceMinor: parsed.openingBalanceMinor,
      openingBalanceDate: parsed.openingBalanceDate,
      csvDelimiterPreference: 'auto',
      updatedAt: '2023-10-05T10:00:00Z',
      updatedBy: 'test-admin',
    };

    const bankBalance = computeBankBalanceSummary(txs, [], settings);
    expect(bankBalance.kind).toBe('calculated');
    expect(bankBalance.balanceMinor).toBe(parsed.carryForwardMinor);
    expect(bankBalance.balanceMinor).toBe(491419);
    expect(formatEurMinor(bankBalance.balanceMinor!)).toBe('4.914,19\u00a0€');
    expect(formatDateDe(bankBalance.asOfDate)).toBe('04.10.2023');

    // Verify Booking Date vs Value Date policy (Row 9-11: Bu-Tag 04.10. vs Wert 03.10.)
    const oct3Range = resolveDateRange('custom', 2023, '2023-10-03', {
      startDate: '2023-10-03',
      endDate: '2023-10-03',
    });
    const byValueDate = calculateTotals(
      txs.filter(
        (t) => t.transactionDate >= oct3Range.startDate && t.transactionDate <= oct3Range.endDate
      )
    );
    expect(byValueDate.totalIncomeMinor).toBe(20000); // 30 + 50 + 120 EUR on Wert 03.10.2023

    // Verify Programme allocations for OCS2023, Nurses Ministry, and National Assembly 2023
    const programmes: Programme[] = [
      {
        id: 'prog-ocs',
        name: 'OCS 2023 Contribution',
        status: 'active',
        createdAt: '2023-01-01T00:00:00Z',
        createdBy: 'test-admin',
        updatedAt: '2023-01-01T00:00:00Z',
        updatedBy: 'test-admin',
      },
      {
        id: 'prog-nurses',
        name: 'Nurses Ministry',
        status: 'active',
        createdAt: '2023-01-01T00:00:00Z',
        createdBy: 'test-admin',
        updatedAt: '2023-01-01T00:00:00Z',
        updatedBy: 'test-admin',
      },
      {
        id: 'prog-na',
        name: 'National Assembly 2023',
        status: 'active',
        createdAt: '2023-01-01T00:00:00Z',
        createdBy: 'test-admin',
        updatedAt: '2023-01-01T00:00:00Z',
        updatedBy: 'test-admin',
      },
    ];
    const progMap = new Map(programmes.map((p) => [p.id, p]));

    // Validate assigning Anna Paul (100,00 €), Treesa Thomas (120,00 €), Jimmy (120,00 €), Jacob (120,00 €), Maria (120,00 €) -> 580,00 € OCS
    const ocsTxIndices = [5, 6, 10, 11, 12];
    const allocations: Allocation[] = ocsTxIndices.map((txIdx, i) => {
      const tx = txs[txIdx];
      const v = validateAllocationSet(tx, [{ programmeId: 'prog-ocs', amountMinor: tx.amountMinor }], progMap);
      expect(v.ok).toBe(true);
      return {
        id: `a-ocs-${i}`,
        transactionId: tx.id,
        programmeId: 'prog-ocs',
        amountMinor: tx.amountMinor,
        type: 'income',
        createdAt: '2023-10-05T10:00:00Z',
        createdBy: 'test-admin',
        updatedAt: '2023-10-05T10:00:00Z',
        updatedBy: 'test-admin',
      };
    });

    // Nurses Ministry (tx 3: 20,00 €) & National Assembly (tx 7: 120,00 €)
    allocations.push(
      {
        id: 'a-nurses',
        transactionId: txs[3].id,
        programmeId: 'prog-nurses',
        amountMinor: 2000,
        type: 'income',
        createdAt: '2023-10-05T10:00:00Z',
        createdBy: 'test-admin',
        updatedAt: '2023-10-05T10:00:00Z',
        updatedBy: 'test-admin',
      },
      {
        id: 'a-na',
        transactionId: txs[7].id,
        programmeId: 'prog-na',
        amountMinor: 12000,
        type: 'income',
        createdAt: '2023-10-05T10:00:00Z',
        createdBy: 'test-admin',
        updatedAt: '2023-10-05T10:00:00Z',
        updatedBy: 'test-admin',
      }
    );

    const summaries = calculateProgrammeSummaries(
      programmes,
      txs,
      allocations,
      resolveDateRange('ytd', 2023, '2023-10-04'),
      'transactionDate'
    );
    expect(summaries.find((s) => s.programmeId === 'prog-ocs')?.balanceMinor).toBe(58000);
    expect(summaries.find((s) => s.programmeId === 'prog-nurses')?.balanceMinor).toBe(2000);
    expect(summaries.find((s) => s.programmeId === 'prog-na')?.balanceMinor).toBe(12000);
  });

  it('extracts and parses real binary PDF bytes via PDF.js even with column spans and Y-baseline jitter', async () => {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    doc.setFontSize(9);

    let y = 50;
    const step = 12;
    const writeRow = (cols: Array<{ x: number; text: string; dy?: number }>) => {
      for (const c of cols) {
        doc.text(c.text, c.x, y + (c.dy ?? 0));
      }
      y += step;
    };

    writeRow([
      { x: 30, text: 'Bu-Tag' },
      { x: 70, text: 'Wert' },
      { x: 110, text: 'Vorgang' },
    ]);
    writeRow([
      { x: 180, text: 'alter Kontostand vom 29.09.2023' },
      { x: 480, text: '4.049,19 H', dy: 0.4 },
    ]);

    // First entry with slight Y baseline jitter across columns
    writeRow([
      { x: 30, text: '02.10.' },
      { x: 70, text: '02.10.', dy: 0.2 },
      { x: 110, text: 'DA-GUTSCHRIFT PN:931', dy: -0.3 },
      { x: 480, text: '10,00 H', dy: 0.5 },
    ]);
    writeRow([{ x: 110, text: 'KUNAL SENGUPTA' }]);
    writeRow([{ x: 110, text: 'FRIENDS OF JY' }]);

    // Expense (Soll) entry check alongside credit entry
    writeRow([
      { x: 30, text: '03.10.' },
      { x: 70, text: '03.10.' },
      { x: 110, text: 'GUTSCHRIFT PN:931' },
      { x: 480, text: '120,00 H' },
    ]);
    writeRow([{ x: 110, text: 'JIMMY PAZHAYAKADAVIL VARGHESE' }]);
    writeRow([{ x: 110, text: 'Dr Jimmy P Varghese JY OCS Spende 2023 EREF: MOB.276.U' }]);
    writeRow([{ x: 110, text: 'E.23880' }]);

    writeRow([
      { x: 30, text: '04.10.' },
      { x: 70, text: '04.10.' },
      { x: 110, text: 'ENTGELT KONTOFÜHRUNG' },
      { x: 480, text: '8,50 S' },
    ]);
    writeRow([{ x: 110, text: 'Volksbank eG' }]);

    writeRow([
      { x: 240, text: 'neuer Kontostand vom 04.10.2023' },
      { x: 480, text: '4.170,69 H' },
    ]);

    const pdfBytes = new Uint8Array(doc.output('arraybuffer'));
    const pdf = await pdfjsLegacy.getDocument({ data: pdfBytes }).promise;
    const page = await pdf.getPage(1);
    const content = await page.getTextContent();

    const reconstructedLines = groupPdfTextItemsIntoLines(
      content.items as ReadonlyArray<{ str?: string; transform?: number[] }>
    );
    const parsed = parseVolksbankPdfLines(reconstructedLines);

    expect(parsed.openingBalanceDate).toBe('2023-09-29');
    expect(parsed.openingBalanceMinor).toBe(404919);
    expect(parsed.reportedBalanceDate).toBe('2023-10-04');
    expect(parsed.reportedBalanceMinor).toBe(417069);
    expect(parsed.detectedRows).toHaveLength(3);

    const headers = Object.keys(parsed.detectedRows[0]);
    const evaluated = evaluateMappedRows(
      parsed.detectedRows,
      inferVolksbankMapping(headers),
      []
    );
    expect(evaluated.every((r) => r.validationStatus === 'valid')).toBe(true);
    expect(evaluated[0]).toMatchObject({
      transactionDate: '2023-10-02',
      counterparty: 'KUNAL SENGUPTA',
      amountMinor: 1000,
      type: 'income',
    });
    expect(evaluated[1]).toMatchObject({
      transactionDate: '2023-10-03',
      reference: 'MOB.276.UE.23880',
      amountMinor: 12000,
      type: 'income',
    });
    expect(evaluated[2]).toMatchObject({
      transactionDate: '2023-10-04',
      counterparty: 'Volksbank eG',
      amountMinor: 850,
      type: 'expense',
    });
  });
});
