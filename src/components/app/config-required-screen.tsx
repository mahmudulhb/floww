import { Database, ExternalLink } from 'lucide-react';
import { FlowwLogo } from '@/components/layout/logo';

/**
 * Shown when the app is built without Supabase env vars. Floww does not fall
 * back to a demo mode in production — a missing backend must be loud, not
 * silently replaced with sample data. This screen tells the operator exactly
 * what to set and where.
 */
export function ConfigRequiredScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-lg">
        <div className="mb-6 flex justify-center">
          <FlowwLogo />
        </div>
        <div className="rounded-2xl border border-line bg-surface p-6 shadow-soft sm:p-8">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600" aria-hidden>
              <Database className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-lg font-extrabold text-ink">Floww needs a backend</h1>
              <p className="text-sm text-ink-soft">Supabase is not configured for this deployment.</p>
            </div>
          </div>

          <div className="mt-6 space-y-3 text-sm text-ink-soft">
            <p className="font-bold text-ink">Set these environment variables before building:</p>
            <pre className="overflow-x-auto rounded-lg border border-line bg-canvas px-4 py-3 text-xs text-ink">
{`VITE_SUPABASE_URL=https://<your-project>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-anon-key>`}
            </pre>
            <ol className="list-decimal space-y-1.5 pl-5">
              <li>Create a project at <span className="font-semibold text-ink">supabase.com</span> (free tier works).</li>
              <li>Run the SQL in the <code className="rounded bg-canvas px-1 text-xs">supabase/</code> folder of this repo — it creates the tables and Row Level Security policies.</li>
              <li>Copy the project URL and anon key from Project Settings → API into <code className="rounded bg-canvas px-1 text-xs">.env.local</code>.</li>
              <li>Rebuild and redeploy.</li>
            </ol>
            <p className="rounded-lg border border-line bg-canvas/60 px-3 py-2 text-xs">
              Only the <strong>anon key</strong> belongs in the browser — never the service-role key. All tables are
              protected by Row Level Security.
            </p>
          </div>

          <a
            href="https://supabase.com/docs/guides/getting-started"
            target="_blank"
            rel="noreferrer"
            className="mt-6 inline-flex items-center gap-1.5 text-sm font-bold text-brand-600 hover:text-brand-700"
          >
            Supabase getting started <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        </div>
      </div>
    </div>
  );
}
