import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RESIDUAL_STAMP, residualInputsHash } from './residualInputs.mjs';

describe('the residual', () => {
  it('was captured against the scene and the stills on show (else recapture it with residual.mjs)', () => {
    expect(existsSync(RESIDUAL_STAMP)).toBe(true);
    const stamp = JSON.parse(readFileSync(RESIDUAL_STAMP, 'utf8'));
    expect(stamp.inputs).toBe(residualInputsHash());
  });
});
