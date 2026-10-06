import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { GLASS, innerRadius } from './model';

/**
 * The brew's physics, at the phin's true scale (a unit is 3.8 cm). Coffee seeps through the
 * grounds and collects under the chamber's floor at a few points, each a pendant drop that swells
 * with the flow until its weight beats surface tension; then it necks, lets go (a tiny satellite
 * drop pinching off behind it) and falls under real gravity. On the surface it opens a crater
 * that springs back up as a Worthington jet, which can throw a droplet of its own, and rings
 * spread out. The brew itself may run sped up; a drop's fall and splash always play in real time,
 * or they'd be over between two frames.
 */

/** Gravity, in units per second² */
export const G = 9.81 * (100 / 3.8);
/** Millilitres to a drop radius, in units */
export const radiusOf = (ml: number) => Math.cbrt((3 * ml) / (4 * Math.PI)) / 3.8;
/** A drop from under a phin is big: it hangs from a flat, wet floor, not a nozzle */
export const DROP_ML = 0.18;

/** Where drops form under the chamber's floor, and how much of the flow each one takes */
/** Spread over the whole floor, as on a real phin: one in the middle, a ring of five, a ring of eight */
const SITES = (() => {
  const out = [{ x: 0.02, z: 0.03, w: 1.15 }];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.3;
    const r = 0.27 + (k % 2) * 0.05;
    out.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, w: 1 - (k % 3) * 0.12 });
  }
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + 0.15 + (k % 2) * 0.12;
    const r = 0.52 + ((k * 3) % 5) * 0.025;
    out.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, w: 0.9 - (k % 4) * 0.1 });
  }
  const total = out.reduce((sum, s) => sum + s.w, 0);
  return out.map((s) => ({ ...s, w: s.w / total }));
})();

type Kind = 'drop' | 'satellite' | 'jet' | 'spray' | 'cling';
type Particle = {
  kind: Kind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  ml: number;
  age: number;
  life: number;
  /** For a jet: how tall it gets, and whether it has thrown its droplet */
  height: number;
  thrown: boolean;
  /** Splashed up from the glass: the drink's own colour, not the black coffee of a drip */
  milky?: boolean;
};

export type Impact = { x: number; z: number; strength: number; kind: Kind };

const POOL = 128;
const hidden = new THREE.Matrix4().makeScale(0, 0, 0);

