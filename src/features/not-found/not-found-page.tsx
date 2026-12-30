import { useNavigate } from 'react-router-dom';
import { ArrowRight, Compass } from 'lucide-react';
import { usePageTitle } from '@/hooks/usePageTitle';
import { Button } from '@/components/ui/button';
import { FlowwLogo } from '@/components/layout/logo';

/**
 * Custom 404 — top-level catch-all, works signed in or signed out. Shows the
 * attempted path so a broken link is instantly recognizable.
 */
export function NotFoundPage() {
  usePageTitle('Page not found');
  const navigate = useNavigate();

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-md text-center">
        <div className="mb-6 flex justify-center">
          <FlowwLogo />
        </div>

        <p className="bg-gradient-to-b from-brand-500 to-brand-700 bg-clip-text text-7xl font-extrabold tracking-tight text-transparent sm:text-8xl" aria-hidden>
          404
        </p>
        <div className="mt-2 flex justify-center" aria-hidden>
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-500">
            <Compass className="h-5 w-5" />
          </span>
        </div>
        <h1 className="mt-4 text-xl font-extrabold text-ink">This page doesn&rsquo;t exist</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm text-ink-soft">
          The link may be broken, or the page was moved. Everything else is right where you left it.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Button size="lg" onClick={() => navigate('/')}>
            Back to Floww <ArrowRight className="h-4 w-4" aria-hidden />
          </Button>
        </div>

        <p className="mt-8 text-2xs text-ink-faint">
          Requested path:{' '}
          <code className="rounded border border-line bg-surface px-1.5 py-0.5">{window.location.pathname}</code>
        </p>
      </div>
    </div>
  );
}
