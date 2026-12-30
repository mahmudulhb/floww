import { describe, expect, it } from 'vitest';
import { computePricing, marginComparisonPoints } from '@/lib/calculations/pricing';
import { followUpDateStatus, leadNeedsFollowUp, leadsNeedingFollowUp, LEAD_STAGE_LABELS, pipelineBoard, winRate, wonValue } from '@/lib/calculations/leads';
import type { Lead } from '@/types';

describe('Pricing uses MARGIN, not markup (problem 3: pricing)', () => {
  it('price = cost / (1 − margin): ৳220 cost at 30% margin → ৳314.29 → rounds to 31429', () => {
    const result = computePricing({ unitVariableCost: 22000, fixedCosts: 1200000, targetMarginPct: 30, plannedVolume: null });
    expect(result.suggestedPrice).toBe(Math.round(22000 / 0.7)); // 31429 minor = ৳314.29
    expect(result.contributionPerUnit).toBe(result.suggestedPrice! - 22000);
  });

  it('differs from markup (markup would give ৳286, margin gives ৳314.29)', () => {
    const result = computePricing({ unitVariableCost: 22000, fixedCosts: 0, targetMarginPct: 30, plannedVolume: null });
    expect(result.suggestedPrice).not.toBe(Math.round(22000 * 1.3)); // 28600 — that would be markup
    expect(result.suggestedPrice).toBe(31429);
  });

  it('break-even units use ceiling', () => {
    // contribution 9429, fixed 12000 → 1.27 → 2 units
    const result = computePricing({ unitVariableCost: 22000, fixedCosts: 12000, targetMarginPct: 30, plannedVolume: null });
    expect(result.breakEvenUnits).toBe(2);
    expect(result.breakEvenRevenue).toBe(2 * result.suggestedPrice!);
  });

  it('break-even matches the worked example: ৳12,000 fixed, ৳500 price, ৳220? no — exact case 40 units', () => {
    // cost 300 (30000), margin 40% → price 500 (50000), contribution 20000,
    // fixed ৳12,000 (1200000) → 60 units
    const result = computePricing({ unitVariableCost: 30000, fixedCosts: 1200000, targetMarginPct: 40, plannedVolume: null });
    expect(result.suggestedPrice).toBe(50000);
    expect(result.breakEvenUnits).toBe(60);
  });

  it('rejects margin ≥ 100% and negative margin', () => {
    expect(computePricing({ unitVariableCost: 10000, fixedCosts: 0, targetMarginPct: 100, plannedVolume: null }).errors.margin).toBeDefined();
    expect(computePricing({ unitVariableCost: 10000, fixedCosts: 0, targetMarginPct: 150, plannedVolume: null }).errors.margin).toBeDefined();
    expect(computePricing({ unitVariableCost: 10000, fixedCosts: 0, targetMarginPct: -5, plannedVolume: null }).errors.margin).toBeDefined();
  });

  it('does not compute break-even when contribution ≤ 0', () => {
    const result = computePricing({ unitVariableCost: 50000, fixedCosts: 100000, targetMarginPct: 0, plannedVolume: null });
    expect(result.contributionPerUnit).toBe(0);
    expect(result.breakEvenUnits).toBeNull();
    expect(result.errors.contribution).toMatch(/contribution/i);
  });

  it('planned-volume profit/loss is correct', () => {
    // contribution 20000, volume 100 → 2,000,000 − fixed 1,200,000 = profit 800,000
    const profit = computePricing({ unitVariableCost: 30000, fixedCosts: 1200000, targetMarginPct: 40, plannedVolume: 100 });
    expect(profit.profitAtPlannedVolume).toBe(800000);
    // volume 40 → 800,000 − 1,200,000 = −400,000 loss
    const loss = computePricing({ unitVariableCost: 30000, fixedCosts: 1200000, targetMarginPct: 40, plannedVolume: 40 });
    expect(loss.profitAtPlannedVolume).toBe(-400000);
  });

  it('comparison strip returns 20/30/40% points', () => {
    const points = marginComparisonPoints({ unitVariableCost: 22000, fixedCosts: 1200000, plannedVolume: null });
    expect(points.map((p) => p.marginPct)).toEqual([20, 30, 40]);
    expect(points[0].price).toBe(Math.round(22000 / 0.8));
  });
});

