import { describe, expect, it } from 'vitest';
import { stockStatus, suggestedReorderQty, validateStockAdjustment, stockValueAtCost } from '@/lib/calculations/stock';
import { classifyMessage } from '@/lib/calculations/complaints';

describe('Stock status (problem 2: inventory)', () => {
  it('out of stock when current ≤ 0', () => {
    expect(stockStatus(0, 10)).toBe('out_of_stock');
    expect(stockStatus(-2, 10)).toBe('out_of_stock');
  });

  it('low stock when 0 < current ≤ reorder level', () => {
    expect(stockStatus(10, 10)).toBe('low_stock');
    expect(stockStatus(1, 10)).toBe('low_stock');
  });

  it('in stock when above reorder level', () => {
    expect(stockStatus(11, 10)).toBe('in_stock');
    expect(stockStatus(42, 15)).toBe('in_stock');
  });
});

describe('reorder suggestion', () => {
  it('suggests max(reorder × 2 − current, reorder)', () => {
    expect(suggestedReorderQty(8, 10)).toBe(12); // 20 − 8
    expect(suggestedReorderQty(0, 12)).toBe(24);
    expect(suggestedReorderQty(30, 10)).toBe(10); // buffer already healthy → reorder level
  });
});

describe('stock adjustment guard', () => {
  it('blocks stock-outs below zero unless explicitly allowed', () => {
    expect(validateStockAdjustment(5, -6, false)).toMatch(/not enough stock/i);
    expect(validateStockAdjustment(5, -6, true)).toBeNull();
    expect(validateStockAdjustment(5, -5, false)).toBeNull();
    expect(validateStockAdjustment(5, 0, false)).toMatch(/must not be zero/i);
  });
});

describe('stock value', () => {
  it('sums stock × unit cost in minor units', () => {
    expect(
      stockValueAtCost([
        { currentStock: 2, unitCost: 10000 },
        { currentStock: 1.5, unitCost: 20000 },
      ]),
    ).toBe(50000);
  });
});

describe('transparent complaint classifier (problem 5: customer care)', () => {
  it('flags a delivery complaint and explains why', () => {
    const result = classifyMessage('I paid three days ago but my order still has not arrived.');
    expect(result.category).toBe('delivery');
    expect(result.flagged).toBe(true);
    expect(result.matchedRules.length).toBeGreaterThan(0);
    expect(result.matchedRules.some((r) => r.toLowerCase().includes('not arrived'))).toBe(true);
  });

  it('classifies product quality language', () => {
    const result = classifyMessage('The cushion cover arrived torn and the print is smudged. Poor quality.');
    expect(result.category).toBe('product_quality');
    expect(result.flagged).toBe(true);
  });

  it('classifies payment/refund language', () => {
    const result = classifyMessage('I sent the bKash payment last week but got no receipt.');
    expect(result.category).toBe('payment_refund');
    expect(result.flagged).toBe(true);
  });

  it('classifies service language', () => {
    const result = classifyMessage('Called twice and got no reply. Disappointing service.');
    expect(result.category).toBe('service');
  });

  it('neutral feedback is not flagged and gets low priority', () => {
    const result = classifyMessage('Loved the new jute runners! Do you plan larger sizes?');
    expect(result.flagged).toBe(false);
    expect(result.priority).toBe('low');
  });

  it('escalates priority on urgent language', () => {
    const result = classifyMessage('This is unacceptable. Deliver my parcel immediately or I take legal action.');
    expect(result.priority).toBe('urgent');
  });

  it('escalates on inflected escalation words — "urgently" must not read as Low', () => {
    // The seed's Ayesha Siddiqua complaint ("Please help urgently.") is Urgent;
    // the classifier must reach the same verdict for the same wording.
    const result = classifyMessage('The parcel was delivered to the wrong address and nobody is responding on the phone. Please help urgently.');
    expect(result.flagged).toBe(true);
    expect(result.priority).toBe('urgent');
    expect(classifyMessage('I am angrily writing about this order').priority).toBe('urgent');
  });

  it('unknown message falls back to Other', () => {
    const result = classifyMessage('Hello, what are your opening hours?');
    expect(result.category).toBe('other');
  });
});
