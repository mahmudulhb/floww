import { RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AppDataProvider } from './providers';
import { router } from './router';
import { ErrorBoundary } from '@/components/app/error-boundary';
import { ConfigRequiredScreen } from '@/components/app/config-required-screen';
import { isSupabaseConfigured } from '@/lib/supabase/client';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  // No demo fallback: without a backend the app is honestly "not configured".
  // This gate keeps every data-layer call behind a guaranteed-configured client.
  if (!isSupabaseConfigured) {
    return (
      <ErrorBoundary>
        <ConfigRequiredScreen />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AppDataProvider>
          <RouterProvider router={router} />
          <Toaster
            position="top-right"
            toastOptions={{
              style: {
                borderRadius: '12px',
                border: '1px solid #E6EAE6',
                fontSize: '14px',
                fontWeight: 500,
              },
            }}
          />
        </AppDataProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
