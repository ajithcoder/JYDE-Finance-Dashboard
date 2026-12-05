import React, { useMemo, useState } from 'react';
import {
  calculateMonthlySeries,
  calculateProgrammeSummaries,
  calculateTotals,
  computeBankBalanceSummary,
  filterTransactionsByPeriod,
  resolveDateRange,
} from '../../lib/calculations/financeMath';
import {
  exportReportToExcel,
  exportReportToPdf,
} from '../../lib/exports/reportExporter';
import { formatDateDe, formatEurMinor } from '../../lib/formatting/germanFormat';
import {
  Allocation,
  AllocationStatus,
  BankTransaction,
  ImportBatch,
  OrganisationSettings,
  Programme,
  ReportingPeriodPreset,
  TransactionType,
} from '../../types/domain';

interface ReportsPageProps {
  programmes: Programme[];
  transactions: BankTransaction[];
  allocations: Allocation[];
  importBatches: ImportBatch[];
  settings: OrganisationSettings;
}

type ReportTab =
  | 'organisation'
  | 'programme'
  | 'income'
  | 'expense'
  | 'transactions'
  | 'monthly';

export const ReportsPage: React.FC<ReportsPageProps> = ({
  programmes,
  transactions,
  allocations,
  importBatches,
  settings,
}) => {
  const [activeTab, setActiveTab] = useState<ReportTab>('organisation');
  const [preset, setPreset] = useState<ReportingPeriodPreset>(settings.defaultReportingPeriod);
  const [customStart, setCustomStart] = useState(`${settings.reportingYear}-01-01`);
  const [customEnd, setCustomEnd] = useState(`${settings.reportingYear}-12-31`);
  const [programmeFilter, setProgrammeFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | AllocationStatus>('all');

  const referenceIso = useMemo(
    () =>
      transactions
        .map((t) => t.transactionDate)
        .sort()
        .at(-1) ?? `${settings.reportingYear}-12-31`,
    [transactions, settings.reportingYear]
  );

  const range = useMemo(
    () =>
      resolveDateRange(preset, settings.reportingYear, referenceIso, {
        startDate: customStart,
        endDate: customEnd,
      }),
    [preset, settings.reportingYear, referenceIso, customStart, customEnd]
  );

  const filteredTransactions = useMemo(() => {
    const base = filterTransactionsByPeriod(transactions, range, settings.datePolicy);
    return base.filter((tx) => {
      if (activeTab === 'income' && tx.type !== 'income') return false;
      if (activeTab === 'expense' && tx.type !== 'expense') return false;
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (statusFilter !== 'all' && tx.allocationStatus !== statusFilter) return false;
      if (programmeFilter !== 'all') {
        const hasProg = allocations.some(
          (a) => a.transactionId === tx.id && a.programmeId === programmeFilter
        );
        if (!hasProg) return false;
      }
      return true;
    });
  }, [
    transactions,
    range,
    settings.datePolicy,
    activeTab,
    typeFilter,
    statusFilter,
    programmeFilter,
    allocations,
  ]);

  const totals = useMemo(() => calculateTotals(filteredTransactions), [filteredTransactions]);

  const bankBalance = useMemo(
    () => computeBankBalanceSummary(transactions, importBatches, settings),
    [transactions, importBatches, settings]
  );

  const programmeSummaries = useMemo(
    () =>
      calculateProgrammeSummaries(
        programmeFilter === 'all'
          ? programmes
          : programmes.filter((p) => p.id === programmeFilter),
        filteredTransactions,
        allocations,
        range,
        settings.datePolicy
      ),
    [programmes, programmeFilter, filteredTransactions, allocations, range, settings.datePolicy]
  );

  const monthlySeries = useMemo(
    () => calculateMonthlySeries(filteredTransactions, range, settings.datePolicy),
    [filteredTransactions, range, settings.datePolicy]
  );

  const reportTitles: Record<ReportTab, string> = {
    organisation: 'Organisation Summary Report',
    programme: 'Programme-wise Stewardship Report',
    income: 'Income Ledger Report',
    expense: 'Expense Ledger Report',
    transactions: 'Detailed Bank Transactions Report',
    monthly: 'Monthly Cashflow Summary Report',
  };

  const buildPayload = () => ({
    organisationName: settings.organisationName,
    reportTitle: reportTitles[activeTab],
    range,
    generatedAtIso: new Date().toISOString(),
    totals,
    bankBalance,
    programmeSummaries,
    transactions: filteredTransactions,
  });

  return (
    <div className="flex flex-col gap-6">
      {/* Report Controls & Export Actions */}
      <section className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="font-title text-section-title text-light-ink dark:text-dark-ink">
              {reportTitles[activeTab]}
            </h2>
            <p className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
              Reporting period: {range.label} · Generated {formatDateDe(new Date().toISOString().slice(0, 10))} · Currency: EUR (de-DE)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportReportToExcel(buildPayload())}
              className="h-9 px-3 rounded-md border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface text-light-ink dark:text-dark-ink hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle font-label text-label inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                table_view
              </span>
              <span>Export Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={() => exportReportToPdf(buildPayload())}
              className="h-9 px-4 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover font-label text-label inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                picture_as_pdf
              </span>
              <span>Export PDF</span>
            </button>
          </div>
        </div>

        {/* Report Type Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['organisation', 'Organisation Summary'],
              ['programme', 'Programme-wise'],
              ['income', 'Income'],
              ['expense', 'Expense'],
              ['transactions', 'Transactions'],
              ['monthly', 'Monthly Summary'],
            ] as const
          ).map(([tabId, label]) => (
            <button
              key={tabId}
              type="button"
              onClick={() => setActiveTab(tabId)}
              className={`h-9 px-3 rounded-md font-label text-label cursor-pointer ${
                activeTab === tabId
                  ? 'bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft'
                  : 'border border-light-border dark:border-dark-border text-light-muted-ink dark:text-dark-muted-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          <select
            aria-label="Reporting period"
            value={preset}
            onChange={(e) => setPreset(e.target.value as ReportingPeriodPreset)}
            className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-label text-label"
          >
            <option value="ytd">Full Year {settings.reportingYear}</option>
            <option value="current_quarter">Current Quarter</option>
            <option value="current_month">Current Month</option>
            <option value="last_12_months">Last 12 Months</option>
            <option value="custom">Custom Range</option>
          </select>

          {preset === 'custom' && (
            <>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-mono text-mono-sm"
              />
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-mono text-mono-sm"
              />
            </>
          )}

          <select
            aria-label="Programme filter"
            value={programmeFilter}
            onChange={(e) => setProgrammeFilter(e.target.value)}
            className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-label text-label"
          >
            <option value="all">All Programmes</option>
            {programmes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Type filter"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | TransactionType)}
            className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-label text-label"
          >
            <option value="all">All Types</option>
            <option value="income">Income</option>
            <option value="expense">Expense</option>
          </select>

          <select
            aria-label="Allocation status filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | AllocationStatus)}
            className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-label text-label"
          >
            <option value="all">All Statuses</option>
            <option value="unallocated">Unallocated</option>
            <option value="partially_allocated">Partially Allocated</option>
            <option value="allocated">Allocated</option>
          </select>
        </div>

        <p className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
          Note: Programme balances are calculated views from allocated transactions, not separate bank accounts. Bank Balance indicator: {bankBalance.sourceLabel}.
        </p>
      </section>

      {/* Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-4">
          <span className="font-label text-label text-light-muted-ink dark:text-dark-muted-ink">
            Period Income
          </span>
          <div className="font-mono text-card-metric tabular-nums text-light-positive dark:text-dark-positive mt-1">
            {formatEurMinor(totals.totalIncomeMinor)}
          </div>
        </div>
        <div className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-4">
          <span className="font-label text-label text-light-muted-ink dark:text-dark-muted-ink">
            Period Expenses
          </span>
          <div className="font-mono text-card-metric tabular-nums mt-1">
            {formatEurMinor(totals.totalExpenseMinor)}
          </div>
        </div>
        <div className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-4">
          <span className="font-label text-label text-light-muted-ink dark:text-dark-muted-ink">
            Period Net Movement
          </span>
          <div className="font-mono text-card-metric tabular-nums mt-1">
            {formatEurMinor(totals.netMovementMinor, { signed: true })}
          </div>
        </div>
        <div className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-4">
          <span className="font-label text-label text-light-muted-ink dark:text-dark-muted-ink">
            Bank Balance ({bankBalance.kind.replace('_', '-')})
          </span>
          <div className="font-mono text-card-metric tabular-nums mt-1">
            {bankBalance.balanceMinor !== null
              ? formatEurMinor(bankBalance.balanceMinor)
              : 'Unverified'}
          </div>
        </div>
      </section>

      {/* Report Body */}
      <section className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg overflow-hidden">
        {(activeTab === 'organisation' || activeTab === 'programme') && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-border dark:border-dark-border bg-light-surface-subtle dark:bg-dark-surface-subtle">
                  <th className="py-3 px-4 font-table text-table-header">Programme</th>
                  <th className="py-3 px-3 font-table text-table-header">Status</th>
                  <th className="py-3 px-3 font-table text-table-header text-right">
                    Allocated Income
                  </th>
                  <th className="py-3 px-3 font-table text-table-header text-right">
                    Allocated Expenses
                  </th>
                  <th className="py-3 px-4 font-table text-table-header text-right">
                    Calculated Balance
                  </th>
                </tr>
              </thead>
              <tbody>
                {programmeSummaries.map((p) => (
                  <tr
                    key={p.programmeId}
                    className="border-b last:border-b-0 border-light-border dark:border-dark-border"
                  >
                    <td className="py-3 px-4 font-body text-body">{p.programmeName}</td>
                    <td className="py-3 px-3 font-helper text-helper uppercase">{p.status}</td>
                    <td className="py-3 px-3 font-mono text-mono-sm tabular-nums text-right text-light-positive dark:text-dark-positive">
                      {formatEurMinor(p.allocatedIncomeMinor)}
                    </td>
                    <td className="py-3 px-3 font-mono text-mono-sm tabular-nums text-right">
                      {formatEurMinor(p.allocatedExpenseMinor)}
                    </td>
                    <td className="py-3 px-4 font-mono text-mono-figure tabular-nums text-right">
                      {formatEurMinor(p.balanceMinor, { signed: true })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'monthly' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-border dark:border-dark-border bg-light-surface-subtle dark:bg-dark-surface-subtle">
                  <th className="py-3 px-4 font-table text-table-header">Month</th>
                  <th className="py-3 px-3 font-table text-table-header text-right">Income</th>
                  <th className="py-3 px-3 font-table text-table-header text-right">Expenses</th>
                  <th className="py-3 px-4 font-table text-table-header text-right">
                    Net Movement
                  </th>
                </tr>
              </thead>
              <tbody>
                {monthlySeries.map((m) => (
                  <tr
                    key={m.monthKey}
                    className="border-b last:border-b-0 border-light-border dark:border-dark-border"
                  >
                    <td className="py-3 px-4 font-mono text-mono-sm">
                      {m.label} ({m.monthKey})
                    </td>
                    <td className="py-3 px-3 font-mono text-mono-sm tabular-nums text-right text-light-positive dark:text-dark-positive">
                      {formatEurMinor(m.incomeMinor)}
                    </td>
                    <td className="py-3 px-3 font-mono text-mono-sm tabular-nums text-right">
                      {formatEurMinor(m.expenseMinor)}
                    </td>
                    <td className="py-3 px-4 font-mono text-mono-figure tabular-nums text-right">
                      {formatEurMinor(m.incomeMinor - m.expenseMinor, { signed: true })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {(activeTab === 'income' || activeTab === 'expense' || activeTab === 'transactions') && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-border dark:border-dark-border bg-light-surface-subtle dark:bg-dark-surface-subtle">
                  <th className="py-3 px-4 font-table text-table-header">Date</th>
                  <th className="py-3 px-3 font-table text-table-header">Description</th>
                  <th className="py-3 px-3 font-table text-table-header">Counterparty</th>
                  <th className="py-3 px-3 font-table text-table-header">Status</th>
                  <th className="py-3 px-4 font-table text-table-header text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {filteredTransactions.map((tx) => (
                  <tr
                    key={tx.id}
                    className="border-b last:border-b-0 border-light-border dark:border-dark-border"
                  >
                    <td className="py-3 px-4 font-mono text-mono-sm whitespace-nowrap">
                      {formatDateDe(tx.transactionDate)}
                    </td>
                    <td className="py-3 px-3 font-body text-body">{tx.description}</td>
                    <td className="py-3 px-3 font-body text-body text-light-muted-ink dark:text-dark-muted-ink">
                      {tx.counterparty || '—'}
                    </td>
                    <td className="py-3 px-3 font-helper text-helper">
                      {tx.allocationStatus.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-4 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap">
                      {formatEurMinor(tx.amountMinor, { type: tx.type })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