export class Drip {
  readonly mesh: THREE.InstancedMesh;
  /** The pendant drops' necks: a taper from the wet patch on the floor down into the bulb */
  readonly necks: THREE.InstancedMesh;
  /** What splashes up out of the glass, in the drink's colour */
  readonly splashes: THREE.InstancedMesh;
  private sites = SITES.map((s) => ({ ...s, ml: 0, crit: DROP_ML, wobble: 0, wobbleV: 0 }));
  private particles: Particle[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(material: THREE.Material, milky: THREE.Material) {
    const sphere = new THREE.SphereGeometry(1, 32, 22);
    this.splashes = new THREE.InstancedMesh(sphere, milky, POOL);
    this.splashes.frustumCulled = false;
    this.splashes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < POOL; i++) this.splashes.setMatrixAt(i, hidden);
    this.mesh = new THREE.InstancedMesh(sphere, material, POOL);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < POOL; i++) this.mesh.setMatrixAt(i, hidden);
    const neck = new THREE.CylinderGeometry(1, 0.55, 1, 28, 6, true).translate(0, -0.5, 0);
    this.necks = new THREE.InstancedMesh(neck, material, SITES.length);
    this.necks.frustumCulled = false;
    this.necks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < SITES.length; i++) this.necks.setMatrixAt(i, hidden);
  }

  /** Nothing hanging, nothing in the air */
  reset() {
    this.particles.length = 0;
    this.sites.forEach((s) => {
      s.ml = 0;
      s.wobble = 0;
      s.wobbleV = 0;
    });
  }

  get busy() {
    return this.particles.length > 0;
  }

  /** Every hanging drop lets go (the phin is lifted off the glass) */
  releaseAll(floor: number) {
    this.sites.forEach((s) => {
      if (s.ml > DROP_ML * 0.25) this.detach(s, floor);
      s.ml = 0;
    });
  }

  /** Droplets thrown up where something big went in */
  spray(x: number, y: number, z: number, count: number, speed: number) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const out = speed * (0.3 + Math.random() * 0.5);
      this.add({
        kind: 'spray',
        x: x + Math.cos(a) * 0.12,
        y,
        z: z + Math.sin(a) * 0.12,
        vx: Math.cos(a) * out,
        vy: speed * (0.7 + Math.random() * 0.6),
        vz: Math.sin(a) * out,
        r: 0.018 + Math.random() * 0.02,
        ml: 0,
        age: 0,
        life: 2,
        height: 0,
        thrown: false,
      });
    }
  }

  /**
   * Something big goes in at `speed` (an ice cube): a crown of droplets thrown up and out round
   * the hole it punches, ballistic from there, and a column where the cavity closes behind it
   */
  splash(x: number, z: number, surface: number, speed: number, size: number) {
    const n = 22;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.25;
      const pitch = 0.95 + Math.random() * 0.45;
      const v = speed * (0.18 + Math.random() * 0.22);
      this.add({
        kind: 'spray',
        x: x + Math.cos(a) * size * 0.55,
        y: surface + 0.02,
        z: z + Math.sin(a) * size * 0.55,
        vx: Math.cos(a) * Math.cos(pitch) * v,
        vy: Math.sin(pitch) * v,
        vz: Math.sin(a) * Math.cos(pitch) * v,
        r: 0.016 + Math.random() * 0.03,
        ml: 0,
        age: 0,
        life: 3,
        height: 0,
        thrown: false,
        milky: true,
      });
    }
    this.add({
      kind: 'jet',
      x,
      y: surface,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      r: size * 0.2,
      ml: 0,
      age: -0.07,
      life: 0.2,
      height: Math.min(0.2, speed * 0.005),
      thrown: false,
      milky: true,
    });
  }

  private add(p: Particle) {
    if (this.particles.length < POOL - this.sites.length) this.particles.push(p);
  }

  private detach(site: (typeof this.sites)[number], floor: number) {
    const ml = site.ml * 0.94;
    const r = radiusOf(ml);
    this.add({
      kind: 'drop',
      x: site.x,
      y: floor - r * 1.25,
      z: site.z,
      vx: 0,
      vy: -0.15,
      vz: 0,
      r,
      ml,
      age: 0,
      life: 2,
      height: 0,
      thrown: false,
    });
    // The neck pinches off a few milliseconds later into a satellite
    this.add({
      kind: 'satellite',
      x: site.x,
      y: floor - r * 0.25,
      z: site.z,
      vx: 0,
      vy: -0.05,
      vz: 0,
      r: radiusOf(0.004),
      ml: 0.004,
      age: 0,
      life: 2,
      height: 0,
      thrown: false,
    });
    site.ml = ml * 0.06;
    site.crit = DROP_ML * (0.88 + Math.random() * 0.24);
    // What stays behind recoils and wobbles
    site.wobbleV = -9;
  }

  /**
   * `flow`: millilitres a second seeping through, in brew time; `brewDt`: brew seconds this frame
   * (the frame's real seconds × the speed); `dt`: real seconds; `floor`: the underside of the
   * chamber's floor; `surface`: the coffee in the glass. Calls `onImpact` for each splash.
   */
  update(dt: number, brewDt: number, flow: number, floor: number, surface: number, onImpact: (impact: Impact) => void) {
    // The pendant drops swell
    for (const s of this.sites) {
      s.ml += flow * s.w * brewDt;
      while (s.ml >= s.crit) this.detach(s, floor);
      s.wobbleV += (-s.wobble * 900 - s.wobbleV * 14) * dt;
      s.wobble += s.wobbleV * dt;
    }
    // Everything in the air
    const live: Particle[] = [];
    for (const p of this.particles) {
      p.age += dt;
      if (p.kind === 'cling') {
        // A droplet stuck to the glass slides down it, leaving some of itself behind
        p.y -= (0.12 + p.r * 6) * dt;
        p.r *= Math.exp(-dt * 0.25);
        if (p.y - p.r > surface && p.age < p.life) live.push(p);
        continue;
      }
      if (p.kind === 'jet') {
        if (p.age < 0) {
          live.push(p);
          continue;
        }
        // The crater springs back as a column; at its peak it may throw a droplet
        if (!p.thrown && p.age >= p.life * 0.5 && p.height > 0.05) {
          p.thrown = true;
          this.add({
            kind: 'spray',
            x: p.x,
            y: surface + p.height,
            z: p.z,
            vx: (Math.random() - 0.5) * 0.4,
            vy: Math.sqrt(2 * G * p.height) * 0.45,
            vz: (Math.random() - 0.5) * 0.4,
            r: p.r * 0.32,
            ml: 0,
            age: 0,
            life: 2,
            height: 0,
            thrown: false,
            milky: p.milky,
          });
        }
        if (p.age < p.life) live.push(p);
        continue;
      }
      p.vy -= G * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      // Spray that reaches the glass wall clings to it and runs down
      const wall = innerRadius(Math.max(GLASS.y0, p.y)) - p.r * 0.6;
      const out = Math.hypot(p.x, p.z);
      if (p.kind === 'spray' && out > wall) {
        if (p.y < GLASS.height - 0.05) {
          p.kind = 'cling';
          p.x *= wall / out;
          p.z *= wall / out;
          p.vx = p.vy = p.vz = 0;
          p.age = 0;
          p.life = 4 + Math.random() * 3;
          live.push(p);
        }
        continue;
      }
      if (p.y - p.r <= surface && p.vy < 0) {
        const v = -p.vy;
        const strength = p.kind === 'drop' ? 1 : p.kind === 'satellite' ? 0.25 : 0.35;
        onImpact({ x: p.x, z: p.z, strength, kind: p.kind });
        if (p.kind === 'drop') {
          // A Worthington jet: taller the harder it hits, a few millimetres here
          this.add({
            kind: 'jet',
            x: p.x,
            y: surface,
            z: p.z,
            vx: 0,
            vy: 0,
            vz: 0,
            r: p.r,
            ml: 0,
            age: 0,
            life: 0.05 + p.r * 0.2,
            height: Math.min(0.06, 0.00003 * v * v + p.r * 0.25),
            thrown: false,
          });
        }
        continue;
      }
      if (p.age < p.life) live.push(p);
    }
    this.particles = live;

    // ---- Draw ----
    let i = 0;
    const { m, q, p: at, s: size } = this;
    // The hanging drops: a bulb and its neck to the floor, together a teardrop
    // The hanging drops: a bulb that sags as it fills, hung from the floor by a neck that thins
    // until it pinches off
    this.sites.forEach((s, k) => {
      const ml = s.ml;
      if (ml < 0.002) {
        this.mesh.setMatrixAt(i++, hidden);
        this.necks.setMatrixAt(k, hidden);
        return;
      }
      const r = radiusOf(ml);
      const sag = Math.min(1, ml / s.crit);
      const wob = s.wobble * 0.02;
      const stretch = 1 + 0.22 * sag * sag + wob;
      const drop = r * (0.35 + 0.95 * sag * sag) * stretch;
      const y = floor - drop;
      const wide = r * (1 - 0.05 * sag);
      m.compose(at.set(s.x, y, s.z), q.identity(), size.set(wide, r * stretch, wide));
      this.mesh.setMatrixAt(i++, m);
      const patch = r * (0.82 - 0.38 * sag);
      m.compose(at.set(s.x, floor + 0.002, s.z), q.identity(), size.set(patch, drop, patch));
      this.necks.setMatrixAt(k, m);
    });
    this.necks.instanceMatrix.needsUpdate = true;
    let j = 0;
    for (const p of this.particles) {
      if (i >= POOL || j >= POOL) break;
      if (p.kind === 'jet') {
        if (p.age < 0) continue;
        const h = p.height * Math.sin(Math.PI * Math.min(1, p.age / p.life));
        const w = p.r * 0.6 * (1 - 0.3 * Math.min(1, p.age / p.life));
        m.compose(at.set(p.x, surface + h * 0.5, p.z), q.identity(), size.set(w, h * 0.5 + w, w));
      } else {
        // A camera's shutter smears a fast drop along its fall; a falling drop also rings
        // between tall and squat as it settles from the pinch-off
        const speed = Math.hypot(p.vx, p.vy, p.vz);
        const blur = 1 + (speed / 120 / (2 * p.r)) * 0.45;
        const ring = 1 + 0.06 * Math.exp(-p.age * 9) * Math.sin(p.age * 2 * Math.PI * 11);
        m.compose(
          at.set(p.x, p.y, p.z),
          q.identity(),
          size.set(p.r / Math.sqrt(ring), p.r * ring * blur, p.r / Math.sqrt(ring))
        );
      }
      if (p.milky) this.splashes.setMatrixAt(j++, m);
      else this.mesh.setMatrixAt(i++, m);
    }
    for (; i < POOL; i++) this.mesh.setMatrixAt(i, hidden);
    for (; j < POOL; j++) this.splashes.setMatrixAt(j, hidden);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.splashes.instanceMatrix.needsUpdate = true;
  }
}

