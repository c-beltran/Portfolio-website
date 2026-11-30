import * as THREE from 'three';
import type { Vec3 } from '@/content/scene/cameras';

/** A mover pivot's pose in three's world axes; the quaternion is three's (x, y, z, w). */
export type Pose = { position: Vec3; quaternion: [number, number, number, number] };

type Present = {
  /** The seat's eye and view axis the canonical pose was made for (opened-poses.json). */
  eye: Vec3;
  forward: Vec3;
  /** The opened render's pose: d0 along forward, turned to show the object (opened-poses.json). */
  canonical: Pose;
  d0: number;
  /** The render's crop height over its focal length (opened-art.json): its angular height. */
  theta: number;
  /** Unit ray from the eye through the centre of the art box (.opened__art), world axes. */
  ray: Vec3;
  /** That box's height, and the live camera's focal length, in the same pixels. */
  artHeightPx: number;
  focalPx: number;
};

/**
 * Where an object stands when it has come forward: the canonical pose,
 * turned about the eye from the view axis onto the ray through the panel's slot, and moved along
 * that ray until it is as tall on screen as the art box (the render's angular height, scaled). The
 * eye sees the same side of it as the render shows. The DOM slot is the only layout; this only
 * reads it.
 */
export function presentPose(p: Present): Pose {
  const eye = new THREE.Vector3(...p.eye);
  const forward = new THREE.Vector3(...p.forward).normalize();
  const ray = new THREE.Vector3(...p.ray).normalize();
  const d = (p.theta * p.d0 * p.focalPx) / p.artHeightPx;
  const q = new THREE.Quaternion()
    .setFromUnitVectors(forward, ray)
    // normalised: the JSON's 6-decimal rounding leaves it ~1e-7 off unit, which three's rotation
    // formulas turn into a skew
    .multiply(new THREE.Quaternion(...p.canonical.quaternion).normalize());
  return {
    position: eye.addScaledVector(ray, d).toArray() as Vec3,
    quaternion: q.toArray() as Pose['quaternion'],
  };
}

/** Between two poses: position along the line, rotation along the shorter arc. */
export function blendPose(a: Pose, b: Pose, k: number): Pose {
  const position = new THREE.Vector3(...a.position).lerp(new THREE.Vector3(...b.position), k);
  const q = new THREE.Quaternion(...a.quaternion).slerp(new THREE.Quaternion(...b.quaternion), k);
  return { position: position.toArray() as Vec3, quaternion: q.toArray() as Pose['quaternion'] };
}

/**
 * How long, in px, an upright segment of length `size` looks through the camera, centred `dist`
 * along `ray` from the camera and square to the ray. presentPose sizes an object as if it sat on
 * the camera's axis, as in its render; off the axis a flat image stretches it (about 1/cos² along
 * the offset), so the live scene measures that here and refits.
 */
export function projectedHeight(
  cam: THREE.Camera,
  ray: Vec3,
  dist: number,
  size: number,
  view: { width: number; height: number },
): number {
  const r = new THREE.Vector3(...ray).normalize();
  const centre = cam.getWorldPosition(new THREE.Vector3()).addScaledVector(r, dist);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(
    cam.getWorldQuaternion(new THREE.Quaternion()),
  );
  up.addScaledVector(r, -up.dot(r)).normalize();
  const a = centre
    .clone()
    .addScaledVector(up, size / 2)
    .project(cam);
  const b = centre
    .clone()
    .addScaledVector(up, -size / 2)
    .project(cam);
  return Math.hypot(((a.x - b.x) * view.width) / 2, ((a.y - b.y) * view.height) / 2);
}

/** A pose turned by `q` (world axes) about the world point `centre`: an object spun in place. */
export function spunPose(pose: Pose, centre: Vec3, q: THREE.Quaternion): Pose {
  const c = new THREE.Vector3(...centre);
  const position = new THREE.Vector3(...pose.position).sub(c).applyQuaternion(q).add(c);
  const rotation = q.clone().multiply(new THREE.Quaternion(...pose.quaternion));
  return {
    position: position.toArray() as Vec3,
    quaternion: rotation.toArray() as Pose['quaternion'],
  };
}

type Box = { left: number; top: number; width: number; height: number };
const tmp = new THREE.Vector3();

/** Where points (in the pivot's axes) land on the canvas, in px from its top left, at a pose. */
export function outlineOf(
  cam: THREE.Camera,
  view: { width: number; height: number },
  points: readonly (readonly number[])[],
  pose: Pose,
) {
  const q = new THREE.Quaternion(...pose.quaternion);
  const at = new THREE.Vector3(...pose.position);
  const o = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const p of points) {
    tmp.set(p[0]!, p[1]!, p[2]!).applyQuaternion(q).add(at).project(cam);
    const [x, y] = [((tmp.x + 1) / 2) * view.width, ((1 - tmp.y) / 2) * view.height];
    o.left = Math.min(o.left, x);
    o.right = Math.max(o.right, x);
    o.top = Math.min(o.top, y);
    o.bottom = Math.max(o.bottom, y);
  }
  return o;
}

/**
 * The pose that lays an object's outline in a box: moved along its line from the eye until the
 * outline fills the box on one side, and turned about the eye until it is centred, the turn taking
 * the object with it so the eye sees the same side. The outline is the object's own, so a close,
 * wide-angle view (a wide window's slot) still fills the box as the still's art does.
 */
export function fitOutline(o: {
  cam: THREE.Camera;
  view: { width: number; height: number };
  /** The object's points at its opened pose, in the pivot's axes. */
  points: readonly (readonly number[])[];
  start: Pose;
  /** The box, in px from the canvas's top left. */
  box: Box;
}): Pose {
  const eye = o.cam.getWorldPosition(new THREE.Vector3());
  let pos = new THREE.Vector3(...o.start.position);
  let q = new THREE.Quaternion(...o.start.quaternion);
  const pose = (): Pose => ({
    position: pos.toArray() as Vec3,
    quaternion: q.toArray() as Pose['quaternion'],
  });
  const [cx, cy] = [o.box.left + o.box.width / 2, o.box.top + o.box.height / 2];
  for (let i = 0; i < 8; i++) {
    const r = outlineOf(o.cam, o.view, o.points, pose());
    const k = Math.max((r.right - r.left) / o.box.width, (r.bottom - r.top) / o.box.height);
    const [dx, dy] = [cx - (r.left + r.right) / 2, cy - (r.top + r.bottom) / 2];
    if (Math.abs(k - 1) < 1e-4 && Math.hypot(dx, dy) < 0.05) break;
    // as large as the box on its fuller side: size goes as one over the distance
    const dist = pos.distanceTo(eye) * k;
    // turned about the eye so the outline's centre moves onto the box's
    const from = pos.clone().sub(eye).normalize();
    const s = pos.clone().project(o.cam);
    s.x += (2 * dx) / o.view.width;
    s.y -= (2 * dy) / o.view.height;
    const to = s.unproject(o.cam).sub(eye).normalize();
    q = new THREE.Quaternion().setFromUnitVectors(from, to).multiply(q);
    pos = eye.clone().addScaledVector(to, dist);
  }
  return pose();
}

/** compute, worked out again only when its key changes (the last value is kept); reset forgets it. */
export function lastBy<K, V>(compute: (k: K) => V): ((key: string, k: K) => V) & { reset(): void } {
  let last: { key: string; value: V } | null = null;
  const memo = (key: string, k: K) => {
    if (last?.key !== key) last = { key, value: compute(k) };
    return last.value;
  };
  return Object.assign(memo, { reset: () => void (last = null) });
}
