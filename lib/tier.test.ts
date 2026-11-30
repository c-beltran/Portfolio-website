import { describe, expect, it, vi } from 'vitest';
import { forcedTier, hasWebGL2 } from './tier';

describe('forcedTier', () => {
  it('forces the live scene with ?tier=2', () => {
    expect(forcedTier('?tier=2')).toBe(2);
    expect(forcedTier('?utm_source=x&tier=2')).toBe(2);
  });

  it.each(['', '?tier=1', '?tier=2x', '?tier=', '?xtier=2'])('ignores %j', (search) => {
    expect(forcedTier(search)).toBeNull();
  });
});

describe('hasWebGL2', () => {
  const doc = (getContext: () => unknown) =>
    ({ createElement: () => ({ getContext }) }) as unknown as Pick<Document, 'createElement'>;

  it('asks for a WebGL2 context, then lets it go at once', () => {
    const loseContext = vi.fn();
    const ok = hasWebGL2(doc(() => ({ getExtension: () => ({ loseContext }) })));
    expect(ok).toBe(true);
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it('is false without one, or when asking throws', () => {
    expect(hasWebGL2(doc(() => null))).toBe(false);
    expect(
      hasWebGL2(
        doc(() => {
          throw new Error('blocked');
        }),
      ),
    ).toBe(false);
  });
});
