import React, { useState } from 'react';
import { formatTimestampDe } from '../../lib/formatting/germanFormat';
import { canManageUsers, getRoleLabel } from '../../lib/permissions/rbac';
import { InviteUserSchema } from '../../lib/validation/schemas';
import { UserInvite, UserProfile, UserRole } from '../../types/domain';

interface UserManagementPageProps {
  user: UserProfile;
  users: UserProfile[];
  invites: UserInvite[];
  onInviteUser: (invite: { email: string; displayName: string; role: UserRole }) => Promise<void>;
  onRevokeInvite: (emailLower: string) => Promise<void>;
  onUpdateUser: (
    targetUser: UserProfile,
    updates: { role: UserRole; active: boolean }
  ) => Promise<void>;
}

export const UserManagementPage: React.FC<UserManagementPageProps> = ({
  user,
  users,
  invites,
  onInviteUser,
  onRevokeInvite,
  onUpdateUser,
}) => {
  const allowed = canManageUsers(user);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('finance_viewer');
  const [inviteError, setInviteError] = useState('');
  const [inviteSuccess, setInviteSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!allowed) {
    return (
      <section className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-8 flex flex-col items-center text-center gap-3">
        <span className="material-symbols-outlined text-3xl text-light-negative dark:text-dark-negative">
          lock
        </span>
        <h2 className="font-title text-section-title">Administrator Access Required</h2>
        <p className="font-body text-body text-light-muted-ink dark:text-dark-muted-ink max-w-md">
          Only Administrators can issue invites, assign roles, or deactivate workspace accounts.
        </p>
      </section>
    );
  }

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError('');
    setInviteSuccess('');

    const parsed = InviteUserSchema.safeParse({
      email: inviteEmail,
      displayName: inviteName,
      role: inviteRole,
    });
    if (!parsed.success) {
      setInviteError(parsed.error.issues[0]?.message ?? 'Invalid invite fields.');
      return;
    }

    setSubmitting(true);
    try {
      await onInviteUser(parsed.data);
      setInviteSuccess(
        `Created Firestore invite for ${parsed.data.email.toLowerCase()} (${getRoleLabel(parsed.data.role)}). Complete Firebase Auth provisioning as described below.`
      );
      setInviteEmail('');
      setInviteName('');
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'Unable to create invite.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Manual Firebase Auth Provisioning Notice */}
      <section className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-2">
        <h2 className="font-title text-section-title text-light-ink dark:text-dark-ink">
          Private Access & Spark-Tier User Provisioning
        </h2>
        <p className="font-body text-body text-light-muted-ink dark:text-dark-muted-ink">
          Public sign-up is disabled. Because this application runs on the no-cost Firebase Spark tier without Cloud Functions or an Admin backend, creating an invite below authorizes the user&apos;s role in Firestore, and an Administrator must also add the user&apos;s login account in Firebase Console (Authentication → Users) or have them sign in via verified Google Workspace / verified Email+Password.
        </p>
      </section>

      {/* Issue Invite Form */}
      <section className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 flex flex-col gap-4">
        <h3 className="font-title text-section-title">Authorize / Invite Finance Team Member</h3>

        {inviteError && (
          <div className="p-3 rounded-md bg-light-negative-soft dark:bg-dark-negative-soft text-light-on-negative-soft dark:text-dark-on-negative-soft font-helper text-helper">
            {inviteError}
          </div>
        )}
        {inviteSuccess && (
          <div className="p-3 rounded-md bg-light-positive-soft dark:bg-dark-positive-soft text-light-on-positive-soft dark:text-dark-on-positive-soft font-helper text-helper">
            {inviteSuccess}
          </div>
        )}

        <form onSubmit={handleInviteSubmit} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div className="flex flex-col gap-1">
            <label className="font-label text-label">Display Name</label>
            <input
              type="text"
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="e.g. Tobias Richter"
              className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="font-label text-label">Email Address</label>
            <input
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="name@jy-germany.example"
              className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="font-label text-label">Assigned Role</label>
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as UserRole)}
              className="h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-label text-label"
            >
              <option value="finance_viewer">Finance Viewer (Read-only)</option>
              <option value="finance_manager">Finance Manager</option>
              <option value="admin">Administrator</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="h-10 px-4 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label cursor-pointer whitespace-nowrap"
          >
            {submitting ? 'Issuing...' : 'Create Invite'}
          </button>
        </form>
      </section>

      {/* Active & Deactivated Users Table */}
      <section className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg overflow-hidden">
        <div className="p-6 border-b border-light-border dark:border-dark-border">
          <h3 className="font-title text-section-title">Workspace Users ({users.length})</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-border dark:border-dark-border bg-light-surface-subtle dark:bg-dark-surface-subtle">
                <th className="py-3 px-4 font-table text-table-header">Name</th>
                <th className="py-3 px-3 font-table text-table-header">Email</th>
                <th className="py-3 px-3 font-table text-table-header">Role</th>
                <th className="py-3 px-3 font-table text-table-header">Status</th>
                <th className="py-3 px-3 font-table text-table-header">Last Sign-in</th>
                <th className="py-3 px-4 font-table text-table-header text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isSelf = u.uid === user.uid;
                return (
                  <tr
                    key={u.uid}
                    className="border-b last:border-b-0 border-light-border dark:border-dark-border"
                  >
                    <td className="py-3 px-4 font-body text-body">
                      {u.displayName} {isSelf && '(You)'}
                    </td>
                    <td className="py-3 px-3 font-mono text-mono-sm">{u.email}</td>
                    <td className="py-3 px-3">
                      <select
                        aria-label={`Role for ${u.email}`}
                        disabled={isSelf}
                        value={u.role}
                        onChange={(e) =>
                          onUpdateUser(u, { role: e.target.value as UserRole, active: u.active })
                        }
                        className="h-8 px-2 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-helper text-helper disabled:opacity-60"
                      >
                        <option value="admin">Administrator</option>
                        <option value="finance_manager">Finance Manager</option>
                        <option value="finance_viewer">Finance Viewer</option>
                      </select>
                    </td>
                    <td className="py-3 px-3 font-helper text-helper">
                      <span
                        className={
                          u.active
                            ? 'text-light-positive dark:text-dark-positive'
                            : 'text-light-negative dark:text-dark-negative'
                        }
                      >
                        {u.active ? 'Active' : 'Deactivated'}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono text-mono-sm text-light-muted-ink dark:text-dark-muted-ink whitespace-nowrap">
                      {formatTimestampDe(u.lastLoginAt)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => onUpdateUser(u, { role: u.role, active: !u.active })}
                        className="h-8 px-3 rounded-md border border-light-border dark:border-dark-border font-helper text-helper cursor-pointer disabled:opacity-40"
                      >
                        {u.active ? 'Deactivate' : 'Reactivate'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Pending Invites Table */}
      <section className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg overflow-hidden">
        <div className="p-6 border-b border-light-border dark:border-dark-border">
          <h3 className="font-title text-section-title">Pending Invites ({invites.length})</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-border dark:border-dark-border bg-light-surface-subtle dark:bg-dark-surface-subtle">
                <th className="py-3 px-4 font-table text-table-header">Email</th>
                <th className="py-3 px-3 font-table text-table-header">Name</th>
                <th className="py-3 px-3 font-table text-table-header">Role</th>
                <th className="py-3 px-3 font-table text-table-header">Created</th>
                <th className="py-3 px-4 font-table text-table-header text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {invites.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-8 px-4 text-center font-body text-body text-light-muted-ink dark:text-dark-muted-ink"
                  >
                    No pending invites.
                  </td>
                </tr>
              ) : (
                invites.map((inv) => (
                  <tr
                    key={inv.email}
                    className="border-b last:border-b-0 border-light-border dark:border-dark-border"
                  >
                    <td className="py-3 px-4 font-mono text-mono-sm">{inv.email}</td>
                    <td className="py-3 px-3 font-body text-body">{inv.displayName}</td>
                    <td className="py-3 px-3 font-helper text-helper">
                      {getRoleLabel(inv.role)}
                    </td>
                    <td className="py-3 px-3 font-mono text-mono-sm whitespace-nowrap">
                      {formatTimestampDe(inv.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onRevokeInvite(inv.email)}
                        className="h-8 px-3 rounded-md border border-light-border dark:border-dark-border font-helper text-helper text-light-negative dark:text-dark-negative cursor-pointer"
                      >
                        Revoke
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
