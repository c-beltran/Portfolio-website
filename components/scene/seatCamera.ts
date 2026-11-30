import * as THREE from 'three';
import { CAMERAS, type Vec3 } from '@/content/scene/cameras';
import { master } from '@/content/scene/framing';
import { hfov } from './transition';

/**
 * Points a camera through the seat: the full frustum is the seat's master
 * render, `view` the window cut out of it (framing.ts viewOffset, fullW × fullH px, the window at
 * x, y), plus Blender's lens shift, a fraction of the larger side (the master's width): +x right,
 * +y up. The rig and the residual's projection both use it, so they can't drift apart.
 */
export function aimSeat(
  camera: THREE.PerspectiveCamera,
  view: { fullW: number; fullH: number; x: number; y: number },
  width: number,
  height: number,
  target: Vec3 = CAMERAS.seat.target,
) {
  const seat = CAMERAS.seat;
  const { w, h } = master();
  camera.aspect = w / h;
  camera.fov = (2 * Math.atan(Math.tan(hfov(seat) / 2) / (w / h)) * 180) / Math.PI;
  const big = Math.max(view.fullW, view.fullH);
  camera.setViewOffset(
    view.fullW,
    view.fullH,
    view.x + seat.shift[0] * big,
    view.y - seat.shift[1] * big,
    width,
    height,
  );
  camera.position.set(...seat.eye);
  camera.up.set(0, 1, 0);
  camera.lookAt(...target);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
