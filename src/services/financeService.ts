import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Allocation,
  AllocationStatus,
  AuditLog,
  BankTransaction,
  ImportBatch,
  OrganisationSettings,
  Programme,
  ProgrammeStatus,
  UserInvite,
  UserProfile,
  UserRole,
} from '../types/domain';
import { db } from '../lib/firebase/app';
import { handleFirestoreError, OperationType } from '../lib/firebase/firestoreErrors';
import {
  DEMO_ALLOCATIONS,
  DEMO_AUDIT_LOGS,
  DEMO_IMPORT_BATCHES,
  DEMO_PROGRAMMES,
  DEMO_SETTINGS,
  DEMO_TRANSACTIONS,
} from '../data/demoWorkspace';

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export async function fetchWorkspaceData(user: UserProfile): Promise<{
  programmes: Programme[];
  transactions: BankTransaction[];
  allocations: Allocation[];
  importBatches: ImportBatch[];
  auditLogs: AuditLog[];
  settings: OrganisationSettings;
  users: UserProfile[];
  invites: UserInvite[];
}> {
  const defaultSettings: OrganisationSettings = {
    ...DEMO_SETTINGS,
    reportingYear: 2026,
    openingBalanceMinor: undefined,
    openingBalanceDate: undefined,
    updatedBy: user.uid,
  };

  let programmes: Programme[] = [];
  let transactions: BankTransaction[] = [];
  let allocations: Allocation[] = [];
  let importBatches: ImportBatch[] = [];
  let auditLogs: AuditLog[] = [];
  let settings: OrganisationSettings = defaultSettings;
  let users: UserProfile[] = [user];
  let invites: UserInvite[] = [];

  try {
    const progSnap = await getDocs(query(collection(db, 'programmes'), limit(100)));
    programmes = progSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: x.id,
        name: x.name,
        description: x.description,
        status: x.status,
        createdAt: toIso(x.createdAt),
        createdBy: x.createdBy,
        updatedAt: toIso(x.updatedAt),
        updatedBy: x.updatedBy,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'programmes');
  }

  try {
    const txSnap = await getDocs(
      query(collection(db, 'transactions'), orderBy('transactionDate', 'desc'), limit(300))
    );
    transactions = txSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: x.id,
        transactionDate: x.transactionDate,
        bookingDate: x.bookingDate,
        description: x.description,
        counterparty: x.counterparty,
        reference: x.reference,
        amountMinor: x.amountMinor,
        type: x.type,
        currency: 'EUR',
        source: x.source,
        importBatchId: x.importBatchId,
        bankAccountLabel: x.bankAccountLabel,
        externalFingerprint: x.externalFingerprint,
        allocationStatus: x.allocationStatus,
        voided: x.voided,
        voidReason: x.voidReason,
        notes: x.notes,
        createdAt: toIso(x.createdAt),
        createdBy: x.createdBy,
        updatedAt: toIso(x.updatedAt),
        updatedBy: x.updatedBy,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'transactions');
  }

  try {
    const allocSnap = await getDocs(query(collection(db, 'allocations'), limit(500)));
    allocations = allocSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: x.id,
        transactionId: x.transactionId,
        programmeId: x.programmeId,
        amountMinor: x.amountMinor,
        type: x.type,
        note: x.note,
        createdAt: toIso(x.createdAt),
        createdBy: x.createdBy,
        updatedAt: toIso(x.updatedAt),
        updatedBy: x.updatedBy,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'allocations');
  }

  try {
    const batchSnap = await getDocs(
      query(collection(db, 'importBatches'), orderBy('createdAt', 'desc'), limit(50))
    );
    importBatches = batchSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: x.id,
        fileName: x.fileName,
        fileType: x.fileType,
        fileSizeBytes: x.fileSizeBytes,
        fileHash: x.fileHash,
        status: x.status,
        totalRows: x.totalRows,
        validRows: x.validRows,
        duplicateRows: x.duplicateRows,
        invalidRows: x.invalidRows,
        importedRows: x.importedRows,
        skippedRows: x.skippedRows,
        reportedBalanceMinor: x.reportedBalanceMinor,
        reportedBalanceDate: x.reportedBalanceDate,
        createdAt: toIso(x.createdAt),
        createdBy: x.createdBy,
        completedAt: x.completedAt ? toIso(x.completedAt) : undefined,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'importBatches');
  }

  try {
    const settingsSnap = await getDocs(query(collection(db, 'settings'), limit(5)));
    const orgDoc = settingsSnap.docs.find((d) => d.id === 'organisation') ?? settingsSnap.docs[0];
    if (orgDoc) {
      const x = orgDoc.data();
      settings = {
        organisationName: x.organisationName,
        currency: 'EUR',
        locale: 'de-DE',
        financialYearStartMonth: x.financialYearStartMonth,
        reportingYear: x.reportingYear,
        defaultReportingPeriod: x.defaultReportingPeriod,
        datePolicy: x.datePolicy,
        openingBalanceMinor: x.openingBalanceMinor,
        openingBalanceDate: x.openingBalanceDate,
        csvDelimiterPreference: x.csvDelimiterPreference,
        updatedAt: toIso(x.updatedAt),
        updatedBy: x.updatedBy,
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'settings');
  }

  if (user.role === 'admin' || user.role === 'finance_manager') {
    try {
      const logSnap = await getDocs(
        query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(100))
      );
      auditLogs = logSnap.docs.map((d) => {
        const x = d.data();
        return {
          id: x.id,
          actorUid: x.actorUid,
          actorDisplayName: x.actorDisplayName,
          action: x.action,
          entityType: x.entityType,
          entityId: x.entityId,
          summary: x.summary,
          before: x.before,
          after: x.after,
          createdAt: toIso(x.createdAt),
          correlationId: x.correlationId,
        };
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'auditLogs');
    }
  }

  if (user.role === 'admin') {
    try {
      const usersSnap = await getDocs(query(collection(db, 'users'), limit(100)));
      users = usersSnap.docs.map((d) => {
        const x = d.data();
        return {
          uid: x.uid,
          displayName: x.displayName,
          email: x.email,
          role: x.role,
          active: Boolean(x.active),
          createdAt: toIso(x.createdAt),
          updatedAt: toIso(x.updatedAt),
          lastLoginAt: x.lastLoginAt ? toIso(x.lastLoginAt) : undefined,
        };
      });

      const invitesSnap = await getDocs(query(collection(db, 'userInvites'), limit(100)));
      invites = invitesSnap.docs.map((d) => {
        const x = d.data();
        return {
          email: x.email,
          displayName: x.displayName,
          role: x.role,
          active: Boolean(x.active),
          invitedBy: x.invitedBy,
          createdAt: toIso(x.createdAt),
          updatedAt: toIso(x.updatedAt),
        };
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users');
    }
  }

  return {
    programmes,
    transactions,
    allocations,
    importBatches,
    auditLogs,
    settings,
    users,
    invites,
  };
}

export async function saveProgramme(
  actor: UserProfile,
  input: { id?: string; name: string; description?: string; status?: ProgrammeStatus }
): Promise<void> {
  const isNew = !input.id;
  const docId = input.id ?? makeId('prog');
  const batch = writeBatch(db);
  const ref = doc(db, 'programmes', docId);
  const logId = makeId('log');
  const logRef = doc(db, 'auditLogs', logId);

  try {
    if (isNew) {
      batch.set(ref, {
        id: docId,
        name: input.name.trim().slice(0, 140),
        description: (input.description ?? '').trim().slice(0, 600),
        status: 'active',
        createdAt: serverTimestamp(),
        createdBy: actor.uid,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });
      batch.set(logRef, {
        id: logId,
        actorUid: actor.uid,
        actorDisplayName: actor.displayName,
        action: 'PROGRAMME_CREATED',
        entityType: 'programme',
        entityId: docId,
        summary: `Created programme "${input.name.trim()}".`,
        after: { name: input.name.trim(), status: 'active' },
        createdAt: serverTimestamp(),
      });
    } else {
      batch.update(ref, {
        name: input.name.trim().slice(0, 140),
        description: (input.description ?? '').trim().slice(0, 600),
        status: input.status ?? 'active',
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });
      batch.set(logRef, {
        id: logId,
        actorUid: actor.uid,
        actorDisplayName: actor.displayName,
        action: 'PROGRAMME_UPDATED',
        entityType: 'programme',
        entityId: docId,
        summary: `Updated programme "${input.name.trim()}" (${input.status ?? 'active'}).`,
        after: { name: input.name.trim(), status: input.status ?? 'active' },
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `programmes/${docId}`);
  }
}

export async function createManualTransaction(
  actor: UserProfile,
  tx: Omit<BankTransaction, 'id' | 'createdAt' | 'createdBy' | 'updatedAt' | 'updatedBy'>
): Promise<string> {
  const txId = makeId('tx');
  const logId = makeId('log');
  const batch = writeBatch(db);

  try {
    batch.set(doc(db, 'transactions', txId), {
      id: txId,
      transactionDate: tx.transactionDate,
      ...(tx.bookingDate ? { bookingDate: tx.bookingDate } : {}),
      description: tx.description.slice(0, 400),
      ...(tx.counterparty ? { counterparty: tx.counterparty.slice(0, 180) } : {}),
      ...(tx.reference ? { reference: tx.reference.slice(0, 120) } : {}),
      amountMinor: tx.amountMinor,
      type: tx.type,
      currency: 'EUR',
      source: tx.source,
      ...(tx.bankAccountLabel ? { bankAccountLabel: tx.bankAccountLabel.slice(0, 120) } : {}),
      externalFingerprint: tx.externalFingerprint,
      allocationStatus: 'unallocated',
      ...(tx.notes ? { notes: tx.notes.slice(0, 600) } : {}),
      createdAt: serverTimestamp(),
      createdBy: actor.uid,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
    batch.set(doc(db, 'transactionFingerprints', tx.externalFingerprint), {
      fingerprint: tx.externalFingerprint,
      transactionId: txId,
      createdAt: serverTimestamp(),
      createdBy: actor.uid,
    });
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: actor.uid,
      actorDisplayName: actor.displayName,
      action: 'TRANSACTION_CREATED',
      entityType: 'transaction',
      entityId: txId,
      summary: `Recorded manual ${tx.type} transaction (${tx.description.slice(0, 60)}).`,
      after: { amountMinor: tx.amountMinor, type: tx.type },
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return txId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `transactions/${txId}`);
  }
}

export async function updateTransactionMetadata(
  actor: UserProfile,
  tx: BankTransaction,
  updates: {
    counterparty?: string;
    reference?: string;
    notes?: string;
    voided?: boolean;
    voidReason?: string;
  }
): Promise<void> {
  const batch = writeBatch(db);
  const logId = makeId('log');
  try {
    batch.update(doc(db, 'transactions', tx.id), {
      ...(updates.counterparty !== undefined
        ? { counterparty: updates.counterparty.slice(0, 180) }
        : {}),
      ...(updates.reference !== undefined
        ? { reference: updates.reference.slice(0, 120) }
        : {}),
      ...(updates.notes !== undefined ? { notes: updates.notes.slice(0, 600) } : {}),
      ...(updates.voided !== undefined ? { voided: updates.voided } : {}),
      ...(updates.voidReason !== undefined
        ? { voidReason: updates.voidReason.slice(0, 300) }
        : {}),
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: actor.uid,
      actorDisplayName: actor.displayName,
      action: updates.voided ? 'TRANSACTION_VOIDED' : 'TRANSACTION_UPDATED',
      entityType: 'transaction',
      entityId: tx.id,
      summary: updates.voided
        ? `Voided transaction ${tx.id}: ${updates.voidReason ?? 'No reason'}`
        : `Updated metadata on transaction ${tx.id}.`,
      before: {
        notes: tx.notes ?? '',
        voided: Boolean(tx.voided),
      },
      after: {
        notes: updates.notes ?? tx.notes ?? '',
        voided: updates.voided ?? Boolean(tx.voided),
      },
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `transactions/${tx.id}`);
  }
}

export async function commitStatementImportBatch(
  actor: UserProfile,
  params: {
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
  }
): Promise<{ batchId: string; importedCount: number }> {
  const batchId = makeId('batch');
  const logId = makeId('log');
  const batch = writeBatch(db);
  const importedCount = params.rowsToImport.length;
  const finalStatus =
    params.skippedRows > 0 || params.duplicateRows > 0 || params.invalidRows > 0
      ? 'completed_with_skips'
      : 'completed';

  try {
    batch.set(doc(db, 'importBatches', batchId), {
      id: batchId,
      fileName: params.fileName.slice(0, 200),
      fileType: params.fileType,
      fileSizeBytes: params.fileSizeBytes,
      fileHash: params.fileHash.slice(0, 128),
      status: finalStatus,
      totalRows: params.totalRows,
      validRows: params.validRows,
      duplicateRows: params.duplicateRows,
      invalidRows: params.invalidRows,
      importedRows: importedCount,
      skippedRows: params.skippedRows,
      ...(typeof params.reportedBalanceMinor === 'number'
        ? { reportedBalanceMinor: params.reportedBalanceMinor }
        : {}),
      ...(params.reportedBalanceDate
        ? { reportedBalanceDate: params.reportedBalanceDate }
        : {}),
      createdAt: serverTimestamp(),
      createdBy: actor.uid,
      completedAt: serverTimestamp(),
    });

    params.rowsToImport.forEach((row, index) => {
      const txId = `${batchId}_tx_${index + 1}`;
      batch.set(doc(db, 'transactions', txId), {
        id: txId,
        transactionDate: row.transactionDate,
        ...(row.bookingDate ? { bookingDate: row.bookingDate } : {}),
        description: row.description.slice(0, 400),
        ...(row.counterparty ? { counterparty: row.counterparty.slice(0, 180) } : {}),
        ...(row.reference ? { reference: row.reference.slice(0, 120) } : {}),
        amountMinor: row.amountMinor,
        type: row.type,
        currency: 'EUR',
        source: params.fileType,
        importBatchId: batchId,
        bankAccountLabel: 'Volksbank Germany Girokonto',
        externalFingerprint: row.fingerprint,
        allocationStatus: 'unallocated',
        createdAt: serverTimestamp(),
        createdBy: actor.uid,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });
      batch.set(doc(db, 'transactionFingerprints', row.fingerprint), {
        fingerprint: row.fingerprint,
        transactionId: txId,
        createdAt: serverTimestamp(),
        createdBy: actor.uid,
      });
    });

    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: actor.uid,
      actorDisplayName: actor.displayName,
      action: 'IMPORT_COMPLETED',
      entityType: 'importBatch',
      entityId: batchId,
      summary: `Imported ${importedCount} ${params.fileType.toUpperCase()} rows from ${params.fileName} (${params.duplicateRows} duplicates, ${params.invalidRows} invalid skipped).`,
      after: { importedRows: importedCount, duplicateRows: params.duplicateRows },
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return { batchId, importedCount };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `importBatches/${batchId}`);
  }
}

export async function saveTransactionAllocations(
  actor: UserProfile,
  params: {
    transaction: BankTransaction;
    existingAllocations: Allocation[];
    newAllocations: Array<{ programmeId: string; amountMinor: number; note?: string }>;
    newStatus: AllocationStatus;
    reason?: string;
  }
): Promise<void> {
  const batch = writeBatch(db);
  const logId = makeId('log');

  try {
    // Delete previous allocations for this transaction
    for (const oldAlloc of params.existingAllocations) {
      batch.delete(doc(db, 'allocations', oldAlloc.id));
    }

    // Create updated allocation documents
    const createdRecords: Array<{ programmeId: string; amountMinor: number }> = [];
    params.newAllocations.forEach((item, idx) => {
      const allocId = makeId(`alloc${idx}`);
      createdRecords.push({
        programmeId: item.programmeId,
        amountMinor: item.amountMinor,
      });
      batch.set(doc(db, 'allocations', allocId), {
        id: allocId,
        transactionId: params.transaction.id,
        programmeId: item.programmeId,
        amountMinor: item.amountMinor,
        type: params.transaction.type,
        ...(item.note ? { note: item.note.slice(0, 400) } : {}),
        createdAt: serverTimestamp(),
        createdBy: actor.uid,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });
    });

    batch.update(doc(db, 'transactions', params.transaction.id), {
      allocationStatus: params.newStatus,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });

    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: actor.uid,
      actorDisplayName: actor.displayName,
      action:
        params.existingAllocations.length > 0
          ? 'ALLOCATION_REALLOCATED'
          : 'ALLOCATION_SAVED',
      entityType: 'transaction',
      entityId: params.transaction.id,
      summary: `${params.existingAllocations.length > 0 ? 'Reallocated' : 'Allocated'} transaction ${params.transaction.id} (${params.newStatus}).${params.reason ? ` Reason: ${params.reason}` : ''}`.slice(0, 400),
      before: {
        allocationStatus: params.transaction.allocationStatus,
        allocations: params.existingAllocations.map((a) => ({
          programmeId: a.programmeId,
          amountMinor: a.amountMinor,
        })),
      },
      after: {
        allocationStatus: params.newStatus,
        allocations: createdRecords,
      },
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `allocations/${params.transaction.id}`);
  }
}

export async function inviteUserProfile(
  actor: UserProfile,
  invite: { email: string; displayName: string; role: UserRole }
): Promise<void> {
  const emailLower = invite.email.trim().toLowerCase();
  const logId = makeId('log');
  const batch = writeBatch(db);

  try {
    batch.set(doc(db, 'userInvites', emailLower), {
      email: emailLower,
      displayName: invite.displayName.trim().slice(0, 120),
      role: invite.role,
      active: true,
      invitedBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: actor.uid,
      actorDisplayName: actor.displayName,
      action: 'USER_INVITED',
      entityType: 'userInvite',
      entityId: emailLower,
      summary: `Issued ${invite.role} invite for ${emailLower}.`,
      after: { role: invite.role, active: true },
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `userInvites/${emailLower}`);
  }
}

export async function revokeInvite(actor: UserProfile, emailLower: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'userInvites', emailLower));
    await setDoc(doc(db, 'auditLogs', makeId('log')), {
      id: makeId('log'),
      actorUid: actor.uid,
      actorDisplayName: actor.displayName,
      action: 'INVITE_REVOKED',
      entityType: 'userInvite',
      entityId: emailLower,
      summary: `Revoked pending invite for ${emailLower}.`,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `userInvites/${emailLower}`);
  }
}

export async function updateUserRoleOrStatus(
  actor: UserProfile,
  targetUser: UserProfile,
  updates: { role: UserRole; active: boolean }
): Promise<void> {
  const batch = writeBatch(db);
  const logId = makeId('log');
  try {
    batch.update(doc(db, 'users', targetUser.uid), {
      role: updates.role,
      active: updates.active,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: actor.uid,
      actorDisplayName: actor.displayName,
      action: updates.active ? 'USER_UPDATED' : 'USER_DEACTIVATED',
      entityType: 'user',
      entityId: targetUser.uid,
      summary: `Updated ${targetUser.email}: role=${updates.role}, active=${updates.active}.`,
      before: { role: targetUser.role, active: targetUser.active },
      after: { role: updates.role, active: updates.active },
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export async function saveOrganisationSettings(
  actor: UserProfile,
  settings: Omit<OrganisationSettings, 'updatedAt' | 'updatedBy'>
): Promise<void> {
  const batch = writeBatch(db);
  const logId = makeId('log');
  try {
    batch.set(doc(db, 'settings', 'organisation'), {
      organisationName: settings.organisationName.slice(0, 160),
      currency: 'EUR',
      locale: 'de-DE',
      financialYearStartMonth: settings.financialYearStartMonth,
      reportingYear: settings.reportingYear,
      defaultReportingPeriod: settings.defaultReportingPeriod,
      datePolicy: settings.datePolicy,
      ...(typeof settings.openingBalanceMinor === 'number'
        ? { openingBalanceMinor: settings.openingBalanceMinor }
        : {}),
      ...(settings.openingBalanceDate
        ? { openingBalanceDate: settings.openingBalanceDate }
        : {}),
      csvDelimiterPreference: settings.csvDelimiterPreference,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: actor.uid,
      actorDisplayName: actor.displayName,
      action: 'SETTINGS_UPDATED',
      entityType: 'settings',
      entityId: 'organisation',
      summary: `Updated organisation settings (FY ${settings.reportingYear}, policy: ${settings.datePolicy}).`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/organisation');
  }
}

/**
 * Explicit user-triggered demo seeding into Firestore for testing empty projects.
 * Never invoked automatically on mount or empty snapshots.
 */
export async function seedDemoWorkspaceToFirestore(actor: UserProfile): Promise<void> {
  const batch1 = writeBatch(db);

  for (const p of DEMO_PROGRAMMES) {
    batch1.set(doc(db, 'programmes', p.id), {
      id: p.id,
      name: p.name,
      description: p.description ?? '',
      status: p.status,
      createdAt: serverTimestamp(),
      createdBy: actor.uid,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
  }

  for (const tx of DEMO_TRANSACTIONS) {
    batch1.set(doc(db, 'transactions', tx.id), {
      id: tx.id,
      transactionDate: tx.transactionDate,
      ...(tx.bookingDate ? { bookingDate: tx.bookingDate } : {}),
      description: tx.description,
      ...(tx.counterparty ? { counterparty: tx.counterparty } : {}),
      ...(tx.reference ? { reference: tx.reference } : {}),
      amountMinor: tx.amountMinor,
      type: tx.type,
      currency: 'EUR',
      source: tx.source,
      ...(tx.importBatchId ? { importBatchId: tx.importBatchId } : {}),
      ...(tx.bankAccountLabel ? { bankAccountLabel: tx.bankAccountLabel } : {}),
      externalFingerprint: tx.externalFingerprint,
      allocationStatus: tx.allocationStatus,
      createdAt: serverTimestamp(),
      createdBy: actor.uid,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
    batch1.set(doc(db, 'transactionFingerprints', tx.externalFingerprint), {
      fingerprint: tx.externalFingerprint,
      transactionId: tx.id,
      createdAt: serverTimestamp(),
      createdBy: actor.uid,
    });
  }

  for (const b of DEMO_IMPORT_BATCHES) {
    batch1.set(doc(db, 'importBatches', b.id), {
      id: b.id,
      fileName: b.fileName,
      fileType: b.fileType,
      fileSizeBytes: b.fileSizeBytes,
      fileHash: b.fileHash,
      status: b.status,
      totalRows: b.totalRows,
      validRows: b.validRows,
      duplicateRows: b.duplicateRows,
      invalidRows: b.invalidRows,
      importedRows: b.importedRows,
      skippedRows: b.skippedRows,
      ...(typeof b.reportedBalanceMinor === 'number'
        ? { reportedBalanceMinor: b.reportedBalanceMinor }
        : {}),
      ...(b.reportedBalanceDate ? { reportedBalanceDate: b.reportedBalanceDate } : {}),
      createdAt: serverTimestamp(),
      createdBy: actor.uid,
      completedAt: serverTimestamp(),
    });
  }

  batch1.set(doc(db, 'settings', 'organisation'), {
    organisationName: DEMO_SETTINGS.organisationName,
    currency: 'EUR',
    locale: 'de-DE',
    financialYearStartMonth: DEMO_SETTINGS.financialYearStartMonth,
    reportingYear: DEMO_SETTINGS.reportingYear,
    defaultReportingPeriod: DEMO_SETTINGS.defaultReportingPeriod,
    datePolicy: DEMO_SETTINGS.datePolicy,
    ...(typeof DEMO_SETTINGS.openingBalanceMinor === 'number'
      ? { openingBalanceMinor: DEMO_SETTINGS.openingBalanceMinor }
      : {}),
    ...(DEMO_SETTINGS.openingBalanceDate
      ? { openingBalanceDate: DEMO_SETTINGS.openingBalanceDate }
      : {}),
    csvDelimiterPreference: DEMO_SETTINGS.csvDelimiterPreference,
    updatedAt: serverTimestamp(),
    updatedBy: actor.uid,
  });

  for (const log of DEMO_AUDIT_LOGS) {
    batch1.set(doc(db, 'auditLogs', log.id), {
      id: log.id,
      actorUid: actor.uid,
      actorDisplayName: actor.displayName,
      action: log.action,
      entityType: log.entityType,
      entityId: log.entityId,
      summary: log.summary,
      createdAt: serverTimestamp(),
    });
  }

  const batch2 = writeBatch(db);
  for (const alloc of DEMO_ALLOCATIONS) {
    batch2.set(doc(db, 'allocations', alloc.id), {
      id: alloc.id,
      transactionId: alloc.transactionId,
      programmeId: alloc.programmeId,
      amountMinor: alloc.amountMinor,
      type: alloc.type,
      ...(alloc.note ? { note: alloc.note } : {}),
      createdAt: serverTimestamp(),
      createdBy: actor.uid,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
  }

  try {
    await batch1.commit();
    await batch2.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seedDemoWorkspace');
  }
}

/**
 * Admin-only workspace reset: deletes all financial test/live data
 * (allocations, fingerprints, transactions, importBatches, programmes, auditLogs, settings)
 * while preserving user profiles and team invites.
 */
export async function resetWorkspaceData(actor: UserProfile): Promise<{ deletedCount: number }> {
  const collectionsToClear = [
    'allocations',
    'transactionFingerprints',
    'transactions',
    'importBatches',
    'programmes',
    'auditLogs',
  ] as const;

  let deletedCount = 0;

  try {
    for (const colName of collectionsToClear) {
      while (true) {
        const snap = await getDocs(query(collection(db, colName), limit(300)));
        if (snap.empty) break;
        const batch = writeBatch(db);
        for (const d of snap.docs) {
          batch.delete(d.ref);
          deletedCount += 1;
        }
        await batch.commit();
      }
    }

    const settingsSnap = await getDocs(query(collection(db, 'settings'), limit(20)));
    if (!settingsSnap.empty) {
      const batch = writeBatch(db);
      for (const d of settingsSnap.docs) {
        batch.delete(d.ref);
        deletedCount += 1;
      }
      await batch.commit();
    }

    const logId = makeId('log');
    await setDoc(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: actor.uid,
      actorDisplayName: actor.displayName,
      action: 'WORKSPACE_RESET',
      entityType: 'workspace',
      entityId: 'organisation',
      summary: `Admin reset workspace data (${deletedCount} records cleared).`,
      createdAt: serverTimestamp(),
    });

    return { deletedCount };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'workspace');
  }
}

export async function checkAllocationConflicts(transactionId: string): Promise<number> {
  const snap = await getDocs(
    query(collection(db, 'allocations'), where('transactionId', '==', transactionId), limit(50))
  );
  return snap.size;
}
