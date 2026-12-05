import React, { useState } from 'react';
import { ThemeMode } from '../../types/domain';

interface LoginScreenProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
  onPasswordReset: (email: string) => Promise<void>;
  onEnterDemoMode: () => void;
  authState: 'default' | 'loading' | 'error' | 'denied' | 'unverified';
  authErrorMessage?: string;
  onResetAuthState: () => void;
  onResendVerification?: () => Promise<void>;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  theme,
  onToggleTheme,
  onEmailSignIn,
  onGoogleSignIn,
  onPasswordReset,
  onEnterDemoMode,
  authState,
  authErrorMessage,
  onResetAuthState,
  onResendVerification,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showResetPanel, setShowResetPanel] = useState(false);
  const [resetStatusMsg, setResetStatusMsg] = useState('');
  const [emailInvalid, setEmailInvalid] = useState(false);
  const [passwordInvalid, setPasswordInvalid] = useState(false);

  const isLoading = authState === 'loading';
  const isDenied = authState === 'denied';
  const isUnverified = authState === 'unverified';
  const isError = authState === 'error';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    const validEmail = trimmedEmail.includes('@') && trimmedEmail.includes('.');
    const validPass = password.length > 0;

    if (!validEmail || !validPass) {
      setEmailInvalid(!validEmail);
      setPasswordInvalid(!validPass);
      return;
    }

    setEmailInvalid(false);
    setPasswordInvalid(false);
    await onEmailSignIn(trimmedEmail, password);
  };

  const handleTriggerReset = async () => {
    setShowResetPanel((prev) => !prev);
    setResetStatusMsg('');
    if (email.trim().includes('@')) {
      try {
        await onPasswordReset(email.trim());
        setResetStatusMsg(
          `If an account exists for ${email.trim()}, a Firebase password reset link has been sent.`
        );
      } catch {
        setResetStatusMsg(
          'Enter your registered email address above, or contact your workspace Administrator.'
        );
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between p-4 md:p-8 bg-light-canvas dark:bg-dark-canvas text-light-ink dark:text-dark-ink">
      {/* Top Utility Row: Restrained Theme Switcher */}
      <header className="w-full max-w-md mx-auto flex items-center justify-end">
        <button
          id="theme-toggle-btn"
          type="button"
          onClick={onToggleTheme}
          aria-label="Switch colour theme"
          className="inline-flex items-center justify-center w-10 h-10 rounded-md bg-light-surface dark:bg-dark-surface text-light-muted-ink dark:text-dark-muted-ink border border-light-border dark:border-dark-border hover:text-light-ink dark:hover:text-dark-ink hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary transition-colors duration-150 cursor-pointer"
        >
          <span className="material-symbols-outlined text-lg" aria-hidden="true">
            {theme === 'dark' ? 'light_mode' : 'dark_mode'}
          </span>
        </button>
      </header>

      {/* Centered Auth Card */}
      <main className="w-full max-w-md mx-auto my-auto flex flex-col gap-6 py-6">
        <div className="flex flex-col items-center text-center gap-2">
          <div className="w-10 h-10 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-xl" aria-hidden="true">
              account_balance
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="font-title text-section-title text-light-ink dark:text-dark-ink">
              JY Finance
            </h1>
            <p className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
              Jesus Youth Germany · Finance Workspace
            </p>
          </div>
        </div>

        {isDenied ? (
          <section
            id="access-denied-card"
            aria-label="Access denied"
            className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 md:p-8 flex flex-col items-center text-center gap-4"
          >
            <div className="w-12 h-12 rounded-full bg-light-negative-soft dark:bg-dark-negative-soft text-light-on-negative-soft dark:text-dark-on-negative-soft flex items-center justify-center">
              <span className="material-symbols-outlined text-2xl" aria-hidden="true">
                lock
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <h2 className="font-title text-section-title text-light-ink dark:text-dark-ink">
                Access denied
              </h2>
              <p className="font-body text-body text-light-muted-ink dark:text-dark-muted-ink text-pretty">
                {authErrorMessage ||
                  'This account does not have active permission to access the JY Finance workspace, or has been deactivated by an Administrator.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onResetAuthState}
              className="w-full h-10 px-4 rounded-md border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface text-light-ink dark:text-dark-ink hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle font-label text-label cursor-pointer"
            >
              Try another account
            </button>
          </section>
        ) : isUnverified ? (
          <section
            aria-label="Email verification required"
            className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 md:p-8 flex flex-col items-center text-center gap-4"
          >
            <div className="w-12 h-12 rounded-full bg-light-warning-soft dark:bg-dark-warning-soft text-light-on-warning-soft dark:text-dark-on-warning-soft flex items-center justify-center">
              <span className="material-symbols-outlined text-2xl" aria-hidden="true">
                mark_email_unread
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <h2 className="font-title text-section-title text-light-ink dark:text-dark-ink">
                Verify your email address
              </h2>
              <p className="font-body text-body text-light-muted-ink dark:text-dark-muted-ink">
                Verified email status is required before accessing financial records. Check your inbox or resend the verification email.
              </p>
            </div>
            <div className="w-full flex flex-col gap-2">
              {onResendVerification && (
                <button
                  type="button"
                  onClick={onResendVerification}
                  className="w-full h-10 px-4 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label cursor-pointer"
                >
                  Resend verification email
                </button>
              )}
              <button
                type="button"
                onClick={onResetAuthState}
                className="w-full h-10 px-4 rounded-md border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface text-light-ink dark:text-dark-ink font-label text-label cursor-pointer"
              >
                Back to sign in
              </button>
            </div>
          </section>
        ) : (
          <section
            id="signin-card"
            aria-label="Sign in"
            className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-lg p-6 md:p-8 flex flex-col gap-6"
          >
            <div className="flex flex-col gap-1">
              <h2 className="font-title text-page-title text-light-ink dark:text-dark-ink">
                Sign in
              </h2>
              <p className="font-body text-body text-light-muted-ink dark:text-dark-muted-ink">
                Private access for authorised Jesus Youth Germany finance team members.
              </p>
            </div>

            {(isError || emailInvalid || passwordInvalid) && (
              <div
                id="form-error-banner"
                role="alert"
                className="p-3 rounded-md bg-light-negative-soft dark:bg-dark-negative-soft text-light-on-negative-soft dark:text-dark-on-negative-soft flex items-start gap-2"
              >
                <span className="material-symbols-outlined text-lg shrink-0 mt-0.5" aria-hidden="true">
                  error
                </span>
                <div className="flex flex-col gap-1">
                  <span className="font-label text-label">Unable to sign in</span>
                  <span className="font-helper text-helper">
                    {authErrorMessage ||
                      'Please check your email address and password and try again.'}
                  </span>
                </div>
              </div>
            )}

            {showResetPanel && (
              <div
                role="status"
                className="p-3 rounded-md bg-light-surface-subtle dark:bg-dark-surface-subtle border border-light-border dark:border-dark-border text-light-ink dark:text-dark-ink flex items-start gap-2"
              >
                <span
                  className="material-symbols-outlined text-lg text-light-primary-hover dark:text-dark-primary shrink-0 mt-0.5"
                  aria-hidden="true"
                >
                  mail
                </span>
                <div className="flex flex-col gap-1">
                  <span className="font-label text-label">Password reset</span>
                  <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                    {resetStatusMsg ||
                      'Enter your email address above and click Forgot password? again, or contact your workspace Administrator.'}
                  </span>
                </div>
              </div>
            )}

            <form id="signin-form" className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="signin-email"
                  className="font-label text-label text-light-ink dark:text-dark-ink"
                >
                  Email address
                </label>
                <input
                  id="signin-email"
                  type="email"
                  autoComplete="email"
                  disabled={isLoading}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (emailInvalid) setEmailInvalid(false);
                  }}
                  placeholder="name@jy-germany.example"
                  className="w-full h-10 px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body text-light-ink dark:text-dark-ink placeholder:text-light-muted-ink dark:placeholder:text-dark-muted-ink focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary disabled:opacity-60"
                />
                {emailInvalid && (
                  <span className="font-helper text-helper text-light-negative dark:text-dark-negative">
                    Enter a valid email address.
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="signin-password"
                    className="font-label text-label text-light-ink dark:text-dark-ink"
                  >
                    Password
                  </label>
                  <button
                    id="forgot-password-btn"
                    type="button"
                    onClick={handleTriggerReset}
                    className="font-helper text-helper text-light-primary-hover dark:text-dark-primary hover:underline cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="signin-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    disabled={isLoading}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (passwordInvalid) setPasswordInvalid(false);
                    }}
                    placeholder="Enter your password"
                    className="w-full h-10 pl-3 pr-10 rounded-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-body text-body text-light-ink dark:text-dark-ink placeholder:text-light-muted-ink dark:placeholder:text-dark-muted-ink focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary disabled:opacity-60"
                  />
                  <button
                    id="toggle-password-btn"
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-8 h-8 rounded-md text-light-muted-ink dark:text-dark-muted-ink hover:text-light-ink dark:hover:text-dark-ink cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-lg" aria-hidden="true">
                      {showPassword ? 'visibility_off' : 'visibility'}
                    </span>
                  </button>
                </div>
                {passwordInvalid && (
                  <span className="font-helper text-helper text-light-negative dark:text-dark-negative">
                    Password is required.
                  </span>
                )}
              </div>

              <button
                id="signin-submit-btn"
                type="submit"
                disabled={isLoading}
                className="w-full h-10 px-4 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary inline-flex items-center justify-center gap-2 font-label text-label transition-colors duration-150 cursor-pointer disabled:opacity-80 disabled:cursor-wait whitespace-nowrap"
              >
                {isLoading && (
                  <span className="material-symbols-outlined text-lg animate-spin" aria-hidden="true">
                    progress_activity
                  </span>
                )}
                <span>{isLoading ? 'Signing in...' : 'Sign In'}</span>
              </button>
            </form>

            <div className="flex items-center gap-3">
              <div className="flex-1 h-px bg-light-border dark:bg-dark-border" />
              <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
                or
              </span>
              <div className="flex-1 h-px bg-light-border dark:bg-dark-border" />
            </div>

            <button
              type="button"
              disabled={isLoading}
              onClick={onGoogleSignIn}
              className="w-full h-10 px-4 rounded-md border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface text-light-ink dark:text-dark-ink hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle font-label text-label inline-flex items-center justify-center gap-2 cursor-pointer transition-colors duration-150 whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-lg" aria-hidden="true">
                login
              </span>
              <span>Sign in with Google</span>
            </button>
          </section>
        )}
      </main>

      {/* Footer: Demo Mode Sandbox Option & Notice (No public sign-up) */}
      <footer className="w-full max-w-md mx-auto flex flex-col items-center gap-2 text-center">
        <button
          type="button"
          onClick={onEnterDemoMode}
          className="px-3 py-1.5 rounded-md border border-light-border dark:border-dark-border bg-light-surface dark:bg-dark-surface text-light-ink dark:text-dark-ink hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle font-helper text-helper cursor-pointer transition-colors duration-150 whitespace-nowrap"
        >
          Open Interactive Demo Sandbox (DEMO DATA)
        </button>
        <span className="font-helper text-helper text-light-muted-ink dark:text-dark-muted-ink">
          Private Finance Portal · Public registration disabled
        </span>
      </footer>
    </div>
  );
};
