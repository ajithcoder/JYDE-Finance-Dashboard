import { describe, expect, it } from 'vitest';
import {
  calculateAllocationProgress,
  calculateProgrammeSummaries,
  calculateTotals,
  computeBankBalanceSummary,
  filterTransactionsByPeriod,
  resolveDateRange,
  validateAllocationSet,
} from '../lib/calculations/financeMath';
import {
  formatDateDe,
  formatEurMinor,
  parseGermanAmountToMinor,
  parseGermanOrIsoDate,
} from '../lib/formatting/germanFormat';
import {
  computeTransactionFingerprint,
  evaluateMappedRows,
  parseCsvContent,
} from '../lib/import/statementParser';
import {
  Allocation,
  BankTransaction,
  ImportBatch,
  OrganisationSettings,
  Programme,
} from '../types/domain';

function makeTx(overrides: Partial<BankTransaction> = {}): BankTransaction {
  return {
    id: 'tx-1',
    transactionDate: '2026-03-15',
    description: 'Spende Jugendfreizeit',
    amountMinor: 10000,
    type: 'income',
    currency: 'EUR',
    source: 'csv',
    externalFingerprint: 'fp_0000000100000001',
    allocationStatus: 'unallocated',
    createdAt: '2026-03-15T10:00:00Z',
    createdBy: 'usr-1',
    updatedAt: '2026-03-15T10:00:00Z',
    updatedBy: 'usr-1',
    ...overrides,
  };
}

function makeProgramme(overrides: Partial<Programme> = {}): Programme {
  return {
    id: 'prog-youth',
    name: 'National Youth Conference',
    status: 'active',
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: 'usr-1',
    updatedAt: '2026-01-01T00:00:00Z',
    updatedBy: 'usr-1',
    ...overrides,
  };
}

describe('German formatting and parsing', () => {
  it('formats integer cents in de-DE EUR format', () => {
    expect(formatEurMinor(123456)).toBe('1.234,56\u00a0€');
    expect(formatEurMinor(123456, { type: 'expense' })).toBe('-1.234,56\u00a0€');
    expect(formatEurMinor(123456, { signed: true, type: 'income' })).toBe('+1.234,56\u00a0€');
  });

  it('formats ISO dates to DD.MM.YYYY', () => {
    expect(formatDateDe('2026-02-28')).toBe('28.02.2026');
    expect(formatDateDe(undefined)).toBe('—');
  });

  it('parses German amounts with thousands separators, decimal comma, and Soll/Haben flags', () => {
    const income = parseGermanAmountToMinor('1.234,56');
    expect(income).toMatchObject({ ok: true, amountMinor: 123456, type: 'income' });

    const expense = parseGermanAmountToMinor('-245,90 €');
    expect(expense).toMatchObject({ ok: true, amountMinor: 24590, type: 'expense' });

    const soll = parseGermanAmountToMinor('89,50', 'S');
    expect(soll).toMatchObject({ ok: true, amountMinor: 8950, type: 'expense' });
  });

  it('rejects zero, negative malformed inputs, and excessive decimal places', () => {
    expect(parseGermanAmountToMinor('0,00').ok).toBe(false);
    expect(parseGermanAmountToMinor('abc').ok).toBe(false);
    expect(parseGermanAmountToMinor('12,345').ok).toBe(false);
  });

  it('validates leap days and German vs ISO date formats', () => {
    expect(parseGermanOrIsoDate('29.02.2024')).toEqual({ ok: true, isoDate: '2024-02-29' });
    expect(parseGermanOrIsoDate('29.02.2025').ok).toBe(false);
    expect(parseGermanOrIsoDate('31.04.2026').ok).toBe(false);
    expect(parseGermanOrIsoDate('2026-12-04')).toEqual({ ok: true, isoDate: '2026-12-04' });
  });
});

