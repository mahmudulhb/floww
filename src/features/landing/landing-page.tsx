import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  Banknote,
  Boxes,
  Calculator,
  HeartHandshake,
  PlayCircle,
  ShieldCheck,
  UserRoundCheck,
} from 'lucide-react';
import { useAppData } from '@/app/providers';
import { usePageTitle } from '@/hooks/usePageTitle';
import { FlowwLogo } from '@/components/layout/logo';
import { RouteSplash } from '@/components/app/route-splash';

/**
 * The public landing page at `/` — the first thing a visitor sees, before any
 * account exists. Minimal in the Supabase sense: typography, hairlines and
 * whitespace carry the design. No gradient panels, no shadowed card stacks, no
 * icons in colored tiles — one promise, the five modules in a hairline grid,
 * and two ways in.
 *
 * Returning users never see it: while the session restores we show the calm
 * splash, and a signed-in user is redirected straight to the app (/app).
 */

const MODULES = [
  {
    icon: Banknote,
    index: '01',
    title: 'Cash flow',
    line: 'See who owes what, record payments and print professional invoices.',
  },
  {
    icon: Boxes,
    index: '02',
    title: 'Inventory',
    line: 'Know what is low, what is out, and what to reorder — before a customer asks.',
  },
  {
    icon: Calculator,
    index: '03',
    title: 'Pricing',
    line: 'Price by margin, not guesswork, with break-even explained in plain words.',
  },
  {
    icon: UserRoundCheck,
    index: '04',
    title: 'Sales',
    line: 'Follow-ups surfaced before warm leads go cold. Never lose a deal to forgetting.',
  },
  {
    icon: HeartHandshake,
    index: '05',
    title: 'Customer care',
    line: 'Every complaint in one inbox, with calm reply drafts you can edit and send.',
  },
] as const;

