import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Static security checks for the admin-users Edge Function: the moderation
 * logic lives server-side by design, so these tests pin the guarantees the
 * browser cannot enforce — admin verification, the self/admin suspension ban,
 * the required reason, the auth ban + session revocation, and the audit
 * write. (Behavioral verification of the database side happens on a real
 * PostgreSQL in scripts/pg_test_rig.py.)
 */

const ROOT = process.cwd();
const FN = readFileSync(resolve(ROOT, 'supabase/functions/admin-users/index.ts'), 'utf8');

describe('admin-users Edge Function — server-side enforcement', () => {
  it('verifies the caller is a signed-in admin before any action', () => {
    expect(FN).toMatch(/auth\.getUser\(\)/);
    expect(FN).toMatch(/from\('admins'\)/);
    expect(FN).toMatch(/'Admin access required\.'/);
  });

  it('never suspends the caller or another admin', () => {
    expect(FN).toMatch(/userId === adminId/);
    expect(FN).toMatch(/You cannot suspend your own admin account\./);
    expect(FN).toMatch(/Admin accounts cannot be suspended\./);
  });

  it('requires a reason to suspend and caps its length', () => {
    expect(FN).toMatch(/A reason is required to suspend an account\./);
    expect(FN).toMatch(/MAX_REASON_LENGTH = 500/);
  });

  it('suspends by writing the RLS row FIRST, then the auth ban and token revocation', () => {
    const rowIdx = FN.indexOf("from('user_suspensions')");
    const banIdx = FN.indexOf('ban_duration');
    const signOutIdx = FN.indexOf("signOut(userId, 'global')");
    expect(rowIdx, 'suspension row (RLS cuts data access immediately)').toBeGreaterThan(-1);
    expect(banIdx, 'auth ban blocks further sign-ins').toBeGreaterThan(rowIdx);
    expect(signOutIdx, 'global sign-out revokes refresh tokens').toBeGreaterThan(banIdx);
    expect(FN).toMatch(/BAN_DURATION = '876000h'/);
    expect(FN).toMatch(/ban_duration: 'none'/);
  });

  it('writes every action to the audit log with admin, target, reason', () => {
    expect(FN).toMatch(/from\('admin_audit_log'\)\.insert/);
    expect(FN).toMatch(/admin_user_id: entry\.adminUserId/);
    expect(FN).toMatch(/target_user_id: entry\.targetUserId/);
    expect(FN).toMatch(/reason: entry\.reason/);
    expect(FN).toMatch(/action: 'suspend'|action: 'unsuspend'/);
  });

  it('only accepts suspend/unsuspend actions', () => {
    expect(FN).toMatch(/action !== 'suspend' && action !== 'unsuspend'/);
    expect(FN).not.toMatch(/generateLink|magiclink/i);
  });

  it('keeps the service-role key server-side only', () => {
    // The key comes from environment/secret resolution — never a literal.
    expect(FN).toMatch(/Deno\.env\.get\('SUPABASE_SERVICE_ROLE_KEY'\)/);
    expect(FN).not.toMatch(/SERVICE_ROLE_KEY\s*=\s*['"]eyJ|SERVICE_ROLE_KEY\s*=\s*['"]sb_secret/);
    expect(existsSync(resolve(ROOT, 'supabase/functions/admin-impersonate'))).toBe(false);
  });

  it('answers CORS preflight and returns JSON errors with status codes', () => {
    expect(FN).toMatch(/req\.method === 'OPTIONS'/);
    expect(FN).toMatch(/Access-Control-Allow-Origin/);
    expect(FN).toMatch(/function json\(body: unknown, status: number\)/);
  });
});
