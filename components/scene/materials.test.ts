import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bakedMaterial, setOpenedBake } from './materials';

const tex = () => new THREE.Texture();

describe('bakedMaterial', () => {
  it("gives a mover's material the dim uniform when asked", () => {
    const t = new THREE.Texture();
    const m = bakedMaterial(t, t, { opened: true, dim: true });
    expect(m.uniforms.dim?.value).toBe(0);
    expect(m.fragmentShader).toContain('uniform float dim;');
  });

  it('is the plain baked shader by default', () => {
    const m = bakedMaterial(tex(), tex());
    expect(Object.keys(m.uniforms).sort()).toEqual(['day', 'fade', 'lamp']);
  });

  it('adds the reflection probe when given one', () => {
    const m = bakedMaterial(tex(), tex(), { probe: [tex(), tex()], gloss: tex(), strength: 0.5 });
    for (const u of ['probeDay', 'probeLamp', 'gloss', 'strength', 'fade']) {
      expect(m.uniforms).toHaveProperty(u);
    }
    expect(m.uniforms.strength!.value).toBe(0.5);
  });

  it('reflects by mode: the lamp strength defaults to none', () => {
    const m = bakedMaterial(tex(), tex(), { probe: [tex(), tex()], gloss: tex(), strength: 2 });
    expect(m.uniforms.strengthLamp!.value).toBe(0);
    const lit = bakedMaterial(tex(), tex(), { probe: [tex(), tex()], strengthLamp: 0.5 });
    expect(lit.uniforms.strengthLamp!.value).toBe(0.5);
  });
});

describe('the residual (the live seat matches the still)', () => {
  const t = () => new THREE.Texture();
  it('adds the residual uniforms, weight 1 by default', () => {
    const m = bakedMaterial(t(), t(), {
      residual: { day: t(), lamp: t(), viewProj: new THREE.Matrix4() },
    });
    for (const k of ['residualDay', 'residualLamp', 'seatViewProj', 'residualWeight'])
      expect(m.uniforms).toHaveProperty(k);
    expect(m.uniforms.residualWeight!.value).toBe(1);
    expect(m.fragmentShader).toContain('residual');
  });

  it('works with the probe too', () => {
    const m = bakedMaterial(t(), t(), {
      probe: [t(), t()],
      residual: { day: t(), lamp: t(), viewProj: new THREE.Matrix4(), weight: 0.5 },
    });
    expect(m.uniforms.residualWeight!.value).toBe(0.5);
    expect(m.uniforms).toHaveProperty('probeDay');
  });

  it('clamps to the master edge instead of stopping there (no seam when the glance looks past it)', () => {
    const m = bakedMaterial(t(), t(), {
      residual: { day: t(), lamp: t(), viewProj: new THREE.Matrix4() },
    });
    expect(m.fragmentShader).toContain('clamp(clip.xy / clip.w * 0.5 + 0.5, 0.0, 1.0)');
    expect(m.fragmentShader).not.toContain('greaterThan(uv');
  });

  it('leaves the shader alone without it', () => {
    expect(bakedMaterial(t(), t()).fragmentShader).not.toContain('residual');
  });
});