// ---- The spoon: a long cà phê sữa đá spoon ----

export function spoonGeometry() {
  // A flat strip of steel, about 4 mm wide, widening to a paddle at the end
  const handle = new THREE.CylinderGeometry(1, 1, 4.9, 20, 1);
  handle.scale(0.042, 1, 0.016);
  handle.translate(0, 0.4 + 2.45, 0);
  const end = new THREE.SphereGeometry(1, 20, 10);
  end.scale(0.09, 0.22, 0.02);
  end.translate(0, 0.4 + 4.9, 0);
  const neck = new THREE.CylinderGeometry(1, 1, 0.22, 16, 1);
  neck.scale(0.045, 1, 0.02);
  neck.translate(0, 0.36, 0);
  const bowl = new THREE.SphereGeometry(1, 28, 18);
  bowl.scale(0.22, 0.32, 0.065);
  return mergeGeometries([handle.toNonIndexed(), end.toNonIndexed(), neck.toNonIndexed(), bowl.toNonIndexed()]);
}

type SpoonMode = 'away' | 'entering' | 'stirring' | 'settling' | 'resting' | 'leaving';

/**
 * The spoon goes in, stirs — the bowl circling the bottom while the handle pivots near the
 * rim, knocking the glass once a turn, the "lanh canh" of a café — then leans against the rim.
 */
