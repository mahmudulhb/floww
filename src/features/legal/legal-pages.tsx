import { Link } from 'react-router-dom';
import { usePageTitle } from '@/hooks/usePageTitle';
import { REPORT_EMAIL, PRIVACY_EMAIL, mailtoLink } from '@/lib/config';
import { FlowwLogo } from '@/components/layout/logo';

/**
 * Public Terms of Use and Privacy Policy.
 *
 * Both pages are reachable while signed out (top-level routes) and linked
 * from the sign-up screen, so every user accepts them BEFORE creating an
 * account. They state plainly: what is prohibited, what administrators can
 * see, when accounts are suspended, and where to report problems.
 *
 * The contact addresses are placeholders (reserved .example domain) — see
 * src/lib/config.ts and replace them before launch.
 */

const LAST_UPDATED = 'December 2026';

export function TermsPage() {
  usePageTitle('Terms of Use');
  return (
    <LegalLayout title="Terms of Use" updated={LAST_UPDATED}>
      <Section title="1. What Floww is">
        <P>
          Floww is a business command center for small businesses: cash flow, inventory, pricing,
          sales leads and customer care in one place. You create a <strong>workspace</strong>, enter
          your own business records, and every number Floww shows you is calculated from those
          records — nothing is invented.
        </P>
      </Section>

      <Section title="2. Your account">
        <List>
          <li>You must give a real, reachable email address and keep your password confidential.</li>
          <li>One account per person. Do not share accounts across organizations.</li>
          <li>You are responsible for the records you enter and for the activity that happens in your account.</li>
          <li>You must only connect records that belong to you or that you are authorized to manage.</li>
        </List>
      </Section>

      <Section title="3. Prohibited use">
        <P>Accounts are for running a legitimate business. The following are strictly prohibited:</P>
        <List>
          <li>Using Floww to run or record <strong>illegal activity</strong>, fraud, counterfeit trade, or the sale of prohibited goods and services.</li>
          <li>Harassing, threatening or defrauding anyone through customer, lead or complaint records.</li>
          <li>Storing malicious code, or content you do not have the rights to.</li>
          <li>Trying to access another user's workspace or data — including probing the API, forged workspace identifiers, or any attempt to bypass Row Level Security.</li>
          <li>Automated scraping, bulk extraction, or reselling access to the service without a written agreement.</li>
          <li>Interfering with other users, the service itself, or its security controls.</li>
        </List>
      </Section>

      <Section title="4. What administrators can see">
        <P>
          Floww is operated by a small team, and the operator can act as an administrator. We are
          explicit about what that means:
        </P>
        <List>
          <li><strong>Visible to administrators:</strong> your account email, sign-up date, last sign-in time, workspace names and your role in them, and your suspension status.</li>
          <li><strong>Not part of administration:</strong> administrators do not browse, read or export your business records (invoices, products, leads, complaints) through the app. Application data is protected by Row Level Security; only the deployment operator holds the database-level access required to maintain the service.</li>
          <li><strong>Impersonation is not a feature.</strong> There is no &ldquo;sign in as user&rdquo; capability. The only account action an administrator can take from the panel is suspend or unsuspend, and every action is written to a tamper-evident audit log with the admin's identity, the target account, the reason and the time.</li>
        </List>
      </Section>

      <Section title="5. Account suspension">
        <P>
          An administrator may suspend an account when it breaks these terms — for example:
          illegal or fraudulent use, abuse of other users, attempts to break the service's
          security, or sustained violation of the prohibited-use rules above.
        </P>
        <List>
          <li>Every suspension requires a recorded reason, which is stored in the audit log.</li>
          <li>Suspension is immediate: the account cannot sign in, and any open session loses access to all data straight away.</li>
          <li>You will see the recorded reason when you try to use Floww. Nothing in your workspace is read or changed while you are suspended.</li>
          <li>Administrators cannot suspend administrator accounts, and cannot suspend themselves — the server enforces this.</li>
          <li>To appeal, write to{' '}
            <a className="font-semibold text-brand-600 hover:text-brand-700" href={mailtoLink(REPORT_EMAIL, 'Account suspension appeal')}>{REPORT_EMAIL}</a>
            . Every appeal is reviewed by a person.
          </li>
        </List>
      </Section>

      <Section title="6. Reporting problems">
        <P>
          To report illegal use, fraud, abuse or a security concern, email{' '}
          <a className="font-semibold text-brand-600 hover:text-brand-700" href={mailtoLink(REPORT_EMAIL, 'Report from Floww Terms')}>{REPORT_EMAIL}</a>
          . Include what you saw and, where possible, the account or workspace involved. We act on
          credible reports and may suspend accounts while investigating.
        </P>
      </Section>

      <Section title="7. Availability and liability">
        <P>
          Floww is provided &ldquo;as is&rdquo;. We work to keep it available and correct, but we do
          not promise uninterrupted service, and we are not liable for lost profits or data-entry
          mistakes. Keep your own backups of anything business-critical — the export buttons exist
          for exactly that.
        </P>
      </Section>

      <Section title="8. Changes to these terms">
        <P>
          We may update these terms as the product evolves. Material changes will be announced in
          the app before they take effect. The date at the top of this page always reflects the
          current version.
        </P>
      </Section>
    </LegalLayout>
  );
}

