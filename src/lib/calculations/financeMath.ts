import {
  Allocation,
  AllocationStatus,
  BankBalanceSummary,
  BankTransaction,
  DatePolicy,
  DateRange,
  ImportBatch,
  OrganisationSettings,
  Programme,
  ProgrammeSummary,
  ReportingPeriodPreset,
} from '../../types/domain';
import { formatDateDe } from '../formatting/germanFormat';

export function resolveDateRange(
  preset: ReportingPeriodPreset,
  reportingYear: number,
  referenceIsoDate: string,
  customRange?: { startDate: string; endDate: string }
): DateRange {
  if (preset === 'custom' && customRange?.startDate && customRange?.endDate) {
    return {
      startDate: customRange.startDate,
      endDate: customRange.endDate,
      label: `${formatDateDe(customRange.startDate)} – ${formatDateDe(customRange.endDate)}`,
    };
  }

  const [, refMonthStr] = referenceIsoDate.split('-');
  const refMonth = Math.min(12, Math.max(1, Number(refMonthStr) || 12));
  const year = reportingYear;
  const pad = (n: number) => String(n).padStart(2, '0');
  const lastDayOfMonth = (y: number, m: number) =>
    new Date(Date.UTC(y, m, 0)).getUTCDate();

  if (preset === 'current_month') {
    const start = `${year}-${pad(refMonth)}-01`;
    const end = `${year}-${pad(refMonth)}-${pad(lastDayOfMonth(year, refMonth))}`;
    return {
      startDate: start,
      endDate: end,
      label: `${pad(refMonth)}.${year} (${formatDateDe(start)} – ${formatDateDe(end)})`,
    };
  }

  if (preset === 'current_quarter') {
    const quarter = Math.floor((refMonth - 1) / 3) + 1;
    const startMonth = (quarter - 1) * 3 + 1;
    const endMonth = startMonth + 2;
    const start = `${year}-${pad(startMonth)}-01`;
    const end = `${year}-${pad(endMonth)}-${pad(lastDayOfMonth(year, endMonth))}`;
    return {
      startDate: start,
      endDate: end,
      label: `Q${quarter} ${year} (${formatDateDe(start)} – ${formatDateDe(end)})`,
    };
  }

  if (preset === 'last_12_months') {
    const end = `${year}-${pad(refMonth)}-${pad(lastDayOfMonth(year, refMonth))}`;
    const startYear = refMonth === 12 ? year : year - 1;
    const startMonth = refMonth === 12 ? 1 : refMonth + 1;
    const start = `${startYear}-${pad(startMonth)}-01`;
    return {
      startDate: start,
      endDate: end,
      label: `Rolling 12 Months (${formatDateDe(start)} – ${formatDateDe(end)})`,
    };
  }

  // Default: ytd (full reporting year up to end of year)
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  return {
    startDate: start,
    endDate: end,
    label: `FY ${year} (${formatDateDe(start)} – ${formatDateDe(end)})`,
  };
}

export function getEffectiveTransactionDate(
  tx: BankTransaction,
  datePolicy: DatePolicy
): string {
  if (datePolicy === 'bookingDate' && tx.bookingDate) {
    return tx.bookingDate;
  }
  return tx.transactionDate;
}

export function filterTransactionsByPeriod(
  transactions: BankTransaction[],
  range: DateRange,
  datePolicy: DatePolicy,
  options?: { includeVoided?: boolean }
): BankTransaction[] {
  return transactions.filter((tx) => {
    if (!options?.includeVoided && tx.voided) {
      return false;
    }
    const effectiveDate = getEffectiveTransactionDate(tx, datePolicy);
    return effectiveDate >= range.startDate && effectiveDate <= range.endDate;
  });
}

export interface FinancialTotals {
  totalIncomeMinor: number;
  totalExpenseMinor: number;
  netMovementMinor: number;
  transactionCount: number;
}

export function calculateTotals(transactions: BankTransaction[]): FinancialTotals {
  let totalIncomeMinor = 0;
  let totalExpenseMinor = 0;
  let transactionCount = 0;

  for (const tx of transactions) {
    if (tx.voided) continue;
    transactionCount += 1;
    if (tx.type === 'income') {
      totalIncomeMinor += tx.amountMinor;
    } else {
      totalExpenseMinor += tx.amountMinor;
    }
  }

  return {
    totalIncomeMinor,
    totalExpenseMinor,
    netMovementMinor: totalIncomeMinor - totalExpenseMinor,
    transactionCount,
  };
}