export class Spoon {
  readonly group = new THREE.Group();
  mode: SpoonMode = 'away';
  private t = 0;
  private angle = 0;
  /** Radians a second */
  omega = 0;
  private turns = 0;
  private bowl = new THREE.Vector3(1.2, 8, 0.3);
  private pivot = new THREE.Vector3(1.6, 11, 0);
  private from = { bowl: new THREE.Vector3(), pivot: new THREE.Vector3() };
  private up = new THREE.Vector3(0, 1, 0);
  private dir = new THREE.Vector3();

  constructor(material: THREE.Material) {
    this.group.add(new THREE.Mesh(spoonGeometry(), material));
    this.group.visible = false;
  }

  private go(mode: SpoonMode) {
    this.mode = mode;
    this.t = 0;
    this.from.bowl.copy(this.bowl);
    this.from.pivot.copy(this.pivot);
  }

  stir() {
    this.group.visible = true;
    this.bowl.set(1.1, GLASS.height + 4.5, 0.4);
    this.pivot.set(1.5, GLASS.height + 8.5, 0.2);
    this.turns = 0;
    this.go('entering');
  }

  leave() {
    if (this.mode !== 'away') this.go('leaving');
  }

  /** Returns true the moment the spoon knocks the glass */
  update(dt: number, floor: number): boolean {
    this.t += dt;
    let knock = false;
    const rim = GLASS.height;
    // The bowl just off the bottom: its tip mustn't poke through the glass's base
    const low = floor + 0.3;
    const R = 0.6;
    const k = (d: number) => {
      const x = Math.min(1, this.t / d);
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    };
    switch (this.mode) {
      case 'entering': {
        const e = k(0.75);
        this.bowl.lerpVectors(this.from.bowl, new THREE.Vector3(R, low, 0), e);
        this.pivot.lerpVectors(this.from.pivot, new THREE.Vector3(-0.1, rim + 1.2, 0), e);
        if (this.t >= 0.75) {
          this.angle = 0;
          this.go('stirring');
        }
        break;
      }
      case 'stirring': {
        // Up to about two and a half turns a second, five turns in all, then easing off
        const target = this.turns < 4.2 ? 15 : 2;
        this.omega += (target - this.omega) * Math.min(1, dt * 3.2);
        const before = this.angle;
        this.angle += this.omega * dt;
        this.turns = this.angle / (Math.PI * 2);
        // Once a turn the bowl swings out to the wall and knocks it
        const knockAt = Math.PI * 2 * Math.ceil(before / (Math.PI * 2)) - 0.6;
        if (before < knockAt && this.angle >= knockAt && this.omega > 4) knock = true;
        const phase = ((this.angle + 0.6) % (Math.PI * 2)) / (Math.PI * 2);
        const reach = R + 0.17 * Math.exp(-Math.pow((phase - 1) * 9, 2)) + 0.17 * Math.exp(-Math.pow(phase * 9, 2));
        this.bowl.set(
          Math.cos(this.angle) * reach,
          low + Math.sin(this.angle * 2) * 0.03,
          Math.sin(this.angle) * reach
        );
        this.pivot.set(Math.cos(this.angle + Math.PI) * 0.12, rim + 1.2, Math.sin(this.angle + Math.PI) * 0.12);
        if (this.turns >= 5.4 && this.omega < 3) this.go('settling');
        break;
      }
      case 'settling': {
        // Left leaning on the rim, as it's served
        this.omega *= Math.exp(-dt * 6);
        const e = k(0.7);
        this.bowl.lerpVectors(this.from.bowl, new THREE.Vector3(-0.5, low, 0.32), e);
        this.pivot.lerpVectors(this.from.pivot, new THREE.Vector3(1.0, rim + 0.55, -0.45), e);
        if (this.t >= 0.7) {
          this.mode = 'resting';
          knock = true;
        }
        break;
      }
      case 'leaving': {
        const e = k(0.8);
        this.bowl.lerpVectors(this.from.bowl, new THREE.Vector3(1.4, rim + 6, 0.4), e);
        this.pivot.lerpVectors(this.from.pivot, new THREE.Vector3(2.2, rim + 10, 0), e);
        if (this.t >= 0.8) {
          this.mode = 'away';
          this.group.visible = false;
        }
        break;
      }
      default:
        break;
    }
    if (this.group.visible) {
      this.group.position.copy(this.bowl);
      this.dir.subVectors(this.pivot, this.bowl).normalize();
      this.group.quaternion.setFromUnitVectors(this.up, this.dir);
      // The bowl's face turned into the stir
      this.group.rotateY(this.angle * 0.5 + 0.4);
    }
    return knock;
  }