describe('Financial totals, period boundaries, and programme balances', () => {
  it('computes income, expense, and net movement without floating point drift', () => {
    const txs = [
      makeTx({ id: 't1', type: 'income', amountMinor: 100033 }),
      makeTx({ id: 't2', type: 'income', amountMinor: 50067 }),
      makeTx({ id: 't3', type: 'expense', amountMinor: 42510 }),
      makeTx({ id: 't4', type: 'expense', amountMinor: 10000, voided: true }),
    ];

    const totals = calculateTotals(txs);
    expect(totals.totalIncomeMinor).toBe(150100);
    expect(totals.totalExpenseMinor).toBe(42510);
    expect(totals.netMovementMinor).toBe(107590);
    expect(totals.transactionCount).toBe(3);
  });

  it('excludes transactions outside reporting period boundaries', () => {
    const range = resolveDateRange('current_quarter', 2026, '2026-04-15');
    expect(range.startDate).toBe('2026-04-01');
    expect(range.endDate).toBe('2026-06-30');

    const txs = [
      makeTx({ id: 'before', transactionDate: '2026-03-31' }),
      makeTx({ id: 'start', transactionDate: '2026-04-01' }),
      makeTx({ id: 'end', transactionDate: '2026-06-30' }),
      makeTx({ id: 'after', transactionDate: '2026-07-01' }),
    ];
    const filtered = filterTransactionsByPeriod(txs, range, 'transactionDate');
    expect(filtered.map((t) => t.id)).toEqual(['start', 'end']);
  });

  it('derives programme balances from allocations within period', () => {
    const progs = [makeProgramme({ id: 'p1', name: 'Munich Youth' })];
    const txs = [
      makeTx({ id: 't1', transactionDate: '2026-05-10', type: 'income', amountMinor: 50000 }),
      makeTx({ id: 't2', transactionDate: '2026-05-12', type: 'expense', amountMinor: 20000 }),
      makeTx({ id: 't3', transactionDate: '2026-01-10', type: 'income', amountMinor: 90000 }),
    ];
    const allocs: Allocation[] = [
      {
        id: 'a1',
        transactionId: 't1',
        programmeId: 'p1',
        amountMinor: 35000,
        type: 'income',
        createdAt: '2026-05-10',
        createdBy: 'u1',
        updatedAt: '2026-05-10',
        updatedBy: 'u1',
      },
      {
        id: 'a2',
        transactionId: 't2',
        programmeId: 'p1',
        amountMinor: 20000,
        type: 'expense',
        createdAt: '2026-05-12',
        createdBy: 'u1',
        updatedAt: '2026-05-12',
        updatedBy: 'u1',
      },
      {
        id: 'a3',
        transactionId: 't3',
        programmeId: 'p1',
        amountMinor: 90000,
        type: 'income',
        createdAt: '2026-01-10',
        createdBy: 'u1',
        updatedAt: '2026-01-10',
        updatedBy: 'u1',
      },
    ];

    const range = resolveDateRange('current_quarter', 2026, '2026-05-01');
    const summaries = calculateProgrammeSummaries(progs, txs, allocs, range, 'transactionDate');
    expect(summaries[0].allocatedIncomeMinor).toBe(35000);
    expect(summaries[0].allocatedExpenseMinor).toBe(20000);
    expect(summaries[0].balanceMinor).toBe(15000);
  });
});

describe('Allocation validation & split progress', () => {
  it('computes unallocated, partially_allocated, and allocated statuses accurately', () => {
    expect(calculateAllocationProgress(10000, []).status).toBe('unallocated');
    expect(calculateAllocationProgress(10000, [{ amountMinor: 4000 }])).toEqual({
      allocatedMinor: 4000,
      remainingMinor: 6000,
      status: 'partially_allocated',
    });
    expect(
      calculateAllocationProgress(10000, [{ amountMinor: 4000 }, { amountMinor: 6000 }]).status
    ).toBe('allocated');
  });

  it('blocks over-allocation and archived programmes', () => {
    const tx = makeTx({ amountMinor: 10000 });
    const progs = new Map<string, Programme>([
      ['p1', makeProgramme({ id: 'p1', status: 'active' })],
      ['p2', makeProgramme({ id: 'p2', status: 'archived', name: 'Old Camp' })],
    ]);

    const over = validateAllocationSet(
      tx,
      [
        { programmeId: 'p1', amountMinor: 6000 },
        { programmeId: 'p1', amountMinor: 5000 },
      ],
      progs
    );
    expect(over.ok).toBe(false);

    const exceed = validateAllocationSet(tx, [{ programmeId: 'p1', amountMinor: 10001 }], progs);
    expect(exceed.ok).toBe(false);

    const archived = validateAllocationSet(tx, [{ programmeId: 'p2', amountMinor: 5000 }], progs);
    expect(archived.ok).toBe(false);
  });
});

