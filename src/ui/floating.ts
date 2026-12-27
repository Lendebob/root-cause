import type { InternalNode } from '@xyflow/react';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const boxOf = (n: InternalNode): Box => {
  const w = n.measured.width ?? 0;
  const h = n.measured.height ?? 0;
  return { x: n.internals.positionAbsolute.x + w / 2, y: n.internals.positionAbsolute.y + h / 2, w, h };
};

/** Where the line from the box centre toward a point leaves the box (plus padding). */
function borderPoint(b: Box, toward: { x: number; y: number }, pad: number) {
  const dx = toward.x - b.x;
  const dy = toward.y - b.y;
  if (dx === 0 && dy === 0) return { x: b.x, y: b.y };
  const tx = dx !== 0 ? (b.w / 2 + pad) / Math.abs(dx) : Number.POSITIVE_INFINITY;
  const ty = dy !== 0 ? (b.h / 2 + pad) / Math.abs(dy) : Number.POSITIVE_INFINITY;
  const t = Math.min(tx, ty);
  return { x: b.x + dx * t, y: b.y + dy * t };
}

/**
 * Straight "floating" edge between two cards: it leaves and enters wherever the centre line
 * crosses the card border, so links can point in any direction (loops included).
 * `offset` shifts the line sideways, which separates the two arrows of a two-way link.
 */
export function floatingPoints(source: InternalNode, target: InternalNode, offset = 0) {
  const s = boxOf(source);
  const t = boxOf(target);
  if (offset !== 0) {
    const len = Math.hypot(t.x - s.x, t.y - s.y) || 1;
    const ox = (-(t.y - s.y) / len) * offset;
    const oy = ((t.x - s.x) / len) * offset;
    s.x += ox;
    s.y += oy;
    t.x += ox;
    t.y += oy;
  }
  const from = borderPoint(s, t, 2);
  const to = borderPoint(t, s, 7);
  return { sx: from.x, sy: from.y, tx: to.x, ty: to.y };
}