export function calculateAllocationProgress(
  transactionAmountMinor: number,
  allocations: Pick<Allocation, 'amountMinor'>[]
): {
  allocatedMinor: number;
  remainingMinor: number;
  status: AllocationStatus;
} {
  const allocatedMinor = allocations.reduce((sum, a) => sum + a.amountMinor, 0);
  const remainingMinor = Math.max(0, transactionAmountMinor - allocatedMinor);

  let status: AllocationStatus = 'unallocated';
  if (allocatedMinor > 0 && allocatedMinor < transactionAmountMinor) {
    status = 'partially_allocated';
  } else if (allocatedMinor >= transactionAmountMinor && transactionAmountMinor > 0) {
    status = 'allocated';
  }

  return {
    allocatedMinor,
    remainingMinor,
    status,
  };
}

export function validateAllocationSet(
  transaction: BankTransaction,
  proposedAllocations: Array<{ programmeId: string; amountMinor: number }>,
  programmesById: Map<string, Programme>
): { ok: true; status: AllocationStatus; totalAllocatedMinor: number } | { ok: false; error: string } {
  if (transaction.voided) {
    return { ok: false, error: 'Voided transactions cannot be allocated.' };
  }

  const seenProgrammes = new Set<string>();
  let total = 0;

  for (const item of proposedAllocations) {
    if (!Number.isInteger(item.amountMinor) || item.amountMinor <= 0) {
      return { ok: false, error: 'Each allocation amount must be a positive EUR cent integer.' };
    }
    const prog = programmesById.get(item.programmeId);
    if (!prog) {
      return { ok: false, error: `Selected programme (${item.programmeId}) does not exist.` };
    }
    if (prog.status !== 'active') {
      return {
        ok: false,
        error: `Programme "${prog.name}" is archived and cannot receive new allocations.`,
      };
    }
    if (seenProgrammes.has(item.programmeId)) {
      return {
        ok: false,
        error: `Programme "${prog.name}" is listed twice in the split allocation.`,
      };
    }
    seenProgrammes.add(item.programmeId);
    total += item.amountMinor;
  }

  if (total > transaction.amountMinor) {
    return {
      ok: false,
      error: 'Total allocated amount exceeds the bank transaction amount.',
    };
  }

  const progress = calculateAllocationProgress(
    transaction.amountMinor,
    proposedAllocations
  );
  return {
    ok: true,
    status: progress.status,
    totalAllocatedMinor: progress.allocatedMinor,
  };
}

export function calculateProgrammeSummaries(
  programmes: Programme[],
  transactions: BankTransaction[],
  allocations: Allocation[],
  range: DateRange,
  datePolicy: DatePolicy
): ProgrammeSummary[] {
  const periodTxMap = new Map<string, BankTransaction>();
  for (const tx of filterTransactionsByPeriod(transactions, range, datePolicy)) {
    periodTxMap.set(tx.id, tx);
  }

  const stats = new Map<
    string,
    { incomeMinor: number; expenseMinor: number; count: number }
  >();

  for (const prog of programmes) {
    stats.set(prog.id, { incomeMinor: 0, expenseMinor: 0, count: 0 });
  }

  for (const alloc of allocations) {
    const parentTx = periodTxMap.get(alloc.transactionId);
    if (!parentTx) continue;
    const entry = stats.get(alloc.programmeId);
    if (!entry) continue;

    entry.count += 1;
    if (parentTx.type === 'income') {
      entry.incomeMinor += alloc.amountMinor;
    } else {
      entry.expenseMinor += alloc.amountMinor;
    }
  }

  return programmes.map((prog) => {
    const s = stats.get(prog.id) ?? { incomeMinor: 0, expenseMinor: 0, count: 0 };
    return {
      programmeId: prog.id,
      programmeName: prog.name,
      status: prog.status,
      allocatedIncomeMinor: s.incomeMinor,
      allocatedExpenseMinor: s.expenseMinor,
      balanceMinor: s.incomeMinor - s.expenseMinor,
      allocationCount: s.count,
    };
  });
}

