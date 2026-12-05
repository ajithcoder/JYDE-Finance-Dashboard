import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  BankBalanceSummary,
  BankTransaction,
  DateRange,
  ProgrammeSummary,
} from '../../types/domain';
import { formatDateDe, formatEurMinor } from '../formatting/germanFormat';
import { FinancialTotals } from '../calculations/financeMath';

export interface ReportExportPayload {
  organisationName: string;
  reportTitle: string;
  range: DateRange;
  generatedAtIso: string;
  totals: FinancialTotals;
  bankBalance: BankBalanceSummary;
  programmeSummaries: ProgrammeSummary[];
  transactions: BankTransaction[];
}

export function exportReportToExcel(payload: ReportExportPayload): void {
  const wb = XLSX.utils.book_new();

  const summaryRows = [
    ['Organisation', payload.organisationName],
    ['Report', payload.reportTitle],
    ['Reporting Period', payload.range.label],
    ['Generated At', formatDateDe(payload.generatedAtIso.slice(0, 10))],
    ['Currency', 'EUR'],
    ['Note', 'Programme balances are calculated views from allocated transactions, not separate bank accounts.'],
    [],
    ['Metric', 'Value (EUR)', 'Source / Notes'],
    ['Total Income', formatEurMinor(payload.totals.totalIncomeMinor), 'Calculated over selected reporting period'],
    ['Total Expenses', formatEurMinor(payload.totals.totalExpenseMinor), 'Calculated over selected reporting period'],
    ['Net Movement', formatEurMinor(payload.totals.netMovementMinor, { signed: true }), 'Total Income - Total Expenses'],
    [
      'Bank Balance',
      payload.bankBalance.balanceMinor !== null
        ? formatEurMinor(payload.bankBalance.balanceMinor)
        : 'Unverified',
      `${payload.bankBalance.sourceLabel}${payload.bankBalance.asOfDate ? ` (as of ${formatDateDe(payload.bankBalance.asOfDate)})` : ''}`,
    ],
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

  const progHeader = [
    'Programme',
    'Status',
    'Allocated Income (EUR)',
    'Allocated Expenses (EUR)',
    'Calculated Balance (EUR)',
    'Allocations',
  ];
  const progRows = payload.programmeSummaries.map((p) => [
    p.programmeName,
    p.status,
    formatEurMinor(p.allocatedIncomeMinor),
    formatEurMinor(p.allocatedExpenseMinor),
    formatEurMinor(p.balanceMinor, { signed: true }),
    p.allocationCount,
  ]);
  const wsProgrammes = XLSX.utils.aoa_to_sheet([progHeader, ...progRows]);
  XLSX.utils.book_append_sheet(wb, wsProgrammes, 'Programmes');

  const txHeader = [
    'Transaction Date',
    'Booking Date',
    'Description',
    'Counterparty',
    'Reference',
    'Type',
    'Amount (EUR)',
    'Allocation Status',
    'Source',
  ];
  const txRows = payload.transactions.map((t) => [
    formatDateDe(t.transactionDate),
    formatDateDe(t.bookingDate),
    t.description,
    t.counterparty ?? '',
    t.reference ?? '',
    t.type,
    formatEurMinor(t.amountMinor, { type: t.type }),
    t.allocationStatus,
    t.source,
  ]);
  const wsTx = XLSX.utils.aoa_to_sheet([txHeader, ...txRows]);
  XLSX.utils.book_append_sheet(wb, wsTx, 'Transactions');

  XLSX.writeFile(
    wb,
    `jy-finance-report-${payload.range.startDate}_to_${payload.range.endDate}.xlsx`
  );
}

export function exportReportToPdf(payload: ReportExportPayload): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFontSize(15);
  doc.text(`${payload.organisationName} — ${payload.reportTitle}`, 14, 18);

  doc.setFontSize(9);
  doc.text(`Reporting Period: ${payload.range.label}`, 14, 25);
  doc.text(
    `Generated: ${formatDateDe(payload.generatedAtIso.slice(0, 10))} | Currency: EUR | Locale: de-DE`,
    14,
    30
  );
  doc.text(
    'Note: Programme balances are calculated views from allocated transactions, not separate bank accounts.',
    14,
    35
  );

  autoTable(doc, {
    startY: 41,
    head: [['Summary Metric', 'Amount (EUR)', 'Classification']],
    body: [
      ['Total Income', formatEurMinor(payload.totals.totalIncomeMinor), 'Calculated (Period)'],
      ['Total Expenses', formatEurMinor(payload.totals.totalExpenseMinor), 'Calculated (Period)'],
      ['Net Movement', formatEurMinor(payload.totals.netMovementMinor, { signed: true }), 'Calculated (Income - Expenses)'],
      [
        'Bank Balance',
        payload.bankBalance.balanceMinor !== null
          ? formatEurMinor(payload.bankBalance.balanceMinor)
          : 'Unverified',
        payload.bankBalance.sourceLabel,
      ],
    ],
    styles: { fontSize: 8.5 },
    headStyles: { fillColor: [0, 102, 153] },
  });

  const afterSummaryY =
    (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 85;

  autoTable(doc, {
    startY: afterSummaryY + 8,
    head: [['Programme', 'Status', 'Income', 'Expenses', 'Calculated Balance']],
    body: payload.programmeSummaries.map((p) => [
      p.programmeName,
      p.status,
      formatEurMinor(p.allocatedIncomeMinor),
      formatEurMinor(p.allocatedExpenseMinor),
      formatEurMinor(p.balanceMinor, { signed: true }),
    ]),
    styles: { fontSize: 8.5 },
    headStyles: { fillColor: [0, 102, 153] },
  });

  const afterProgY =
    (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 140;

  autoTable(doc, {
    startY: afterProgY + 8,
    head: [['Date', 'Description', 'Counterparty', 'Status', 'Amount (EUR)']],
    body: payload.transactions.slice(0, 40).map((t) => [
      formatDateDe(t.transactionDate),
      t.description.slice(0, 48),
      (t.counterparty ?? '—').slice(0, 26),
      t.allocationStatus,
      formatEurMinor(t.amountMinor, { type: t.type }),
    ]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [0, 102, 153] },
  });

  doc.save(`jy-finance-report-${payload.range.startDate}_to_${payload.range.endDate}.pdf`);
}
