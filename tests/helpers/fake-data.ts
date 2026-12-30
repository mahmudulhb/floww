import type { DataClient } from '@/types';

/**
 * Shared stubs for integration-style tests that mount the real app tree.
 * (Kept out of the test files so several suites can reuse it.)
 */

export const WORKSPACE_STUB = {
  workspace: {
    id: 'ws-1',
    name: 'Nokshi Craft House',
    currency: 'BDT' as const,
    allowNegativeStock: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  client: makeStubClient(),
} as const;

function makeStubClient(): DataClient {
  const list = async () => [];
  return {
    mode: 'supabase',
    workspace: {
      get: async () => WORKSPACE_STUB.workspace,
      update: async (patch: Partial<typeof WORKSPACE_STUB.workspace>) => ({ ...WORKSPACE_STUB.workspace, ...patch }),
    },
    customers: { list, create: async () => ({}), update: async () => ({}), remove: async () => {} },
    invoices: {
      list,
      get: async () => ({}),
      create: async () => ({}),
      update: async () => ({}),
      remove: async () => {},
      markSent: async () => ({}),
      addPayment: async () => ({}),
      removePayment: async () => ({}),
    },
    products: { list, create: async () => ({}), update: async () => ({}), remove: async () => {}, adjustStock: async () => ({}) },
    movements: { list },
    scenarios: { list, create: async () => ({}), update: async () => ({}), remove: async () => {} },
    leads: { list, create: async () => ({}), update: async () => ({}), remove: async () => {}, addInteraction: async () => ({}) },
    complaints: { list, create: async () => ({}), update: async () => ({}), remove: async () => {} },
    activity: { list },
  } as unknown as DataClient;
}
