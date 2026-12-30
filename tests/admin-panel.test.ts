import { describe, expect, it } from 'vitest';
import {
  filterAdminUsers,
  MAX_SUSPENSION_REASON_LENGTH,
  summarizeAdminUsers,
  suspensionBlockedReason,
  validateSuspensionReason,
  type AdminUserRecord,
} from '@/lib/calculations/admin';

/**
 * Admin panel derived logic — the numbers the summary cards show, the search
 * filter, and the suspension guards (reason validation + who may never be
 * suspended). All pure; the server re-checks every rule.
 */

const NOW = new Date('2026-12-30T12:00:00Z');
const DAYS = (n: number) => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000).toISOString();

function user(partial: Partial<AdminUserRecord> & { id: string; email: string }): AdminUserRecord {
  return {
    createdAt: DAYS(30),
    lastSignInAt: DAYS(2),
    isAdmin: false,
    suspended: false,
    suspensionReason: null,
    suspendedAt: null,
    workspaces: [],
    ...partial,
  };
}

const USERS: AdminUserRecord[] = [
  user({ id: 'u-1', email: 'owner@shop.com', lastSignInAt: DAYS(1), workspaces: [{ id: 'w-1', name: 'Nokshi Craft House', role: 'owner' }] }),
  user({ id: 'u-2', email: 'new@shop.com', createdAt: DAYS(3), lastSignInAt: DAYS(3) }), // new + signed in once
  user({ id: 'u-3', email: 'ghost@shop.com', lastSignInAt: null }), // never signed in
  user({ id: 'u-4', email: 'old@shop.com', createdAt: DAYS(40), lastSignInAt: DAYS(20) }), // old, inactive
];

describe('summarizeAdminUsers', () => {
  it('counts totals, workspaces and weekly activity', () => {
    const stats = summarizeAdminUsers(USERS, NOW);
    expect(stats.total).toBe(4);
    expect(stats.withWorkspace).toBe(1);
    expect(stats.newThisWeek).toBe(1); // u-2 only
    expect(stats.activeThisWeek).toBe(2); // u-1 and u-2
    expect(stats.neverSignedIn).toBe(1); // u-3
    expect(stats.suspended).toBe(0);
  });

  it('counts suspended accounts separately', () => {
    const stats = summarizeAdminUsers(
      [
        ...USERS,
        user({ id: 'u-5', email: 'bad@shop.com', suspended: true, suspensionReason: 'Fraud', lastSignInAt: null }),
      ],
      NOW,
    );
    expect(stats.suspended).toBe(1);
    expect(stats.neverSignedIn).toBe(2); // u-3 + suspended u-5
  });

  it('treats exactly-7-days-old as within the week, 8 days as not', () => {
    const edge = summarizeAdminUsers(
      [user({ id: 'e-1', email: 'a@a.com', createdAt: DAYS(7), lastSignInAt: DAYS(7) })],
      NOW,
    );
    expect(edge.newThisWeek).toBe(1);
    expect(edge.activeThisWeek).toBe(1);

    const past = summarizeAdminUsers(
      [user({ id: 'p-1', email: 'b@b.com', createdAt: DAYS(8), lastSignInAt: DAYS(8) })],
      NOW,
    );
    expect(past.newThisWeek).toBe(0);
    expect(past.activeThisWeek).toBe(0);
  });

  it('handles an empty list', () => {
    expect(summarizeAdminUsers([], NOW)).toEqual({
      total: 0,
      withWorkspace: 0,
      newThisWeek: 0,
      activeThisWeek: 0,
      neverSignedIn: 0,
      suspended: 0,
    });
  });
});

describe('filterAdminUsers', () => {
  it('matches email case-insensitively', () => {
    expect(filterAdminUsers(USERS, 'OWNER@').map((u) => u.id)).toEqual(['u-1']);
  });

  it('matches workspace names', () => {
    expect(filterAdminUsers(USERS, 'nokshi').map((u) => u.id)).toEqual(['u-1']);
  });

  it('matches a user id', () => {
    expect(filterAdminUsers(USERS, 'u-3').map((u) => u.id)).toEqual(['u-3']);
  });

  it('blank query returns everyone; unknown query returns none', () => {
    expect(filterAdminUsers(USERS, '   ').length).toBe(4);
    expect(filterAdminUsers(USERS, 'zzz')).toEqual([]);
  });
});

describe('validateSuspensionReason', () => {
  it('rejects an empty or whitespace-only reason', () => {
    expect(validateSuspensionReason('')).not.toBeNull();
    expect(validateSuspensionReason('   ')).not.toBeNull();
  });

  it('accepts a real reason', () => {
    expect(validateSuspensionReason('Repeated fraudulent invoices.')).toBeNull();
  });

  it('rejects reasons beyond the audit-log limit', () => {
    expect(validateSuspensionReason('x'.repeat(MAX_SUSPENSION_REASON_LENGTH))).toBeNull();
    expect(validateSuspensionReason('x'.repeat(MAX_SUSPENSION_REASON_LENGTH + 1))).not.toBeNull();
  });
});

describe('suspensionBlockedReason', () => {
  it('never allows suspending yourself', () => {
    const self = user({ id: 'me-1', email: 'me@shop.com', isAdmin: true });
    expect(suspensionBlockedReason(self, 'me-1')).toMatch(/cannot suspend your own/);
  });

  it('never allows suspending other admins', () => {
    const otherAdmin = user({ id: 'admin-2', email: 'co@shop.com', isAdmin: true });
    expect(suspensionBlockedReason(otherAdmin, 'me-1')).toMatch(/admin accounts cannot be suspended/i);
  });

  it('refuses a second suspension of an already-suspended account', () => {
    const suspended = user({ id: 'u-9', email: 'bad@shop.com', suspended: true });
    expect(suspensionBlockedReason(suspended, 'me-1')).toMatch(/already suspended/);
  });

  it('allows suspending a regular non-suspended account', () => {
    const normal = user({ id: 'u-10', email: 'ok@shop.com' });
    expect(suspensionBlockedReason(normal, 'me-1')).toBeNull();
  });

  it('with no caller id still refuses admins and repeats', () => {
    expect(suspensionBlockedReason(user({ id: 'a', email: 'a@a.com', isAdmin: true }), null)).toMatch(/admin accounts/i);
    expect(suspensionBlockedReason(user({ id: 'b', email: 'b@a.com', suspended: true }), null)).toMatch(/already/);
  });
});