export function LandingPage() {
  usePageTitle('Welcome');
  const { user, ready, loading, suspension, startDemo } = useAppData();
  const navigate = useNavigate();

  // Returning visitors go straight to their workspace — the landing page is
  // for people who do not have one yet. The splash (not a flash of this page)
  // covers the session-restore moment — but only while the user is UNKNOWN:
  // a background token refresh of a known user must not flash the splash.
  if (loading && !user) {
    return <RouteSplash label="Checking your session…" />;
  }
  if (suspension) {
    return <Navigate to="/auth" replace />;
  }
  if (user) {
    return <Navigate to={ready ? '/app' : '/auth'} replace />;
  }

  const enterDemo = () => {
    startDemo();
    navigate('/app');
  };

  return (
    <div className="min-h-screen bg-white text-ink">
      {/* Hairline header: logo left, the ways in right. */}
      <header className="sticky top-0 z-10 border-b border-line bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <FlowwLogo />
          <nav className="flex items-center gap-4" aria-label="Account">
            <button
              type="button"
              onClick={enterDemo}
              className="text-sm font-medium text-ink-soft transition-colors hover:text-ink"
            >
              Demo
            </button>
            <Link
              to="/auth"
              className="text-sm font-medium text-ink-soft transition-colors hover:text-ink"
            >
              Sign in
            </Link>
            <Link
              to="/auth?mode=signup"
              className="inline-flex h-8 items-center rounded-md bg-brand-500 px-3 text-xs font-semibold text-white transition-colors hover:bg-brand-600"
            >
              Get started
            </Link>
          </nav>
        </div>
      </header>

      <main>
        {/* Hero — full screen: two-tone headline, mono eyebrow, faint vertical
            hairlines fading out radially, and two slow-drifting color washes
            (the only motion on the page, disabled for reduced-motion users). */}
        <section className="relative flex min-h-[calc(100svh-4rem)] items-center overflow-hidden border-b border-line">
          <div
            aria-hidden
            className="animate-grid-pan pointer-events-none absolute inset-0"
            style={{
              backgroundImage: 'linear-gradient(to right, #EDF1ED 1px, transparent 1px)',
              backgroundSize: '88px 100%',
              maskImage:
                'radial-gradient(ellipse 70% 70% at 50% 35%, black 25%, transparent 72%)',
              WebkitMaskImage:
                'radial-gradient(ellipse 70% 70% at 50% 35%, black 25%, transparent 72%)',
            }}
          />
          <div
            aria-hidden
            className="animate-drift-a pointer-events-none absolute -left-40 top-1/4 h-[420px] w-[420px] rounded-full bg-brand-100/60 blur-3xl"
          />
          <div
            aria-hidden
            className="animate-drift-b pointer-events-none absolute -right-40 bottom-1/4 h-[460px] w-[460px] rounded-full bg-amber-50/70 blur-3xl"
          />
          <div className="relative mx-auto flex w-full max-w-6xl flex-col items-center px-4 py-16 text-center sm:px-6">
            <p className="animate-rise font-mono text-xs font-medium uppercase tracking-widest text-brand-600 [animation-delay:0ms]">
              Grow in a Flow
            </p>
            <h1 className="animate-rise mt-5 max-w-4xl text-4xl font-semibold leading-[1.08] tracking-tighter text-ink [animation-delay:90ms] sm:text-5xl lg:text-6xl">
              Know what needs your attention.
              <span className="block text-ink-faint">Take action before it becomes a problem.</span>
            </h1>
            <p className="animate-rise mt-6 max-w-xl text-base leading-relaxed text-ink-soft [animation-delay:180ms] sm:text-lg">
              Cash flow, inventory, pricing, sales and customer care — one calm workspace
              for your whole small business.
            </p>
            <div className="animate-rise mt-9 flex flex-wrap items-center justify-center gap-3 [animation-delay:270ms]">
              <Link
                to="/auth?mode=signup"
                className="inline-flex h-10 items-center rounded-md bg-brand-500 px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-600"
              >
                Get started
              </Link>
              <button
                type="button"
                onClick={enterDemo}
                className="inline-flex h-10 items-center gap-2 rounded-md border border-line bg-white px-5 text-sm font-semibold text-ink transition-colors hover:border-ink-faint/60 hover:bg-canvas"
              >
                <PlayCircle className="h-4 w-4 text-brand-600" aria-hidden />
                Try the demo
              </button>
            </div>
            <p className="animate-rise mt-4 text-xs text-ink-faint [animation-delay:360ms]">
              The demo opens a sample workspace in your browser — no account, no email, no password.
            </p>
          </div>
        </section>

        {/* The five modules — full screen: one hairline grid, divided by gaps, not cards. */}
        <section className="mx-auto flex min-h-[calc(100svh-4rem)] w-full max-w-6xl flex-col justify-center px-4 py-16 sm:px-6 sm:py-24">
          <div className="text-center">
            <p className="font-mono text-xs font-medium uppercase tracking-widest text-ink-faint">
              What&rsquo;s inside
            </p>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              One workspace. Five answers.
            </h2>
            <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-ink-soft">
              The five parts of a small business, connected over one shared set of
              customers, products and records.
            </p>
          </div>

          {/* gap-px over a line-colored background draws every divider at
              exactly 1px — no doubled borders, no shadows, no rounded cells. */}
          <div className="mt-12 overflow-hidden rounded-lg border border-line">
            <div className="grid grid-cols-1 gap-px bg-line sm:grid-cols-2 lg:grid-cols-3">
              {MODULES.map(({ icon: Icon, index, title, line }) => (
                <div key={title} className="bg-white p-6 sm:p-7">
                  <div className="flex items-center justify-between">
                    <Icon className="h-[18px] w-[18px] text-ink-faint" aria-hidden />
                    <span className="font-mono text-xs text-ink-faint" aria-hidden>
                      {index}
                    </span>
                  </div>
                  <h3 className="mt-5 text-sm font-semibold text-ink">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{line}</p>
                </div>
              ))}
              {/* The honest-principles cell completes the grid — plain, no tint. */}
              <div className="bg-white p-6 sm:p-7">
                <div className="flex items-center justify-between">
                  <ShieldCheck className="h-[18px] w-[18px] text-ink-faint" aria-hidden />
                  <span className="font-mono text-xs text-ink-faint" aria-hidden>
                    &#10003;
                  </span>
                </div>
                <h3 className="mt-5 text-sm font-semibold text-ink">Honest by design</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
                  Every number is calculated from your own records — nothing invented,
                  nothing sent without you.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-3 px-4 py-8 sm:flex-row sm:px-6">
          <p className="font-mono text-xs text-ink-faint">
            © {new Date().getFullYear()} Floww — Grow in a Flow
          </p>
          <p className="flex items-center gap-5 text-xs">
            <Link to="/terms" className="font-medium text-ink-soft transition-colors hover:text-ink">
              Terms of Use
            </Link>
            <Link to="/privacy" className="font-medium text-ink-soft transition-colors hover:text-ink">
              Privacy Policy
            </Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