describe('coming forward: the dim and the opened bake', () => {
  const t = () => new THREE.Texture();

  it('adds dim and openMix only when asked for', () => {
    const plain = bakedMaterial(t(), t());
    expect(plain.uniforms).not.toHaveProperty('dim');
    expect(plain.uniforms).not.toHaveProperty('openMix');
    const m = bakedMaterial(t(), t(), { dim: true, opened: true });
    expect(m.uniforms.dim!.value).toBe(0);
    expect(m.uniforms.openMix!.value).toBe(0);
    for (const u of ['openDay', 'openLamp']) expect(m.uniforms).toHaveProperty(u);
  });

  it('starts the opened bake black, 1×1, until it loads', () => {
    const m = bakedMaterial(t(), t(), { opened: true });
    const img = (m.uniforms.openDay!.value as THREE.DataTexture).image;
    expect([img.width, img.height]).toEqual([1, 1]);
  });

  it('at dim 0 and openMix 0 the output is the rest bake, untouched', () => {
    const m = bakedMaterial(t(), t(), { dim: true, opened: true });
    // the opened bake mixes in by openMix after the day/lamp fade; the dim scales by DIM_LEVEL
    expect(m.fragmentShader).toContain(
      'vec4 opened = mix(texture2D(openDay, vUv), texture2D(openLamp, vUv), fade);',
    );
    expect(m.fragmentShader).toContain('base = mix(base, opened, openMix);');
    // in sRGB, as CSS brightness() scales the Tier 1 still: the two dims look the same
    expect(m.fragmentShader).toContain(
      'base.rgb = sRGBTransferEOTF(vec4(sRGBTransferOETF(base).rgb * (1.0 - 0.55 * dimHere), 1.0)).rgb;',
    );
  });

  it('keeps a hole in the dim for a lean-in only with dim, and none for a zero rect', () => {
    const plain = bakedMaterial(t(), t());
    expect(plain.uniforms).not.toHaveProperty('dimClear');
    expect(plain.uniforms).not.toHaveProperty('dimFeather');
    const m = bakedMaterial(t(), t(), { dim: true });
    expect((m.uniforms.dimClear!.value as THREE.Vector4).toArray()).toEqual([0, 0, 0, 0]);
    expect(m.uniforms.dimFeather!.value).toBe(0);
    expect(m.fragmentShader).toContain('uniform vec4 dimClear;');
    // the hole opens and closes with its lean-in's travel, never all at once
    expect(m.uniforms.dimClearK!.value).toBe(0);
    expect(m.fragmentShader).toContain('dimHere *= 1.0 - dimClearK * clearAt(gl_FragCoord.xy);');
    // a zero-area rect skips the hole: the whole frame dims
    expect(m.fragmentShader).toContain(
      'if (dimClear.z <= dimClear.x || dimClear.w <= dimClear.y) return 0.0;',
    );
  });

  it('decodes a video from sRGB in the shader (three uploads video textures linear)', () => {
    const m = bakedMaterial(t(), t(), { opened: true });
    expect(m.uniforms.openDecode!.value).toBe(0);
    const video = Object.assign(t(), { isVideoTexture: true });
    setOpenedBake(m, video, video);
    expect(m.uniforms.openDecode!.value).toBe(1);
    expect(m.fragmentShader).toContain('if (openDecode > 0.5) opened = sRGBTransferEOTF(opened);');
    setOpenedBake(m, t(), t());
    expect(m.uniforms.openDecode!.value).toBe(0);
  });

  it('leaves the shader alone without them', () => {
    const f = bakedMaterial(t(), t()).fragmentShader;
    expect(f).not.toContain('openMix');
    expect(f).not.toContain('dim');
  });
});

