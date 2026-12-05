export type ThemeMode = 'dark' | 'light';

export type UserRole = 'admin' | 'finance_manager' | 'finance_viewer';

export type ProgrammeStatus = 'active' | 'archived';

export type TransactionType = 'income' | 'expense';

export type ImportSource = 'csv' | 'pdf' | 'manual';

export type AllocationStatus =
  | 'unallocated'
  | 'partially_allocated'
  | 'allocated';

export type ImportStatus =
  | 'preview'
  | 'validated'
  | 'completed'
  | 'completed_with_skips'
  | 'failed';

export type ReportingPeriodPreset =
  | 'current_month'
  | 'current_quarter'
  | 'ytd'
  | 'last_12_months'
  | 'custom';

export type DatePolicy = 'transactionDate' | 'bookingDate';

export interface DateRange {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  label: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface UserInvite {
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  invitedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Programme {
  id: string;
  name: string;
  description?: string;
  status: ProgrammeStatus;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface BankTransaction {
  id: string;
  transactionDate: string; // YYYY-MM-DD
  bookingDate?: string; // YYYY-MM-DD
  description: string;
  counterparty?: string;
  reference?: string;
  amountMinor: number; // positive integer in cents
  type: TransactionType;
  currency: 'EUR';
  source: ImportSource;
  importBatchId?: string;
  bankAccountLabel?: string;
  externalFingerprint: string;
  allocationStatus: AllocationStatus;
  voided?: boolean;
  voidReason?: string;
  notes?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface Allocation {
  id: string;
  transactionId: string;
  programmeId: string;
  amountMinor: number; // positive integer in cents
  type: TransactionType;
  note?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface ImportBatch {
  id: string;
  fileName: string;
  fileType: 'csv' | 'pdf';
  fileSizeBytes: number;
  fileHash: string;
  status: ImportStatus;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  invalidRows: number;
  importedRows: number;
  skippedRows: number;
  reportedBalanceMinor?: number;
  reportedBalanceDate?: string;
  createdAt: string;
  createdBy: string;
  completedAt?: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorDisplayName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  createdAt: string;
  correlationId?: string;
}

export interface OrganisationSettings {
  organisationName: string;
  currency: 'EUR';
  locale: 'de-DE';
  financialYearStartMonth: number;
  reportingYear: number;
  defaultReportingPeriod: Exclude<ReportingPeriodPreset, 'custom'>;
  datePolicy: DatePolicy;
  openingBalanceMinor?: number;
  openingBalanceDate?: string;
  csvDelimiterPreference: 'auto' | ';' | ',';
  updatedAt: string;
  updatedBy: string;
}

export interface ProgrammeSummary {
  programmeId: string;
  programmeName: string;
  status: ProgrammeStatus;
  allocatedIncomeMinor: number;
  allocatedExpenseMinor: number;
  balanceMinor: number;
  allocationCount: number;
}

export interface BankBalanceSummary {
  kind: 'bank_reported' | 'calculated' | 'unverified';
  balanceMinor: number | null;
  asOfDate: string | null;
  lastImportDate: string | null;
  sourceLabel: string;
  warningMessage?: string;
}