describe('CSV parsing & deterministic deduplication', () => {
  it('parses German semicolon CSV with decimal commas and detects exact vs legitimate recurring rows', () => {
    const csv = [
      'Buchungstag;Valuta;Name Zahlungsbeteiligter;Verwendungszweck;Kundenreferenz;Betrag',
      '01.12.2026;01.12.2026;Diakonie Bayern;Monatliche Miete;REF-01;-1.250,00',
      '02.12.2026;02.12.2026;Diakonie Bayern;Monatliche Miete;REF-02;-1.250,00',
      '03.12.2026;03.12.2026;Fehlerhafte Zeile;Ungueltiger Betrag;REF-03;invalid',
    ].join('\n');

    const preview = parseCsvContent(csv, 'auto');
    expect(preview.delimiter).toBe(';');
    expect(preview.rows).toHaveLength(3);

    const existingFingerprint = computeTransactionFingerprint({
      transactionDate: '2026-12-01',
      bookingDate: '2026-12-01',
      amountMinor: 125000,
      type: 'expense',
      description: 'Monatliche Miete',
      counterparty: 'Diakonie Bayern',
      reference: 'REF-01',
      rowOccurrenceIndex: 0,
    });

    const existingTx = makeTx({
      id: 'existing-1',
      transactionDate: '2026-12-01',
      bookingDate: '2026-12-01',
      description: 'Monatliche Miete',
      counterparty: 'Diakonie Bayern',
      reference: 'REF-01',
      amountMinor: 125000,
      type: 'expense',
      externalFingerprint: existingFingerprint,
    });

    const evaluated = evaluateMappedRows(preview.rows, preview.suggestedMapping, [existingTx]);
    expect(evaluated[0].duplicateStatus).toBe('exact');
    expect(evaluated[0].selectedForImport).toBe(false);
    // Different date & reference is NOT marked exact duplicate
    expect(evaluated[1].duplicateStatus).toBe('none');
    expect(evaluated[1].selectedForImport).toBe(true);
    // Invalid amount row is caught cleanly
    expect(evaluated[2].validationStatus).toBe('invalid');
  });
});

describe('Bank balance reporting policy', () => {
  const baseSettings: OrganisationSettings = {
    organisationName: 'Jesus Youth Germany',
    currency: 'EUR',
    locale: 'de-DE',
    financialYearStartMonth: 1,
    reportingYear: 2026,
    defaultReportingPeriod: 'ytd',
    datePolicy: 'transactionDate',
    csvDelimiterPreference: 'auto',
    updatedAt: '2026-01-01T00:00:00Z',
    updatedBy: 'u1',
  };

  it('never labels transaction sum as bank balance when opening and statement balances are missing', () => {
    const result = computeBankBalanceSummary([makeTx()], [], baseSettings);
    expect(result.kind).toBe('unverified');
    expect(result.balanceMinor).toBeNull();
  });

  it('prefers explicit bank-reported closing balance from latest completed import batch', () => {
    const batch: ImportBatch = {
      id: 'b1',
      fileName: 'volksbank_dec.csv',
      fileType: 'csv',
      fileSizeBytes: 1024,
      fileHash: 'hash123456',
      status: 'completed',
      totalRows: 10,
      validRows: 10,
      duplicateRows: 0,
      invalidRows: 0,
      importedRows: 10,
      skippedRows: 0,
      reportedBalanceMinor: 4285090,
      reportedBalanceDate: '2026-12-03',
      createdAt: '2026-12-03T12:00:00Z',
      createdBy: 'u1',
      completedAt: '2026-12-03T12:01:00Z',
    };

    const result = computeBankBalanceSummary([makeTx()], [batch], baseSettings);
    expect(result.kind).toBe('bank_reported');
    expect(result.balanceMinor).toBe(4285090);
    expect(result.asOfDate).toBe('2026-12-03');
  });
});
