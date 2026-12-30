import { FlowwLogo } from '@/components/layout/logo';
import { Skeleton } from '@/components/ui/primitives';

/**
 * Branded full-screen splash for the brief moment a lazy route chunk is still
 * downloading — instead of a blank flash, the user sees the logo and a calm
 * skeleton of what is coming.
 */
export function RouteSplash({ label }: { label?: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-6" role="status" aria-live="polite">
      <FlowwLogo />
      <div className="mt-8 w-full max-w-xs space-y-3">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-8 w-1/2" />
      </div>
      <p className="mt-6 text-sm text-ink-faint">{label ?? 'Loading…'}</p>
    </div>
  );
}
