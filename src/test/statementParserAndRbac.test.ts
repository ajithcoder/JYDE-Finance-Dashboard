import { describe, expect, it } from 'vitest';
import {
  evaluateMappedRows,
  parseCsvContent,
} from '../lib/import/statementParser';
import {
  canAllocateTransactions,
  canEditSettings,
  canEditTransactions,
  canExportReports,
  canImportStatements,
  canManageProgrammes,
  canManageUsers,
  canViewAuditLogs,
} from '../lib/permissions/rbac';
import { BankTransaction, UserProfile } from '../types/domain';

describe('Volksbank CSV parser & deduplication', () => {
  it('auto-detects semicolon delimiter, German amounts, and closing balance', () => {
    const csv = [
      'Buchungstag;Valuta;Name Zahlungsbeteiligter;Verwendungszweck;Kundenreferenz;Betrag',
      '01.12.2026;01.12.2026;Gemeinde Köln;Spende Advent;REF-1;250,00',
      '02.12.2026;02.12.2026;DB Fernverkehr;Fahrtkosten;REF-2;-45,80',
      '02.12.2026;02.12.2026;Endsaldo;Schlusssaldo;;12.450,20',
    ].join('\n');

    const preview = parseCsvContent(csv, 'auto');
    expect(preview.delimiter).toBe(';');
    expect(preview.rows.length).toBe(3);
    expect(preview.reportedBalanceMinor).toBe(1245020);
    expect(preview.reportedBalanceDate).toBe('2026-12-02');
  });

  it('flags exact duplicates vs possible duplicates and invalid rows', () => {
    const csv = [
      'Datum;Beschreibung;Betrag',
      '01.12.2026;Kollekte Berlin;100,00',
      '01.12.2026;Kollekte Berlin;100,00',
      '31.02.2026;Bad calendar date;50,00',
    ].join('\n');

    const preview = parseCsvContent(csv, ';');
    const firstPass = evaluateMappedRows(preview.rows, preview.suggestedMapping, []);
    expect(firstPass[0].validationStatus).toBe('valid');
    expect(firstPass[0].duplicateStatus).toBe('none');
    // Second identical line in same file gets distinct occurrence fingerprint
    expect(firstPass[1].validationStatus).toBe('valid');
    expect(firstPass[1].fingerprint).not.toBe(firstPass[0].fingerprint);
    // Invalid leap/calendar date rejected
    expect(firstPass[2].validationStatus).toBe('invalid');

    const existing: BankTransaction[] = [
      {
        id: 'tx-existing',
        transactionDate: '2026-12-01',
        description: 'Kollekte Berlin',
        amountMinor: 10000,
        type: 'income',
        currency: 'EUR',
        source: 'csv',
        externalFingerprint: firstPass[0].fingerprint!,
        allocationStatus: 'unallocated',
        createdAt: '2026-12-01T10:00:00Z',
        createdBy: 'u1',
        updatedAt: '2026-12-01T10:00:00Z',
        updatedBy: 'u1',
      },
    ];

    const secondPass = evaluateMappedRows(preview.rows, preview.suggestedMapping, existing);
    expect(secondPass[0].duplicateStatus).toBe('exact');
    expect(secondPass[0].selectedForImport).toBe(false);
    expect(secondPass[1].duplicateStatus).toBe('possible');
    expect(secondPass[1].selectedForImport).toBe(true);
  });
});

describe('RBAC permissions matrix', () => {
  const mkUser = (role: UserProfile['role'], active = true): UserProfile => ({
    uid: `u-${role}`,
    displayName: role,
    email: `${role}@jy-germany.example`,
    role,
    active,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  });

  it('enforces Viewer as strictly read-only without Audit Logs or Admin views', () => {
    const viewer = mkUser('finance_viewer');
    expect(canExportReports(viewer)).toBe(true);
    expect(canImportStatements(viewer)).toBe(false);
    expect(canEditTransactions(viewer)).toBe(false);
    expect(canManageProgrammes(viewer)).toBe(false);
    expect(canAllocateTransactions(viewer)).toBe(false);
    expect(canViewAuditLogs(viewer)).toBe(false);
    expect(canManageUsers(viewer)).toBe(false);
    expect(canEditSettings(viewer)).toBe(false);
  });

  it('grants Manager operational finance rights without User/Settings admin', () => {
    const mgr = mkUser('finance_manager');
    expect(canImportStatements(mgr)).toBe(true);
    expect(canAllocateTransactions(mgr)).toBe(true);
    expect(canViewAuditLogs(mgr)).toBe(true);
    expect(canManageUsers(mgr)).toBe(false);
    expect(canEditSettings(mgr)).toBe(false);
  });

  it('blocks deactivated users from every capability', () => {
    const inactiveAdmin = mkUser('admin', false);
    expect(canManageUsers(inactiveAdmin)).toBe(false);
    expect(canExportReports(inactiveAdmin)).toBe(false);
  });
});
