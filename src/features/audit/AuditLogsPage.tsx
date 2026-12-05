import React, { useMemo, useState } from 'react';
import { formatTimestampDe } from '../../lib/formatting/germanFormat';
import { canViewAuditLogs } from '../../lib/permissions/rbac';
import { AuditLog, UserProfile } from '../../types/domain';

interface AuditLogsPageProps {
  user: UserProfile;
  auditLogs: AuditLog[];
}

export const AuditLogsPage: React.FC<AuditLogsPageProps> = ({ user, auditLogs }) => {
  const allowed = canViewAuditLogs(user);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [entityFilter, setEntityFilter] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const uniqueActions = useMemo(
    () => Array.from(new Set(auditLogs.map((l) => l.action))).sort(),
    [auditLogs]
  );

  const uniqueEntities = useMemo(
    () => Array.from(new Set(auditLogs.map((l) => l.entityType))).sort(),
    [auditLogs]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs
      .filter((log) => {
        if (actionFilter !== 'all' && log.action !== actionFilter) return false;
        if (entityFilter !== 'all' && log.entityType !== entityFilter) return false;
        if (!q) return true;
        return (
          log.summary.toLowerCase().includes(q) ||
          log.actorDisplayName.toLowerCase().includes(q) ||
          log.entityId.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [auditLogs, search, actionFilter, entityFilter]);

  if (!allowed) {
    return (
      <section className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-8 flex flex-col items-center text-center gap-3">
        <span className="material-symbols-outlined text-3xl text-light-negative dark:text-dark-negative">
          lock
        </span>
        <h2 className="font-title text-section-title">Access Denied</h2>
        <p className="font-body text-body text-light-muted-ink dark:text-dark-muted-ink max-w-md">
          Audit logs are restricted to Administrators and Finance Managers. Your Finance Viewer role is read-only across financial summaries and reports.
        </p>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="font-title text-section-title text-light-ink dark:text-dark-ink">
            Append-Only Audit Trail ({filtered.length})
          </h2>
          <p className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
            Firestore rules prohibit editing or deleting existing audit log entries. In this client-only Spark-tier deployment, entries are written atomically in the same batch as mutations from the client application.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search actor, summary, entity ID..."
            className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
          />
          <select
            aria-label="Filter by action"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-label text-label"
          >
            <option value="all">All Actions</option>
            {uniqueActions.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by entity type"
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            className="h-9 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-label text-label"
          >
            <option value="all">All Entities</option>
            {uniqueEntities.map((ent) => (
              <option key={ent} value={ent}>
                {ent}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-border dark:border-dark-border bg-light-surface-subtle dark:bg-dark-surface-subtle">
                <th className="py-3 px-4 font-table text-table-header">Timestamp</th>
                <th className="py-3 px-3 font-table text-table-header">Actor</th>
                <th className="py-3 px-3 font-table text-table-header">Action</th>
                <th className="py-3 px-3 font-table text-table-header">Entity</th>
                <th className="py-3 px-3 font-table text-table-header">Summary</th>
                <th className="py-3 px-4 font-table text-table-header text-right">Details</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 px-4 text-center font-body text-body text-light-muted-ink dark:text-dark-muted-ink"
                  >
                    No audit events match these filters.
                  </td>
                </tr>
              ) : (
                filtered.map((log) => {
                  const hasDiff = Boolean(log.before || log.after);
                  const isOpen = expandedId === log.id;
                  return (
                    <React.Fragment key={log.id}>
                      <tr className="border-b border-light-border dark:border-dark-border">
                        <td className="py-3 px-4 font-mono text-mono-sm whitespace-nowrap">
                          {formatTimestampDe(log.createdAt)}
                        </td>
                        <td className="py-3 px-3 font-body text-body whitespace-nowrap">
                          {log.actorDisplayName}
                        </td>
                        <td className="py-3 px-3 font-mono text-mono-sm whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="py-3 px-3 font-mono text-mono-sm text-light-muted-ink dark:text-dark-muted-ink whitespace-nowrap">
                          {log.entityType}:{log.entityId}
                        </td>
                        <td className="py-3 px-3 font-body text-body">{log.summary}</td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {hasDiff ? (
                            <button
                              type="button"
                              onClick={() => setExpandedId(isOpen ? null : log.id)}
                              className="font-helper text-helper text-light-primary-hover dark:text-dark-primary hover:underline cursor-pointer"
                            >
                              {isOpen ? 'Hide diff' : 'Inspect diff'}
                            </button>
                          ) : (
                            <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                      {isOpen && hasDiff && (
                        <tr className="border-b border-light-border dark:border-dark-border bg-light-surface-subtle dark:bg-dark-surface-subtle">
                          <td colSpan={6} className="p-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono text-mono-sm">
                              <div>
                                <div className="font-helper text-helper mb-1">Before</div>
                                <pre className="p-2 rounded bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border overflow-x-auto">
                                  {JSON.stringify(log.before ?? null, null, 2)}
                                </pre>
                              </div>
                              <div>
                                <div className="font-helper text-helper mb-1">After</div>
                                <pre className="p-2 rounded bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border overflow-x-auto">
                                  {JSON.stringify(log.after ?? null, null, 2)}
                                </pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