  /** 0..1: how hard it's stirring */
  get swirl() {
    return Math.min(1, this.omega / 15);
  }
}

// ---- Ice ----

const ICE = 0.6;

/**
 * Where the cubes come to rest: a glass filled to near the rim, three to a layer, each layer
 * turned against the one below and every cube a little askew, as a scoop of ice falls
 */
function slots(floor: number) {
  const h = ICE * 0.9;
  const out: { x: number; z: number; y: number; rx: number; ry: number; rz: number; layer: number }[] = [];
  const tilt = [0.12, -0.18, 0.2, -0.1, 0.16, -0.22, 0.08, -0.14, 0.18, -0.06, 0.1];
  for (let layer = 0; layer < 4; layer++) {
    const n = layer === 3 ? 2 : 3;
    for (let k = 0; k < n; k++) {
      const i = out.length;
      const a = (k / n) * Math.PI * 2 + layer * 1.05 + 0.4;
      const r = layer === 3 ? 0.28 : 0.4;
      out.push({
        x: Math.cos(a) * r,
        z: Math.sin(a) * r,
        y: floor + 0.1 + h / 2 + layer * (h - 0.04) + (k % 2) * 0.05,
        rx: tilt[i % tilt.length],
        ry: a * 0.7 + i,
        rz: tilt[(i + 4) % tilt.length],
        layer,
      });
    }
  }
  return out;
}

