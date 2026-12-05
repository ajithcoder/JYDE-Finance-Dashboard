import {
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { UserProfile, UserRole } from '../../types/domain';
import { auth, db } from './app';
import { handleFirestoreError, OperationType } from './firestoreErrors';

export const BOOTSTRAP_ADMIN_EMAIL = 'ajithelengical@gmail.com';

export type AuthResolutionResult =
  | { status: 'authenticated'; profile: UserProfile }
  | { status: 'unverified_email'; firebaseUser: FirebaseUser }
  | { status: 'access_denied'; reason: string };

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

export async function signInWithEmail(email: string, password: string): Promise<FirebaseUser> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function signInWithGoogle(): Promise<FirebaseUser> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function sendResetPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function resendVerificationEmail(user: FirebaseUser): Promise<void> {
  await sendEmailVerification(user);
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

/**
 * Resolves the signed-in Firebase user against `users/{uid}` and `userInvites/{email}`.
 * Never trusts client-supplied roles; if neither bootstrap admin nor an active invite exists,
 * returns `access_denied`.
 */
export async function resolveUserProfile(
  firebaseUser: FirebaseUser
): Promise<AuthResolutionResult> {
  if (!firebaseUser.emailVerified) {
    return { status: 'unverified_email', firebaseUser };
  }

  const uid = firebaseUser.uid;
  const emailLower = (firebaseUser.email ?? '').trim().toLowerCase();
  const userDocRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(userDocRef);
    if (snap.exists()) {
      const data = snap.data();
      if (data.active !== true) {
        return {
          status: 'access_denied',
          reason: 'This account has been deactivated by an Administrator.',
        };
      }

      // Update lastLoginAt quietly within user's allowed fields
      try {
        await updateDoc(userDocRef, {
          lastLoginAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-fatal if timestamp update fails
      }

      return {
        status: 'authenticated',
        profile: {
          uid: data.uid,
          displayName: data.displayName,
          email: data.email,
          role: data.role as UserRole,
          active: Boolean(data.active),
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
          lastLoginAt: new Date().toISOString(),
        },
      };
    }

    // No profile yet: check if bootstrap admin or active invite exists
    let assignedRole: UserRole | null = null;
    let displayName = firebaseUser.displayName?.trim() || emailLower.split('@')[0] || 'Steward';

    if (emailLower === BOOTSTRAP_ADMIN_EMAIL) {
      assignedRole = 'admin';
    } else if (emailLower) {
      const inviteRef = doc(db, 'userInvites', emailLower);
      const inviteSnap = await getDoc(inviteRef);
      if (inviteSnap.exists()) {
        const invite = inviteSnap.data();
        if (invite.active === true && ['admin', 'finance_manager', 'finance_viewer'].includes(invite.role)) {
          assignedRole = invite.role as UserRole;
          if (typeof invite.displayName === 'string' && invite.displayName.trim()) {
            displayName = invite.displayName.trim();
          }
        }
      }
    }

    if (!assignedRole) {
      return {
        status: 'access_denied',
        reason:
          'No active invitation or finance workspace profile exists for this email address.',
      };
    }

    await setDoc(userDocRef, {
      uid,
      displayName: displayName.slice(0, 120),
      email: emailLower,
      role: assignedRole,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
    });

    const nowIso = new Date().toISOString();
    return {
      status: 'authenticated',
      profile: {
        uid,
        displayName: displayName.slice(0, 120),
        email: emailLower,
        role: assignedRole,
        active: true,
        createdAt: nowIso,
        updatedAt: nowIso,
        lastLoginAt: nowIso,
      },
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
      return {
        status: 'access_denied',
        reason:
          'This account does not have active permission to access the JY Finance workspace, or has been deactivated by an Administrator.',
      };
    }
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }
}
