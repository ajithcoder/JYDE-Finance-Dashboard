import {
  Allocation,
  AuditLog,
  BankTransaction,
  ImportBatch,
  OrganisationSettings,
  Programme,
  UserInvite,
  UserProfile,
} from '../types/domain';

export const DEMO_SETTINGS: OrganisationSettings = {
  organisationName: 'Jesus Youth Germany',
  currency: 'EUR',
  locale: 'de-DE',
  financialYearStartMonth: 1,
  reportingYear: 2026,
  defaultReportingPeriod: 'ytd',
  datePolicy: 'transactionDate',
  csvDelimiterPreference: 'auto',
  updatedAt: '2026-01-01T00:00:00Z',
  updatedBy: 'demo-admin',
};

export const DEMO_USERS: UserProfile[] = [
  {
    uid: 'demo-admin',
    displayName: 'Katharina Weber',
    email: 'k.weber@jy-germany.example',
    role: 'admin',
    active: true,
    createdAt: '2026-01-01T08:00:00Z',
    updatedAt: '2026-01-01T08:00:00Z',
    lastLoginAt: '2026-01-01T08:00:00Z',
  },
  {
    uid: 'demo-manager',
    displayName: 'Markus Schneider',
    email: 'm.schneider@jy-germany.example',
    role: 'finance_manager',
    active: true,
    createdAt: '2026-01-01T08:00:00Z',
    updatedAt: '2026-01-01T08:00:00Z',
    lastLoginAt: '2026-01-01T08:00:00Z',
  },
  {
    uid: 'demo-viewer',
    displayName: 'Lena Hoffmann',
    email: 'l.hoffmann@jy-germany.example',
    role: 'finance_viewer',
    active: true,
    createdAt: '2026-01-01T08:00:00Z',
    updatedAt: '2026-01-01T08:00:00Z',
    lastLoginAt: '2026-01-01T08:00:00Z',
  },
  {
    uid: 'demo-revoked',
    displayName: 'Stefan Braun',
    email: 'revoked@jy-germany.example',
    role: 'finance_viewer',
    active: false,
    createdAt: '2026-01-01T08:00:00Z',
    updatedAt: '2026-01-01T08:00:00Z',
    lastLoginAt: '2026-01-01T08:00:00Z',
  },
];

export const DEMO_INVITES: UserInvite[] = [];

export const DEMO_PROGRAMMES: Programme[] = [];

export const DEMO_TRANSACTIONS: BankTransaction[] = [];

export const DEMO_ALLOCATIONS: Allocation[] = [];

export const DEMO_IMPORT_BATCHES: ImportBatch[] = [];

export const DEMO_AUDIT_LOGS: AuditLog[] = [];