describe("the window's weather and the room's light", () => {
  const t = () => new THREE.Texture();

  it('lays the weather over the sky bake, inside its patch, by weatherMix', () => {
    const m = bakedMaterial(t(), t(), { weather: true });
    expect(m.uniforms.weatherMix!.value).toBe(0);
    expect(m.uniforms).toHaveProperty('weatherMap');
    expect((m.uniforms.weatherRect!.value as THREE.Vector4).toArray()).toEqual([0, 0, 1, 1]);
    expect(m.fragmentShader).toContain(
      'base = mix(base, texture2D(weatherMap, wl), weatherMix * inW);',
    );
  });

  it('moonlights the sky bake under the weather, as the still does before the weather arrives', () => {
    const m = bakedMaterial(t(), t(), { weather: true });
    expect(m.uniforms.moonK!.value).toBe(0);
    expect((m.uniforms.moonRgb!.value as THREE.Vector3).toArray()).toEqual([1, 1, 1]);
    const f = m.fragmentShader;
    const moon = f.indexOf('mix(vec3(1.0), moonRgb, moonK)');
    expect(moon).toBeGreaterThan(-1);
    expect(moon).toBeLessThan(f.indexOf('texture2D(weatherMap, wl)'));
  });

  it('adds the light uniforms, all at no effect', () => {
    const m = bakedMaterial(t(), t(), { light: true });
    for (const u of [
      'tintRgb',
      'tintK',
      'tintSide',
      'tintFar',
      'moonK',
      'moonRgb',
      'poolK',
      'poolAt',
      'poolR',
      'poolRgb',
      'lightViewProj',
    ])
      expect(m.uniforms, u).toHaveProperty(u);
    expect([m.uniforms.tintK!.value, m.uniforms.moonK!.value, m.uniforms.poolK!.value]).toEqual([
      0, 0, 0,
    ]);
    expect(m.vertexShader).toContain('vWorld');
  });

  it('lights in the order the still does: moon, then tint, then the pool, then the dim', () => {
    const f = bakedMaterial(t(), t(), { light: true, dim: true }).fragmentShader;
    const at = (s: string) => {
      const i = f.indexOf(s);
      expect(i, s).toBeGreaterThan(-1);
      return i;
    };
    expect(at('mix(vec3(1.0), moonRgb, moonK)')).toBeLessThan(
      at('mix(vec3(1.0), tintHere, tintK)'),
    );
    expect(at('mix(vec3(1.0), tintHere, tintK)')).toBeLessThan(
      at('s = 1.0 - (1.0 - s) * (1.0 - pool);'),
    );
    expect(at('s = 1.0 - (1.0 - s) * (1.0 - pool);')).toBeLessThan(at('float dimHere = dim;'));
  });

  it('keeps the screens out of the light along their outlines (three quads, none by default)', () => {
    const m = bakedMaterial(t(), t(), { light: true });
    const keep = m.uniforms.lightKeep!.value as THREE.Vector2[];
    expect(keep).toHaveLength(12);
    expect(keep.every((v) => v.length() === 0)).toBe(true);
    expect(m.uniforms.keepK!.value).toBe(1);
    expect(m.fragmentShader).toContain('uniform vec2 lightKeep[12];');
    const f = m.fragmentShader;
    expect(f.indexOf('keep *= keepK;')).toBeGreaterThan(0);
    expect(f.indexOf('keep *= keepK;')).toBeLessThan(
      f.indexOf('base.rgb = mix(sRGBTransferEOTF(vec4(s, 1.0)).rgb, base.rgb, keep);'),
    );
  });

  it('shows what is open day-lit: viewK blends to the plain day bake, after the light, before the dim', () => {
    const m = bakedMaterial(t(), t(), { light: true, dim: true, opened: true });
    expect(m.uniforms.viewK!.value).toBe(0);
    expect(m.uniforms.viewLean!.value).toBe(0);
    const f = m.fragmentShader;
    expect(f).toContain('vec4 plain = texture2D(day, vUv);');
    // a lean-in is day-lit inside the dim's hole, as far as it has travelled, whatever rests there;
    // the larger of the two wins, so an object closing as a lean-in opens never jumps
    expect(f).toContain('viewHere = max(viewHere, viewLean * clearAt(gl_FragCoord.xy));');
    const blend = f.indexOf('base.rgb = mix(base.rgb, plain.rgb, viewHere);');
    expect(blend).toBeGreaterThan(f.indexOf('keep *= keepK;'));
    expect(blend).toBeLessThan(f.indexOf('float dimHere = dim;'));
  });

  it("gives the screens a lean-in's daylight without the room's light", () => {
    const m = bakedMaterial(t(), t(), { dim: true, view: true });
    expect(m.uniforms.viewK!.value).toBe(0);
    expect(m.uniforms.viewLean!.value).toBe(0);
    const f = m.fragmentShader;
    expect(f).not.toContain('tintK');
    const blend = f.indexOf('base.rgb = mix(base.rgb, plain.rgb, viewHere);');
    expect(blend).toBeGreaterThan(-1);
    expect(blend).toBeLessThan(f.indexOf('float dimHere = dim;'));
  });

  it('leaves the shader alone without them', () => {
    const f = bakedMaterial(t(), t()).fragmentShader;
    expect(f).not.toContain('weatherMap');
    expect(f).not.toContain('tintK');
  });
});
