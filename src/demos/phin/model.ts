import * as THREE from 'three/webgpu';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * A Vietnamese phin and the glass it drips into, built from code: every round part is a profile
 * turned on a lathe, every filter a disc punched with a hexagonal field of holes. Units are about
 * 3.8 cm; y is up from the bottom of the glass, and every part's origin sits on the axis.
 */

type P = [number, number];

/** A turned part: the profile (radius, height) swept round the y axis, crisp where it turns sharply */
function turned(profile: P[], segments = 112, crease = Math.PI / 5) {
  const lathe = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    segments
  );
  return toCreasedNormals(lathe, crease);
}

/** A flat disc `thickness` thick, its top at y = thickness, punched with holes inside `field` */
function perforated(radius: number, thickness: number, hole: number, pitch: number, field: number) {
  const shape = new THREE.Shape();
  const N = 144;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    if (i === 0) shape.moveTo(Math.cos(a) * radius, Math.sin(a) * radius);
    else shape.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
  }
  shape.closePath();
  const rowH = (pitch * Math.sqrt(3)) / 2;
  const rows = Math.ceil(field / rowH);
  for (let row = -rows; row <= rows; row++) {
    const y = row * rowH;
    const shift = row & 1 ? pitch / 2 : 0;
    for (let x = -Math.ceil(field / pitch) * pitch + shift; x <= field; x += pitch) {
      if (Math.hypot(x, y) + hole > field) continue;
      const path = new THREE.Path();
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        if (k === 0) path.moveTo(x + Math.cos(a) * hole, y + Math.sin(a) * hole);
        else path.lineTo(x + Math.cos(a) * hole, y + Math.sin(a) * hole);
      }
      path.closePath();
      shape.holes.push(path);
    }
  }
  const disc = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 1 });
  disc.rotateX(-Math.PI / 2);
  return disc;
}

// ---- The glass: a tall, heavy-bottomed tumbler, wider at the rim ----

export const GLASS = {
  height: 2.9,
  /** The inside wall: radius r0 at height y0 out to r1 at y1 */
  r0: 0.97,
  y0: 0.36,
  r1: 1.105,
  y1: 2.88,
  /** Top of the solid base: where the liquid starts */
  floor: 0.33,
};

/** The inside radius of the glass at height y */
export const innerRadius = (y: number) => GLASS.r0 + ((GLASS.r1 - GLASS.r0) * (y - GLASS.y0)) / (GLASS.y1 - GLASS.y0);

export function glassGeometry() {
  return turned(
    [
      [0, 0],
      [0.95, 0],
      [0.995, 0.012],
      [1.0, 0.04],
      [1.16, 2.88],
      [1.15, 2.9],
      [1.115, 2.9],
      [1.105, 2.88],
      [0.97, 0.36],
      [0.93, 0.33],
      [0, 0.32],
    ],
    112,
    Math.PI / 4
  );
}

// ---- The phin, bottom to top ----

/** Where each part sits when assembled (its origin's height), and how far it rises when taken apart */
export const SEAT = {
  plate: 2.9,
  chamber: 2.935,
  grounds: 2.995,
  press: 3.295,
  lid: 4.1,
};
export const LIFT = {
  plate: 0.55,
  chamber: 1.4,
  grounds: 2.6,
  press: 3.6,
  lid: 4.55,
};
/** The chamber's rim, and the grounds' top: the water fills between them */
export const CHAMBER_TOP = SEAT.chamber + 1.25;
export const GROUNDS_HEIGHT = 0.3;

/** The plate: a flat ring that rests on the glass, with a turned-up lip */
export function plateGeometry() {
  return turned([
    [0.75, 0],
    [1.36, 0],
    [1.41, 0.05],
    [1.425, 0.08],
    [1.41, 0.092],
    [1.385, 0.075],
    [1.33, 0.035],
    [0.77, 0.035],
    [0.75, 0.02],
    [0.75, 0],
  ]);
}

/** The chamber: a thin wall flaring to a rolled rim, on a floor punched with fine holes */
export function chamberGeometry() {
  const wall = turned([
    [0.9, 0],
    [0.93, 0],
    [0.935, 0.012],
    [0.935, 1.13],
    [0.985, 1.2],
    [1.0, 1.235],
    [0.99, 1.25],
    [0.97, 1.245],
    [0.95, 1.21],
    [0.905, 1.15],
    [0.905, 0.07],
    [0.9, 0.06],
    [0.9, 0],
  ]);
  const floor = perforated(0.905, 0.03, 0.024, 0.105, 0.72);
  floor.translate(0, 0.03, 0);
  return mergeGeometries([wall, floor]);
}

/** The grounds: a puck of coffee, a touch domed */
export function groundsGeometry() {
  return turned(
    [
      [0, 0],
      [0.885, 0],
      [0.885, GROUNDS_HEIGHT - 0.02],
      [0.86, GROUNDS_HEIGHT],
      [0.4, GROUNDS_HEIGHT + 0.012],
      [0, GROUNDS_HEIGHT + 0.015],
    ],
    96,
    Math.PI / 4
  );
}

/** The press: a perforated disc with a stem and a knob, laid on the grounds by its own weight */
export function pressGeometry() {
  const disc = perforated(0.86, 0.026, 0.034, 0.15, 0.64);
  const stem = turned(
    [
      [0, 0.026],
      [0.15, 0.026],
      [0.14, 0.05],
      [0.07, 0.085],
      [0.06, 0.11],
      [0.06, 0.5],
      [0.1, 0.53],
      [0.135, 0.585],
      [0.13, 0.63],
      [0.09, 0.67],
      [0, 0.68],
    ],
    64,
    Math.PI / 4
  );
  return mergeGeometries([disc, stem]);
}

/** The lid: a shallow cap over the rim, with a turned knob */
export function lidGeometry() {
  return turned([
    [0, 0.115],
    [0.94, 0.09],
    [0.995, 0.07],
    [1.015, 0.04],
    [1.015, 0],
    [1.055, 0],
    [1.062, 0.015],
    [1.06, 0.08],
    [1.02, 0.12],
    [0.6, 0.148],
    [0.2, 0.158],
    [0.165, 0.17],
    [0.155, 0.27],
    [0.215, 0.31],
    [0.225, 0.345],
    [0.2, 0.375],
    [0, 0.385],
  ]);
}

/** A gooseneck kettle's spout, coming in from the top right; the tip is at the origin */
export function spoutGeometry() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(4.2, 3.6, -0.6),
    new THREE.Vector3(3.1, 1.6, -0.3),
    new THREE.Vector3(2.0, 0.7, 0),
    new THREE.Vector3(0.9, 0.35, 0.05),
    new THREE.Vector3(0, 0, 0.05),
  ]);
  const tube = new THREE.TubeGeometry(curve, 96, 0.075, 20, false);
  const lip = turned(
    [
      [0.06, -0.02],
      [0.085, 0],
      [0.08, 0.03],
      [0.06, 0.03],
    ],
    20
  );
  // The lip faces down the spout's last stretch
  lip.rotateZ(Math.PI / 2 + Math.atan2(0.35, 0.9));
  return mergeGeometries([tube.toNonIndexed(), lip]);
}

/** A unit cylinder standing on y = 0 to 1, for the liquid (its shader shapes it to the glass) */
export function liquidGeometry() {
  const g = new THREE.CylinderGeometry(1, 1, 1, 96, 1);
  g.translate(0, 0.5, 0);
  return g;
}
