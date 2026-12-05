import { UserProfile, UserRole } from '../../types/domain';

export function getRoleLabel(role: UserRole): string {
  switch (role) {
    case 'admin':
      return 'Administrator';
    case 'finance_manager':
      return 'Finance Manager';
    case 'finance_viewer':
      return 'Finance Viewer';
  }
}

export function canImportStatements(user: UserProfile | null): boolean {
  if (!user || !user.active) return false;
  return user.role === 'admin' || user.role === 'finance_manager';
}

export function canEditTransactions(user: UserProfile | null): boolean {
  if (!user || !user.active) return false;
  return user.role === 'admin' || user.role === 'finance_manager';
}

export function canManageProgrammes(user: UserProfile | null): boolean {
  if (!user || !user.active) return false;
  return user.role === 'admin' || user.role === 'finance_manager';
}

export function canAllocateTransactions(user: UserProfile | null): boolean {
  if (!user || !user.active) return false;
  return user.role === 'admin' || user.role === 'finance_manager';
}

export function canExportReports(user: UserProfile | null): boolean {
  if (!user || !user.active) return false;
  return true; // All active authenticated finance roles may view and export reports
}

export function canViewAuditLogs(user: UserProfile | null): boolean {
  if (!user || !user.active) return false;
  return user.role === 'admin' || user.role === 'finance_manager';
}

export function canManageUsers(user: UserProfile | null): boolean {
  if (!user || !user.active) return false;
  return user.role === 'admin';
}

export function canEditSettings(user: UserProfile | null): boolean {
  if (!user || !user.active) return false;
  return user.role === 'admin';
}
