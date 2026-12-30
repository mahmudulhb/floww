/**
 * Pricing business logic — pure functions, unit tested.
 *
 * IMPORTANT: uses **margin**, not markup.
 *   margin  = (price − cost) / price      → price = cost / (1 − margin)
 *   markup  = (price − cost) / cost       → NOT used here
 *
 * All money values are integer minor units.
 */

export interface PricingInput {
  unitVariableCost: number; // minor units
  fixedCosts: number; // minor units
  targetMarginPct: number; // 0–100
  plannedVolume: number | null;
}

export interface PricingResult {
  /** null when input is invalid */
  suggestedPrice: number | null;
  contributionPerUnit: number | null;
  /** null when contribution ≤ 0 or inputs invalid */
  breakEvenUnits: number | null;
  breakEvenRevenue: number | null;
  /** null when no planned volume given or inputs invalid */
  profitAtPlannedVolume: number | null;
  /** Human-readable validation errors per field. */
  errors: PricingErrors;
}

export interface PricingErrors {
  cost?: string;
  fixedCosts?: string;
  margin?: string;
  plannedVolume?: string;
  contribution?: string;
}

export function computePricing(input: PricingInput): PricingResult {
  const errors: PricingErrors = {};
  const { unitVariableCost, fixedCosts, targetMarginPct, plannedVolume } = input;

  if (!Number.isFinite(unitVariableCost) || unitVariableCost < 0) {
    errors.cost = 'Enter a valid unit variable cost.';
  }
  if (!Number.isFinite(fixedCosts) || fixedCosts < 0) {
    errors.fixedCosts = 'Enter a valid fixed cost amount.';
  }
  if (!Number.isFinite(targetMarginPct) || targetMarginPct < 0 || targetMarginPct >= 100) {
    errors.margin = 'Target margin must be between 0% and 99%.';
  }
  if (plannedVolume !== null && (!Number.isFinite(plannedVolume) || plannedVolume < 0)) {
    errors.plannedVolume = 'Planned sales volume must be zero or more.';
  }

  const invalid = Object.keys(errors).length > 0;
  if (invalid || errors.margin) {
    return {
      suggestedPrice: null,
      contributionPerUnit: null,
      breakEvenUnits: null,
      breakEvenRevenue: null,
      profitAtPlannedVolume: null,
      errors,
    };
  }

  const price = Math.round(unitVariableCost / (1 - targetMarginPct / 100));
  const contribution = price - unitVariableCost;

  if (contribution <= 0) {
    return {
      suggestedPrice: price,
      contributionPerUnit: contribution,
      breakEvenUnits: null,
      breakEvenRevenue: null,
      profitAtPlannedVolume:
        plannedVolume !== null ? Math.round(contribution * plannedVolume - fixedCosts) : null,
      errors: {
        ...errors,
        contribution:
          'Contribution per unit is zero or negative — the selling price does not cover the variable cost. Lower the target margin or raise the price.',
      },
    };
  }

  const breakEvenUnits = Math.ceil(fixedCosts / contribution);
  const breakEvenRevenue = breakEvenUnits * price;

  return {
    suggestedPrice: price,
    contributionPerUnit: contribution,
    breakEvenUnits,
    breakEvenRevenue,
    profitAtPlannedVolume: plannedVolume !== null ? Math.round(contribution * plannedVolume - fixedCosts) : null,
    errors,
  };
}

/**
 * Plain-language explanation of the break-even result, e.g.
 * "To cover ৳12,000 in fixed costs, you need to sell at least 40 units at ৳500 each."
 * The caller supplies pre-formatted currency strings so this stays pure.
 */
export function explainBreakEven(params: {
  breakEvenUnits: number | null;
  suggestedPrice: number | null;
  fixedCostsFormatted: string;
  priceFormatted: string;
  unitLabel: string;
}): string | null {
  const { breakEvenUnits, suggestedPrice, fixedCostsFormatted, priceFormatted, unitLabel } = params;
  if (breakEvenUnits === null || suggestedPrice === null) return null;
  return `To cover ${fixedCostsFormatted} in fixed costs, you need to sell at least ${breakEvenUnits} ${unitLabel} at ${priceFormatted} each.`;
}

/** Comparison points used by the scenario comparison strip (20% / 30% / 40%). */
export function marginComparisonPoints(input: Omit<PricingInput, 'targetMarginPct'>): Array<{
  marginPct: number;
  price: number | null;
  breakEvenUnits: number | null;
}> {
  return [20, 30, 40].map((marginPct) => {
    const result = computePricing({ ...input, targetMarginPct: marginPct });
    return { marginPct, price: result.suggestedPrice, breakEvenUnits: result.breakEvenUnits };
  });
}