export class Ice {
  readonly group = new THREE.Group();
  private cubes: {
    mesh: THREE.Mesh;
    slot: ReturnType<typeof slots>[number];
    y: number;
    v: number;
    at: number;
    wet: boolean;
    landed: boolean;
    tumble: THREE.Euler;
    spin: THREE.Vector3;
  }[];
  private t = 0;
  dropping = false;
  private rest = new THREE.Quaternion();
  private tmp = new THREE.Quaternion();

  constructor(material: THREE.Material, submerged: THREE.Material) {
    const geometry = new RoundedBoxGeometry(ICE, ICE * 0.9, ICE * 0.96, 3, 0.1);
    this.cubes = slots(GLASS.floor).map((slot) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.renderOrder = 2;
      mesh.visible = false;
      // The same cube again, drawn only where the coffee hides it: ice seen through the coffee
      const under = new THREE.Mesh(geometry, submerged);
      under.renderOrder = 2;
      mesh.add(under);
      this.group.add(mesh);
      return {
        mesh,
        slot,
        y: 8,
        v: 0,
        at: 0,
        wet: false,
        landed: false,
        tumble: new THREE.Euler(),
        spin: new THREE.Vector3(),
      };
    });
  }

  drop() {
    this.t = 0;
    this.dropping = true;
    this.cubes.forEach((c, i) => {
      c.mesh.visible = true;
      c.y = GLASS.height + 2.6 + i * 0.15;
      c.v = 0;
      c.at = i * 0.19;
      c.wet = false;
      c.landed = false;
      c.tumble.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      c.spin.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9);
    });
  }

  /** Lift them all out (rewinding) */
  lift(dt: number) {
    this.cubes.forEach((c) => {
      if (!c.mesh.visible) return;
      c.v += 26 * dt;
      c.y += c.v * dt;
      c.mesh.position.y = c.y;
      if (c.y > GLASS.height + 9) c.mesh.visible = false;
    });
  }

  /** How far the cubes on the bottom push the coffee up, for a given depth of coffee */
  rise(depth: number) {
    // Packed ice leaves about half the glass for the coffee, so it stands about twice as high
    const low = this.cubes.filter((c) => c.slot.layer <= 1);
    const sunk = low.filter((c) => c.wet && c.mesh.visible).length / low.length;
    return depth * 0.95 * sunk;
  }

  get settled() {
    return this.cubes.every((c) => !c.mesh.visible || (c.landed && Math.abs(c.v) < 0.05));
  }

  /**
   * Fall, splash, knock and settle. `surface` is the coffee's height; calls `onSplash` when a cube
   * goes in and `onKnock` when it lands on the bottom or another cube.
   */
  update(dt: number, surface: number, onSplash: (x: number, z: number, speed: number) => void, onKnock: () => void) {
    if (!this.dropping) return;
    this.t += dt;
    for (const c of this.cubes) {
      if (this.t < c.at || !c.mesh.visible) continue;
      const { slot } = c;
      if (!c.landed) {
        c.v -= G * dt * (c.wet ? 0.35 : 1);
        if (c.wet) c.v *= Math.exp(-dt * 6);
        c.y += c.v * dt;
        if (!c.wet && c.y - ICE * 0.46 <= surface) {
          c.wet = true;
          onSplash(slot.x, slot.z, -c.v);
          c.v *= 0.4;
        }
        if (c.y <= slot.y) {
          c.y = slot.y;
          c.v = -c.v * 0.18;
          c.landed = true;
          onKnock();
        }
        c.tumble.x += c.spin.x * dt;
        c.tumble.y += c.spin.y * dt;
        c.tumble.z += c.spin.z * dt;
        c.mesh.quaternion.setFromEuler(c.tumble);
      } else {
        c.v += ((slot.y - c.y) * 220 - c.v * 18) * dt;
        c.y += c.v * dt;
        this.rest.setFromEuler(new THREE.Euler(slot.rx, slot.ry, slot.rz));
        this.tmp.copy(c.mesh.quaternion).slerp(this.rest, Math.min(1, dt * 9));
        c.mesh.quaternion.copy(this.tmp);
      }
      c.mesh.position.set(slot.x, c.y, slot.z);
    }
  }

  hide() {
    this.dropping = false;
    this.cubes.forEach((c) => {
      c.mesh.visible = false;
      c.landed = false;
      c.wet = false;
    });
  }
}