export function PrivacyPage() {
  usePageTitle('Privacy Policy');
  return (
    <LegalLayout title="Privacy Policy" updated={LAST_UPDATED}>
      <Section title="1. What we collect">
        <List>
          <li><strong>Account data:</strong> your email address and a securely hashed password (handled by Supabase Auth — passwords are never stored in plain text or readable by anyone, including administrators).</li>
          <li><strong>Business records:</strong> the customers, invoices, payments, products, stock movements, pricing scenarios, leads, interactions and complaints you enter. This is your data; Floww processes it only to show it back to you and your workspace members.</li>
          <li><strong>Operational metadata:</strong> sign-up and last sign-in times, and audit records of administrative actions (suspension, unsuspension) for accountability.</li>
        </List>
      </Section>

      <Section title="2. What we do not do">
        <List>
          <li>We do not sell your data or use it for advertising.</li>
          <li>We do not run your content through AI models — every suggestion in the product comes from transparent, rule-based logic you can inspect.</li>
          <li>We do not email you marketing. The only emails Floww sends are ones you trigger: account confirmation and password reset.</li>
        </List>
      </Section>

      <Section title="3. Who can see your data">
        <List>
          <li><strong>You and your workspace members</strong> — enforced by database Row Level Security; every request re-checks membership server-side.</li>
          <li><strong>Administrators</strong> — account metadata only (email, sign-up date, last sign-in, workspaces, suspension status). See the Terms of Use for the exact boundary; impersonation is not a feature.</li>
          <li><strong>The deployment operator</strong> — holds database-level access required to run and maintain the service, and is bound by these policies.</li>
        </List>
      </Section>

      <Section title="4. Password reset">
        <P>
          Reset emails are sent only when you request one, and the link inside works once and
          expires. If you receive a reset email you did not ask for, ignore it — nothing changes
          until the link is used.
        </P>
      </Section>

      <Section title="5. Suspended accounts">
        <P>
          When an account is suspended, its data is retained untouched and access is blocked
          immediately. If the suspension is reversed, access is restored. If it is not, you may
          request deletion of your workspace data by writing to{' '}
          <a className="font-semibold text-brand-600 hover:text-brand-700" href={mailtoLink(PRIVACY_EMAIL, 'Data deletion request')}>{PRIVACY_EMAIL}</a>.
        </P>
      </Section>

      <Section title="6. Deleting your data">
        <P>
          You can delete individual records, or archive products, at any time inside the app.
          Removing your whole workspace and account is done by contacting{' '}
          <a className="font-semibold text-brand-600 hover:text-brand-700" href={mailtoLink(PRIVACY_EMAIL, 'Account removal request')}>{PRIVACY_EMAIL}</a>{' '}
          from your account email; we verify the request before acting.
        </P>
      </Section>

      <Section title="7. Security">
        <P>
          Data is protected by Row Level Security on every table, membership re-verified on every
          request; transport is encrypted (HTTPS); secrets used for administration live only in
          server-side Edge Function configuration, never in the app. If you find a security issue,
          please report it to{' '}
          <a className="font-semibold text-brand-600 hover:text-brand-700" href={mailtoLink(REPORT_EMAIL, 'Security report')}>{REPORT_EMAIL}</a>{' '}
          instead of testing it on other users' workspaces.
        </P>
      </Section>

      <Section title="8. Changes to this policy">
        <P>
          If what we collect or how we use it changes, this page will be updated and the date at
          the top will change with it.
        </P>
      </Section>
    </LegalLayout>
  );
}

/* ------------------------------- shared layout ------------------------------ */

function LegalLayout({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-canvas">
      <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:py-14">
        <div className="mb-8 flex items-center justify-between">
          <FlowwLogo />
          <Link
            to="/auth"
            className="rounded-lg px-3 py-1.5 text-sm font-semibold text-ink-soft transition-colors hover:bg-surface hover:text-ink"
          >
            Back to sign in
          </Link>
        </div>

        <article className="floww-card px-6 py-8 sm:px-10 sm:py-10">
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">{title}</h1>
          <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-ink-faint">
            Last updated {updated}
          </p>
          <div className="mt-6 space-y-8">{children}</div>
        </article>

        <p className="mt-6 text-center text-xs text-ink-faint">
          Floww — Grow in a Flow. Questions about this page? Use the contact addresses above.
        </p>
      </main>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-base font-bold text-ink">{title}</h2>
      <div className="mt-2 space-y-3">{children}</div>
    </section>
  );
}

function P({ children }: { children: React.ReactNode }) {
  return <p className="text-sm leading-6 text-ink-soft">{children}</p>;
}

function List({ children }: { children: React.ReactNode }) {
  return (
    <ul className="list-disc space-y-2 pl-5 text-sm leading-6 text-ink-soft marker:text-ink-faint">
      {children}
    </ul>
  );
}
