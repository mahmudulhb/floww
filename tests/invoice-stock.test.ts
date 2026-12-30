import { describe, expect, it } from 'vitest';
import { invoiceStockDeltas, validateInvoiceStock } from '@/lib/calculations/stock';

/**
 * Invoice-driven stock deduction: the net deltas a sent invoice applies to
 * inventory, and the sufficiency guard that refuses to send an invoice the
 * shelf cannot cover. Pure functions — the data clients and the form both
 * build on these.
 */

const line = (productId: string, quantity: number) => ({ productId, quantity });

describe('invoiceStockDeltas', () => {
  it('a new sent invoice deducts each product line', () => {
    expect(invoiceStockDeltas([], [line('p1', 5), line('p2', 2)])).toEqual([
      { productId: 'p1', delta: -5 },
      { productId: 'p2', delta: -2 },
    ]);
  });

  it('duplicate lines of the same product are summed', () => {
    expect(invoiceStockDeltas([], [line('p1', 3), line('p1', 4)])).toEqual([{ productId: 'p1', delta: -7 }]);
  });

  it('custom (no-product) lines never touch stock', () => {
    expect(invoiceStockDeltas([], [{ productId: '', quantity: 9 }, line('p1', 1)])).toEqual([
      { productId: 'p1', delta: -1 },
    ]);
  });

  it('editing a sent invoice yields the NET change (reduce → return stock)', () => {
    const before = [line('p1', 10)];
    const after = [line('p1', 6)];
    expect(invoiceStockDeltas(before, after)).toEqual([{ productId: 'p1', delta: 4 }]);
  });

  it('raising a sent line deducts only the difference', () => {
    expect(invoiceStockDeltas([line('p1', 3)], [line('p1', 5)])).toEqual([{ productId: 'p1', delta: -2 }]);
  });

  it('removing a product line returns its full quantity', () => {
    expect(invoiceStockDeltas([line('p1', 8)], [])).toEqual([{ productId: 'p1', delta: 8 }]);
  });

  it('swapping products nets out to one movement per product', () => {
    expect(invoiceStockDeltas([line('p1', 2)], [line('p2', 2)])).toEqual([
      { productId: 'p2', delta: -2 },
      { productId: 'p1', delta: 2 },
    ]);
  });

  it('no change produces no movements', () => {
    expect(invoiceStockDeltas([line('p1', 5)], [line('p1', 5)])).toEqual([]);
  });
});

describe('validateInvoiceStock', () => {
  const products = [
    { id: 'p1', name: 'Kantha Throw', currentStock: 10, unitLabel: 'pcs' },
    { id: 'p2', name: 'Jute Runner', currentStock: 0, unitLabel: 'pcs' },
    { id: 'p3', name: 'Loose Rice', currentStock: 4.5, unitLabel: 'kg' },
  ];

  it('accepts lines that fit the shelf', () => {
    expect(validateInvoiceStock([line('p1', 10)], products, false)).toBeNull();
  });

  it('names the product and quantities when stock is short', () => {
    expect(validateInvoiceStock([line('p1', 12)], products, false)).toMatch(/Kantha Throw/);
    expect(validateInvoiceStock([line('p1', 12)], products, false)).toMatch(/only 10 pcs left/);
    expect(validateInvoiceStock([line('p1', 12)], products, false)).toMatch(/needs 12/);
  });

  it('rejects any positive quantity of an out-of-stock product', () => {
    expect(validateInvoiceStock([line('p2', 1)], products, false)).toMatch(/Jute Runner/);
  });

  it('handles fractional kg quantities', () => {
    expect(validateInvoiceStock([line('p3', 5)], products, false)).toMatch(/only 4.5 kg left/);
    expect(validateInvoiceStock([line('p3', 4.5)], products, false)).toBeNull();
  });

  it('sums multiple lines of the same product before judging', () => {
    expect(validateInvoiceStock([line('p1', 6), line('p1', 6)], products, false)).toMatch(/Kantha Throw/);
    expect(validateInvoiceStock([line('p1', 5), line('p1', 5)], products, false)).toBeNull();
  });

  it('an edited sent invoice judges only the NET change', () => {
    // 10 on the shelf, 6 already committed to this invoice → raising to 8 needs 2 more.
    const shelfAfterCommit = { id: 'p1', name: 'Kantha Throw', currentStock: 4, unitLabel: 'pcs' };
    expect(validateInvoiceStock([line('p1', 8)], [shelfAfterCommit], false, [line('p1', 6)])).toBeNull();
    expect(validateInvoiceStock([line('p1', 11)], [shelfAfterCommit], false, [line('p1', 6)])).toMatch(/Kantha Throw/);
  });

  it('returning stock is always allowed (shrinking a sent line)', () => {
    const shelf = { id: 'p1', name: 'Kantha Throw', currentStock: 14, unitLabel: 'pcs' };
    expect(validateInvoiceStock([line('p1', 4)], [shelf], false, [line('p1', 6)])).toBeNull();
  });

  it('the negative-stock policy short-circuits every check', () => {
    expect(validateInvoiceStock([line('p2', 100)], products, true)).toBeNull();
  });

  it('unknown product ids are left to the database guard', () => {
    expect(validateInvoiceStock([line('ghost', 5)], products, false)).toBeNull();
  });
});