describe('Lead follow-up logic (problem 4: sales)', () => {
  const today = '2026-12-27';

  it('overdue when follow-up date is before today', () => {
    expect(followUpDateStatus('2026-12-20', today)).toBe('overdue');
  });

  it('due today when follow-up date equals today', () => {
    expect(followUpDateStatus('2026-12-27', today)).toBe('due_today');
  });

  it('scheduled when in the future, none when absent', () => {
    expect(followUpDateStatus('2026-12-30', today)).toBe('scheduled');
    expect(followUpDateStatus(null, today)).toBe('none');
  });

  it('won/lost leads never need follow-up', () => {
    const won = { stage: 'won' as const, nextFollowUpDate: '2026-12-01' };
    const lost = { stage: 'lost' as const, nextFollowUpDate: '2026-12-01' };
    expect(leadNeedsFollowUp(won, today)).toBe(false);
    expect(leadNeedsFollowUp(lost, today)).toBe(false);
    expect(leadFollowUpStatusFor(won)).toBe('none');
  });

  it('active lead with overdue date needs follow-up', () => {
    const lead = { stage: 'new' as const, nextFollowUpDate: '2026-12-25' };
    expect(leadNeedsFollowUp(lead, today)).toBe(true);
  });

  it('dashboard lead alerts match records: filters overdue + due-today, excludes won/lost', () => {
    const leads = [
      { stage: 'new' as const, nextFollowUpDate: '2026-12-25' },
      { stage: 'contacted' as const, nextFollowUpDate: '2026-12-27' },
      { stage: 'won' as const, nextFollowUpDate: '2026-12-01' },
      { stage: 'qualified' as const, nextFollowUpDate: '2027-01-05' },
      { stage: 'proposal' as const, nextFollowUpDate: null },
    ];
    const needing = leadsNeedingFollowUp(leads, today);
    expect(needing).toHaveLength(2);
    expect(needing.map((l) => l.nextFollowUpDate)).toEqual(['2026-12-25', '2026-12-27']);
  });

  it('won value sums only won leads', () => {
    const value = wonValue([
      { stage: 'won' as const, potentialValue: 1500000 },
      { stage: 'proposal' as const, potentialValue: 6000000 },
      { stage: 'won' as const, potentialValue: 500000 },
    ]);
    expect(value.wonCount).toBe(2);
    expect(value.wonValueMinor).toBe(2000000);
  });

  function leadFollowUpStatusFor(lead: { stage: 'won' | 'lost'; nextFollowUpDate: string | null }) {
    return leadNeedsFollowUp(lead, today) ? 'overdue' : 'none';
  }
});

describe('Pipeline board (kanban columns)', () => {
  const mk = (name: string, stage: Lead['stage'], potentialValue: number | null): Lead => ({
    id: `l-${name}` as never,
    workspaceId: 'ws' as never,
    name,
    business: null,
    contactDetail: '01700-000000',
    source: 'referral' as never,
    potentialValue,
    stage,
    notes: null,
    nextFollowUpDate: null,
    lastContactedAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  });

  it('returns one column per stage in canonical order', () => {
    const board = pipelineBoard([mk('A', 'new', 100000), mk('B', 'won', 500000)]);
    expect(board.map((c) => c.label)).toEqual(Object.values(LEAD_STAGE_LABELS));
    expect(board[0].stage).toBe('new');
    expect(board[5].stage).toBe('lost');
  });

  it('groups leads by stage and sums potential value per column', () => {
    const board = pipelineBoard([
      mk('Rahim', 'new', 100000),
      mk('Karim', 'new', 250000),
      mk('Selina', 'qualified', 600000),
      mk('Nusrat', 'won', 1500000),
      mk('Amin', 'new', null),
    ]);
    const newCol = board.find((c) => c.stage === 'new')!;
    const wonCol = board.find((c) => c.stage === 'won')!;
    const lostCol = board.find((c) => c.stage === 'lost')!;
    expect(newCol.count).toBe(3);
    expect(newCol.valueMinor).toBe(350000); // null potential counts as 0
    expect(newCol.leads.map((l) => l.name)).toEqual(['Amin', 'Karim', 'Rahim']); // sorted by name
    expect(wonCol.count).toBe(1);
    expect(wonCol.valueMinor).toBe(1500000);
    expect(lostCol.leads).toEqual([]);
  });

  it('empty input still yields all six columns with zeros', () => {
    const board = pipelineBoard([]);
    expect(board).toHaveLength(6);
    expect(board.every((c) => c.count === 0 && c.valueMinor === 0 && c.leads.length === 0)).toBe(true);
  });
});

describe('Win rate (sales stat card)', () => {
  it('is won ÷ (won + lost), rounded to whole percent', () => {
    expect(winRate([{ stage: 'won' }, { stage: 'won' }, { stage: 'lost' }, { stage: 'new' }])).toBe(67); // 2/3
    expect(winRate([{ stage: 'won' }, { stage: 'lost' }, { stage: 'lost' }, { stage: 'lost' }])).toBe(25); // 1/4
    expect(winRate([{ stage: 'won' }, { stage: 'won' }])).toBe(100);
    expect(winRate([{ stage: 'lost' }])).toBe(0);
  });

  it('ignores open leads entirely — they are not closed deals', () => {
    expect(winRate([{ stage: 'new' }, { stage: 'contacted' }, { stage: 'qualified' }, { stage: 'proposal' }])).toBeNull();
  });

  it('returns null when nothing has closed yet (never a fake 0%)', () => {
    expect(winRate([])).toBeNull();
  });
});
