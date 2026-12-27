import { describe, expect, it } from 'vitest';
import { edgeCurve } from '../src/ui/edgePath';

const numbers = (path: string) => path.match(/-?\d+(\.\d+)?/g)!.map(Number);

describe('edgeCurve', () => {
  it('starts at the dot and ends at the ring', () => {
    const [sx, sy, , , , , tx, ty] = numbers(edgeCurve({ sx: 100, sy: 50, tx: 300, ty: 80, clearance: 30 }).path);
    expect([sx, sy, tx, ty]).toEqual([100, 50, 300, 80]);
  });

  it('leaves and enters horizontally when the effect is to the right', () => {
    const [, sy, c1x, c1y, c2x, c2y, , ty] = numbers(edgeCurve({ sx: 0, sy: 0, tx: 200, ty: 120, clearance: 30 }).path);
    expect(c1y).toBe(sy);
    expect(c2y).toBe(ty);
    expect(c1x).toBeGreaterThan(0);
    expect(c2x).toBeLessThan(200);
  });

  it('swings below the cards for a link back to the left', () => {
    const clearance = 35;
    const curve = edgeCurve({ sx: 400, sy: 100, tx: 100, ty: 100, clearance });
    const [, , , c1y, , c2y] = numbers(curve.path);
    // The lowest point of the curve (its middle here) clears the card bottoms.
    expect(curve.labelY).toBeGreaterThan(100 + clearance);
    expect(c1y).toBeGreaterThan(100);
    expect(c2y).toBeGreaterThan(100);
  });

  it('swings above when the effect of a link back stands a little higher', () => {
    const curve = edgeCurve({ sx: 400, sy: 140, tx: 100, ty: 100, clearance: 35 });
    const [, , , c1y] = numbers(curve.path);
    expect(c1y).toBeLessThan(140);
  });

  it('runs through the gap between cards stacked one above the other', () => {
    // The cause's right edge at x 300, the effect's left edge at x 100, 200 px higher.
    const curve = edgeCurve({ sx: 300, sy: 300, tx: 100, ty: 100, clearance: 35 });
    expect(curve.labelY).toBeGreaterThan(100 + 35);
    expect(curve.labelY).toBeLessThan(300 - 35);
    expect(curve.labelX).toBeGreaterThan(100);
    expect(curve.labelX).toBeLessThan(300);
  });
});
