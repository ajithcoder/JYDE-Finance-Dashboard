import { useCallback, useEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { AppShell } from './components/layout/AppShell';
import {
  DEMO_ALLOCATIONS,
  DEMO_AUDIT_LOGS,
  DEMO_IMPORT_BATCHES,
  DEMO_INVITES,
  DEMO_PROGRAMMES,
  DEMO_SETTINGS,
  DEMO_TRANSACTIONS,
  DEMO_USERS,
} from './data/demoWorkspace';
import { AllocationsPage } from './features/allocations/AllocationsPage';
import { AuditLogsPage } from './features/audit/AuditLogsPage';
import { LoginScreen } from './features/auth/LoginScreen';
import { BankStatementsPage } from './features/bank-import/BankStatementsPage';
import { OverviewPage } from './features/dashboard/OverviewPage';
import { ProgrammesPage } from './features/programmes/ProgrammesPage';
import { ReportsPage } from './features/reports/ReportsPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { TransactionsPage } from './features/transactions/TransactionsPage';
import { UserManagementPage } from './features/users/UserManagementPage';
import { auth, testConnection } from './lib/firebase/app';
import {
  resendVerificationEmail,
  resolveUserProfile,
  sendResetPassword,
  signInWithEmail,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase/auth';
import {
  commitStatementImportBatch,
  createManualTransaction,
  fetchWorkspaceData,
  inviteUserProfile,
  resetWorkspaceData,
  revokeInvite,
  saveOrganisationSettings,
  saveProgramme,
  saveTransactionAllocations,
  seedDemoWorkspaceToFirestore,
  updateTransactionMetadata,
  updateUserRoleOrStatus,
} from './services/financeService';
import {
  Allocation,
  AllocationStatus,
  AuditLog,
  BankTransaction,
  ImportBatch,
  OrganisationSettings,
  Programme,
  ProgrammeStatus,
  ThemeMode,
  UserInvite,
  UserProfile,
  UserRole,
} from './types/domain';

function getInitialTheme(): ThemeMode {
  try {
    return localStorage.getItem('jy-theme') === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

interface WorkspaceState {
  programmes: Programme[];
  transactions: BankTransaction[];
  allocations: Allocation[];
  importBatches: ImportBatch[];
  auditLogs: AuditLog[];
  settings: OrganisationSettings;
  users: UserProfile[];
  invites: UserInvite[];
}

function createEmptyWorkspace(actorUid: string): WorkspaceState {
  return {
    programmes: [],
    transactions: [],
    allocations: [],
    importBatches: [],
    auditLogs: [],
    settings: {
      ...DEMO_SETTINGS,
      reportingYear: 2026,
      openingBalanceMinor: undefined,
      openingBalanceDate: undefined,
      updatedBy: actorUid,
    },
    users: [],
    invites: [],
  };
}

function createDemoWorkspace(): WorkspaceState {
  return {
    programmes: DEMO_PROGRAMMES.map((p) => ({ ...p })),
    transactions: DEMO_TRANSACTIONS.map((t) => ({ ...t })),
    allocations: DEMO_ALLOCATIONS.map((a) => ({ ...a })),
    importBatches: DEMO_IMPORT_BATCHES.map((b) => ({ ...b })),
    auditLogs: DEMO_AUDIT_LOGS.map((l) => ({ ...l })),
    settings: { ...DEMO_SETTINGS },
    users: DEMO_USERS.map((u) => ({ ...u })),
    invites: DEMO_INVITES.map((i) => ({ ...i })),
  };
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);

  const [authReady, setAuthReady] = useState(false);
  const [authState, setAuthState] = useState<
    'default' | 'loading' | 'error' | 'denied' | 'unverified'
  >('default');
  const [authErrorMessage, setAuthErrorMessage] = useState<string>('');
  const [unverifiedFirebaseUser, setUnverifiedFirebaseUser] =
    useState<FirebaseUser | null>(null);

  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspace, setWorkspace] = useState<WorkspaceState>(() =>
    createEmptyWorkspace('')
  );

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('jy-theme', theme);
    } catch {
      // Ignore storage failures
    }
  }, [theme]);

  const loadLiveWorkspace = useCallback(async (profile: UserProfile) => {
    setWorkspaceLoading(true);
    try {
      const data = await fetchWorkspaceData(profile);
      setWorkspace(data);
    } finally {
      setWorkspaceLoading(false);
    }
  }, []);

  useEffect(() => {
    void testConnection();

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (isDemoMode) {
        setAuthReady(true);
        return;
      }

      if (!fbUser) {
        setCurrentUser(null);
        setWorkspace(createEmptyWorkspace(''));
        setUnverifiedFirebaseUser(null);
        setAuthState((prev) =>
          prev === 'denied' || prev === 'error' ? prev : 'default'
        );
        setAuthReady(true);
        return;
      }

      setAuthState('loading');
      try {
        const resolution = await resolveUserProfile(fbUser);
        if (resolution.status === 'unverified_email') {
          setUnverifiedFirebaseUser(resolution.firebaseUser);
          setCurrentUser(null);
          setAuthState('unverified');
          setAuthReady(true);
          return;
        }
        if (resolution.status === 'access_denied') {
          setAuthErrorMessage(resolution.reason);
          setCurrentUser(null);
          setAuthState('denied');
          await signOutUser();
          setAuthReady(true);
          return;
        }

        setCurrentUser(resolution.profile);
        setAuthState('default');
        setAuthErrorMessage('');
        await loadLiveWorkspace(resolution.profile);
      } catch (err) {
        setAuthErrorMessage(
          err instanceof Error
            ? err.message
            : 'Unable to verify your workspace access.'
        );
        setAuthState('error');
        setCurrentUser(null);
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsub();
  }, [isDemoMode, loadLiveWorkspace]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    setAuthState('loading');
    setAuthErrorMessage('');
    try {
      await signInWithEmail(email, password);
    } catch (err) {
      setAuthState('error');
      setAuthErrorMessage(
        err instanceof Error
          ? err.message
          : 'Invalid email or password.'
      );
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthState('loading');
    setAuthErrorMessage('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthState('error');
      setAuthErrorMessage(
        err instanceof Error ? err.message : 'Google Sign-In failed.'
      );
    }
  };

  const handlePasswordReset = async (email: string) => {
    await sendResetPassword(email);
  };

  const handleResendVerification = async () => {
    if (!unverifiedFirebaseUser) return;
    await resendVerificationEmail(unverifiedFirebaseUser);
    setAuthErrorMessage('Verification email sent. Please check your inbox.');
  };

  const handleResetAuthState = async () => {
    setAuthState('default');
    setAuthErrorMessage('');
    setUnverifiedFirebaseUser(null);
    if (auth.currentUser) {
      await signOutUser();
    }
  };

  const handleEnterDemoMode = () => {
    setIsDemoMode(true);
    setCurrentUser({ ...DEMO_USERS[0] });
    setWorkspace(createDemoWorkspace());
    setAuthState('default');
    setAuthErrorMessage('');
  };

  const handleDemoRoleSwitch = (role: UserRole) => {
    if (!isDemoMode) return;
    const match =
      workspace.users.find((u) => u.role === role && u.active) ?? DEMO_USERS[0];
    setCurrentUser({ ...match });
  };

  const handleSignOut = async () => {
    if (isDemoMode) {
      setIsDemoMode(false);
      setCurrentUser(null);
      setWorkspace(createEmptyWorkspace(''));
      return;
    }
    await signOutUser();
    setCurrentUser(null);
  };

  // --- Workspace Action Handlers (Live Firestore vs Isolated Demo Sandbox) ---
  const appendDemoAudit = (
    prev: WorkspaceState,
    actor: UserProfile,
    action: string,
    entityType: string,
    entityId: string,
    summary: string,
    before?: Record<string, unknown>,
    after?: Record<string, unknown>
  ): AuditLog[] => [
    {
      id: `log-demo-${Date.now()}`,
      actorUid: actor.uid,
      actorDisplayName: actor.displayName,
      action,
      entityType,
      entityId,
      summary,
      before,
      after,
      createdAt: new Date().toISOString(),
    },
    ...prev.auditLogs,
  ];

  const handleSaveProgramme = async (input: {
    id?: string;
    name: string;
    description?: string;
    status?: ProgrammeStatus;
  }) => {
    if (!currentUser) return;
    if (isDemoMode) {
      const now = new Date().toISOString();
      setWorkspace((prev) => {
        if (!input.id) {
          const newId = `prog-demo-${Date.now()}`;
          const newProg: Programme = {
            id: newId,
            name: input.name,
            description: input.description,
            status: 'active',
            createdAt: now,
            createdBy: currentUser.uid,
            updatedAt: now,
            updatedBy: currentUser.uid,
          };
          return {
            ...prev,
            programmes: [newProg, ...prev.programmes],
            auditLogs: appendDemoAudit(
              prev,
              currentUser,
              'PROGRAMME_CREATED',
              'programme',
              newId,
              `Created programme "${input.name}".`
            ),
          };
        }
        return {
          ...prev,
          programmes: prev.programmes.map((p) =>
            p.id === input.id
              ? {
                  ...p,
                  name: input.name,
                  description: input.description,
                  status: input.status ?? p.status,
                  updatedAt: now,
                  updatedBy: currentUser.uid,
                }
              : p
          ),
          auditLogs: appendDemoAudit(
            prev,
            currentUser,
            'PROGRAMME_UPDATED',
            'programme',
            input.id,
            `Updated programme "${input.name}".`
          ),
        };
      });
      return;
    }

    await saveProgramme(currentUser, input);
    await loadLiveWorkspace(currentUser);
  };

  const handleCreateManualTransaction = async (
    tx: Omit<BankTransaction, 'id' | 'createdAt' | 'createdBy' | 'updatedAt' | 'updatedBy'>
  ) => {
    if (!currentUser) return;
    if (isDemoMode) {
      const now = new Date().toISOString();
      const newId = `tx-demo-${Date.now()}`;
      setWorkspace((prev) => ({
        ...prev,
        transactions: [
          {
            ...tx,
            id: newId,
            createdAt: now,
            createdBy: currentUser.uid,
            updatedAt: now,
            updatedBy: currentUser.uid,
          },
          ...prev.transactions,
        ],
        auditLogs: appendDemoAudit(
          prev,
          currentUser,
          'TRANSACTION_CREATED',
          'transaction',
          newId,
          `Recorded manual ${tx.type} transaction (${tx.description}).`
        ),
      }));
      return;
    }

    await createManualTransaction(currentUser, tx);
    await loadLiveWorkspace(currentUser);
  };

  const handleUpdateTransaction = async (
    tx: BankTransaction,
    updates: {
      counterparty?: string;
      reference?: string;
      notes?: string;
      voided?: boolean;
      voidReason?: string;
    }
  ) => {
    if (!currentUser) return;
    if (isDemoMode) {
      const now = new Date().toISOString();
      setWorkspace((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === tx.id
            ? {
                ...t,
                ...updates,
                updatedAt: now,
                updatedBy: currentUser.uid,
              }
            : t
        ),
        auditLogs: appendDemoAudit(
          prev,
          currentUser,
          updates.voided ? 'TRANSACTION_VOIDED' : 'TRANSACTION_UPDATED',
          'transaction',
          tx.id,
          updates.voided
            ? `Voided transaction ${tx.id}: ${updates.voidReason}`
            : `Updated metadata on transaction ${tx.id}.`
        ),
      }));
      return;
    }

    await updateTransactionMetadata(currentUser, tx, updates);
    await loadLiveWorkspace(currentUser);
  };

  const handleCommitImport = async (params: {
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
  }): Promise<{ batchId: string; importedCount: number }> => {
    if (!currentUser) {
      throw new Error('Authentication required.');
    }
    if (isDemoMode) {
      const now = new Date().toISOString();
      const batchId = `batch-demo-${Date.now()}`;
      const newTxs: BankTransaction[] = params.rowsToImport.map((r, i) => ({
        id: `${batchId}_tx_${i + 1}`,
        transactionDate: r.transactionDate,
        bookingDate: r.bookingDate,
        description: r.description,
        counterparty: r.counterparty,
        reference: r.reference,
        amountMinor: r.amountMinor,
        type: r.type,
        currency: 'EUR',
        source: params.fileType,
        importBatchId: batchId,
        bankAccountLabel: 'Volksbank Germany Girokonto',
        externalFingerprint: r.fingerprint,
        allocationStatus: 'unallocated',
        createdAt: now,
        createdBy: currentUser.uid,
        updatedAt: now,
        updatedBy: currentUser.uid,
      }));
      const newBatch: ImportBatch = {
        id: batchId,
        fileName: params.fileName,
        fileType: params.fileType,
        fileSizeBytes: params.fileSizeBytes,
        fileHash: params.fileHash,
        status:
          params.skippedRows > 0 || params.duplicateRows > 0 || params.invalidRows > 0
            ? 'completed_with_skips'
            : 'completed',
        totalRows: params.totalRows,
        validRows: params.validRows,
        duplicateRows: params.duplicateRows,
        invalidRows: params.invalidRows,
        importedRows: newTxs.length,
        skippedRows: params.skippedRows,
        reportedBalanceMinor: params.reportedBalanceMinor,
        reportedBalanceDate: params.reportedBalanceDate,
        createdAt: now,
        createdBy: currentUser.uid,
        completedAt: now,
      };
      setWorkspace((prev) => ({
        ...prev,
        transactions: [...newTxs, ...prev.transactions],
        importBatches: [newBatch, ...prev.importBatches],
        auditLogs: appendDemoAudit(
          prev,
          currentUser,
          'IMPORT_COMPLETED',
          'importBatch',
          batchId,
          `Imported ${newTxs.length} rows from ${params.fileName}.`
        ),
      }));
      return { batchId, importedCount: newTxs.length };
    }

    const res = await commitStatementImportBatch(currentUser, params);
    await loadLiveWorkspace(currentUser);
    return res;
  };

  const handleSaveAllocations = async (params: {
    transaction: BankTransaction;
    existingAllocations: Allocation[];
    newAllocations: Array<{ programmeId: string; amountMinor: number; note?: string }>;
    newStatus: AllocationStatus;
    reason?: string;
  }) => {
    if (!currentUser) return;
    if (isDemoMode) {
      const now = new Date().toISOString();
      const oldIds = new Set(params.existingAllocations.map((a) => a.id));
      const created: Allocation[] = params.newAllocations.map((item, idx) => ({
        id: `alloc-demo-${Date.now()}-${idx}`,
        transactionId: params.transaction.id,
        programmeId: item.programmeId,
        amountMinor: item.amountMinor,
        type: params.transaction.type,
        note: item.note,
        createdAt: now,
        createdBy: currentUser.uid,
        updatedAt: now,
        updatedBy: currentUser.uid,
      }));
      setWorkspace((prev) => ({
        ...prev,
        allocations: [
          ...prev.allocations.filter((a) => !oldIds.has(a.id)),
          ...created,
        ],
        transactions: prev.transactions.map((t) =>
          t.id === params.transaction.id
            ? { ...t, allocationStatus: params.newStatus, updatedAt: now, updatedBy: currentUser.uid }
            : t
        ),
        auditLogs: appendDemoAudit(
          prev,
          currentUser,
          params.existingAllocations.length > 0
            ? 'ALLOCATION_REALLOCATED'
            : 'ALLOCATION_SAVED',
          'transaction',
          params.transaction.id,
          `Allocated ${params.transaction.id} (${params.newStatus}).${params.reason ? ` Reason: ${params.reason}` : ''}`,
          {
            allocationStatus: params.transaction.allocationStatus,
            allocations: params.existingAllocations.map((a) => ({
              programmeId: a.programmeId,
              amountMinor: a.amountMinor,
            })),
          },
          {
            allocationStatus: params.newStatus,
            allocations: created.map((a) => ({
              programmeId: a.programmeId,
              amountMinor: a.amountMinor,
            })),
          }
        ),
      }));
      return;
    }

    await saveTransactionAllocations(currentUser, params);
    await loadLiveWorkspace(currentUser);
  };

  const handleInviteUser = async (invite: {
    email: string;
    displayName: string;
    role: UserRole;
  }) => {
    if (!currentUser) return;
    if (isDemoMode) {
      const now = new Date().toISOString();
      const emailLower = invite.email.trim().toLowerCase();
      setWorkspace((prev) => ({
        ...prev,
        invites: [
          {
            email: emailLower,
            displayName: invite.displayName,
            role: invite.role,
            active: true,
            invitedBy: currentUser.uid,
            createdAt: now,
            updatedAt: now,
          },
          ...prev.invites.filter((i) => i.email !== emailLower),
        ],
        auditLogs: appendDemoAudit(
          prev,
          currentUser,
          'USER_INVITED',
          'userInvite',
          emailLower,
          `Issued ${invite.role} invite for ${emailLower}.`
        ),
      }));
      return;
    }

    await inviteUserProfile(currentUser, invite);
    await loadLiveWorkspace(currentUser);
  };

  const handleRevokeInvite = async (emailLower: string) => {
    if (!currentUser) return;
    if (isDemoMode) {
      setWorkspace((prev) => ({
        ...prev,
        invites: prev.invites.filter((i) => i.email !== emailLower),
        auditLogs: appendDemoAudit(
          prev,
          currentUser,
          'INVITE_REVOKED',
          'userInvite',
          emailLower,
          `Revoked pending invite for ${emailLower}.`
        ),
      }));
      return;
    }

    await revokeInvite(currentUser, emailLower);
    await loadLiveWorkspace(currentUser);
  };

  const handleUpdateUser = async (
    targetUser: UserProfile,
    updates: { role: UserRole; active: boolean }
  ) => {
    if (!currentUser) return;
    if (isDemoMode) {
      const now = new Date().toISOString();
      setWorkspace((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.uid === targetUser.uid
            ? { ...u, role: updates.role, active: updates.active, updatedAt: now }
            : u
        ),
        auditLogs: appendDemoAudit(
          prev,
          currentUser,
          updates.active ? 'USER_UPDATED' : 'USER_DEACTIVATED',
          'user',
          targetUser.uid,
          `Updated ${targetUser.email}: role=${updates.role}, active=${updates.active}.`
        ),
      }));
      return;
    }

    await updateUserRoleOrStatus(currentUser, targetUser, updates);
    await loadLiveWorkspace(currentUser);
  };

  const handleSaveSettings = async (
    next: Omit<OrganisationSettings, 'updatedAt' | 'updatedBy'>
  ) => {
    if (!currentUser) return;
    if (isDemoMode) {
      const now = new Date().toISOString();
      setWorkspace((prev) => ({
        ...prev,
        settings: {
          ...next,
          updatedAt: now,
          updatedBy: currentUser.uid,
        },
        auditLogs: appendDemoAudit(
          prev,
          currentUser,
          'SETTINGS_UPDATED',
          'settings',
          'organisation',
          `Updated organisation settings (FY ${next.reportingYear}).`
        ),
      }));
      return;
    }

    await saveOrganisationSettings(currentUser, next);
    await loadLiveWorkspace(currentUser);
  };

  const handleSeedDemoToFirestore = async () => {
    if (!currentUser || isDemoMode) return;
    await seedDemoWorkspaceToFirestore(currentUser);
    await loadLiveWorkspace(currentUser);
  };

  const handleResetWorkspaceData = async (): Promise<{ deletedCount: number }> => {
    if (!currentUser) {
      throw new Error('Authentication required.');
    }
    if (isDemoMode) {
      const removed =
        workspace.transactions.length +
        workspace.allocations.length +
        workspace.importBatches.length +
        workspace.programmes.length +
        workspace.auditLogs.length;
      setWorkspace((prev) => ({
        ...createEmptyWorkspace(currentUser.uid),
        users: prev.users,
        invites: prev.invites,
      }));
      return { deletedCount: removed };
    }

    const res = await resetWorkspaceData(currentUser);
    await loadLiveWorkspace(currentUser);
    return res;
  };

  if (!authReady && !isDemoMode) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-canvas dark:bg-dark-canvas text-light-ink dark:text-dark-ink">
        <span className="font-body text-body text-light-muted-ink dark:text-dark-muted-ink">
          Initializing JY Finance workspace...
        </span>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      {!currentUser ? (
        <LoginScreen
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onEmailSignIn={handleEmailSignIn}
          onGoogleSignIn={handleGoogleSignIn}
          onPasswordReset={handlePasswordReset}
          onEnterDemoMode={handleEnterDemoMode}
          authState={authState}
          authErrorMessage={authErrorMessage}
          onResetAuthState={handleResetAuthState}
          onResendVerification={
            unverifiedFirebaseUser ? handleResendVerification : undefined
          }
        />
      ) : (
        <HashRouter>
          <AppShell
            theme={theme}
            onToggleTheme={handleToggleTheme}
            user={currentUser}
            isDemoMode={isDemoMode}
            onDemoRoleSwitch={isDemoMode ? handleDemoRoleSwitch : undefined}
            onSignOut={handleSignOut}
            organisationName={workspace.settings.organisationName}
          >
            {workspaceLoading ? (
              <div className="p-8 text-center font-body text-body text-light-muted-ink dark:text-dark-muted-ink">
                Loading financial workspace...
              </div>
            ) : (
              <Routes>
                <Route
                  path="/overview"
                  element={
                    <OverviewPage
                      user={currentUser}
                      isDemoMode={isDemoMode}
                      programmes={workspace.programmes}
                      transactions={workspace.transactions}
                      allocations={workspace.allocations}
                      importBatches={workspace.importBatches}
                      auditLogs={workspace.auditLogs}
                      settings={workspace.settings}
                      onSeedDemoToFirestore={handleSeedDemoToFirestore}
                    />
                  }
                />
                <Route
                  path="/transactions"
                  element={
                    <TransactionsPage
                      user={currentUser}
                      transactions={workspace.transactions}
                      allocations={workspace.allocations}
                      programmes={workspace.programmes}
                      onCreateManualTransaction={handleCreateManualTransaction}
                      onUpdateTransaction={handleUpdateTransaction}
                    />
                  }
                />
                <Route
                  path="/bank-statements"
                  element={
                    <BankStatementsPage
                      user={currentUser}
                      transactions={workspace.transactions}
                      importBatches={workspace.importBatches}
                      settings={workspace.settings}
                      onCommitImport={handleCommitImport}
                    />
                  }
                />
                <Route
                  path="/programmes"
                  element={
                    <ProgrammesPage
                      user={currentUser}
                      programmes={workspace.programmes}
                      transactions={workspace.transactions}
                      allocations={workspace.allocations}
                      settings={workspace.settings}
                      onSaveProgramme={handleSaveProgramme}
                    />
                  }
                />
                <Route
                  path="/allocations"
                  element={
                    <AllocationsPage
                      user={currentUser}
                      transactions={workspace.transactions}
                      allocations={workspace.allocations}
                      programmes={workspace.programmes}
                      onSaveAllocations={handleSaveAllocations}
                    />
                  }
                />
                <Route
                  path="/reports"
                  element={
                    <ReportsPage
                      programmes={workspace.programmes}
                      transactions={workspace.transactions}
                      allocations={workspace.allocations}
                      importBatches={workspace.importBatches}
                      settings={workspace.settings}
                    />
                  }
                />
                <Route
                  path="/audit-logs"
                  element={
                    <AuditLogsPage
                      user={currentUser}
                      auditLogs={workspace.auditLogs}
                    />
                  }
                />
                <Route
                  path="/users"
                  element={
                    <UserManagementPage
                      user={currentUser}
                      users={workspace.users}
                      invites={workspace.invites}
                      onInviteUser={handleInviteUser}
                      onRevokeInvite={handleRevokeInvite}
                      onUpdateUser={handleUpdateUser}
                    />
                  }
                />
                <Route
                  path="/settings"
                  element={
                    <SettingsPage
                      user={currentUser}
                      theme={theme}
                      onToggleTheme={handleToggleTheme}
                      settings={workspace.settings}
                      onSaveSettings={handleSaveSettings}
                      onResetWorkspaceData={handleResetWorkspaceData}
                    />
                  }
                />
                <Route path="*" element={<Navigate to="/overview" replace />} />
              </Routes>
            )}
          </AppShell>
        </HashRouter>
      )}
    </ErrorBoundary>
  );
}
