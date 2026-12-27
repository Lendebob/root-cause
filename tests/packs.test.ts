import { describe, expect, it } from 'vitest';
import { validatePack } from '../src/engine/validate';
import { packs } from '../src/packs';

// The pack validator: every pack must be consistent and every case solvable.
describe('packs', () => {
  it('has at least one pack', () => {
    expect(packs.length).toBeGreaterThan(0);
  });

  for (const pack of packs) {
    it(`${pack.id} is valid and solvable`, () => {
      expect(validatePack(pack)).toEqual([]);
    });
  }
});
