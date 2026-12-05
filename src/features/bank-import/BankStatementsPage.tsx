import React, { useMemo, useState } from 'react';
import {
  formatDateDe,
  formatEurMinor,
  formatTimestampDe,
  getStatementDisplayLines,
  parseGermanAmountToMinor,
  parseGermanOrIsoDate,
} from '../../lib/formatting/germanFormat';
import {
  computeDeterministicHash,
  computeLooseDuplicateKey,
  computeTransactionFingerprint,
  CsvColumnMapping,
  evaluateMappedRows,
  extractPdfStatementLocally,
  inferVolksbankMapping,
  ParsedStatementRow,
} from '../../lib/import/statementParser';
import { canImportStatements } from '../../lib/permissions/rbac';
import {
  BankTransaction,
  ImportBatch,
  OrganisationSettings,
  UserProfile,
} from '../../types/domain';

interface BankStatementsPageProps {
  user: UserProfile;
  transactions: BankTransaction[];
  importBatches: ImportBatch[];
  settings: OrganisationSettings;
  onCommitImport: (params: {
    fileName: string;
    fileType: 'csv' | 'pdf';
    fileSizeBytes: number;
    fileHash: string;
    totalRows: number;
    validRows: number;
    duplicateRows: number;
    invalidRows: number;
    skippedRows: number;
    reportedBalanceMinor?: number;
    reportedBalanceDate?: string;
    rowsToImport: Array<{
      transactionDate: string;
      bookingDate?: string;
      description: string;
      counterparty?: string;
      reference?: string;
      amountMinor: number;
      type: 'income' | 'expense';
      fingerprint: string;
    }>;
  }) => Promise<{ batchId: string; importedCount: number }>;
}

const MAX_FILE_BYTES = 25 * 1024 * 1024;

