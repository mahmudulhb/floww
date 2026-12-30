import { useState } from 'react';
import { ShieldOff } from 'lucide-react';
import { useAppData } from '@/app/providers';
import { REPORT_EMAIL, mailtoLink } from '@/lib/config';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/primitives';
import { FlowwLogo } from '@/components/layout/logo';

/**
 * Full-screen notice for suspended accounts, shown instead of any workspace
 * surface. The database (RLS) has already cut off data access — this screen
 * only explains it honestly: what happened, the recorded reason, and how to
 * reach a human. Nothing here can be bypassed by reloading.
 */
export function SuspendedScreen() {
  const { suspension, signOut, user } = useAppData();
  const [leaving, setLeaving] = useState(false);

  const signOutAndExit = async () => {
    setLeaving(true);
    await signOut();
    window.location.href = '/auth';
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <div className="mb-8 flex justify-center">
            <FlowwLogo />
          </div>
          <Card>
            <CardBody className="px-6 py-8 sm:px-8">
              <div className="mb-4 flex justify-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-danger-50 text-danger-500" aria-hidden>
                  <ShieldOff className="h-6 w-6" />
                </span>
              </div>
              <h1 className="text-center text-xl font-semibold tracking-tight text-ink">
                Your account is suspended
              </h1>
              <p className="mt-2 text-center text-sm text-ink-soft">
                An administrator suspended this account, so sign-in and data access are disabled.
                {user?.email ? (
                  <>
                    {' '}Signed in as <span className="font-medium text-ink">{user.email}</span>.
                  </>
                ) : null}
              </p>

              {suspension?.reason ? (
                <div className="mt-5 rounded-lg border border-line bg-canvas/70 px-4 py-3">
                  <p className="text-2xs font-bold uppercase tracking-widest text-ink-faint">Recorded reason</p>
                  <p className="mt-1 text-sm font-medium text-ink">{suspension.reason}</p>
                </div>
              ) : null}

              <p className="mt-5 text-sm leading-6 text-ink-soft">
                If you believe this is a mistake, contact us at{' '}
                <a className="font-semibold text-brand-600 hover:text-brand-700" href={mailtoLink(REPORT_EMAIL, 'Account suspension appeal')}>
                  {REPORT_EMAIL}
                </a>
                . We review every appeal.
              </p>

              <Button variant="outline" size="lg" className="mt-6 w-full" loading={leaving} onClick={() => void signOutAndExit()}>
                Sign out
              </Button>
            </CardBody>
          </Card>
        </div>
      </main>
      <footer className="pb-8">
        <p className="text-center text-xs text-ink-faint">© {new Date().getFullYear()} Floww</p>
      </footer>
    </div>
  );
}
