import React, { useMemo, useState } from 'react';
import {
  calculateProgrammeSummaries,
  resolveDateRange,
} from '../../lib/calculations/financeMath';
import { formatDateDe, formatEurMinor } from '../../lib/formatting/germanFormat';
import { canManageProgrammes } from '../../lib/permissions/rbac';
import { ProgrammeFormSchema } from '../../lib/validation/schemas';
import {
  Allocation,
  BankTransaction,
  OrganisationSettings,
  Programme,
  ProgrammeStatus,
  UserProfile,
} from '../../types/domain';

interface ProgrammesPageProps {
  user: UserProfile;
  programmes: Programme[];
  transactions: BankTransaction[];
  allocations: Allocation[];
  settings: OrganisationSettings;
  onSaveProgramme: (input: {
    id?: string;
    name: string;
    description?: string;
    status?: ProgrammeStatus;
  }) => Promise<void>;
}

export const ProgrammesPage: React.FC<ProgrammesPageProps> = ({
  user,
  programmes,
  transactions,
  allocations,
  settings,
  onSaveProgramme,
}) => {
  const canManage = canManageProgrammes(user);
  const [statusTab, setStatusTab] = useState<'active' | 'archived' | 'all'>('active');
  const [modalProgramme, setModalProgramme] = useState<Programme | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [formName, setFormName] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [detailProgId, setDetailProgId] = useState<string | null>(null);

  const dateRange = useMemo(
    () =>
      resolveDateRange(
        'ytd',
        settings.reportingYear,
        `${settings.reportingYear}-12-31`
      ),
    [settings.reportingYear]
  );

  const summaries = useMemo(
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

  const summaryById = useMemo(
    () => new Map(summaries.map((s) => [s.programmeId, s])),
    [summaries]
  );

  const visibleProgrammes = useMemo(
    () =>
      programmes.filter((p) => (statusTab === 'all' ? true : p.status === statusTab)),
    [programmes, statusTab]
  );

  const txById = useMemo(
    () => new Map(transactions.map((t) => [t.id, t])),
    [transactions]
  );

  const detailProgramme = useMemo(
    () => programmes.find((p) => p.id === detailProgId) ?? null,
    [programmes, detailProgId]
  );

  const detailAllocations = useMemo(() => {
    if (!detailProgId) return [];
    return allocations
      .filter((a) => a.programmeId === detailProgId)
      .map((a) => ({ allocation: a, tx: txById.get(a.transactionId) }))
      .filter((entry) => Boolean(entry.tx));
  }, [detailProgId, allocations, txById]);

  const openCreate = () => {
    setIsCreating(true);
    setModalProgramme(null);
    setFormName('');
    setFormDescription('');
    setFormError('');
  };

  const openEdit = (p: Programme) => {
    setIsCreating(false);
    setModalProgramme(p);
    setFormName(p.name);
    setFormDescription(p.description ?? '');
    setFormError('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const parsed = ProgrammeFormSchema.safeParse({
      name: formName,
      description: formDescription,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid programme details.');
      return;
    }

    setSaving(true);
    try {
      await onSaveProgramme({
        id: modalProgramme?.id,
        name: parsed.data.name,
        description: parsed.data.description,
        status: modalProgramme?.status ?? 'active',
      });
      setIsCreating(false);
      setModalProgramme(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save programme.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async (p: Programme) => {
    if (!canManage) return;
    await onSaveProgramme({
      id: p.id,
      name: p.name,
      description: p.description,
      status: p.status === 'active' ? 'archived' : 'active',
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header & Stewardship Accounting Notice */}
      <section className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="font-title text-section-title text-light-ink dark:text-dark-ink">
              Ministry & Programme Ledgers ({dateRange.label})
            </h2>
            <p className="font-body text-body text-light-muted-ink dark:text-dark-muted-ink">
              Programmes are logical reporting views calculated from allocated transactions (Allocated Income − Allocated Expenses), not separate bank accounts.
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={openCreate}
              className="h-10 px-4 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover font-label text-label inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                add
              </span>
              <span>New Programme</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {(['active', 'archived', 'all'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusTab(tab)}
              className={`h-9 px-3 rounded-md font-label text-label cursor-pointer capitalize ${
                statusTab === tab
                  ? 'bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft'
                  : 'border border-light-border dark:border-dark-border text-light-muted-ink dark:text-dark-muted-ink'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </section>

      {/* Programme Cards Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {visibleProgrammes.length === 0 ? (
          <div className="col-span-full bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-8 text-center font-body text-body text-light-muted-ink dark:text-dark-muted-ink">
            No programmes match this filter.
          </div>
        ) : (
          visibleProgrammes.map((prog) => {
            const s = summaryById.get(prog.id);
            const balanceMinor = s?.balanceMinor ?? 0;
            return (
              <article
                key={prog.id}
                className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-title text-section-title text-light-ink dark:text-dark-ink">
                      {prog.name}
                    </h3>
                    <span
                      className={`font-helper text-helper uppercase shrink-0 ${
                        prog.status === 'active'
                          ? 'text-light-positive dark:text-dark-positive'
                          : 'text-light-muted-ink dark:text-dark-muted-ink'
                      }`}
                    >
                      {prog.status}
                    </span>
                  </div>
                  <p className="font-body text-body text-light-muted-ink dark:text-dark-muted-ink">
                    {prog.description || 'No description provided.'}
                  </p>
                </div>

                <div className="p-3 rounded-md bg-light-surface-subtle dark:bg-dark-surface-subtle border border-light-border dark:border-dark-border flex flex-col gap-1.5">
                  <div className="flex items-center justify-between font-helper text-helper">
                    <span className="text-light-muted-ink dark:text-dark-muted-ink">
                      Allocated Income
                    </span>
                    <span className="font-mono tabular-nums text-light-positive dark:text-dark-positive">
                      {formatEurMinor(s?.allocatedIncomeMinor ?? 0)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between font-helper text-helper">
                    <span className="text-light-muted-ink dark:text-dark-muted-ink">
                      Allocated Expenses
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatEurMinor(s?.allocatedExpenseMinor ?? 0)}
                    </span>
                  </div>
                  <div className="pt-1.5 border-t border-light-border dark:border-dark-border flex items-center justify-between">
                    <span className="font-label text-label">Calculated Balance</span>
                    <span
                      className={`font-mono text-mono-figure tabular-nums ${
                        balanceMinor >= 0
                          ? 'text-light-positive dark:text-dark-positive'
                          : 'text-light-negative dark:text-dark-negative'
                      }`}
                    >
                      {formatEurMinor(balanceMinor, { signed: true })}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setDetailProgId(prog.id)}
                    className="h-9 px-3 rounded-md border border-light-border dark:border-dark-border font-label text-label cursor-pointer"
                  >
                    Ledger ({s?.allocationCount ?? 0})
                  </button>
                  {canManage && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(prog)}
                        className="h-9 px-3 rounded-md border border-light-border dark:border-dark-border font-helper text-helper cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleArchive(prog)}
                        className="h-9 px-3 rounded-md border border-light-border dark:border-dark-border font-helper text-helper cursor-pointer"
                      >
                        {prog.status === 'active' ? 'Archive' : 'Reactivate'}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })
        )}
      </section>

      {/* Create / Edit Modal */}
      {(isCreating || modalProgramme) && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => {
            setIsCreating(false);
            setModalProgramme(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={isCreating ? 'New programme' : 'Edit programme'}
            className="w-full max-w-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-title text-section-title">
              {isCreating ? 'Create Programme' : 'Edit Programme'}
            </h3>
            {formError && (
              <div className="p-3 rounded-md bg-light-negative-soft dark:bg-dark-negative-soft text-light-on-negative-soft dark:text-dark-on-negative-soft font-helper text-helper">
                {formError}
              </div>
            )}
            <form className="flex flex-col gap-3" onSubmit={handleSave}>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label">Programme Name</label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Regional Retreat Cologne"
                  className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label">Description</label>
                <textarea
                  rows={3}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  className="p-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreating(false);
                    setModalProgramme(null);
                  }}
                  className="h-10 px-4 rounded-md border border-light-border dark:border-dark-border font-label text-label cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-4 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Programme'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Programme Ledger Detail Modal */}
      {detailProgramme && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setDetailProgId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Programme allocation ledger"
            className="w-full max-w-2xl bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-4 max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-col gap-1">
                <h3 className="font-title text-section-title">{detailProgramme.name}</h3>
                <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                  Calculated programme allocation ledger (from assigned bank transactions)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDetailProgId(null)}
                aria-label="Close ledger"
                className="w-8 h-8 rounded-md text-light-muted-ink dark:text-dark-muted-ink cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            {detailAllocations.length === 0 ? (
              <p className="font-body text-body text-light-muted-ink dark:text-dark-muted-ink">
                No transactions allocated to this programme yet.
              </p>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-light-border dark:border-dark-border bg-light-surface-subtle dark:bg-dark-surface-subtle">
                    <th className="py-2 px-3 font-table text-table-header">Date</th>
                    <th className="py-2 px-3 font-table text-table-header">Transaction</th>
                    <th className="py-2 px-3 font-table text-table-header">Note</th>
                    <th className="py-2 px-3 font-table text-table-header text-right">
                      Allocated
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {detailAllocations.map(({ allocation, tx }) => (
                    <tr
                      key={allocation.id}
                      className="border-b last:border-b-0 border-light-border dark:border-dark-border"
                    >
                      <td className="py-2 px-3 font-mono text-mono-sm whitespace-nowrap">
                        {formatDateDe(tx!.transactionDate)}
                      </td>
                      <td className="py-2 px-3 font-body text-body">{tx!.description}</td>
                      <td className="py-2 px-3 font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                        {allocation.note || '—'}
                      </td>
                      <td
                        className={`py-2 px-3 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap ${
                          tx!.type === 'income'
                            ? 'text-light-positive dark:text-dark-positive'
                            : 'text-light-ink dark:text-dark-ink'
                        }`}
                      >
                        {formatEurMinor(allocation.amountMinor, { type: tx!.type })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
