/**
 * The preview flag: `?tier=2` forces the live scene over the still. Until capability
 * detection replaces it, no visitor loads three.js without asking.
 */
export function forcedTier(search: string): 2 | null {
  return new URLSearchParams(search).get('tier') === '2' ? 2 : null;
}

/** Whether this browser can draw the live scene. The probe's context is let go at once: a browser keeps only a few. */
export function hasWebGL2(doc: Pick<Document, 'createElement'> = document): boolean {
  try {
    const gl = doc.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}
