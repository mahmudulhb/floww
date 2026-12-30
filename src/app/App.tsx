import { RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AppDataProvider } from './providers';
import { router } from './router';
import { ErrorBoundary } from '@/components/app/error-boundary';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

/**
 * NOTE: there is deliberately NO config gate here. A missing backend no longer
 * blanks the whole site: the landing page renders, and the auth surfaces show
 * the honest "Floww needs a backend" screen — both offering the client-side
 * demo workspace so the product can be explored without any setup. The
 * provider guards every Supabase call behind isSupabaseConfigured.
 */
export function App() {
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
