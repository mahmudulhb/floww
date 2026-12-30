/**
 * Product-wide static configuration for legal/support surfaces.
 *
 * ⚠️ PLACEHOLDER ADDRESSES — replace before launching publicly.
 * `floww.example` uses the reserved `.example` domain on purpose: nothing sent
 * there can ever be delivered, so the app never pretends to have a real
 * report inbox. Swap these for your real support addresses (and mention the
 * change in the Terms page) at deployment time.
 */

/** Where users report abuse, illegal content or other account problems. */
export const REPORT_EMAIL = 'report-abuse@floww.example';

/** Contact shown in the privacy policy for data-protection questions. */
export const PRIVACY_EMAIL = 'privacy@floww.example';

/** Shared mailto builder — keeps the legal pages consistent. */
export function mailtoLink(email: string, subject: string): string {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}`;
}
