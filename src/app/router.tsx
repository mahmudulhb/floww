import { Suspense } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router-dom';
import { AppShell } from '@/components/layout/app-shell';
import { RouteSplash } from '@/components/app/route-splash';
import { RouteErrorScreen } from '@/components/app/route-error';
import { lazyPage } from './lazy-page';
import { RequireReady } from './require-ready';
import { RequireAdmin } from './require-admin';

/**
 * Route-level code splitting: every page loads in its own chunk so the initial
 * bundle stays small. Named exports are adapted to the default-export shape
 * React.lazy expects. The Suspense boundary for workspace routes lives in
 * AppShell (around <Outlet/>); /, /auth and the 404 carry their own.
 * lazyPage() adds the deploy-race recovery: a chunk that vanished in a new
 * deployment triggers exactly one safe full reload instead of a dead route.
 */
const OverviewPage = lazyPage(() => import('@/features/dashboard/overview-page').then((m) => ({ default: m.OverviewPage })));
const LandingPage = lazyPage(() => import('@/features/landing/landing-page').then((m) => ({ default: m.LandingPage })));
const CashFlowPage = lazyPage(() => import('@/features/cash-flow/cash-flow-page').then((m) => ({ default: m.CashFlowPage })));
const InventoryPage = lazyPage(() => import('@/features/inventory/inventory-page').then((m) => ({ default: m.InventoryPage })));
const PricingPage = lazyPage(() => import('@/features/pricing/pricing-page').then((m) => ({ default: m.PricingPage })));
const SalesPage = lazyPage(() => import('@/features/sales/sales-page').then((m) => ({ default: m.SalesPage })));
const CustomersPage = lazyPage(() => import('@/features/customers/customers-page').then((m) => ({ default: m.CustomersPage })));
const NotificationsPage = lazyPage(() => import('@/features/notifications/notifications-page').then((m) => ({ default: m.NotificationsPage })));
const SettingsPage = lazyPage(() => import('@/features/settings/settings-page').then((m) => ({ default: m.SettingsPage })));
const AdminPage = lazyPage(() => import('@/features/admin/admin-page').then((m) => ({ default: m.AdminPage })));
const AuthPage = lazyPage(() => import('@/features/auth/auth-page').then((m) => ({ default: m.AuthPage })));
const ResetPasswordPage = lazyPage(() => import('@/features/auth/reset-password-page').then((m) => ({ default: m.ResetPasswordPage })));
const TermsPage = lazyPage(() => import('@/features/legal/legal-pages').then((m) => ({ default: m.TermsPage })));
const PrivacyPage = lazyPage(() => import('@/features/legal/legal-pages').then((m) => ({ default: m.PrivacyPage })));
const NotFoundPage = lazyPage(() => import('@/features/not-found/not-found-page').then((m) => ({ default: m.NotFoundPage })));

// Exported for tests (which build a fresh router per test to avoid shared
// location state): the route tree is data, the singleton router is the app's.
export const ROUTES: RouteObject[] = [
  // Root errorElement: any render/loader error inside any route (including a
  // lazy chunk that failed to load after a deployment) shows the branded,
  // retryable error screen instead of React Router's raw default dump.
  {
    errorElement: <RouteErrorScreen />,
    children: [
      // Public routes (outside the auth-guarded shell): the landing page, the auth
      // screens, the password-reset landing page for recovery links, and the legal
      // pages — reachable while signed out so the sign-up screen can link to them.
      {
        path: '/',
        element: (
          <Suspense fallback={<RouteSplash />}>
            <LandingPage />
          </Suspense>
        ),
      },
      {
        path: '/auth',
        element: (
          <Suspense fallback={<RouteSplash />}>
            <AuthPage />
          </Suspense>
        ),
      },
      {
        path: '/auth/reset',
        element: (
          <Suspense fallback={<RouteSplash />}>
            <ResetPasswordPage />
          </Suspense>
        ),
      },
      {
        path: '/terms',
        element: (
          <Suspense fallback={<RouteSplash />}>
            <TermsPage />
          </Suspense>
        ),
      },
      {
        path: '/privacy',
        element: (
          <Suspense fallback={<RouteSplash />}>
            <PrivacyPage />
          </Suspense>
        ),
      },
      {
        element: (
          <RequireReady>
            <AppShell />
          </RequireReady>
        ),
        children: [
          { path: '/app', element: <OverviewPage /> },
          { path: '/cash-flow', element: <CashFlowPage /> },
          { path: '/inventory', element: <InventoryPage /> },
          { path: '/pricing', element: <PricingPage /> },
          { path: '/sales', element: <SalesPage /> },
          { path: '/customers', element: <CustomersPage /> },
          { path: '/notifications', element: <NotificationsPage /> },
          { path: '/settings', element: <SettingsPage /> },
          {
            path: '/admin',
            element: (
              <RequireAdmin>
                <AdminPage />
              </RequireAdmin>
            ),
          },
        ],
      },
      // Top-level catch-all (NOT inside the auth-guarded shell): an unknown URL is
      // a 404 for everyone — signed-out users are not silently redirected to /auth.
      {
        path: '*',
        element: (
          <Suspense fallback={<RouteSplash label="Loading…" />}>
            <NotFoundPage />
          </Suspense>
        ),
      },
    ],
  },
];

export const router = createBrowserRouter(ROUTES);
