import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DEMO_TRANSACTIONS } from '../../data/demoWorkspace';
import {
  calculateMonthlySeries,
  calculateProgrammeSummaries,
  calculateTotals,
  computeBankBalanceSummary,
  filterTransactionsByPeriod,
  resolveDateRange,
} from '../../lib/calculations/financeMath';
import {
  formatDateDe,
  formatEurMinor,
  formatTimestampDe,
  getStatementDisplayLines,
} from '../../lib/formatting/germanFormat';
import {
  canAllocateTransactions,
  canImportStatements,
  canViewAuditLogs,
} from '../../lib/permissions/rbac';
import {
  Allocation,
  AuditLog,
  BankTransaction,
  ImportBatch,
  OrganisationSettings,
  Programme,
  ReportingPeriodPreset,
  UserProfile,
} from '../../types/domain';
import { MonthlyCashflowSvg } from './MonthlyCashflowSvg';

interface OverviewPageProps {
  user: UserProfile;
  isDemoMode: boolean;
  programmes: Programme[];
  transactions: BankTransaction[];
  allocations: Allocation[];
  importBatches: ImportBatch[];
  auditLogs: AuditLog[];
  settings: OrganisationSettings;
  onSeedDemoToFirestore?: () => Promise<void>;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  user,
  isDemoMode,
  programmes,
  transactions,
  allocations,
  importBatches,
  auditLogs,
  settings,
  onSeedDemoToFirestore,
}) => {
  const navigate = useNavigate();
  const [periodPreset, setPeriodPreset] = useState<ReportingPeriodPreset>(
    settings.defaultReportingPeriod
  );
  const [programmeFilter, setProgrammeFilter] = useState<string>('all');
  const [seeding, setSeeding] = useState(false);

  const referenceIso = useMemo(() => {
    const latestTx = transactions
      .map((t) => t.transactionDate)
      .sort()
      .at(-1);
    return latestTx ?? `${settings.reportingYear}-12-04`;
  }, [transactions, settings.reportingYear]);

  const dateRange = useMemo(
    () => resolveDateRange(periodPreset, settings.reportingYear, referenceIso),
    [periodPreset, settings.reportingYear, referenceIso]
  );

  const periodTransactions = useMemo(() => {
    const base = filterTransactionsByPeriod(transactions, dateRange, settings.datePolicy);
    if (programmeFilter === 'all') return base;
    const matchingTxIds = new Set(
      allocations
        .filter((a) => a.programmeId === programmeFilter)
        .map((a) => a.transactionId)
    );
    return base.filter((t) => matchingTxIds.has(t.id));
  }, [transactions, dateRange, settings.datePolicy, programmeFilter, allocations]);

  const totals = useMemo(() => calculateTotals(periodTransactions), [periodTransactions]);

  const bankBalance = useMemo(
    () => computeBankBalanceSummary(transactions, importBatches, settings),
    [transactions, importBatches, settings]
  );

  const monthlySeries = useMemo(
    () => calculateMonthlySeries(periodTransactions, dateRange, settings.datePolicy),
    [periodTransactions, dateRange, settings.datePolicy]
  );

  const programmeSummaries = useMemo(
    () =>
      calculateProgrammeSummaries(
        programmes,
        transactions,
        allocations,
        dateRange,
        settings.datePolicy
      ),
    [programmes, transactions, allocations, dateRange, settings.datePolicy]
  );

  const pendingTransactions = useMemo(
    () =>
      periodTransactions.filter(
        (tx) => tx.allocationStatus !== 'allocated' && !tx.voided
      ),
    [periodTransactions]
  );

  const handleSeedClick = async () => {
    if (!onSeedDemoToFirestore) return;
    setSeeding(true);
    try {
      await onSeedDemoToFirestore();
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Toolbar: Reporting Period & Programme Filter + Role-Based Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="overview-period"
              className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink"
            >
              Reporting period ({dateRange.label})
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <select
                id="overview-period"
                value={periodPreset}
                onChange={(e) => setPeriodPreset(e.target.value as ReportingPeriodPreset)}
                className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-label text-label text-light-ink dark:text-dark-ink"
              >
                <option value="ytd">Full Year {settings.reportingYear}</option>
                <option value="current_quarter">Current Quarter</option>
                <option value="current_month">Current Month</option>
                <option value="last_12_months">Last 12 Months</option>
              </select>

              <select
                aria-label="Filter by programme"
                value={programmeFilter}
                onChange={(e) => setProgrammeFilter(e.target.value)}
                className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-label text-label text-light-ink dark:text-dark-ink"
              >
                <option value="all">All Programmes</option>
                {programmes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isDemoMode &&
            DEMO_TRANSACTIONS.length > 0 &&
            transactions.length === 0 &&
            canImportStatements(user) &&
            onSeedDemoToFirestore && (
              <button
                type="button"
                disabled={seeding}
                onClick={handleSeedClick}
                className="h-9 px-3 rounded-md border border-light-border dark:border-dark-border bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-ink dark:text-dark-ink font-label text-label cursor-pointer whitespace-nowrap"
              >
                {seeding ? 'Loading Demo Dataset...' : 'Load Demo Dataset (DEMO DATA)'}
              </button>
            )}
          {canImportStatements(user) && (
            <button
              type="button"
              onClick={() => navigate('/bank-statements')}
              className="h-9 px-4 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover font-label text-label inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                upload_file
              </span>
              <span>Import Statement</span>
            </button>
          )}
          {canAllocateTransactions(user) && (
            <button
              type="button"
              onClick={() => navigate('/allocations')}
              className="h-9 px-4 rounded-md border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface text-light-ink dark:text-dark-ink hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle font-label text-label cursor-pointer whitespace-nowrap"
            >
              Allocate ({pendingTransactions.length})
            </button>
          )}
        </div>
      </div>

      {/* 4 KPI Cards */}
      <section
        aria-label="Key financial metrics"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <div className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-4 flex flex-col gap-2">
          <span className="font-label text-label text-light-muted-ink dark:text-dark-muted-ink">
            Total Income
          </span>
          <span className="font-mono text-card-metric tabular-nums text-light-positive dark:text-dark-positive">
            {formatEurMinor(totals.totalIncomeMinor)}
          </span>
          <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
            {dateRange.label}
          </span>
        </div>

        <div className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-4 flex flex-col gap-2">
          <span className="font-label text-label text-light-muted-ink dark:text-dark-muted-ink">
            Total Expenses
          </span>
          <span className="font-mono text-card-metric tabular-nums text-light-ink dark:text-dark-ink">
            {formatEurMinor(totals.totalExpenseMinor)}
          </span>
          <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
            {dateRange.label}
          </span>
        </div>

        <div className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-4 flex flex-col gap-2">
          <span className="font-label text-label text-light-muted-ink dark:text-dark-muted-ink">
            Net Movement
          </span>
          <span
            className={`font-mono text-card-metric tabular-nums ${
              totals.netMovementMinor >= 0
                ? 'text-light-positive dark:text-dark-positive'
                : 'text-light-negative dark:text-dark-negative'
            }`}
          >
            {formatEurMinor(totals.netMovementMinor, { signed: true })}
          </span>
          <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
            Income minus expenses · {totals.transactionCount} entries
          </span>
        </div>

        <div className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label text-light-muted-ink dark:text-dark-muted-ink">
              Current Bank Balance
            </span>
            <span className="font-helper text-helper text-light-primary-hover dark:text-dark-primary">
              {bankBalance.kind === 'bank_reported'
                ? 'Bank-reported'
                : bankBalance.kind === 'calculated'
                ? 'Calculated'
                : 'Unverified'}
            </span>
          </div>
          <span className="font-mono text-card-metric tabular-nums text-light-ink dark:text-dark-ink">
            {bankBalance.balanceMinor !== null
              ? formatEurMinor(bankBalance.balanceMinor)
              : 'Unverified'}
          </span>
          <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
            {bankBalance.asOfDate
              ? `As of ${formatDateDe(bankBalance.asOfDate)} · ${bankBalance.sourceLabel}`
              : bankBalance.sourceLabel}
          </span>
        </div>
      </section>

      {bankBalance.warningMessage && (
        <div
          role="status"
          className="p-3 rounded-md bg-light-warning-soft dark:bg-dark-warning-soft text-light-on-warning-soft dark:text-dark-on-warning-soft border border-light-border dark:border-dark-border flex items-start gap-2"
        >
          <span className="material-symbols-outlined text-lg shrink-0 mt-0.5" aria-hidden="true">
            info
          </span>
          <span className="font-helper text-helper">{bankBalance.warningMessage}</span>
        </div>
      )}

      {/* Monthly Chart & Programme Calculated Summary */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="font-title text-section-title text-light-ink dark:text-dark-ink">
              Monthly Income vs Expenses
            </h2>
            <p className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
              Period: {dateRange.label} · Policy: {settings.datePolicy}
            </p>
          </div>
          <MonthlyCashflowSvg data={monthlySeries} />
        </div>

        <div className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-col gap-1">
              <h2 className="font-title text-section-title text-light-ink dark:text-dark-ink">
                Programme Financial Summary
              </h2>
              <p className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                Calculated views from allocated transactions (not separate bank accounts)
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/programmes')}
              className="font-helper text-helper text-light-primary-hover dark:text-dark-primary hover:underline cursor-pointer whitespace-nowrap"
            >
              All programmes
            </button>
          </div>

          <div className="flex flex-col divide-y divide-light-border dark:divide-dark-border">
            {programmeSummaries.length === 0 ? (
              <p className="font-body text-body text-light-muted-ink dark:text-dark-muted-ink py-4">
                No programmes configured yet.
              </p>
            ) : (
              programmeSummaries.slice(0, 5).map((p) => (
                <div key={p.programmeId} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex flex-col min-w-0">
                    <span className="font-label text-label text-light-ink dark:text-dark-ink truncate">
                      {p.programmeName}
                    </span>
                    <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                      In {formatEurMinor(p.allocatedIncomeMinor)} · Out{' '}
                      {formatEurMinor(p.allocatedExpenseMinor)}
                    </span>
                  </div>
                  <span
                    className={`font-mono text-mono-figure tabular-nums shrink-0 ${
                      p.balanceMinor >= 0
                        ? 'text-light-positive dark:text-dark-positive'
                        : 'text-light-negative dark:text-dark-negative'
                    }`}
                  >
                    {formatEurMinor(p.balanceMinor, { signed: true })}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Bottom 3-Column Operational Row: Pending Allocations, Recent Transactions, Recent Imports / Audit */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Pending Allocations */}
        <div className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-title text-section-title text-light-ink dark:text-dark-ink">
              Needs Allocation ({pendingTransactions.length})
            </h2>
            <button
              type="button"
              onClick={() => navigate('/allocations')}
              className="font-helper text-helper text-light-primary-hover dark:text-dark-primary hover:underline cursor-pointer"
            >
              Open queue
            </button>
          </div>
          {pendingTransactions.length === 0 ? (
            <p className="font-body text-body text-light-muted-ink dark:text-dark-muted-ink">
              All period transactions are fully allocated.
            </p>
          ) : (
            <div className="flex flex-col divide-y divide-light-border dark:divide-dark-border">
              {pendingTransactions.slice(0, 4).map((tx) => {
                const display = getStatementDisplayLines(tx);
                return (
                  <div key={tx.id} className="py-2.5 flex items-start justify-between gap-2">
                    <div className="flex flex-col min-w-0">
                      <span className="font-body text-body text-light-ink dark:text-dark-ink break-words">
                        {display.primaryLine}
                      </span>
                      {display.secondaryLine && (
                        <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink break-words">
                          {display.secondaryLine}
                        </span>
                      )}
                      <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                        {formatDateDe(tx.transactionDate)} · {tx.allocationStatus.replace('_', ' ')}
                      </span>
                    </div>
                    <span className="font-mono text-mono-sm tabular-nums shrink-0">
                      {formatEurMinor(tx.amountMinor, { type: tx.type })}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Transactions */}
        <div className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-title text-section-title text-light-ink dark:text-dark-ink">
              Recent Transactions
            </h2>
            <button
              type="button"
              onClick={() => navigate('/transactions')}
              className="font-helper text-helper text-light-primary-hover dark:text-dark-primary hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>
          {periodTransactions.length === 0 ? (
            <p className="font-body text-body text-light-muted-ink dark:text-dark-muted-ink">
              No transactions in this reporting period.
            </p>
          ) : (
            <div className="flex flex-col divide-y divide-light-border dark:divide-dark-border">
              {periodTransactions.slice(0, 4).map((tx) => (
                <div key={tx.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="flex flex-col min-w-0">
                    <span className="font-body text-body text-light-ink dark:text-dark-ink truncate">
                      {tx.counterparty || tx.description}
                    </span>
                    <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                      {formatDateDe(tx.transactionDate)} · {tx.source.toUpperCase()}
                    </span>
                  </div>
                  <span
                    className={`font-mono text-mono-sm tabular-nums shrink-0 ${
                      tx.type === 'income'
                        ? 'text-light-positive dark:text-dark-positive'
                        : 'text-light-ink dark:text-dark-ink'
                    }`}
                  >
                    {formatEurMinor(tx.amountMinor, { type: tx.type })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Import Batches & Activity */}
        <div className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-title text-section-title text-light-ink dark:text-dark-ink">
              Recent Imports & Activity
            </h2>
            {canViewAuditLogs(user) && (
              <button
                type="button"
                onClick={() => navigate('/audit-logs')}
                className="font-helper text-helper text-light-primary-hover dark:text-dark-primary hover:underline cursor-pointer"
              >
                Audit logs
              </button>
            )}
          </div>
          <div className="flex flex-col divide-y divide-light-border dark:divide-dark-border">
            {importBatches.slice(0, 2).map((b) => (
              <div key={b.id} className="py-2 flex flex-col gap-0.5">
                <span className="font-label text-label text-light-ink dark:text-dark-ink truncate">
                  {b.fileName}
                </span>
                <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                  {b.importedRows} imported · {b.duplicateRows} duplicates ·{' '}
                  {formatTimestampDe(b.completedAt ?? b.createdAt)}
                </span>
              </div>
            ))}
            {canViewAuditLogs(user) &&
              auditLogs.slice(0, 2).map((log) => (
                <div key={log.id} className="py-2 flex flex-col gap-0.5">
                  <span className="font-body text-body text-light-ink dark:text-dark-ink truncate">
                    {log.summary}
                  </span>
                  <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                    {log.actorDisplayName} · {formatTimestampDe(log.createdAt)}
                  </span>
                </div>
              ))}
            {importBatches.length === 0 && auditLogs.length === 0 && (
              <p className="font-body text-body text-light-muted-ink dark:text-dark-muted-ink">
                No import batches recorded yet.
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
