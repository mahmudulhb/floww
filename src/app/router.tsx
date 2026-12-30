import { lazy, Suspense } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { AppShell } from '@/components/layout/app-shell';
import { RouteSplash } from '@/components/app/route-splash';
import { RequireReady } from './require-ready';
import { RequireAdmin } from './require-admin';

/**
 * Route-level code splitting: every page loads in its own chunk so the initial
 * bundle stays small. Named exports are adapted to the default-export shape
 * React.lazy expects. The Suspense boundary for workspace routes lives in
 * AppShell (around <Outlet/>); /, /auth and the 404 carry their own.
 */
const OverviewPage = lazy(() => import('@/features/dashboard/overview-page').then((m) => ({ default: m.OverviewPage })));
const LandingPage = lazy(() => import('@/features/landing/landing-page').then((m) => ({ default: m.LandingPage })));
const CashFlowPage = lazy(() => import('@/features/cash-flow/cash-flow-page').then((m) => ({ default: m.CashFlowPage })));
const InventoryPage = lazy(() => import('@/features/inventory/inventory-page').then((m) => ({ default: m.InventoryPage })));
const PricingPage = lazy(() => import('@/features/pricing/pricing-page').then((m) => ({ default: m.PricingPage })));
const SalesPage = lazy(() => import('@/features/sales/sales-page').then((m) => ({ default: m.SalesPage })));
const CustomersPage = lazy(() => import('@/features/customers/customers-page').then((m) => ({ default: m.CustomersPage })));
const NotificationsPage = lazy(() => import('@/features/notifications/notifications-page').then((m) => ({ default: m.NotificationsPage })));
const SettingsPage = lazy(() => import('@/features/settings/settings-page').then((m) => ({ default: m.SettingsPage })));
const AdminPage = lazy(() => import('@/features/admin/admin-page').then((m) => ({ default: m.AdminPage })));
const AuthPage = lazy(() => import('@/features/auth/auth-page').then((m) => ({ default: m.AuthPage })));
const ResetPasswordPage = lazy(() => import('@/features/auth/reset-password-page').then((m) => ({ default: m.ResetPasswordPage })));
const TermsPage = lazy(() => import('@/features/legal/legal-pages').then((m) => ({ default: m.TermsPage })));
const PrivacyPage = lazy(() => import('@/features/legal/legal-pages').then((m) => ({ default: m.PrivacyPage })));
const NotFoundPage = lazy(() => import('@/features/not-found/not-found-page').then((m) => ({ default: m.NotFoundPage })));

export const router = createBrowserRouter([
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
]);
