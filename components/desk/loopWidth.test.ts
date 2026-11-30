import { describe, expect, it } from 'vitest';
import { frameWidth } from './loopWidth';

describe('frameWidth', () => {
  it('takes the smallest frame at least as wide as the screen will draw it', () => {
    expect(frameWidth(300, 1)).toBe(349);
    expect(frameWidth(500, 1)).toBe(620);
    expect(frameWidth(200, 2)).toBe(620);
  });

  it('takes the largest there is past it', () => {
    expect(frameWidth(2000, 2)).toBe(620);
  });
});