export interface MonthlyBucket {
  monthKey: string; // YYYY-MM
  label: string;
  incomeMinor: number;
  expenseMinor: number;
}

export function calculateMonthlySeries(
  transactions: BankTransaction[],
  range: DateRange,
  datePolicy: DatePolicy
): MonthlyBucket[] {
  const filtered = filterTransactionsByPeriod(transactions, range, datePolicy);
  const buckets = new Map<string, MonthlyBucket>();

  // Seed continuous months between range.startDate and range.endDate
  const [sy, sm] = range.startDate.split('-').map(Number);
  const [ey, em] = range.endDate.split('-').map(Number);
  let y = sy;
  let m = sm;
  let guard = 0;
  while ((y < ey || (y === ey && m <= em)) && guard < 36) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    const label = new Intl.DateTimeFormat('de-DE', {
      month: 'short',
      year: sy !== ey ? '2-digit' : undefined,
    }).format(new Date(Date.UTC(y, m - 1, 1)));
    buckets.set(key, {
      monthKey: key,
      label,
      incomeMinor: 0,
      expenseMinor: 0,
    });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }

  for (const tx of filtered) {
    const effective = getEffectiveTransactionDate(tx, datePolicy);
    const key = effective.slice(0, 7);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    if (tx.type === 'income') {
      bucket.incomeMinor += tx.amountMinor;
    } else {
      bucket.expenseMinor += tx.amountMinor;
    }
  }

  return Array.from(buckets.values());
}

/**
 * Computes the bank balance strictly following Brief §7:
 * Never labels the sum of imported transactions as the actual bank balance
 * without a bank-reported statement balance or a verified opening balance.
 */
export function computeBankBalanceSummary(
  transactions: BankTransaction[],
  importBatches: ImportBatch[],
  settings: OrganisationSettings
): BankBalanceSummary {
  const completedBatches = [...importBatches]
    .filter((b) => b.status === 'completed' || b.status === 'completed_with_skips')
    .sort((a, b) => (b.completedAt ?? b.createdAt).localeCompare(a.completedAt ?? a.createdAt));

  const latestBatch = completedBatches[0] ?? null;
  const lastImportDate = latestBatch
    ? (latestBatch.completedAt ?? latestBatch.createdAt).slice(0, 10)
    : null;

  const batchWithReportedBalance = completedBatches.find(
    (b) => typeof b.reportedBalanceMinor === 'number' && !!b.reportedBalanceDate
  );

  if (batchWithReportedBalance && typeof batchWithReportedBalance.reportedBalanceMinor === 'number') {
    return {
      kind: 'bank_reported',
      balanceMinor: batchWithReportedBalance.reportedBalanceMinor,
      asOfDate: batchWithReportedBalance.reportedBalanceDate ?? null,
      lastImportDate,
      sourceLabel: `Bank-reported balance (${batchWithReportedBalance.fileName})`,
    };
  }

  if (
    typeof settings.openingBalanceMinor === 'number' &&
    settings.openingBalanceDate
  ) {
    const subsequent = transactions.filter(
      (tx) => !tx.voided && tx.transactionDate >= settings.openingBalanceDate!
    );
    const totals = calculateTotals(subsequent);
    const latestTxDate =
      subsequent
        .map((t) => t.transactionDate)
        .sort()
        .at(-1) ?? settings.openingBalanceDate;

    return {
      kind: 'calculated',
      balanceMinor: settings.openingBalanceMinor + totals.netMovementMinor,
      asOfDate: latestTxDate,
      lastImportDate,
      sourceLabel: `Calculated from verified opening balance (${formatDateDe(settings.openingBalanceDate)})`,
      warningMessage:
        'Calculated from configured opening balance and recorded transactions; verify against latest Volksbank statement.',
    };
  }

  return {
    kind: 'unverified',
    balanceMinor: null,
    asOfDate: null,
    lastImportDate,
    sourceLabel: 'Bank balance unverified',
    warningMessage:
      'No bank-reported closing balance or verified opening balance is set. Import a statement with a closing balance or configure an opening balance in Settings.',
  };
}