export const BankStatementsPage: React.FC<BankStatementsPageProps> = ({
  user,
  transactions,
  importBatches,
  onCommitImport,
}) => {
  const canImport = canImportStatements(user);

  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    type: 'pdf';
    size: number;
    hash: string;
  } | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<CsvColumnMapping>({
    transactionDate: '',
    description: '',
    amount: '',
  });
  const [evaluatedRows, setEvaluatedRows] = useState<ParsedStatementRow[]>([]);

  const [pdfWarning, setPdfWarning] = useState<string>('');
  const [pdfRawText, setPdfRawText] = useState<string>('');
  const [reportedBalanceInput, setReportedBalanceInput] = useState<string>('');
  const [reportedBalanceDate, setReportedBalanceDate] = useState<string>('');

  const [editingRowIndex, setEditingRowIndex] = useState<number | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editCounterparty, setEditCounterparty] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editRowError, setEditRowError] = useState('');

  const [parseError, setParseError] = useState('');
  const [importSuccess, setImportSuccess] = useState('');
  const [committing, setCommitting] = useState(false);

  const reevaluate = (
    rowsToCheck: Record<string, string>[],
    nextMapping: CsvColumnMapping
  ) => {
    const res = evaluateMappedRows(rowsToCheck, nextMapping, transactions);
    setEvaluatedRows(res);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setParseError('');
    setImportSuccess('');
    setPdfWarning('');
    setPdfRawText('');
    setEvaluatedRows([]);
    setRawRows([]);
    setHeaders([]);

    if (file.size > MAX_FILE_BYTES) {
      setParseError('File exceeds the 25 MB browser-local import limit.');
      return;
    }

    const lower = file.name.toLowerCase();
    const isPdf = lower.endsWith('.pdf') || file.type === 'application/pdf';

    if (!isPdf) {
      setParseError('Unsupported file type. Select a PDF bank statement (.pdf).');
      return;
    }

    try {
      const pdfRes = await extractPdfStatementLocally(file);
      const fileHash = computeDeterministicHash(
        `${file.name}|${file.size}|${pdfRes.extractedText.slice(0, 4000)}`
      );
      setSelectedFile({ name: file.name, type: 'pdf', size: file.size, hash: fileHash });
      setPdfWarning(pdfRes.warningMessage ?? '');
      setPdfRawText(pdfRes.extractedText);
      if (pdfRes.detectedRows.length > 0) {
        const pdfHeaders = Object.keys(pdfRes.detectedRows[0]);
        const pdfMapping = inferVolksbankMapping(pdfHeaders);
        setHeaders(pdfHeaders);
        setRawRows(pdfRes.detectedRows);
        setMapping(pdfMapping);
        setReportedBalanceInput(
          typeof pdfRes.reportedBalanceMinor === 'number'
            ? (pdfRes.reportedBalanceMinor / 100).toFixed(2).replace('.', ',')
            : ''
        );
        setReportedBalanceDate(pdfRes.reportedBalanceDate ?? '');
        reevaluate(pdfRes.detectedRows, pdfMapping);
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Unable to parse PDF statement locally.');
    }
  };

  const handleMappingChange = (field: keyof CsvColumnMapping, value: string) => {
    const updated: CsvColumnMapping = {
      ...mapping,
      [field]: value || undefined,
    };
    setMapping(updated);
    reevaluate(rawRows, updated);
  };

  const toggleRowSelection = (rowIndex: number) => {
    setEvaluatedRows((prev) =>
      prev.map((row) => {
        if (row.rowIndex !== rowIndex) return row;
        if (row.validationStatus === 'invalid') return row;
        return { ...row, selectedForImport: !row.selectedForImport };
      })
    );
  };

  const openRowEditor = (row: ParsedStatementRow) => {
    setEditingRowIndex(row.rowIndex);
    setEditDate(row.transactionDate ?? String(row.raw[mapping.transactionDate] ?? ''));
    setEditDesc(row.description === '(Missing description)' ? '' : row.description);
    setEditCounterparty(row.counterparty ?? '');
    setEditAmount(
      typeof row.amountMinor === 'number'
        ? (row.type === 'expense' ? '-' : '') + (row.amountMinor / 100).toFixed(2).replace('.', ',')
        : String(row.raw[mapping.amount] ?? '')
    );
    setEditRowError('');
  };

  const saveRowCorrection = () => {
    if (editingRowIndex === null) return;
    const dRes = parseGermanOrIsoDate(editDate);
    if (!dRes.ok) {
      setEditRowError(dRes.error);
      return;
    }
    if (!editDesc.trim()) {
      setEditRowError('Description is required.');
      return;
    }
    const aRes = parseGermanAmountToMinor(editAmount);
    if (!aRes.ok) {
      setEditRowError(aRes.error);
      return;
    }

    const fp = computeTransactionFingerprint({
      transactionDate: dRes.isoDate,
      amountMinor: aRes.amountMinor,
      type: aRes.type,
      description: editDesc.trim(),
      counterparty: editCounterparty.trim() || undefined,
    });
    const looseKey = computeLooseDuplicateKey({
      transactionDate: dRes.isoDate,
      amountMinor: aRes.amountMinor,
      type: aRes.type,
      description: editDesc.trim(),
    });
    const exactMatch = transactions.find((t) => t.externalFingerprint === fp);
    const possibleMatch = !exactMatch
      ? transactions.find(
          (t) =>
            computeLooseDuplicateKey({
              transactionDate: t.transactionDate,
              amountMinor: t.amountMinor,
              type: t.type,
              description: t.description,
            }) === looseKey
        )
      : undefined;

    setEvaluatedRows((prev) =>
      prev.map((row) =>
        row.rowIndex !== editingRowIndex
          ? row
          : {
              ...row,
              transactionDate: dRes.isoDate,
              description: editDesc.trim(),
              counterparty: editCounterparty.trim() || undefined,
              amountMinor: aRes.amountMinor,
              type: aRes.type,
              fingerprint: fp,
              looseKey,
              validationStatus: 'valid',
              duplicateStatus: exactMatch ? 'exact' : possibleMatch ? 'possible' : 'none',
              matchedTransactionId: exactMatch?.id ?? possibleMatch?.id,
              errorMessage: undefined,
              selectedForImport: !exactMatch,
            }
      )
    );
    setEditingRowIndex(null);
  };

  const summary = useMemo(() => {
    const total = evaluatedRows.length;
    const valid = evaluatedRows.filter((r) => r.validationStatus === 'valid').length;
    const invalid = evaluatedRows.filter((r) => r.validationStatus === 'invalid').length;
    const exactDup = evaluatedRows.filter((r) => r.duplicateStatus === 'exact').length;
    const possibleDup = evaluatedRows.filter((r) => r.duplicateStatus === 'possible').length;
    const toImport = evaluatedRows.filter(
      (r) => r.validationStatus === 'valid' && r.selectedForImport
    );
    const skipped = total - toImport.length;
    return { total, valid, invalid, exactDup, possibleDup, toImport, skipped };
  }, [evaluatedRows]);

  const handleConfirmImport = async () => {
    if (!canImport || !selectedFile || summary.toImport.length === 0) return;
    setParseError('');
    setCommitting(true);

    let reportedBalanceMinor: number | undefined;
    if (reportedBalanceInput.trim()) {
      const balParsed = parseGermanAmountToMinor(reportedBalanceInput);
      if (!balParsed.ok) {
        setParseError(`Closing balance invalid: ${balParsed.error}`);
        setCommitting(false);
        return;
      }
      reportedBalanceMinor =
        balParsed.type === 'expense' ? -balParsed.amountMinor : balParsed.amountMinor;
    }

    try {
      const res = await onCommitImport({
        fileName: selectedFile.name,
        fileType: selectedFile.type,
        fileSizeBytes: selectedFile.size,
        fileHash: selectedFile.hash,
        totalRows: summary.total,
        validRows: summary.valid,
        duplicateRows: summary.exactDup + summary.possibleDup,
        invalidRows: summary.invalid,
        skippedRows: summary.skipped,
        reportedBalanceMinor,
        reportedBalanceDate: reportedBalanceDate || undefined,
        rowsToImport: summary.toImport.map((r) => ({
          transactionDate: r.transactionDate!,
          bookingDate: r.bookingDate,
          description: r.description,
          counterparty: r.counterparty,
          reference: r.reference,
          amountMinor: r.amountMinor!,
          type: r.type!,
          fingerprint: r.fingerprint!,
        })),
      });
      setImportSuccess(
        `Committed import batch ${res.batchId}: ${res.importedCount} transactions saved and deduplication fingerprints recorded.`
      );
      setEvaluatedRows([]);
      setRawRows([]);
      setSelectedFile(null);
      setPdfRawText('');
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to commit import batch.');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Upload & Browser-Local PDF Parser Panel */}
      <section className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="font-title text-section-title text-light-ink dark:text-dark-ink">
              Import Bank Statement (PDF, Browser-Local)
            </h2>
            <p className="font-body text-body text-light-muted-ink dark:text-dark-muted-ink">
              PDF bank statements are parsed entirely inside your browser. Raw statement files are never uploaded or stored.
            </p>
          </div>
        </div>

        {!canImport ? (
          <div className="p-4 rounded-md bg-light-surface-subtle dark:bg-dark-surface-subtle border border-light-border dark:border-dark-border font-body text-body text-light-muted-ink dark:text-dark-muted-ink">
            Your role ({user.role}) is read-only. Finance Managers or Administrators can import bank statements.
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <label className="h-10 px-4 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover font-label text-label inline-flex items-center gap-2 cursor-pointer whitespace-nowrap">
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                upload_file
              </span>
              <span>Select PDF Statement (max 25 MB)</span>
              <input
                type="file"
                accept=".pdf,application/pdf"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>
        )}

        {parseError && (
          <div
            role="alert"
            className="p-3 rounded-md bg-light-negative-soft dark:bg-dark-negative-soft text-light-on-negative-soft dark:text-dark-on-negative-soft font-helper text-helper"
          >
            {parseError}
          </div>
        )}

        {importSuccess && (
          <div
            role="status"
            className="p-3 rounded-md bg-light-positive-soft dark:bg-dark-positive-soft text-light-on-positive-soft dark:text-dark-on-positive-soft font-helper text-helper"
          >
            {importSuccess}
          </div>
        )}

        {pdfWarning && (
          <div
            role="status"
            className="p-3 rounded-md bg-light-warning-soft dark:bg-dark-warning-soft text-light-on-warning-soft dark:text-dark-on-warning-soft border border-light-border dark:border-dark-border flex flex-col gap-2"
          >
            <span className="font-helper text-helper font-medium">{pdfWarning}</span>
            {pdfRawText && (
              <details className="font-mono text-mono-sm">
                <summary className="cursor-pointer font-helper text-helper underline">
                  Inspect extracted browser PDF text
                </summary>
                <pre className="mt-2 p-2 rounded bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border max-h-40 overflow-auto whitespace-pre-wrap">
                  {pdfRawText}
                </pre>
              </details>
            )}
          </div>
        )}
      </section>

      {/* Column Mapping + Summary + Preview Gate */}
      {selectedFile && headers.length > 0 && (
        <section className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h3 className="font-title text-section-title text-light-ink dark:text-dark-ink">
                Preview & Validate: {selectedFile.name}
              </h3>
              <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                Verify column mapping, inspect duplicates/invalid rows, and confirm before writing to Firestore.
              </span>
            </div>
          </div>

          {/* Column Mapping Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-md bg-light-surface-subtle dark:bg-dark-surface-subtle border border-light-border dark:border-dark-border">
            <div className="flex flex-col gap-1">
              <label className="font-helper text-helper">Transaction Date *</label>
              <select
                value={mapping.transactionDate}
                onChange={(e) => handleMappingChange('transactionDate', e.target.value)}
                className="h-9 px-2 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
              >
                {headers.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-helper text-helper">Description *</label>
              <select
                value={mapping.description}
                onChange={(e) => handleMappingChange('description', e.target.value)}
                className="h-9 px-2 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
              >
                {headers.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-helper text-helper">Amount (EUR) *</label>
              <select
                value={mapping.amount}
                onChange={(e) => handleMappingChange('amount', e.target.value)}
                className="h-9 px-2 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
              >
                {headers.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-helper text-helper">Counterparty (Optional)</label>
              <select
                value={mapping.counterparty ?? ''}
                onChange={(e) => handleMappingChange('counterparty', e.target.value)}
                className="h-9 px-2 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
              >
                <option value="">(None)</option>
                {headers.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Summary Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2">
            {[
              ['Total Rows', summary.total],
              ['Valid', summary.valid],
              ['Exact Dup', summary.exactDup],
              ['Possible Dup', summary.possibleDup],
              ['Invalid', summary.invalid],
              ['Will Import', summary.toImport.length],
              ['Skipped', summary.skipped],
            ].map(([label, val]) => (
              <div
                key={String(label)}
                className="p-3 rounded-md border border-light-border dark:border-dark-border bg-light-surface-subtle dark:bg-dark-surface-subtle flex flex-col gap-0.5"
              >
                <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                  {label}
                </span>
                <span className="font-mono text-section-title tabular-nums">{val}</span>
              </div>
            ))}
          </div>

          {/* Optional Statement Closing Balance */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-4 rounded-md border border-light-border dark:border-dark-border">
            <div className="flex flex-col gap-1">
              <label className="font-label text-label">
                Statement Closing Balance (EUR, optional)
              </label>
              <input
                type="text"
                value={reportedBalanceInput}
                onChange={(e) => setReportedBalanceInput(e.target.value)}
                placeholder="e.g. 26391,20"
                className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-mono text-body"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label">Closing Balance Date (optional)</label>
              <input
                type="date"
                value={reportedBalanceDate}
                onChange={(e) => setReportedBalanceDate(e.target.value)}
                className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-mono text-mono-sm"
              />
            </div>
          </div>

          {/* Preview Rows Table */}
          <div className="overflow-x-auto border border-light-border dark:border-dark-border rounded-md">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-border dark:border-dark-border bg-light-surface-subtle dark:bg-dark-surface-subtle">
                  <th className="py-2.5 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink">
                    Import
                  </th>
                  <th className="py-2.5 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink">
                    #
                  </th>
                  <th className="py-2.5 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink">
                    Date
                  </th>
                  <th className="py-2.5 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink">
                    Description
                  </th>
                  <th className="py-2.5 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink">
                    Status / Duplicate
                  </th>
                  <th className="py-2.5 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink text-right">
                    Amount
                  </th>
                  <th className="py-2.5 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink text-right">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {evaluatedRows.map((row) => {
                  const display = getStatementDisplayLines(row);
                  return (
                  <tr
                    key={row.rowIndex}
                    className="border-b last:border-b-0 border-light-border dark:border-dark-border"
                  >
                    <td className="py-2.5 px-3 align-top">
                      <input
                        type="checkbox"
                        aria-label={`Select row ${row.rowIndex}`}
                        disabled={row.validationStatus === 'invalid'}
                        checked={row.selectedForImport}
                        onChange={() => toggleRowSelection(row.rowIndex)}
                      />
                    </td>
                    <td className="py-2.5 px-3 align-top font-mono text-mono-sm text-light-muted-ink dark:text-dark-muted-ink">
                      {row.rowIndex}
                    </td>
                    <td className="py-2.5 px-3 align-top font-mono text-mono-sm whitespace-nowrap">
                      {row.transactionDate ? formatDateDe(row.transactionDate) : 'Invalid'}
                    </td>
                    <td className="py-2.5 px-3 align-top min-w-[240px] whitespace-normal break-words">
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
                    <td className="py-2.5 px-3 font-helper text-helper">
                      {row.validationStatus === 'invalid' ? (
                        <span className="text-light-negative dark:text-dark-negative">
                          Invalid: {row.errorMessage}
                        </span>
                      ) : row.duplicateStatus === 'exact' ? (
                        <span className="text-light-warning dark:text-dark-warning">
                          Exact duplicate (skipped by default)
                        </span>
                      ) : row.duplicateStatus === 'possible' ? (
                        <span className="text-light-warning dark:text-dark-warning">
                          Possible duplicate — inspect carefully
                        </span>
                      ) : (
                        <span className="text-light-positive dark:text-dark-positive">Ready</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-mono-sm tabular-nums text-right whitespace-nowrap">
                      {typeof row.amountMinor === 'number' && row.type
                        ? formatEurMinor(row.amountMinor, { type: row.type })
                        : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openRowEditor(row)}
                        className="font-helper text-helper text-light-primary-hover dark:text-dark-primary hover:underline cursor-pointer"
                      >
                        Fix / Edit
                      </button>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedFile(null);
                setEvaluatedRows([]);
                setRawRows([]);
              }}
              className="h-10 px-4 rounded-md border border-light-border dark:border-dark-border font-label text-label cursor-pointer"
            >
              Discard Preview
            </button>
            <button
              type="button"
              disabled={committing || summary.toImport.length === 0}
              onClick={handleConfirmImport}
              className="h-10 px-4 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label cursor-pointer disabled:opacity-50"
            >
              {committing
                ? 'Importing...'
                : `Confirm & Import ${summary.toImport.length} Transactions`}
            </button>
          </div>
        </section>
      )}

      {/* Import Batch History */}
      <section className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg overflow-hidden">
        <div className="p-6 border-b border-light-border dark:border-dark-border">
          <h3 className="font-title text-section-title text-light-ink dark:text-dark-ink">
            Import Batch History ({importBatches.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-border dark:border-dark-border bg-light-surface-subtle dark:bg-dark-surface-subtle">
                <th className="py-3 px-4 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink">
                  File
                </th>
                <th className="py-3 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink">
                  Status
                </th>
                <th className="py-3 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink text-right">
                  Imported / Total
                </th>
                <th className="py-3 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink text-right">
                  Duplicates / Invalid
                </th>
                <th className="py-3 px-3 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink text-right">
                  Reported Balance
                </th>
                <th className="py-3 px-4 font-table text-table-header text-light-muted-ink dark:text-dark-muted-ink text-right">
                  Completed
                </th>
              </tr>
            </thead>
            <tbody>
              {importBatches.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 px-4 text-center font-body text-body text-light-muted-ink dark:text-dark-muted-ink"
                  >
                    No statement imports recorded yet.
                  </td>
                </tr>
              ) : (
                importBatches.map((b) => (
                  <tr
                    key={b.id}
                    className="border-b last:border-b-0 border-light-border dark:border-dark-border"
                  >
                    <td className="py-3 px-4 font-body text-body">
                      {b.fileName} ({b.fileType.toUpperCase()})
                    </td>
                    <td className="py-3 px-3 font-helper text-helper">
                      {b.status.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3 px-3 font-mono text-mono-sm tabular-nums text-right">
                      {b.importedRows} / {b.totalRows}
                    </td>
                    <td className="py-3 px-3 font-mono text-mono-sm tabular-nums text-right">
                      {b.duplicateRows} dup / {b.invalidRows} inv
                    </td>
                    <td className="py-3 px-3 font-mono text-mono-sm tabular-nums text-right">
                      {typeof b.reportedBalanceMinor === 'number'
                        ? formatEurMinor(b.reportedBalanceMinor)
                        : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono text-mono-sm text-right whitespace-nowrap">
                      {formatTimestampDe(b.completedAt ?? b.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Inline Correction Modal */}
      {editingRowIndex !== null && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setEditingRowIndex(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Correct import row"
            className="w-full max-w-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-title text-section-title">Correct Statement Row #{editingRowIndex}</h3>
            {editRowError && (
              <div className="p-3 rounded-md bg-light-negative-soft dark:bg-dark-negative-soft text-light-on-negative-soft dark:text-dark-on-negative-soft font-helper text-helper">
                {editRowError}
              </div>
            )}
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label className="font-label text-label">Date (DD.MM.YYYY or YYYY-MM-DD)</label>
                <input
                  type="text"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-mono text-mono-sm"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label">Description</label>
                <input
                  type="text"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label">Counterparty</label>
                <input
                  type="text"
                  value={editCounterparty}
                  onChange={(e) => setEditCounterparty(e.target.value)}
                  className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-label">Amount (EUR, prefix - for expense)</label>
                <input
                  type="text"
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-mono text-body"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingRowIndex(null)}
                className="h-10 px-4 rounded-md border border-light-border dark:border-dark-border font-label text-label cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveRowCorrection}
                className="h-10 px-4 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label cursor-pointer"
              >
                Apply Correction
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
