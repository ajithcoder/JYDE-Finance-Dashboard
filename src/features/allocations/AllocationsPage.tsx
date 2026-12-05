import React, { useMemo, useState } from 'react';
import {
  calculateAllocationProgress,
  validateAllocationSet,
} from '../../lib/calculations/financeMath';
import {
  formatDateDe,
  formatEurMinor,
  getStatementDisplayLines,
  parseGermanAmountToMinor,
} from '../../lib/formatting/germanFormat';
import { canAllocateTransactions } from '../../lib/permissions/rbac';
import {
  Allocation,
  AllocationStatus,
  BankTransaction,
  Programme,
  UserProfile,
} from '../../types/domain';

interface AllocationsPageProps {
  user: UserProfile;
  transactions: BankTransaction[];
  allocations: Allocation[];
  programmes: Programme[];
  onSaveAllocations: (params: {
    transaction: BankTransaction;
    existingAllocations: Allocation[];
    newAllocations: Array<{ programmeId: string; amountMinor: number; note?: string }>;
    newStatus: AllocationStatus;
    reason?: string;
  }) => Promise<void>;
}

interface DraftSplitRow {
  programmeId: string;
  amountInput: string;
  note: string;
}

export const AllocationsPage: React.FC<AllocationsPageProps> = ({
  user,
  transactions,
  allocations,
  programmes,
  onSaveAllocations,
}) => {
  const canAllocate = canAllocateTransactions(user);
  const [statusFilter, setStatusFilter] = useState<'pending' | AllocationStatus | 'all'>('pending');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Bulk allocation controls
  const [bulkProgrammeId, setBulkProgrammeId] = useState('');
  const [bulkNote, setBulkNote] = useState('');
  const [bulkResult, setBulkResult] = useState('');
  const [bulkRunning, setBulkRunning] = useState(false);

  // Single / Split modal
  const [activeTx, setActiveTx] = useState<BankTransaction | null>(null);
  const [draftSplits, setDraftSplits] = useState<DraftSplitRow[]>([]);
  const [reallocateReason, setReallocateReason] = useState('');
  const [modalError, setModalError] = useState('');
  const [savingModal, setSavingModal] = useState(false);

  const activeProgrammes = useMemo(
    () => programmes.filter((p) => p.status === 'active'),
    [programmes]
  );

  const programmesById = useMemo(
    () => new Map(programmes.map((p) => [p.id, p])),
    [programmes]
  );

  const allocationsByTx = useMemo(() => {
    const map = new Map<string, Allocation[]>();
    for (const a of allocations) {
      const arr = map.get(a.transactionId) ?? [];
      arr.push(a);
      map.set(a.transactionId, arr);
    }
    return map;
  }, [allocations]);

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (tx.voided) return false;
        if (statusFilter === 'pending') {
          if (tx.allocationStatus === 'allocated') return false;
        } else if (statusFilter !== 'all') {
          if (tx.allocationStatus !== statusFilter) return false;
        }
        if (!q) return true;
        return (
          tx.description.toLowerCase().includes(q) ||
          (tx.counterparty ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));
  }, [transactions, statusFilter, search]);

  const openModal = (tx: BankTransaction) => {
    const existing = allocationsByTx.get(tx.id) ?? [];
    setActiveTx(tx);
    setReallocateReason('');
    setModalError('');
    if (existing.length > 0) {
      setDraftSplits(
        existing.map((a) => ({
          programmeId: a.programmeId,
          amountInput: (a.amountMinor / 100).toFixed(2).replace('.', ','),
          note: a.note ?? '',
        }))
      );
    } else {
      setDraftSplits([
        {
          programmeId: activeProgrammes[0]?.id ?? '',
          amountInput: (tx.amountMinor / 100).toFixed(2).replace('.', ','),
          note: '',
        },
      ]);
    }
  };

  const draftProgress = useMemo(() => {
    if (!activeTx) return { allocatedMinor: 0, remainingMinor: 0, status: 'unallocated' as AllocationStatus };
    const parsedItems = draftSplits
      .map((s) => parseGermanAmountToMinor(s.amountInput))
      .filter((r): r is { ok: true; amountMinor: number; type: 'income' | 'expense'; normalizedDisplay: string } => r.ok)
      .map((r) => ({ amountMinor: r.amountMinor }));
    return calculateAllocationProgress(activeTx.amountMinor, parsedItems);
  }, [activeTx, draftSplits]);

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTx || !canAllocate) return;
    setModalError('');

    const existing = allocationsByTx.get(activeTx.id) ?? [];
    if (existing.length > 0 && !reallocateReason.trim()) {
      setModalError('A brief audit reason is required when modifying an existing allocation.');
      return;
    }

    const parsedNew: Array<{ programmeId: string; amountMinor: number; note?: string }> = [];
    for (let i = 0; i < draftSplits.length; i++) {
      const row = draftSplits[i];
      if (!row.programmeId) {
        setModalError(`Select an active programme for split row #${i + 1}.`);
        return;
      }
      const amt = parseGermanAmountToMinor(row.amountInput);
      if (!amt.ok) {
        setModalError(`Split row #${i + 1}: ${amt.error}`);
        return;
      }
      parsedNew.push({
        programmeId: row.programmeId,
        amountMinor: amt.amountMinor,
        note: row.note.trim() || undefined,
      });
    }

    const validation = validateAllocationSet(activeTx, parsedNew, programmesById);
    if (!validation.ok) {
      setModalError(validation.error);
      return;
    }

    setSavingModal(true);
    try {
      await onSaveAllocations({
        transaction: activeTx,
        existingAllocations: existing,
        newAllocations: parsedNew,
        newStatus: validation.status,
        reason: reallocateReason.trim() || undefined,
      });
      setActiveTx(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to save allocations.');
    } finally {
      setSavingModal(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectableDisplayedIds = useMemo(
    () =>
      filteredTransactions
        .filter((tx) => tx.allocationStatus === 'unallocated')
        .map((tx) => tx.id),
    [filteredTransactions]
  );

  const allDisplayedSelected =
    selectableDisplayedIds.length > 0 &&
    selectableDisplayedIds.every((id) => selectedIds.includes(id));

  const someDisplayedSelected =
    selectableDisplayedIds.some((id) => selectedIds.includes(id)) &&
    !allDisplayedSelected;

  const toggleSelectAllDisplayed = () => {
    if (selectableDisplayedIds.length === 0) return;
    if (allDisplayedSelected) {
      const displayedSet = new Set(selectableDisplayedIds);
      setSelectedIds((prev) => prev.filter((id) => !displayedSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...selectableDisplayedIds])));
    }
  };

  const handleBulkAssign = async () => {
    if (!canAllocate || selectedIds.length === 0) return;
    const targetProg = programmesById.get(bulkProgrammeId);
    if (!targetProg || targetProg.status !== 'active') {
      setBulkResult('Select an active programme before running bulk allocation.');
      return;
    }

    setBulkRunning(true);
    setBulkResult('');
    let succeeded = 0;
    let skipped = 0;

    for (const txId of selectedIds) {
      const tx = transactions.find((t) => t.id === txId);
      if (!tx || tx.voided || tx.allocationStatus !== 'unallocated') {
        skipped += 1;
        continue;
      }
      const existing = allocationsByTx.get(tx.id) ?? [];
      if (existing.length > 0) {
        skipped += 1;
        continue;
      }
      await onSaveAllocations({
        transaction: tx,
        existingAllocations: [],
        newAllocations: [
          {
            programmeId: targetProg.id,
            amountMinor: tx.amountMinor,
            note: bulkNote.trim() || undefined,
          },
        ],
        newStatus: 'allocated',
      });
      succeeded += 1;
    }

    setSelectedIds([]);
    setBulkRunning(false);
    setBulkResult(
      `Bulk allocation finished: ${succeeded} assigned to "${targetProg.name}", ${skipped} skipped (already allocated or voided).`
    );
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Toolbar & Bulk Action Bar */}
      <section className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="font-title text-section-title text-light-ink dark:text-dark-ink">
              Transaction Allocation Workspace
            </h2>
            <p className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
              Assign unallocated or partially allocated bank entries to one or multiple active programmes. Split totals cannot exceed 100% of transaction amount.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(['pending', 'unallocated', 'partially_allocated', 'allocated', 'all'] as const).map(
              (f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setStatusFilter(f)}
                  className={`h-9 px-3 rounded-md font-label text-label cursor-pointer ${
                    statusFilter === f
                      ? 'bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft'
                      : 'border border-light-border dark:border-dark-border text-light-muted-ink dark:text-dark-muted-ink'
                  }`}
                >
                  {f === 'pending' ? 'Needs Allocation' : f.replace('_', ' ')}
                </button>
              )
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter queue by description or counterparty..."
            className="flex-1 min-w-[220px] h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
          />

          {canAllocate && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Bulk target programme"
                value={bulkProgrammeId}
                onChange={(e) => setBulkProgrammeId(e.target.value)}
                className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-label text-label"
              >
                <option value="">Bulk assign to programme...</option>
                {activeProgrammes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={bulkNote}
                onChange={(e) => setBulkNote(e.target.value)}
                placeholder="Optional note"
                className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
              />
              <button
                type="button"
                disabled={bulkRunning || selectedIds.length === 0 || !bulkProgrammeId}
                onClick={handleBulkAssign}
                className="h-9 px-4 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {bulkRunning ? 'Assigning...' : `Bulk Allocate (${selectedIds.length})`}
              </button>
            </div>
          )}
        </div>

        {bulkResult && (
          <div
            role="status"
            className="p-3 rounded-md bg-light-surface-subtle dark:bg-dark-surface-subtle border border-light-border dark:border-dark-border font-helper text-helper"
          >
            {bulkResult}
          </div>
        )}
      </section>

      {/* Queue Table */}
      <section className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-border dark:border-dark-border bg-light-surface-subtle dark:bg-dark-surface-subtle">
                {canAllocate && (
                  <th className="py-3 px-4 font-table text-table-header">
                    <input
                      ref={(el) => {
                        if (el) {
                          el.indeterminate = someDisplayedSelected;
                        }
                      }}
                      type="checkbox"
                      aria-label="Select all displayed unallocated transactions"
                      disabled={selectableDisplayedIds.length === 0}
                      checked={allDisplayedSelected}
                      onChange={toggleSelectAllDisplayed}
                      className="cursor-pointer disabled:cursor-not-allowed"
                    />
                  </th>
                )}
                <th className="py-3 px-4 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink">
                  Date
                </th>
                <th className="py-3 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink">
                  Description
                </th>
                <th className="py-3 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink">
                  Assigned Programmes
                </th>
                <th className="py-3 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink">
                  Remaining
                </th>
                <th className="py-3 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink text-right">
                  Total Amount
                </th>
                <th className="py-3 px-4 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink text-right">
                  Action
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td
                    colSpan={canAllocate ? 7 : 6}
                    className="py-8 px-4 text-center font-body text-body text-light-muted-ink dark:text-dark-muted-ink"
                  >
                    No transactions in this allocation filter.
                  </td>
                </tr>
              ) : (
                filteredTransactions.map((tx) => {
                  const txAllocs = allocationsByTx.get(tx.id) ?? [];
                  const progress = calculateAllocationProgress(tx.amountMinor, txAllocs);
                  const canBulkPick = tx.allocationStatus === 'unallocated';
                  const display = getStatementDisplayLines(tx);
                  return (
                    <tr
                      key={tx.id}
                      className="border-b last:border-b-0 border-light-border dark:border-dark-border"
                    >
                      {canAllocate && (
                        <td className="py-3 px-4 align-top">
                          <input
                            type="checkbox"
                            aria-label={`Select transaction ${display.primaryLine}${display.secondaryLine ? ` - ${display.secondaryLine}` : ''}`}
                            disabled={!canBulkPick}
                            checked={selectedIds.includes(tx.id)}
                            onChange={() => toggleSelect(tx.id)}
                          />
                        </td>
                      )}
                      <td className="py-3 px-4 align-top font-mono text-mono-sm whitespace-nowrap">
                        {formatDateDe(tx.transactionDate)}
                      </td>
                      <td className="py-3 px-3 align-top min-w-[260px] whitespace-normal break-words">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-body text-body text-light-ink dark:text-dark-ink">
                            {display.primaryLine}
                          </span>
                          {display.secondaryLine && (
                            <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                              {display.secondaryLine}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                        {txAllocs.length === 0
                          ? 'Unassigned'
                          : txAllocs
                              .map(
                                (a) =>
                                  `${programmesById.get(a.programmeId)?.name ?? a.programmeId} (${formatEurMinor(a.amountMinor)})`
                              )
                              .join(' · ')}
                      </td>
                      <td className="py-3 px-3 align-top font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        {formatEurMinor(progress.remainingMinor)}
                      </td>
                      <td
                        className={`py-3 px-3 align-top font-mono text-mono-sm tabular-nums text-right whitespace-nowrap ${
                          tx.type === 'income'
                            ? 'text-light-positive dark:text-dark-positive'
                            : 'text-light-ink dark:text-dark-ink'
                        }`}
                      >
                        {formatEurMinor(tx.amountMinor, { type: tx.type })}
                      </td>
                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        {canAllocate ? (
                          <button
                            type="button"
                            onClick={() => openModal(tx)}
                            className="h-8 px-3 rounded-md border border-light-border dark:border-dark-border font-label text-label cursor-pointer hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle"
                          >
                            {txAllocs.length > 0 ? 'Edit Split' : 'Allocate'}
                          </button>
                        ) : (
                          <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                            Read-only
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Split / Single Allocation Modal */}
      {activeTx && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setActiveTx(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Allocate transaction"
            className="w-full max-w-xl bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const modalDisplay = getStatementDisplayLines(activeTx);
              return (
                <div className="flex flex-col gap-1">
                  <span className="font-mono text-mono-sm text-light-muted-ink dark:text-dark-muted-ink">
                    {formatDateDe(activeTx.transactionDate)} · {activeTx.type.toUpperCase()}
                  </span>
                  <h3 className="font-title text-section-title break-words">
                    {modalDisplay.primaryLine}
                  </h3>
                  {modalDisplay.secondaryLine && (
                    <p className="font-body text-body text-light-muted-ink dark:text-dark-muted-ink break-words">
                      {modalDisplay.secondaryLine}
                    </p>
                  )}
                </div>
              );
            })()}

            <div className="p-3 rounded-md bg-light-surface-subtle dark:bg-dark-surface-subtle border border-light-border dark:border-dark-border flex flex-wrap items-center justify-between gap-2">
              <span className="font-helper text-helper">
                Transaction: <strong className="font-mono">{formatEurMinor(activeTx.amountMinor)}</strong>
              </span>
              <span className="font-helper text-helper">
                Assigned: <strong className="font-mono">{formatEurMinor(draftProgress.allocatedMinor)}</strong>
              </span>
              <span className="font-helper text-helper">
                Remaining: <strong className="font-mono">{formatEurMinor(draftProgress.remainingMinor)}</strong>
              </span>
            </div>

            {modalError && (
              <div className="p-3 rounded-md bg-light-negative-soft dark:bg-dark-negative-soft text-light-on-negative-soft dark:text-dark-on-negative-soft font-helper text-helper">
                {modalError}
              </div>
            )}

            <form className="flex flex-col gap-3" onSubmit={handleSaveModal}>
              {draftSplits.map((split, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-md border border-light-border dark:border-dark-border flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label">Allocation Line #{idx + 1}</span>
                    {draftSplits.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraftSplits((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="font-helper text-helper text-light-negative dark:text-dark-negative cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={split.programmeId}
                      onChange={(e) =>
                        setDraftSplits((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, programmeId: e.target.value } : item
                          )
                        )
                      }
                      className="h-9 px-2 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
                    >
                      <option value="">Select active programme...</option>
                      {activeProgrammes.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={split.amountInput}
                      onChange={(e) =>
                        setDraftSplits((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, amountInput: e.target.value } : item
                          )
                        )
                      }
                      placeholder="Amount (e.g. 250,00)"
                      className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-mono text-body"
                    />
                  </div>
                  <input
                    type="text"
                    value={split.note}
                    onChange={(e) =>
                      setDraftSplits((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, note: e.target.value } : item
                        )
                      )
                    }
                    placeholder="Optional allocation note..."
                    className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
                  />
                </div>
              ))}

              <button
                type="button"
                onClick={() =>
                  setDraftSplits((prev) => [
                    ...prev,
                    {
                      programmeId: activeProgrammes[0]?.id ?? '',
                      amountInput:
                        draftProgress.remainingMinor > 0
                          ? (draftProgress.remainingMinor / 100).toFixed(2).replace('.', ',')
                          : '',
                      note: '',
                    },
                  ])
                }
                className="h-9 px-3 rounded-md border border-light-border dark:border-dark-border font-label text-label cursor-pointer self-start"
              >
                + Add Split Programme
              </button>

              {(allocationsByTx.get(activeTx.id) ?? []).length > 0 && (
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label">
                    Reallocation Audit Reason *
                  </label>
                  <input
                    type="text"
                    value={reallocateReason}
                    onChange={(e) => setReallocateReason(e.target.value)}
                    placeholder="Explain why existing allocations are being changed..."
                    className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-light-border dark:border-dark-border">
                <button
                  type="button"
                  onClick={() => setActiveTx(null)}
                  className="h-10 px-4 rounded-md border border-light-border dark:border-dark-border font-label text-label cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingModal}
                  className="h-10 px-4 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label cursor-pointer"
                >
                  {savingModal ? 'Saving...' : 'Save Allocation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
