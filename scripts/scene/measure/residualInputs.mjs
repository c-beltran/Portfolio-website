// What the residual (residual.mjs) was captured against: the live scene (its model and every bake
// but the residual itself) and the Tier 1 stills. A re-render or re-bake changes these, and the
// residual must then be captured again, or it paints the old scene's differences over the new one.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const RESIDUAL_STAMP = 'content/scene/residual-inputs.json';

export function residualInputs() {
  const bake = readdirSync('public/scene/bake')
    .filter((f) => f.endsWith('.webp') && !f.startsWith('residual-'))
    .map((f) => join('public/scene/bake', f));
  const stills = readdirSync('public/stills')
    .filter((f) => f.startsWith('seat-') && f.endsWith('.webp'))
    .map((f) => join('public/stills', f));
  return ['public/scene/scene.glb', 'public/scene/movers.glb', ...bake, ...stills].sort();
}

/** One sha256 over the inputs' names and contents. */
export function residualInputsHash() {
  const h = createHash('sha256');
  for (const f of residualInputs()) h.update(f).update('\0').update(readFileSync(f));
  return h.digest('hex');
}
