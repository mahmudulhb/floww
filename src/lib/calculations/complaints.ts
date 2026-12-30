import type { ComplaintCategory, ComplaintPriority, ComplaintStatus } from '@/types';

/**
 * Transparent, rule-based complaint classifier.
 *
 * Deliberately simple and explainable: keyword/rule matching over an editable table.
 * It is a helper, not a perfect detector — every suggestion can be manually corrected
 * and the "Why flagged?" panel shows exactly which rules matched.
 */

export interface ClassifierRule {
  category: ComplaintCategory;
  label: string; // human-readable rule name for "Why flagged?"
  keywords: string[];
}

export const CLASSIFIER_RULES: ClassifierRule[] = [
  {
    category: 'delivery',
    label: 'Delivery / shipping language',
    keywords: [
      'not arrived', 'hasn\'t arrived', "haven't received", 'not received', 'still waiting',
      'delay', 'delayed', 'late delivery', 'delivery', 'delivered', 'shipping', 'shipped',
      'courier', 'parcel', 'package', 'tracking', 'wrong address', 'lost my order',
    ],
  },
  {
    category: 'product_quality',
    label: 'Product quality language',
    keywords: [
      'broken', 'damaged', 'defective', 'faulty', 'poor quality', 'bad quality', 'quality',
      'torn', 'cracked', 'not working', 'stopped working', 'fake', 'expired', 'smell',
      'wrong item', 'wrong size', 'wrong color', 'wrong colour', 'different from', 'not as described',
    ],
  },
  {
    category: 'payment_refund',
    label: 'Payment / refund language',
    keywords: [
      'refund', 'money back', 'return my money', 'paid but', 'already paid', 'payment',
      'charged', 'double charged', 'overcharged', 'transaction', 'bKash', 'nagad',
      'rocket', 'receipt', 'invoice wrong', 'not refunded', 'still not refunded', 'cancel my order',
    ],
  },
  {
    category: 'service',
    label: 'Service / response language',
    keywords: [
      'rude', 'no response', 'not responding', 'no reply', 'ignored', 'unhelpful',
      'worst service', 'bad service', 'poor service', 'staff', 'behavior', 'behaviour',
      'attitude', 'late reply', 'slow response', 'not picking', 'no one answered',
    ],
  },
];

/** Strong words that escalate priority. */
const ESCALATION_WORDS = [
  'urgent', 'immediately', 'asap', 'unacceptable', 'worst', 'angry', 'angrily', 'never buy',
  'fraud', 'cheat', 'cheated', 'scam', 'legal action', 'police', 'consumer rights',
];

const SECONDARY_ESCALATION_WORDS = ['still', 'again', 'second time', 'third time', 'week', 'days ago', 'nobody'];

export interface Classification {
  category: ComplaintCategory;
  priority: ComplaintPriority;
  flagged: boolean;
  /** Matched rule explanations, e.g. `"not arrived" matched Delivery language`. */
  matchedRules: string[];
}

/**
 * Keyword match on the lower-cased text. Word keywords must match whole words, so
 * "late" no longer fires on "translate" or "week" on "weekend"; multi-word phrases and
 * symbols fall back to a plain substring match.
 */
function hasKeyword(text: string, keyword: string): boolean {
  const k = keyword.toLowerCase();
  if (!/^[a-z]/.test(k) || k.includes(' ')) return text.includes(k);
  const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\b`).test(text);
}

/**
 * Escalation words match on the word START only ("urgent" fires on "urgently",
 * "urgency"; "angry" on "angrily"). Real complaints inflect these words constantly,
 * and no common innocent word starts with these roots — while the whole-word rule
 * would silently downgrade "Please help urgently" to Low priority.
 */
function hasEscalationWord(text: string, word: string): boolean {
  const k = word.toLowerCase();
  if (k.includes(' ')) return text.includes(k);
  const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}`).test(text);
}

/** Does the message look like a complaint? Purely informational; users decide. */
function looksLikeComplaint(text: string, matches: number): boolean {
  const complaintish = [
    'problem', 'issue', 'complain', 'complaint', 'not happy', 'disappointed', 'unsatisfied',
    'annoying', 'why', 'how long', 'still', 'refund', 'return', 'wrong', 'broken', 'late',
  ];
  const escalation = ESCALATION_WORDS.some((w) => hasEscalationWord(text, w));
  return matches >= 2 || complaintish.some((w) => hasKeyword(text, w)) || escalation;
}

export function classifyMessage(rawMessage: string): Classification {
  const text = rawMessage.toLowerCase();
  const matchedRules: string[] = [];
  const counts: Record<ComplaintCategory, number> = {
    delivery: 0,
    product_quality: 0,
    payment_refund: 0,
    service: 0,
    other: 0,
  };

  for (const rule of CLASSIFIER_RULES) {
    for (const keyword of rule.keywords) {
      if (hasKeyword(text, keyword)) {
        counts[rule.category] += 1;
        matchedRules.push(`“${keyword}” matched ${rule.label}`);
      }
    }
  }

  const best = (Object.entries(counts) as Array<[ComplaintCategory, number]>)
    .sort((a, b) => b[1] - a[1])
    .find(([, n]) => n > 0);

  const category: ComplaintCategory = best ? best[0] : 'other';
  const flagged = looksLikeComplaint(text, best ? best[1] : 0);

  let priority: ComplaintPriority = 'normal';
  const strong = ESCALATION_WORDS.filter((w) => hasEscalationWord(text, w));
  const secondary = SECONDARY_ESCALATION_WORDS.filter((w) => hasKeyword(text, w));
  if (strong.length > 0) priority = 'urgent';
  else if (secondary.length > 0 || counts.delivery > 0) priority = 'high';
  if (!flagged) priority = 'low';

  // De-duplicate near-identical rule hits
  const seen = new Set<string>();
  const deduped = matchedRules.filter((r) => {
    if (seen.has(r)) return false;
    seen.add(r);
    return true;
  });

  return { category, priority, flagged, matchedRules: deduped };
}

export const COMPLAINT_CATEGORY_LABELS: Record<ComplaintCategory, string> = {
  delivery: 'Delivery',
  product_quality: 'Product quality',
  payment_refund: 'Payment / refund',
  service: 'Service',
  other: 'Other',
};

export const COMPLAINT_PRIORITY_LABELS: Record<ComplaintPriority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
};

export const COMPLAINT_STATUS_LABELS: Record<ComplaintStatus, string> = {
  new: 'New',
  in_progress: 'In progress',
  waiting_customer: 'Waiting for customer',
  resolved: 'Resolved',
};
