import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { usePageTitle } from '@/hooks/usePageTitle';
import { toast } from 'sonner';
import { AlertCircle, KeyRound } from 'lucide-react';
import { useAppData } from '@/app/providers';
import { getSupabaseClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardBody, Skeleton } from '@/components/ui/primitives';
import { Field, PasswordInput } from '@/components/ui/inputs';
import { FlowwLogo } from '@/components/layout/logo';

/**
 * Set a new password, reached from the "reset your password" email. The
 * recovery link restores a special session (Supabase detects it in the URL on
 * load), which authorizes exactly one change: the password. Without such a
 * session the page explains the link is no longer valid instead of pretending.
 */
export function ResetPasswordPage() {
  usePageTitle('Set a new password');
  const navigate = useNavigate();
  const { supabaseUser, loading, suspension, signOut } = useAppData();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (suspension) {
    return (
      <ResetLayout>
        <NoticeBody
          title="Your account is suspended"
          text="Password changes are disabled while the account is suspended. Contact support if you believe this is a mistake."
        />
      </ResetLayout>
    );
  }

  // Only wait while the user is unknown — a background token refresh must not
  // flash the skeleton over the form of an already-restored recovery session.
  if (loading && !supabaseUser) {
    return (
      <ResetLayout>
        <div className="space-y-5" role="status" aria-live="polite">
          <div className="text-center">
            <h1 className="text-xl font-semibold tracking-tight text-ink">Set a new password</h1>
            <p className="mt-1.5 text-sm text-ink-soft">Checking your reset link…</p>
          </div>
          <div className="space-y-4">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        </div>
      </ResetLayout>
    );
  }

  if (!supabaseUser) {
    return (
      <ResetLayout>
        <NoticeBody
          title="This reset link is no longer valid"
          text="Reset links are one-time and expire for security. Request a new one — it only takes a minute."
        >
          <Button variant="outline" size="lg" className="mt-2 w-full" onClick={() => void navigate('/auth')}>
            Back to sign in
          </Button>
        </NoticeBody>
      </ResetLayout>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const { error: err } = await getSupabaseClient().auth.updateUser({ password });
      if (err) throw err;
      toast.success('Password updated. Use it to sign in from now on.');
      // The recovery session is limited; end it so the user signs in fresh.
      await signOut();
      navigate('/auth');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ResetLayout>
      <form onSubmit={submit} className="space-y-5">
        <div className="text-center">
          <h1 className="text-xl font-semibold tracking-tight text-ink">Set a new password</h1>
          <p className="mt-1.5 text-sm text-ink-soft">
            Choose a new password for <span className="font-medium text-ink">{supabaseUser.email}</span>.
          </p>
        </div>

        <div className="space-y-4">
          <Field label="New password" required htmlFor="reset-pass" hint="At least 6 characters.">
            <PasswordInput
              id="reset-pass"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoFocus
            />
          </Field>
          <Field label="Repeat the new password" required htmlFor="reset-confirm">
            <PasswordInput
              id="reset-confirm"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="••••••••"
            />
          </Field>
        </div>

        <ResetError message={error} />

        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Update password
        </Button>
      </form>
    </ResetLayout>
  );
}

/** The calm middle of the page for "link expired" / "suspended" states. */
function NoticeBody({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="space-y-4 text-center">
      <div className="flex justify-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700" aria-hidden>
          <KeyRound className="h-6 w-6" />
        </span>
      </div>
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">{title}</h1>
        <p className="mt-1.5 text-sm leading-6 text-ink-soft">{text}</p>
      </div>
      {children}
      <p className="pt-1 text-xs text-ink-faint">
        Need an account? <Link to="/auth" className="font-semibold text-brand-600 hover:text-brand-700">Sign in or create one</Link>
      </p>
    </div>
  );
}

function ResetError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-danger-100 bg-danger-50 px-3 py-2.5">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger-600" aria-hidden />
      <p className="text-sm font-medium text-danger-600">{message}</p>
    </div>
  );
}

/** Same minimal centered layout as the auth page — one family of screens. */
function ResetLayout({ children }: { children: React.ReactNode }) {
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
