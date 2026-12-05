import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  formatDateDe,
  formatEurMinor,
  getStatementDisplayLines,
  parseGermanAmountToMinor,
} from '../../lib/formatting/germanFormat';
import { computeTransactionFingerprint } from '../../lib/import/statementParser';
import { canEditTransactions } from '../../lib/permissions/rbac';
import { ManualTransactionSchema } from '../../lib/validation/schemas';
import {
  Allocation,
  AllocationStatus,
  BankTransaction,
  Programme,
  TransactionType,
  UserProfile,
} from '../../types/domain';

interface TransactionsPageProps {
  user: UserProfile;
  transactions: BankTransaction[];
  allocations: Allocation[];
  programmes: Programme[];
  onCreateManualTransaction: (
    tx: Omit<BankTransaction, 'id' | 'createdAt' | 'createdBy' | 'updatedAt' | 'updatedBy'>
  ) => Promise<void>;
  onUpdateTransaction: (
    tx: BankTransaction,
    updates: {
      counterparty?: string;
      reference?: string;
      notes?: string;
      voided?: boolean;
      voidReason?: string;
    }
  ) => Promise<void>;
}

const PAGE_SIZE = 12;

export const TransactionsPage: React.FC<TransactionsPageProps> = ({
  user,
  transactions,
  allocations,
  programmes,
  onCreateManualTransaction,
  onUpdateTransaction,
}) => {
  const canEdit = canEditTransactions(user);
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | AllocationStatus>('all');
  const [programmeFilter, setProgrammeFilter] = useState('all');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);

  const [selectedTx, setSelectedTx] = useState<BankTransaction | null>(null);
  const [editNotes, setEditNotes] = useState('');
  const [editCounterparty, setEditCounterparty] = useState('');
  const [editReference, setEditReference] = useState('');
  const [voidReason, setVoidReason] = useState('');
  const [detailError, setDetailError] = useState('');
  const [savingDetail, setSavingDetail] = useState(false);

  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newDate, setNewDate] = useState('2026-12-04');
  const [newDesc, setNewDesc] = useState('');
  const [newCounterparty, setNewCounterparty] = useState('');
  const [newRef, setNewRef] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [newType, setNewType] = useState<TransactionType>('expense');
  const [newNotes, setNewNotes] = useState('');
  const [newFormErr, setNewFormErr] = useState('');

  const programmesById = useMemo(
    () => new Map(programmes.map((p) => [p.id, p.name])),
    [programmes]
  );

  const allocationsByTx = useMemo(() => {
    const map = new Map<string, Allocation[]>();
    for (const a of allocations) {
      const list = map.get(a.transactionId) ?? [];
      list.push(a);
      map.set(a.transactionId, list);
    }
    return map;
  }, [allocations]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (statusFilter !== 'all' && tx.allocationStatus !== statusFilter) return false;
        if (startDate && tx.transactionDate < startDate) return false;
        if (endDate && tx.transactionDate > endDate) return false;
        if (programmeFilter !== 'all') {
          const txAllocs = allocationsByTx.get(tx.id) ?? [];
          if (!txAllocs.some((a) => a.programmeId === programmeFilter)) return false;
        }
        if (!q) return true;
        return (
          tx.description.toLowerCase().includes(q) ||
          (tx.counterparty ?? '').toLowerCase().includes(q) ||
          (tx.reference ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        sortAsc
          ? a.transactionDate.localeCompare(b.transactionDate)
          : b.transactionDate.localeCompare(a.transactionDate)
      );
  }, [
    transactions,
    search,
    typeFilter,
    statusFilter,
    startDate,
    endDate,
    programmeFilter,
    allocationsByTx,
    sortAsc,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openDetail = (tx: BankTransaction) => {
    setSelectedTx(tx);
    setEditCounterparty(tx.counterparty ?? '');
    setEditReference(tx.reference ?? '');
    setEditNotes(tx.notes ?? '');
    setVoidReason(tx.voidReason ?? '');
    setDetailError('');
  };

  const handleSaveMetadata = async () => {
    if (!selectedTx || !canEdit) return;
    setSavingDetail(true);
    setDetailError('');
    try {
      await onUpdateTransaction(selectedTx, {
        counterparty: editCounterparty.trim(),
        reference: editReference.trim(),
        notes: editNotes.trim(),
      });
      setSelectedTx(null);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Unable to save metadata.');
    } finally {
      setSavingDetail(false);
    }
  };

  const handleVoidTx = async () => {
    if (!selectedTx || !canEdit) return;
    if (!voidReason.trim()) {
      setDetailError('A reason is required to void a transaction.');
      return;
    }
    setSavingDetail(true);
    setDetailError('');
    try {
      await onUpdateTransaction(selectedTx, {
        voided: true,
        voidReason: voidReason.trim(),
      });
      setSelectedTx(null);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Unable to void transaction.');
    } finally {
      setSavingDetail(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewFormErr('');
    const parsed = ManualTransactionSchema.safeParse({
      transactionDate: newDate,
      description: newDesc,
      counterparty: newCounterparty,
      reference: newRef,
      amountInput: newAmount,
      type: newType,
      notes: newNotes,
    });
    if (!parsed.success) {
      setNewFormErr(parsed.error.issues[0]?.message ?? 'Invalid form values.');
      return;
    }

    const amt = parseGermanAmountToMinor(newAmount);
    if (!amt.ok) {
      setNewFormErr(amt.error);
      return;
    }

    const fp = computeTransactionFingerprint({
      transactionDate: parsed.data.transactionDate,
      amountMinor: amt.amountMinor,
      type: parsed.data.type,
      description: parsed.data.description,
      counterparty: parsed.data.counterparty,
      reference: parsed.data.reference,
      rowOccurrenceIndex: Date.now(),
    });

    try {
      await onCreateManualTransaction({
        transactionDate: parsed.data.transactionDate,
        description: parsed.data.description,
        counterparty: parsed.data.counterparty || undefined,
        reference: parsed.data.reference || undefined,
        amountMinor: amt.amountMinor,
        type: parsed.data.type,
        currency: 'EUR',
        source: 'manual',
        bankAccountLabel: 'Volksbank Germany Girokonto',
        externalFingerprint: fp,
        allocationStatus: 'unallocated',
        notes: parsed.data.notes || undefined,
      });
      setNewModalOpen(false);
      setNewDesc('');
      setNewCounterparty('');
      setNewRef('');
      setNewAmount('');
      setNewNotes('');
    } catch (err) {
      setNewFormErr(err instanceof Error ? err.message : 'Failed to save transaction.');
    }
  };

  const handleExportFiltered = () => {
    const wb = XLSX.utils.book_new();
    const header = [
      'Transaction Date',
      'Description',
      'Counterparty',
      'Reference',
      'Type',
      'Amount (EUR)',
      'Allocation Status',
      'Programmes',
      'Source',
    ];
    const rows = filtered.map((tx) => {
      const txAllocs = allocationsByTx.get(tx.id) ?? [];
      const progNames = txAllocs
        .map((a) => `${programmesById.get(a.programmeId) ?? a.programmeId} (${formatEurMinor(a.amountMinor)})`)
        .join('; ');
      return [
        formatDateDe(tx.transactionDate),
        tx.description,
        tx.counterparty ?? '',
        tx.reference ?? '',
        tx.type,
        formatEurMinor(tx.amountMinor, { type: tx.type }),
        tx.allocationStatus,
        progNames || 'Unallocated',
        tx.source,
      ];
    });
    const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
    XLSX.utils.book_append_sheet(wb, ws, 'Transactions');
    XLSX.writeFile(wb, 'jy-finance-transactions.xlsx');
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg overflow-hidden">
        <div className="p-6 border-b border-light-border dark:border-dark-border flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="font-title text-section-title text-light-ink dark:text-dark-ink">
                Bank Transactions ({filtered.length})
              </h2>
              <p className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                Click any row to inspect notes, allocation split history, or record controlled corrections
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportFiltered}
                className="h-9 px-3 rounded-md border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface text-light-ink dark:text-dark-ink hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle font-label text-label inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-lg" aria-hidden="true">
                  download
                </span>
                <span>Export Filtered (.xlsx)</span>
              </button>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setNewModalOpen(true)}
                  className="h-9 px-4 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover font-label text-label inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-lg" aria-hidden="true">
                    add
                  </span>
                  <span>Manual Entry</span>
                </button>
              )}
            </div>
          </div>

          {/* Filter Bar */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search description, counterparty, reference..."
              className="xl:col-span-2 h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body text-light-ink dark:text-dark-ink"
            />
            <input
              type="date"
              aria-label="Start date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
              className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-mono text-mono-sm text-light-ink dark:text-dark-ink"
            />
            <input
              type="date"
              aria-label="End date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
              className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-mono text-mono-sm text-light-ink dark:text-dark-ink"
            />
            <select
              aria-label="Type filter"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as 'all' | TransactionType);
                setPage(1);
              }}
              className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-label text-label text-light-ink dark:text-dark-ink"
            >
              <option value="all">All Types</option>
              <option value="income">Income</option>
              <option value="expense">Expense</option>
            </select>
            <select
              aria-label="Allocation status filter"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'all' | AllocationStatus);
                setPage(1);
              }}
              className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-label text-label text-light-ink dark:text-dark-ink"
            >
              <option value="all">All Statuses</option>
              <option value="unallocated">Unallocated</option>
              <option value="partially_allocated">Partially Allocated</option>
              <option value="allocated">Allocated</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              aria-label="Programme filter"
              value={programmeFilter}
              onChange={(e) => {
                setProgrammeFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-label text-label text-light-ink dark:text-dark-ink"
            >
              <option value="all">All Programmes</option>
              {programmes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setSortAsc((p) => !p)}
              className="h-9 px-3 rounded-md border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface text-light-ink dark:text-dark-ink font-helper text-helper inline-flex items-center gap-1 cursor-pointer"
            >
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                swap_vert
              </span>
              <span>Date: {sortAsc ? 'Oldest first' : 'Newest first'}</span>
            </button>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-border dark:border-dark-border bg-light-surface-subtle dark:bg-dark-surface-subtle">
                <th className="py-3 px-4 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink">
                  Date
                </th>
                <th className="py-3 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink">
                  Description
                </th>
                <th className="py-3 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink">
                  Counterparty
                </th>
                <th className="py-3 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink">
                  Reference
                </th>
                <th className="py-3 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink">
                  Allocation Summary
                </th>
                <th className="py-3 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink">
                  Status
                </th>
                <th className="py-3 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink">
                  Source
                </th>
                <th className="py-3 px-4 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink text-right">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {pagedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-8 px-4 text-center font-body text-body text-light-muted-ink dark:text-dark-muted-ink"
                  >
                    No transactions match the selected filters.
                  </td>
                </tr>
              ) : (
                pagedRows.map((tx) => {
                  const txAllocs = allocationsByTx.get(tx.id) ?? [];
                  const summary =
                    txAllocs.length === 0
                      ? '—'
                      : txAllocs
                          .map((a) => programmesById.get(a.programmeId) ?? a.programmeId)
                          .join(', ');
                  const display = getStatementDisplayLines(tx);
                  return (
                    <tr
                      key={tx.id}
                      onClick={() => openDetail(tx)}
                      className={`border-b last:border-b-0 border-light-border dark:border-dark-border hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle cursor-pointer ${
                        tx.voided ? 'opacity-55 line-through' : ''
                      }`}
                    >
                      <td className="py-3 px-4 align-top font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        {formatDateDe(tx.transactionDate)}
                      </td>
                      <td className="py-3 px-3 align-top font-body text-body text-light-ink dark:text-dark-ink min-w-[220px] whitespace-normal break-words">
                        {display.secondaryLine ?? display.primaryLine}
                      </td>
                      <td className="py-3 px-3 align-top font-body text-body text-light-muted-ink dark:text-dark-muted-ink min-w-[160px] whitespace-normal break-words">
                        {tx.counterparty || '—'}
                      </td>
                      <td className="py-3 px-3 align-top font-mono text-mono-sm text-light-muted-ink dark:text-dark-muted-ink whitespace-nowrap">
                        {tx.reference || '—'}
                      </td>
                      <td className="py-3 px-3 align-top font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink min-w-[140px] whitespace-normal break-words">
                        {summary}
                      </td>
                      <td className="py-3 px-3 align-top whitespace-nowrap font-helper text-helper">
                        <span
                          className={
                            tx.allocationStatus === 'allocated'
                              ? 'text-light-positive dark:text-dark-positive'
                              : tx.allocationStatus === 'partially_allocated'
                              ? 'text-light-warning dark:text-dark-warning'
                              : 'text-light-muted-ink dark:text-dark-muted-ink'
                          }
                        >
                          {tx.voided ? 'Voided' : tx.allocationStatus.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-3 align-top font-mono text-mono-sm text-light-muted-ink dark:text-dark-muted-ink uppercase whitespace-nowrap">
                        {tx.source}
                      </td>
                      <td
                        className={`py-3 px-4 align-top font-mono text-mono-figure tabular-nums text-right whitespace-nowrap ${
                          tx.type === 'income'
                            ? 'text-light-positive dark:text-dark-positive'
                            : 'text-light-ink dark:text-dark-ink'
                        }`}
                      >
                        {formatEurMinor(tx.amountMinor, { type: tx.type })}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-6 py-3 border-t border-light-border dark:border-dark-border flex items-center justify-between gap-2">
          <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
            Page {safePage} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-8 px-3 rounded-md border border-light-border dark:border-dark-border font-helper text-helper cursor-pointer disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="h-8 px-3 rounded-md border border-light-border dark:border-dark-border font-helper text-helper cursor-pointer disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {/* Transaction Detail Modal */}
      {selectedTx && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setSelectedTx(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Transaction detail"
            className="w-full max-w-lg bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              {(() => {
                const detailDisplay = getStatementDisplayLines(selectedTx);
                return (
                  <div className="flex flex-col gap-1">
                    <span className="font-mono text-mono-sm text-light-muted-ink dark:text-dark-muted-ink">
                      {formatDateDe(selectedTx.transactionDate)} · {selectedTx.source.toUpperCase()}
                    </span>
                    <h3 className="font-title text-section-title text-light-ink dark:text-dark-ink break-words">
                      {detailDisplay.primaryLine}
                    </h3>
                    {detailDisplay.secondaryLine && (
                      <p className="font-body text-body text-light-muted-ink dark:text-dark-muted-ink break-words">
                        {detailDisplay.secondaryLine}
                      </p>
                    )}
                  </div>
                );
              })()}
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                className="w-8 h-8 rounded-md text-light-muted-ink dark:text-dark-muted-ink cursor-pointer"
                aria-label="Close detail"
              >
                <span className="material-symbols-outlined text-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <div className="p-3 rounded-md bg-light-surface-subtle dark:bg-dark-surface-subtle border border-light-border dark:border-dark-border flex items-center justify-between">
              <span className="font-label text-label text-light-muted-ink dark:text-dark-muted-ink">
                Amount ({selectedTx.type})
              </span>
              <span className="font-mono text-section-title tabular-nums">
                {formatEurMinor(selectedTx.amountMinor, { type: selectedTx.type })}
              </span>
            </div>

            {detailError && (
              <div className="p-3 rounded-md bg-light-negative-soft dark:bg-dark-negative-soft text-light-on-negative-soft dark:text-dark-on-negative-soft font-helper text-helper">
                {detailError}
              </div>
            )}

            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label">Counterparty</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={editCounterparty}
                  onChange={(e) => setEditCounterparty(e.target.value)}
                  className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body disabled:opacity-60"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label">Reference</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={editReference}
                  onChange={(e) => setEditReference(e.target.value)}
                  className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-mono text-mono-sm disabled:opacity-60"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label">Notes</label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="p-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body disabled:opacity-60"
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="font-label text-label">Allocation Breakdown</span>
                {(allocationsByTx.get(selectedTx.id) ?? []).length === 0 ? (
                  <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                    Not allocated to any programme yet.
                  </span>
                ) : (
                  (allocationsByTx.get(selectedTx.id) ?? []).map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between text-helper py-1 border-b border-light-border dark:border-dark-border"
                    >
                      <span>{programmesById.get(a.programmeId) ?? a.programmeId}</span>
                      <span className="font-mono tabular-nums">
                        {formatEurMinor(a.amountMinor)}
                      </span>
                    </div>
                  ))
                )}
              </div>

              {canEdit && !selectedTx.voided && (
                <div className="pt-2 border-t border-light-border dark:border-dark-border flex flex-col gap-2">
                  <label className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                    Controlled Void (preserves original bank record with audit reason)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={voidReason}
                      onChange={(e) => setVoidReason(e.target.value)}
                      placeholder="Reason for voiding..."
                      className="flex-1 h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
                    />
                    <button
                      type="button"
                      disabled={savingDetail}
                      onClick={handleVoidTx}
                      className="h-9 px-3 rounded-md bg-light-negative dark:bg-dark-negative text-light-on-negative dark:text-dark-on-negative font-label text-label cursor-pointer whitespace-nowrap"
                    >
                      Void Entry
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-light-border dark:border-dark-border">
              {canEdit && (
                <button
                  type="button"
                  disabled={savingDetail}
                  onClick={handleSaveMetadata}
                  className="h-10 px-4 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label cursor-pointer"
                >
                  Save Changes
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                className="h-10 px-4 rounded-md border border-light-border dark:border-dark-border font-label text-label cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Entry Modal */}
      {newModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setNewModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="New manual transaction"
            className="w-full max-w-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-title text-section-title">Record Manual Transaction</h3>
            {newFormErr && (
              <div className="p-3 rounded-md bg-light-negative-soft dark:bg-dark-negative-soft text-light-on-negative-soft dark:text-dark-on-negative-soft font-helper text-helper">
                {newFormErr}
              </div>
            )}
            <form className="flex flex-col gap-3" onSubmit={handleCreateSubmit}>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label">Date</label>
                  <input
                    type="date"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-mono text-mono-sm"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label">Type</label>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as TransactionType)}
                    className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
                  >
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                  </select>
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label">Description</label>
                <input
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="e.g. Regional youth workshop supplies"
                  className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label">Counterparty</label>
                  <input
                    type="text"
                    value={newCounterparty}
                    onChange={(e) => setNewCounterparty(e.target.value)}
                    className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label">Amount (EUR, e.g. 120,50)</label>
                  <input
                    type="text"
                    value={newAmount}
                    onChange={(e) => setNewAmount(e.target.value)}
                    placeholder="120,50"
                    className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-mono text-body"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label">Reference</label>
                <input
                  type="text"
                  value={newRef}
                  onChange={(e) => setNewRef(e.target.value)}
                  className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-mono text-mono-sm"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label">Notes</label>
                <input
                  type="text"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNewModalOpen(false)}
                  className="h-10 px-4 rounded-md border border-light-border dark:border-dark-border font-label text-label cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-10 px-4 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label cursor-pointer"
                >
                  Save Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
