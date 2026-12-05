import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  canViewAuditLogs,
  getRoleLabel,
} from '../../lib/permissions/rbac';
import {
  ThemeMode,
  UserProfile,
  UserRole,
} from '../../types/domain';

interface AppShellProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  user: UserProfile;
  isDemoMode: boolean;
  onDemoRoleSwitch?: (role: UserRole) => void;
  onSignOut: () => void;
  organisationName: string;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { to: '/overview', label: 'Overview', icon: 'dashboard', requiresAudit: false },
  { to: '/transactions', label: 'Transactions', icon: 'receipt_long', requiresAudit: false },
  { to: '/bank-statements', label: 'Bank Statements', icon: 'upload_file', requiresAudit: false },
  { to: '/programmes', label: 'Programmes', icon: 'account_balance_wallet', requiresAudit: false },
  { to: '/allocations', label: 'Allocations', icon: 'call_split', requiresAudit: false },
  { to: '/reports', label: 'Reports', icon: 'summarize', requiresAudit: false },
  { to: '/audit-logs', label: 'Audit Logs', icon: 'history', requiresAudit: true },
  { to: '/users', label: 'User Management', icon: 'group', requiresAudit: false },
  { to: '/settings', label: 'Settings', icon: 'settings', requiresAudit: false },
];

export const AppShell: React.FC<AppShellProps> = ({
  theme,
  onToggleTheme,
  user,
  isDemoMode,
  onDemoRoleSwitch,
  onSignOut,
  organisationName,
  children,
}) => {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const location = useLocation();

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (item.requiresAudit && !canViewAuditLogs(user)) return false;
    return true;
  });

  const activeNavLabel =
    NAV_ITEMS.find((item) => location.pathname.startsWith(item.to))?.label ??
    'Overview';

  return (
    <div className="min-h-screen flex bg-light-canvas dark:bg-dark-canvas text-light-ink dark:text-dark-ink">
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Persistent Left Sidebar */}
      <aside
        className={`fixed lg:sticky lg:top-0 lg:h-screen inset-y-0 left-0 z-40 w-[260px] shrink-0 bg-light-surface dark:bg-dark-surface border-r border-light-border dark:border-dark-border flex flex-col justify-between transition-transform duration-150 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex flex-col gap-5 p-4 flex-1 min-h-0 overflow-y-auto">
          {/* Brand Lockup */}
          <div className="flex items-center justify-between gap-2 px-2 pt-1">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-xl" aria-hidden="true">
                  account_balance
                </span>
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-title text-section-title text-light-ink dark:text-dark-ink truncate">
                  JY Finance
                </span>
                <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink truncate">
                  {organisationName}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation"
              className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-md text-light-muted-ink dark:text-dark-muted-ink cursor-pointer"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                close
              </span>
            </button>
          </div>

          {/* 9-Screen Navigation */}
          <nav aria-label="Main navigation" className="flex flex-col gap-1">
            {visibleNav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileNavOpen(false)}
                className={({ isActive }) =>
                  `w-full flex items-center gap-3 px-3 py-2 rounded-md font-label text-label transition-colors duration-150 whitespace-nowrap ${
                    isActive
                      ? 'bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft'
                      : 'text-light-muted-ink dark:text-dark-muted-ink hover:text-light-ink dark:hover:text-dark-ink hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle'
                  }`
                }
              >
                <span className="material-symbols-outlined text-lg shrink-0" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="truncate">{item.label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        {/* User Profile & Sign Out */}
        <div className="p-4 border-t border-light-border dark:border-dark-border flex flex-col gap-3">
          <div className="flex flex-col gap-1 px-2">
            <span className="font-label text-label text-light-ink dark:text-dark-ink truncate">
              {user.displayName}
            </span>
            <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink truncate">
              {user.email}
            </span>
            <span className="font-helper text-helper text-light-primary-hover dark:text-dark-primary">
              {getRoleLabel(user.role)}
            </span>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full h-10 px-3 rounded-md border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface text-light-ink dark:text-dark-ink hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle font-label text-label inline-flex items-center justify-center gap-2 cursor-pointer transition-colors duration-150 whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-lg" aria-hidden="true">
              logout
            </span>
            <span>{isDemoMode ? 'Log out (Exit Demo)' : 'Log out'}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {isDemoMode && (
          <div className="px-4 md:px-6 py-2 bg-light-warning-soft dark:bg-dark-warning-soft text-light-on-warning-soft dark:text-dark-on-warning-soft border-b border-light-border dark:border-dark-border flex flex-wrap items-center justify-between gap-3">
            <span className="font-helper text-helper font-medium">
              DEMO DATA · Synthetic sandbox mode (no changes persisted to Firestore)
            </span>
            {onDemoRoleSwitch && (
              <div className="flex items-center gap-2">
                <span className="font-helper text-helper">Preview role:</span>
                {(['admin', 'finance_manager', 'finance_viewer'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => onDemoRoleSwitch(r)}
                    className={`px-2 py-1 rounded-sm font-helper text-helper cursor-pointer whitespace-nowrap ${
                      user.role === r
                        ? 'bg-light-surface dark:bg-dark-surface text-light-ink dark:text-dark-ink font-semibold'
                        : 'opacity-80 hover:opacity-100 underline'
                    }`}
                  >
                    {getRoleLabel(r)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <header className="h-16 px-4 md:px-6 border-b border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-md border border-light-border dark:border-dark-border text-light-ink dark:text-dark-ink cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                menu
              </span>
            </button>
            <div className="flex items-center gap-2 text-label min-w-0">
              <span className="text-light-muted-ink dark:text-dark-muted-ink hidden sm:inline whitespace-nowrap">
                {organisationName}
              </span>
              <span
                className="text-light-muted-ink dark:text-dark-muted-ink hidden sm:inline"
                aria-hidden="true"
              >
                /
              </span>
              <h1 className="font-title text-section-title text-light-ink dark:text-dark-ink truncate">
                {activeNavLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden md:inline font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink whitespace-nowrap">
              EUR (€) · de-DE
            </span>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Switch colour theme"
              className="inline-flex items-center justify-center w-10 h-10 rounded-md bg-light-surface dark:bg-dark-surface text-light-muted-ink dark:text-dark-muted-ink border border-light-border dark:border-dark-border hover:text-light-ink dark:hover:text-dark-ink hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle transition-colors duration-150 cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                {theme === 'dark' ? 'light_mode' : 'dark_mode'}
              </span>
            </button>
            <button
              id="header-logout-btn"
              type="button"
              onClick={onSignOut}
              aria-label={isDemoMode ? 'Log out of demo mode' : 'Log out'}
              className="h-10 px-3 rounded-md border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface text-light-ink dark:text-dark-ink hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle font-label text-label inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                logout
              </span>
              <span>{isDemoMode ? 'Exit Demo' : 'Log out'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 max-w-[1360px] w-full mx-auto flex flex-col gap-6">
          {children}
        </main>
      </div>
    </div>
  );
};
