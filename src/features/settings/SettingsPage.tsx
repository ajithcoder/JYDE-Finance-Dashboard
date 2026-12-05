import React, { useEffect, useState } from 'react';
import {
  formatEurMinor,
  parseGermanAmountToMinor,
} from '../../lib/formatting/germanFormat';
import { canEditSettings } from '../../lib/permissions/rbac';
import { SettingsSchema } from '../../lib/validation/schemas';
import {
  DatePolicy,
  OrganisationSettings,
  ReportingPeriodPreset,
  ThemeMode,
  UserProfile,
} from '../../types/domain';

interface SettingsPageProps {
  user: UserProfile;
  theme: ThemeMode;
  onToggleTheme: () => void;
  settings: OrganisationSettings;
  onSaveSettings: (
    next: Omit<OrganisationSettings, 'updatedAt' | 'updatedBy'>
  ) => Promise<void>;
  onResetWorkspaceData?: () => Promise<{ deletedCount: number }>;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  user,
  theme,
  onToggleTheme,
  settings,
  onSaveSettings,
  onResetWorkspaceData,
}) => {
  const canEdit = canEditSettings(user);
  const [organisationName, setOrganisationName] = useState(settings.organisationName);
  const [reportingYear, setReportingYear] = useState(String(settings.reportingYear));
  const [fyStartMonth, setFyStartMonth] = useState(String(settings.financialYearStartMonth));
  const [defaultPeriod, setDefaultPeriod] = useState<
    Exclude<ReportingPeriodPreset, 'custom'>
  >(settings.defaultReportingPeriod);
  const [datePolicy, setDatePolicy] = useState<DatePolicy>(settings.datePolicy);
  const [openingBalanceInput, setOpeningBalanceInput] = useState(
    typeof settings.openingBalanceMinor === 'number'
      ? (settings.openingBalanceMinor / 100).toFixed(2).replace('.', ',')
      : ''
  );
  const [openingBalanceDate, setOpeningBalanceDate] = useState(
    settings.openingBalanceDate ?? ''
  );

  const [errorMsg, setErrorMsg] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const [confirmingReset, setConfirmingReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetMsg, setResetMsg] = useState('');
  const [resetError, setResetError] = useState('');

  useEffect(() => {
    setOrganisationName(settings.organisationName);
    setReportingYear(String(settings.reportingYear));
    setFyStartMonth(String(settings.financialYearStartMonth));
    setDefaultPeriod(settings.defaultReportingPeriod);
    setDatePolicy(settings.datePolicy);
    setOpeningBalanceInput(
      typeof settings.openingBalanceMinor === 'number'
        ? (settings.openingBalanceMinor / 100).toFixed(2).replace('.', ',')
        : ''
    );
    setOpeningBalanceDate(settings.openingBalanceDate ?? '');
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setErrorMsg('');
    setSavedMsg('');

    const parsed = SettingsSchema.safeParse({
      organisationName,
      financialYearStartMonth: Number(fyStartMonth),
      reportingYear: Number(reportingYear),
      defaultReportingPeriod: defaultPeriod,
      datePolicy,
      openingBalanceInput,
      openingBalanceDate,
      csvDelimiterPreference: settings.csvDelimiterPreference ?? 'auto',
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid settings.');
      return;
    }

    let openingBalanceMinor: number | undefined;
    if (parsed.data.openingBalanceInput.trim()) {
      const amt = parseGermanAmountToMinor(parsed.data.openingBalanceInput);
      if (!amt.ok) {
        setErrorMsg(`Opening balance: ${amt.error}`);
        return;
      }
      if (!parsed.data.openingBalanceDate) {
        setErrorMsg('Provide the verification date when setting an opening balance.');
        return;
      }
      openingBalanceMinor =
        amt.type === 'expense' ? -amt.amountMinor : amt.amountMinor;
    }

    setSaving(true);
    try {
      await onSaveSettings({
        organisationName: parsed.data.organisationName,
        currency: 'EUR',
        locale: 'de-DE',
        financialYearStartMonth: parsed.data.financialYearStartMonth,
        reportingYear: parsed.data.reportingYear,
        defaultReportingPeriod: parsed.data.defaultReportingPeriod,
        datePolicy: parsed.data.datePolicy,
        openingBalanceMinor,
        openingBalanceDate: parsed.data.openingBalanceDate || undefined,
        csvDelimiterPreference: parsed.data.csvDelimiterPreference,
      });
      setSavedMsg('Organisation settings updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Personal Appearance */}
      <section className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="font-title text-section-title">Appearance & Locale</h2>
          <p className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
            Current theme: {theme === 'dark' ? 'Dark' : 'Light'} · Currency: EUR (€) · Locale: de-DE (DD.MM.YYYY)
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          className="h-10 px-4 rounded-md border border-light-border dark:border-dark-border font-label text-label inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
        >
          <span className="material-symbols-outlined text-lg" aria-hidden="true">
            {theme === 'dark' ? 'light_mode' : 'dark_mode'}
          </span>
          <span>Switch to {theme === 'dark' ? 'Light' : 'Dark'}</span>
        </button>
      </section>

      {/* Organisation Finance Settings */}
      <section className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="font-title text-section-title">Organisation Accounting Configuration</h2>
          <p className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
            {canEdit
              ? 'Configure reporting year, date basis, and optional verified opening balance.'
              : 'Read-only view. Only Administrators can modify organisation-wide settings.'}
          </p>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-md bg-light-negative-soft dark:bg-dark-negative-soft text-light-on-negative-soft dark:text-dark-on-negative-soft font-helper text-helper">
            {errorMsg}
          </div>
        )}
        {savedMsg && (
          <div className="p-3 rounded-md bg-light-positive-soft dark:bg-dark-positive-soft text-light-on-positive-soft dark:text-dark-on-positive-soft font-helper text-helper">
            {savedMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1">
            <label className="font-label text-label">Organisation Name</label>
            <input
              type="text"
              disabled={!canEdit}
              value={organisationName}
              onChange={(e) => setOrganisationName(e.target.value)}
              className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body disabled:opacity-60"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-label text-label">Active Reporting Year</label>
            <input
              type="number"
              disabled={!canEdit}
              value={reportingYear}
              onChange={(e) => setReportingYear(e.target.value)}
              className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-mono text-body disabled:opacity-60"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-label text-label">Financial Year Start Month (1–12)</label>
            <input
              type="number"
              min={1}
              max={12}
              disabled={!canEdit}
              value={fyStartMonth}
              onChange={(e) => setFyStartMonth(e.target.value)}
              className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-mono text-body disabled:opacity-60"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-label text-label">Default Reporting Period</label>
            <select
              disabled={!canEdit}
              value={defaultPeriod}
              onChange={(e) =>
                setDefaultPeriod(e.target.value as Exclude<ReportingPeriodPreset, 'custom'>)
              }
              className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-label text-label disabled:opacity-60"
            >
              <option value="ytd">Full Reporting Year (YTD)</option>
              <option value="current_quarter">Current Quarter</option>
              <option value="current_month">Current Month</option>
              <option value="last_12_months">Last 12 Months</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-label text-label">Reporting Date Policy</label>
            <select
              disabled={!canEdit}
              value={datePolicy}
              onChange={(e) => setDatePolicy(e.target.value as DatePolicy)}
              className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-label text-label disabled:opacity-60"
            >
              <option value="transactionDate">Transaction / Value Date (Valuta)</option>
              <option value="bookingDate">Booking Date (Buchungstag)</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-label text-label">Statement Format</label>
            <input
              type="text"
              disabled
              value="PDF Bank Statement (.pdf, Browser-Local)"
              className="h-10 px-3 rounded-md bg-light-surface-subtle dark:bg-dark-surface-subtle border border-light-border dark:border-dark-border font-body text-body opacity-80"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-label text-label">
              Verified Opening Balance (EUR, optional)
            </label>
            <input
              type="text"
              disabled={!canEdit}
              value={openingBalanceInput}
              onChange={(e) => setOpeningBalanceInput(e.target.value)}
              placeholder="e.g. 18450,00"
              className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-mono text-body disabled:opacity-60"
            />
            {typeof settings.openingBalanceMinor === 'number' && (
              <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                Currently stored: {formatEurMinor(settings.openingBalanceMinor)}
              </span>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-label text-label">Opening Balance Verification Date</label>
            <input
              type="date"
              disabled={!canEdit}
              value={openingBalanceDate}
              onChange={(e) => setOpeningBalanceDate(e.target.value)}
              className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-mono text-mono-sm disabled:opacity-60"
            />
          </div>

          {canEdit && (
            <div className="md:col-span-2 flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving}
                className="h-10 px-4 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          )}
        </form>
      </section>

      {/* Admin Workspace Data Reset */}
      {canEdit && onResetWorkspaceData && (
        <section className="bg-light-surface dark:bg-dark-surface border border-light-negative/40 dark:border-dark-negative/40 rounded-lg p-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="font-title text-section-title text-light-ink dark:text-dark-ink">
              Reset Workspace Data
            </h2>
            <p className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
              Clear all test or existing transactions, bank import batches, duplicate fingerprints, allocations, programmes, and opening balance before uploading a real account statement. User accounts and team invites are preserved.
            </p>
          </div>

          {resetError && (
            <div className="p-3 rounded-md bg-light-negative-soft dark:bg-dark-negative-soft text-light-on-negative-soft dark:text-dark-on-negative-soft font-helper text-helper">
              {resetError}
            </div>
          )}
          {resetMsg && (
            <div className="p-3 rounded-md bg-light-positive-soft dark:bg-dark-positive-soft text-light-on-positive-soft dark:text-dark-on-positive-soft font-helper text-helper">
              {resetMsg}
            </div>
          )}

          {!confirmingReset ? (
            <div>
              <button
                type="button"
                onClick={() => {
                  setResetError('');
                  setResetMsg('');
                  setConfirmingReset(true);
                }}
                className="h-10 px-4 rounded-md border border-light-negative dark:border-dark-negative text-light-negative dark:text-dark-negative font-label text-label cursor-pointer hover:bg-light-negative-soft/40 dark:hover:bg-dark-negative-soft/30"
              >
                Reset Financial Data...
              </button>
            </div>
          ) : (
            <div className="p-4 rounded-md bg-light-surface-subtle dark:bg-dark-surface-subtle border border-light-negative/50 dark:border-dark-negative/50 flex flex-wrap items-center justify-between gap-3">
              <span className="font-body text-body text-light-ink dark:text-dark-ink">
                This will permanently clear all transactions, import batches, allocations, programmes, and opening balance. Continue?
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => setConfirmingReset(false)}
                  className="h-9 px-3 rounded-md border border-light-border dark:border-dark-border font-label text-label cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={async () => {
                    setResetting(true);
                    setResetError('');
                    setResetMsg('');
                    try {
                      const res = await onResetWorkspaceData();
                      setConfirmingReset(false);
                      setResetMsg(
                        `Workspace cleared (${res.deletedCount} records removed). Ready to upload a real account statement.`
                      );
                    } catch (err) {
                      setResetError(
                        err instanceof Error ? err.message : 'Failed to reset workspace data.'
                      );
                    } finally {
                      setResetting(false);
                    }
                  }}
                  className="h-9 px-4 rounded-md bg-light-negative dark:bg-dark-negative text-white font-label text-label cursor-pointer disabled:opacity-60"
                >
                  {resetting ? 'Clearing...' : 'Confirm Reset All Data'}
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
