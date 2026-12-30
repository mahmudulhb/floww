import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { usePageTitle } from '@/hooks/usePageTitle';
import { toast } from 'sonner';
import { AlertCircle, MailCheck } from 'lucide-react';
import { useAppData } from '@/app/providers';
import { getSupabaseClient } from '@/lib/supabase/client';
import { ConfigRequiredScreen } from '@/components/app/config-required-screen';
import { Button } from '@/components/ui/button';
import { Card, CardBody, Skeleton } from '@/components/ui/primitives';
import { Field, Input, PasswordInput } from '@/components/ui/inputs';
import { FlowwLogo } from '@/components/layout/logo';
import { SuspendedScreen } from './suspended-screen';

type AuthMode = 'signin' | 'signup' | 'forgot' | 'forgot-sent';

/**
 * Sign-in / sign-up / forgot-password, then the create-workspace onboarding
 * step for new accounts. Deliberately minimal: one centered card, no
 * marketing panels — the fastest possible path from lock screen to workspace.
 */
export function AuthPage() {
  usePageTitle('Sign in');
  const navigate = useNavigate();
  // The landing page's "Get started" links to /auth?mode=signup so a new visitor
  // lands directly on the create-account form instead of toggling once more.
  const [searchParams] = useSearchParams();
  const { createWorkspace, refreshWorkspace, signOut, supabaseUser, loading, ready, suspension, demo, configMissing, startDemo } = useAppData();
  const [mode, setMode] = useState<AuthMode>(searchParams.get('mode') === 'signup' ? 'signup' : 'signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Derived from provider state, not local state: a user who is signed in but has no
  // workspace must land here after sign-in OR a page reload, never on the sign-in form.
  const authedEmail = supabaseUser?.email ?? null;
  const needsWorkspace = supabaseUser !== null && !ready;

  // While the stored Supabase session is being restored, a returning user would
  // otherwise watch the sign-in form flash for a moment before being routed in.
  // A calm checking-session state prevents that flash entirely. (Only while
  // the user is UNKNOWN: a background token refresh of a known user must not
  // flip the onboarding screen back into this skeleton.)
  if (loading && !supabaseUser) {
    return (
      <AuthLayout>
        <div className="space-y-5" role="status" aria-live="polite">
          <div className="text-center">
            <h1 className="text-xl font-semibold tracking-tight text-ink">Welcome back</h1>
            <p className="mt-1.5 text-sm text-ink-soft">Checking your session…</p>
          </div>
          <div className="space-y-4">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
          <Skeleton className="h-11 w-full" />
        </div>
      </AuthLayout>
    );
  }

  // A suspended account never sees onboarding — the database has already
  // blocked its access; this explains that state and nothing more.
  if (suspension) {
    return <SuspendedScreen />;
  }

  // Safety net against auth races: a user who is signed in AND has a workspace
  // must never sit on the sign-in form (that is the "enter your password
  // twice" bug). Whatever path landed them here — a redirect that raced the
  // provider's resolution, a bookmarked /auth — route them into the app.
  if (ready) {
    return <Navigate to="/app" replace />;
  }

  // No backend configured: the honest operator screen (with a demo entry) —
  // the sign-in form would only produce a configuration error anyway.
  if (configMissing) {
    return (
      <ConfigRequiredScreen
        onTryDemo={() => {
          startDemo();
          navigate('/app');
        }}
      />
    );
  }

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    if (next !== 'forgot' && next !== 'forgot-sent') setPassword('');
  };

  const sendResetEmail = async () => {
    setError(null);
    const trimmed = email.trim();
    if (!trimmed) {
      setError('Enter the email address you signed up with.');
      return;
    }
    setBusy(true);
    const sb = getSupabaseClient();
    try {
      // The email contains a one-time link back to /auth/reset where the new
      // password is set. The redirect URL must be allow-listed in Supabase
      // (Authentication → URL Configuration) — the deployment README covers it.
      const { error: err } = await sb.auth.resetPasswordForEmail(trimmed, {
        redirectTo: `${window.location.origin}/auth/reset`,
      });
      if (err) throw err;
      setMode('forgot-sent');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the reset email.');
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const sb = getSupabaseClient();
    try {
      if (needsWorkspace) {
        if (!workspaceName.trim()) throw new Error('Give your workspace a name.');
        await createWorkspace(workspaceName.trim());
        await refreshWorkspace();
        toast.success(`Workspace “${workspaceName.trim()}” is ready. Welcome to Floww!`);
        navigate('/app');
        return;
      }
      if (mode === 'signup') {
        const { data, error: err } = await sb.auth.signUp({ email, password });
        if (err) throw err;
        if (!data.session) {
          toast.info('Check your email to confirm the account, then sign in.');
          switchMode('signin');
          return;
        }
        toast.success('Account created. One more step: name your workspace.');
      } else {
        const { error: err } = await sb.auth.signInWithPassword({ email, password });
        if (err) throw translateAuthError(err.message);
        await refreshWorkspace();
        navigate('/app');
        toast.success('Signed in. Welcome back!');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const toggleMode = () => switchMode(mode === 'signup' ? 'signin' : 'signup');

  return (
    <AuthLayout>
      {needsWorkspace ? (
        <form onSubmit={submit} className="space-y-5">
          <div className="text-center">
            <h1 className="text-xl font-semibold tracking-tight text-ink">Name your workspace</h1>
            <p className="mt-1.5 text-sm text-ink-soft">
              Signed in as <span className="font-medium text-ink">{authedEmail}</span>
            </p>
          </div>

          <Field label="Workspace name" required htmlFor="onb-ws">
            <Input
              id="onb-ws"
              value={workspaceName}
              onChange={(e) => setWorkspaceName(e.target.value)}
              placeholder="Your business name"
              autoFocus
            />
          </Field>

          <AuthError message={error} />

          <Button type="submit" size="lg" className="w-full" loading={busy}>
            Create workspace
          </Button>

          <p className="text-center text-sm text-ink-soft">
            Wrong account?{' '}
            <button
              type="button"
              className="font-semibold text-brand-600 transition-colors hover:text-brand-700"
              onClick={() => void signOut()}
            >
              Sign out
            </button>
          </p>
        </form>
      ) : mode === 'forgot' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendResetEmail();
          }}
          className="space-y-5"
        >
          <div className="text-center">
            <h1 className="text-xl font-semibold tracking-tight text-ink">Reset your password</h1>
            <p className="mt-1.5 text-sm text-ink-soft">
              Enter your email and we will send you a link to set a new password.
            </p>
          </div>

          <Field label="Email" required htmlFor="forgot-email">
            <Input
              id="forgot-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@business.com"
              autoFocus
            />
          </Field>

          <AuthError message={error} />

          <Button type="submit" size="lg" className="w-full" loading={busy}>
            Send reset link
          </Button>

          <p className="text-center text-sm text-ink-soft">
            Remembered it?{' '}
            <button type="button" className="font-semibold text-brand-600 transition-colors hover:text-brand-700" onClick={() => switchMode('signin')}>
              Back to sign in
            </button>
          </p>
        </form>
      ) : mode === 'forgot-sent' ? (
        <div className="space-y-5 text-center" aria-live="polite">
          <div className="flex justify-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-600" aria-hidden>
              <MailCheck className="h-6 w-6" />
            </span>
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-ink">Check your inbox</h1>
            <p className="mt-1.5 text-sm text-ink-soft">
              If an account exists for <span className="font-medium text-ink">{email.trim()}</span>, a
              password reset link is on its way. The link opens a page where you set a new password.
            </p>
          </div>
          <Button variant="outline" size="lg" className="w-full" onClick={() => switchMode('signin')}>
            Back to sign in
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <div className="text-center">
            <h1 className="text-xl font-semibold tracking-tight text-ink">
              {mode === 'signup' ? 'Create your account' : 'Sign in to Floww'}
            </h1>
            <p className="mt-1.5 text-sm text-ink-soft">Enter your details to continue.</p>
          </div>

          <div className="space-y-4">
            <Field label="Email" required htmlFor="auth-email">
              <Input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@business.com"
                autoFocus
              />
            </Field>
            <Field label="Password" required htmlFor="auth-pass" hint={mode === 'signup' ? 'At least 6 characters.' : undefined}>
              <PasswordInput
                id="auth-pass"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </Field>
          </div>

          <AuthError message={error} />

          <Button type="submit" size="lg" className="w-full" loading={busy}>
            {mode === 'signup' ? 'Create account' : 'Sign in'}
          </Button>

          {mode === 'signup' ? (
            <p className="text-center text-xs leading-5 text-ink-faint">
              By creating an account you agree to our{' '}
              <Link to="/terms" className="font-semibold text-brand-600 hover:text-brand-700">Terms of Use</Link>
              {' '}and acknowledge our{' '}
              <Link to="/privacy" className="font-semibold text-brand-600 hover:text-brand-700">Privacy Policy</Link>
              {' '}— including what administrators can see and when accounts are suspended.
            </p>
          ) : (
            <p className="text-center text-sm text-ink-soft">
              Forgot your password?{' '}
              <button type="button" className="font-semibold text-brand-600 transition-colors hover:text-brand-700" onClick={() => switchMode('forgot')}>
                Reset it
              </button>
            </p>
          )}

          <p className="text-center text-sm text-ink-soft">
            {mode === 'signup' ? 'Already have an account?' : 'New to Floww?'}{' '}
            <button
              type="button"
              className="font-semibold text-brand-600 transition-colors hover:text-brand-700"
              onClick={toggleMode}
            >
              {mode === 'signup' ? 'Sign in' : 'Create an account'}
            </button>
          </p>

          {/* Just exploring? The demo is the no-account way in. */}
          {!demo && (
            <p className="border-t border-line pt-4 text-center text-xs text-ink-faint">
              Just looking?{' '}
              <button
                type="button"
                className="font-bold text-brand-600 transition-colors hover:text-brand-700"
                onClick={() => {
                  startDemo();
                  navigate('/app');
                }}
              >
                Explore the demo workspace →
              </button>
            </p>
          )}
        </form>
      )}
    </AuthLayout>
  );
}

/**
 * Supabase reports banned accounts as a raw GoTrue error — translate it into
 * the honest, calm sentence the suspended user actually needs.
 */
function translateAuthError(message: string): Error {
  if (/banned|suspended/i.test(message)) {
    return new Error('This account is suspended. Contact support if you believe this is a mistake.');
  }
  if (/invalid login credentials/i.test(message)) {
    return new Error('Incorrect email or password.');
  }
  if (/email not confirmed/i.test(message)) {
    return new Error('Confirm your email first — check your inbox for the confirmation link.');
  }
  return new Error(message);
}

/** Inline error banner — professional, scannable, never a bare red text line. */
function AuthError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-danger-100 bg-danger-50 px-3 py-2.5">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger-600" aria-hidden />
      <p className="text-sm font-medium text-danger-600">{message}</p>
    </div>
  );
}

/**
 * Minimal centered layout: logo, one card, a quiet footer with the legal
 * pages. Nothing else — no split screen, no marketing panels.
 */
function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex justify-center">
            <FlowwLogo />
          </div>
          <Card>
            <CardBody className="px-6 py-7 sm:px-8">{children}</CardBody>
          </Card>
        </div>
      </main>
      <footer className="pb-8">
        <p className="text-center text-xs text-ink-faint">
          © {new Date().getFullYear()} Floww ·{' '}
          <Link to="/terms" className="font-semibold hover:text-ink">Terms of Use</Link>
          {' · '}
          <Link to="/privacy" className="font-semibold hover:text-ink">Privacy Policy</Link>
        </p>
      </footer>
    </div>
  );
}
