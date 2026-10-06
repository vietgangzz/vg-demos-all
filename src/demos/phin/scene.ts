import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

import { Drip, Ice, Spoon, type Impact } from './brew';
import { CalloutSprite, pointScale, type Callout } from './labels';
import {
  backdropMaterial,
  brew,
  chamberWater,
  dropMaterial,
  glass,
  groundsMaterial,
  iceMaterial,
  iceUnder,
  liquidSide,
  liquidTop,
  metal,
  splashMaterial,
  steamMaterial,
  streamMaterial,
  tableMaterial,
  time as timeU,
} from './materials';
import {
  CHAMBER_TOP,
  chamberGeometry,
  GLASS,
  glassGeometry,
  GROUNDS_HEIGHT,
  groundsGeometry,
  innerRadius,
  LIFT,
  lidGeometry,
  liquidGeometry,
  plateGeometry,
  pressGeometry,
  SEAT,
  spoutGeometry,
} from './model';

/**
 * A phin on a glass, on a table, in a warm dark studio. Pinch it apart and every part floats up
 * off the one below on its own spring, a callout drawn out to each; let go and they drop back,
 * seating with a click.
 *
 * Brew it the way it's done in Vietnam, on a real clock: a splash of water to bloom the grounds,
 * forty seconds' wait, fill to the top, lid on; the first drop comes at about a minute and a half,
 * the last at about five, about one a second in between (brew.ts has the drops' physics). The
 * waits play sped up, as a time-lapse; the pours and the stir play at real speed, and holding the
 * screen slows the drip back to real time (a drop's fall and splash always play in real time). Then the phin comes off, a long spoon stirs the
 * condensed milk up from the bottom, knocking the glass, and ice goes in: cà phê sữa đá.
 */

export type Phase =
  | 'idle'
  | 'opening'
  | 'bloom'
  | 'blooming'
  | 'pouring'
  | 'closing'
  | 'dripping'
  | 'ready'
  | 'lifting'
  | 'stirring'
  | 'stirred'
  | 'icing'
  | 'done'
  | 'rewinding';

export type Haptic = 'seat' | 'lift' | 'drop' | 'pour' | 'clink' | 'plunk' | 'done';

export type PhinEvents = {
  onPhase: (phase: Phase) => void;
  onApart: (apart: boolean) => void;
  onHaptic: (kind: Haptic) => void;
  /** The brew's clock in real seconds, and how many times real speed it's running */
  onClock: (seconds: number, speed: number) => void;
};

type PartId = 'lid' | 'press' | 'grounds' | 'chamber' | 'plate';
/** Top to bottom: the lid leads when it comes apart, the plate seats first when it goes back */
const ORDER: PartId[] = ['lid', 'press', 'grounds', 'chamber', 'plate'];

const CALLOUTS: (Callout & { part: PartId | 'glass'; radius: number; mid: number })[] = [
  { part: 'lid', index: 1, title: 'Lid', vi: 'nắp', radius: 1.06, mid: 0.22 },
  { part: 'press', index: 2, title: 'Press', vi: 'tấm nén', radius: 0.86, mid: 0.03 },
  { part: 'grounds', index: 3, title: 'Grounds', vi: 'cà phê', radius: 0.89, mid: 0.16 },
  { part: 'chamber', index: 4, title: 'Chamber', vi: 'buồng phin', radius: 0.95, mid: 0.7 },
  { part: 'plate', index: 5, title: 'Plate', vi: 'đế', radius: 1.43, mid: 0.06 },
  { part: 'glass', index: 6, title: 'Glass', vi: 'ly', radius: 1.14, mid: 1.5 },
];

const FOV = 26;
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));

// ---- The recipe, in millilitres and real seconds ----
/** Condensed milk in the glass: two spoons */
const MILK_ML = 30;
/** The bloom: a splash of water, then a wait */
const BLOOM_ML = 20;
const BLOOM_UNTIL = 40;
/** Then the chamber filled to the top */
const FILL_ML = 85;
/** What drips through (the grounds hold the rest) */
const FREE_ML = 55;
/** Pour rate from a gooseneck, ml/s */
const POUR_RATE = 22;
/** The coffee bed: it starts to pass water at about 1:25, drips at most about 1.8 drops a second, and drains as the water head falls */
const WETTED = [80, 115];
const MAX_FLOW = 0.32;
const DRAIN = 32;
/** The chamber holds about this much above the grounds */
const CHAMBER_ML = 116;
/** Time-lapse speeds: while it drips, and while nothing's happening */
const LAPSE = 16;
const LAPSE_WAIT = 28;

/** Millilitres to height in the glass (its floor is about 41 cm²; a unit is 3.8 cm) */
const ML_HEIGHT = 1 / 41 / 3.8;
const MILK = MILK_ML * ML_HEIGHT;

type Shot = { ty: number; h: number; w: number; tilt: number; shift: number };
const SHOTS = {
  whole: { ty: 2.15, h: 6.6, w: 4.3, tilt: 0, shift: 0 },
  pour: { ty: 3.1, h: 7.2, w: 4.4, tilt: 0.06, shift: 0 },
  // Down at the plate's level, to see the drops hang under the phin and fall
  drip: { ty: 1.95, h: 3.7, w: 2.7, tilt: -0.1, shift: 0 },
  glass: { ty: 1.75, h: 5.4, w: 3.6, tilt: 0.12, shift: 0 },
  // Room above for the title and below for the buttons
  apart: { ty: 4.45, h: 15.2, w: 3.6, tilt: 0.16, shift: 0.17 },
} satisfies Record<string, Shot>;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const smooth = (a: number, b: number, v: number) => {
  const x = clamp01((v - a) / (b - a));
  return x * x * (3 - 2 * x);
};

export function createPhinScene(
  context: GPUCanvasContext & { present: () => void },
  device: GPUDevice,
  events: PhinEvents
) {
  const canvas = context.canvas as unknown as {
    width: number;
    height: number;
    clientWidth: number;
    clientHeight: number;
  };
  let width = canvas.clientWidth;
  let height = canvas.clientHeight;
  const pixelRatio = canvas.width / Math.max(1, canvas.clientWidth);

  const renderer = new THREE.WebGPURenderer({
    antialias: true,
    alpha: false,
    canvas: context.canvas as HTMLCanvasElement,
    context,
    device,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(canvas.width, canvas.height, false);
  THREE.ColorManagement.enabled = false;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, width / height, 0.5, 220);
  scene.add(camera);

  // ---- The set ----
  const aspectU = TSL.uniform(width / height);
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), backdropMaterial(aspectU));
  backdrop.position.z = -150;
  backdrop.renderOrder = -10;
  camera.add(backdrop);
  const sizeBackdrop = () => {
    const h = 2 * 150 * TAN * 1.04;
    backdrop.scale.set(h * (width / height), h, 1);
    aspectU.value = width / height;
  };
  sizeBackdrop();

  const table = new THREE.Mesh(new THREE.PlaneGeometry(36, 36).rotateX(-Math.PI / 2), tableMaterial());
  table.renderOrder = -1;
  scene.add(table);

  // ---- The phin and the glass; the stack turns as one ----
  const stack = new THREE.Group();
  scene.add(stack);
  const aluminium = metal([0.93, 0.94, 0.96], 0.3);
  const satin = metal([0.9, 0.9, 0.92], 0.55);
  const steel = metal([1.0, 1.0, 1.02], 0.5, 0);
  const parts = {} as Record<PartId, THREE.Group>;
  const part = (id: PartId, geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(geometry, material));
    g.position.y = SEAT[id];
    stack.add(g);
    parts[id] = g;
    return g;
  };
  part('plate', plateGeometry(), satin);
  const chamber = part('chamber', chamberGeometry(), aluminium);
  part('grounds', groundsGeometry(), groundsMaterial());
  part('press', pressGeometry(), satin);
  part('lid', lidGeometry(), aluminium);

  // The water in the chamber, seen with the lid off
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.902, 80).rotateX(-Math.PI / 2), chamberWater());
  water.visible = false;
  chamber.add(water);

  const glassGroup = new THREE.Group();
  stack.add(glassGroup);
  const glassGeo = glassGeometry();
  const glassBack = new THREE.Mesh(glassGeo, glass(THREE.BackSide));
  glassBack.renderOrder = 1;
  const glassFront = new THREE.Mesh(glassGeo, glass(THREE.FrontSide));
  glassFront.renderOrder = 3;
  const liquid = new THREE.Mesh(liquidGeometry(), [liquidSide(), liquidTop(), liquidSide()]);
  liquid.frustumCulled = false;
  glassGroup.add(glassBack, liquid, glassFront);

  const drip = new Drip(dropMaterial(), splashMaterial());
  stack.add(drip.mesh, drip.necks, drip.splashes);
  const spoon = new Spoon(steel);
  glassGroup.add(spoon.group);
  const ice = new Ice(iceMaterial(), iceUnder());
  glassGroup.add(ice.group);

  // ---- The kettle ----
  const kettle = new THREE.Group();
  kettle.add(new THREE.Mesh(spoutGeometry(), metal([0.2, 0.2, 0.21], 0.2, 0)));
  kettle.visible = false;
  scene.add(kettle);
  const streamOn = TSL.uniform(0);
  const stream = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.026, 1, 16, 1, true).translate(0, -0.5, 0),
    streamMaterial(streamOn)
  );
  stream.renderOrder = 4;
  stream.visible = false;
  scene.add(stream);

  // ---- Steam, off the open chamber and, once the phin is lifted, off the hot coffee ----
  const steamPhinU = TSL.uniform(0);
  const steamGlassU = TSL.uniform(0);
  const steamGeo = new THREE.PlaneGeometry(1.6, 2.8).translate(0, 1.4, 0);
  const steam = [
    { amount: steamPhinU, offset: 0, at: 'phin' },
    { amount: steamPhinU, offset: 3.7, at: 'phin' },
    { amount: steamGlassU, offset: 1.9, at: 'glass' },
    { amount: steamGlassU, offset: 5.3, at: 'glass' },
  ].map(({ amount, offset, at }) => {
    const mesh = new THREE.Mesh(steamGeo, steamMaterial(amount, offset));
    mesh.renderOrder = 5;
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, at, offset };
  });

  // ---- Callouts ----
  const callouts = CALLOUTS.map((c) => {
    const sprite = new CalloutSprite(c);
    scene.add(sprite.group);
    return { ...c, sprite, at: new THREE.Vector3() };
  });

  // ---- State ----
  let yaw = 0.6;
  let yawVel = 0;
  let pitch = 0.2;
  let idleFor = 0;
  let explode = 0;
  let pinching = false;
  let pinchFrom = 0;
  let apart = false;
  const springs = Object.fromEntries(ORDER.map((id) => [id, { x: 0, v: 0 }])) as Record<
    PartId,
    { x: number; v: number }
  >;

  let phase: Phase = 'idle';
  let phaseT = 0;
  let pendingBrew = false;
  let holding = false;
  /** The surface's slosh after a cube goes in */
  let surge = 0;
  let iceDropped = false;
  let surgeV = 0;
  /** The brew clock (real seconds), and its speed */
  let clock = 0;
  let speed = 1;
  let shownClock = -1;
  let shownSpeed = 1;
  /** Water standing in the chamber above the grounds, ml; how much of it can still drip through */
  let chamberMl = 0;
  let freeMl = 0;
  let poured = 0;
  let coffeeMl = 0;
  let flow = 0;
  let lidAway = 0;
  let kettleIn = 0;
  let phinAway = 0;
  let wet = 0;
  let swell = 0;
  let stir = 0;
  let foam = 0;
  let steamPhin = 0;
  let steamGlass = 0;
  let lastDropHaptic = 0;
  let rippleSlot = 0;
  let streamTop = 0;
  let streamBottom = 0;
  let lidSeated = true;
  let rewindFrom = { coffeeMl: 0, stir: 0, foam: 0, phinAway: 0, steamGlass: 0, wet: 0, swell: 0 };

  const shot: Shot = { ...SHOTS.whole };
  const target = new THREE.Vector3();
  const vec = new THREE.Vector3();
  const tip = new THREE.Vector3(0.24, CHAMBER_TOP + 1.05, 0.05);

  const setPhase = (p: Phase) => {
    phase = p;
    phaseT = 0;
    events.onPhase(p);
  };
  const setApart = (v: boolean) => {
    explode = v ? 1 : 0;
    if (v !== apart) {
      apart = v;
      events.onApart(v);
    }
  };
  const coffeeDepth = () => MILK + coffeeMl * ML_HEIGHT;
  const surface = () => GLASS.floor + coffeeDepth() + ice.rise(coffeeDepth());
  const ripple = (x: number, z: number, strength: number) => {
    const r = innerRadius(surface());
    brew.ripples[rippleSlot].value.set(x / r, z / r, timeU.value as number, strength);
    rippleSlot = (rippleSlot + 1) % brew.ripples.length;
  };
  const onImpact = ({ x, z, strength, kind }: Impact) => {
    ripple(x, z, strength);
    if (kind === 'drop') {
      coffeeMl += 0.17;
      // One tap a drop at real speed; sped up, a steady patter instead of a buzz
      const now = timeU.value as number;
      if (speed < 3 || now - lastDropHaptic > 0.22) {
        lastDropHaptic = now;
        events.onHaptic('drop');
      }
    }
  };
  const startBrew = () => {
    pendingBrew = false;
    clock = 0;
    chamberMl = 0;
    freeMl = 0;
    poured = 0;
    coffeeMl = 0;
    drip.reset();
    setPhase('opening');
  };

  let last = performance.now();
  const start = last;
  let warmed = false;
  let onFirstFrame: (() => void) | null = null;
  const gaps: number[] = [];

  renderer.setAnimationLoop(() => {
    const now = performance.now();
    gaps.push(now - last);
    if (gaps.length > 240) gaps.shift();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = (now - start) / 1000;
    timeU.value = t;

    if (canvas.clientWidth !== width || canvas.clientHeight !== height) {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      renderer.setSize(canvas.width, canvas.height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      sizeBackdrop();
    }

    // ---- Turning: a fling coasts, then it drifts round on its own like a turntable ----
    idleFor += dt;
    if (!pinching) {
      yawVel *= Math.exp(-dt * 2.4);
      if (idleFor > 3) yawVel += (0.2 - yawVel) * Math.min(1, dt * 0.6);
    }
    yaw += yawVel * dt;
    stack.rotation.y = yaw;

    // ---- Apart and together: each part on its own spring, the top ones leading ----
    let spread = 0;
    ORDER.forEach((id, i) => {
      const s = springs[id];
      // The lid reaches the top at 0.72, the plate only at 1; past 1 they rubber-band
      const lag = i * 0.07;
      const want = clamp01((Math.min(explode, 1) - lag) / (1 - 0.28)) + Math.max(0, explode - 1) * 0.35;
      const k = pinching ? 300 : 150;
      const c = pinching ? 32 : 12;
      s.v += ((want - s.x) * k - s.v * c) * dt;
      const before = s.x;
      s.x += s.v * dt;
      if (s.x < 0) {
        // It lands on the part below: a click, and a little bounce
        if (s.v * LIFT[id] < -1.1) events.onHaptic('seat');
        s.x = 0;
        s.v = -s.v * 0.16;
      }
      if (before < 0.035 && s.x >= 0.035 && s.v > 0) events.onHaptic('lift');
      spread = Math.max(spread, s.x);
    });

    // ---- The brew clock: real time for the pours and the stir, a time-lapse for the waits ----
    const waiting = phase === 'blooming' || phase === 'dripping';
    const lapse = phase === 'dripping' && flow > 0.01 ? LAPSE : LAPSE_WAIT;
    const wantSpeed = waiting && !holding ? lapse : 1;
    speed += (wantSpeed - speed) * (1 - Math.exp(-dt * (wantSpeed > speed ? 3 : 7)));
    const brewDt = dt * speed;
    const brewing = phase !== 'idle' && phase !== 'rewinding';
    if (brewing && phase !== 'opening') clock += brewDt;

    // ---- The brew ----
    phaseT += dt;
    if (pendingBrew && ORDER.every((id) => springs[id].x < 0.004 && Math.abs(springs[id].v) < 0.05)) startBrew();
    flow = 0;
    switch (phase) {
      case 'opening': {
        lidAway = ease(phaseT / 0.8);
        kettleIn = ease((phaseT - 0.25) / 0.75);
        lidSeated = false;
        if (phaseT >= 1.0) {
          setPhase('bloom');
          events.onHaptic('pour');
        }
        break;
      }
      case 'bloom': {
        // Just enough to wet the grounds
        const add = Math.min(POUR_RATE * 0.5 * dt, BLOOM_ML - poured);
        poured += add;
        chamberMl += add;
        wet = Math.min(1, wet + dt * 1.2);
        if (poured >= BLOOM_ML - 0.01) setPhase('blooming');
        break;
      }
      case 'blooming': {
        // The grounds drink it in and swell; CO2 bubbles up through them
        chamberMl += (2 - chamberMl) * (1 - Math.exp(-brewDt / 6));
        swell = Math.min(1, swell + brewDt / 20);
        brew.bloom.value =
          Math.min(1, brew.bloom.value + dt * 2) * (1 - smooth(BLOOM_UNTIL - 8, BLOOM_UNTIL, clock) * 0.6);
        steamPhin = Math.min(1, steamPhin + dt * 0.8);
        if (clock >= BLOOM_UNTIL) {
          poured = 0;
          setPhase('pouring');
          events.onHaptic('pour');
        }
        break;
      }
      case 'pouring': {
        const add = Math.min(POUR_RATE * dt, FILL_ML - poured);
        poured += add;
        chamberMl += add;
        brew.bloom.value *= Math.exp(-dt * 2);
        if (poured >= FILL_ML - 0.01) {
          freeMl = FREE_ML;
          setPhase('closing');
        }
        break;
      }
      case 'closing': {
        kettleIn = 1 - ease(phaseT / 0.7);
        lidAway = 1 - ease((phaseT - 0.15) / 0.75);
        if (!lidSeated && phaseT >= 0.9) {
          lidSeated = true;
          events.onHaptic('seat');
        }
        if (phaseT >= 1.05) setPhase('dripping');
        break;
      }
      case 'dripping':
      case 'ready': {
        // The bed lets water through once it's soaked; at most so fast, slowing as the head falls
        const soaked = smooth(WETTED[0], WETTED[1], clock);
        flow = Math.min(MAX_FLOW, freeMl / DRAIN) * soaked;
        freeMl = Math.max(0, freeMl - flow * brewDt);
        chamberMl = Math.max(0, chamberMl - flow * brewDt * (FILL_ML / FREE_ML));
        steamPhin = Math.max(0.35, steamPhin - dt * 0.05);
        if (phase === 'dripping' && clock > 300 && flow < 0.025) {
          events.onHaptic('done');
          setPhase('ready');
        }
        break;
      }
      case 'lifting': {
        if (phaseT - dt <= 0) drip.releaseAll(SEAT.chamber + 0.03);
        phinAway = ease(phaseT / 1.1);
        steamPhin = Math.max(0, steamPhin - dt * 1.5);
        steamGlass = Math.min(0.85, steamGlass + dt * 0.9);
        if (phaseT >= 1.1) {
          spoon.stir();
          setPhase('stirring');
        }
        break;
      }
      case 'stirring': {
        // The condensed milk only comes up off the bottom while it's stirred hard
        stir = Math.min(1, stir + spoon.swirl * dt * 0.42);
        // Beaten in by the stir, the condensed milk froths: the foam comes up as the mixing does
        foam = Math.min(1, foam + spoon.swirl * spoon.swirl * dt * 0.38);
        if (spoon.mode === 'resting') setPhase('stirred');
        break;
      }
      case 'icing': {
        if (!iceDropped && phaseT >= 0.85) {
          iceDropped = true;
          ice.drop();
        }
        steamGlass = Math.max(0, steamGlass - dt * 0.6);
        if (iceDropped && phaseT > 2.7 && ice.settled) {
          events.onHaptic('done');
          setPhase('done');
        }
        break;
      }
      case 'rewinding': {
        const k = ease(phaseT / 1.5);
        coffeeMl = rewindFrom.coffeeMl * (1 - k);
        stir = rewindFrom.stir * (1 - k);
        foam = rewindFrom.foam * (1 - k);
        phinAway = rewindFrom.phinAway * (1 - k);
        steamGlass = rewindFrom.steamGlass * (1 - k);
        wet = rewindFrom.wet * (1 - k);
        swell = rewindFrom.swell * (1 - k);
        ice.lift(dt);
        if (phaseT >= 1.55) {
          ice.hide();
          chamberMl = 0;
          clock = 0;
          events.onHaptic('seat');
          setPhase('idle');
        }
        break;
      }
      default:
        break;
    }
    if (brewing && (Math.floor(clock) !== shownClock || Math.round(speed) !== shownSpeed)) {
      shownClock = Math.floor(clock);
      shownSpeed = Math.round(speed);
      events.onClock(shownClock, speed);
    }

    // ---- Drops, ice and the spoon ----
    const level = surface();
    const floor = parts.chamber.position.y + 0.03;
    drip.update(dt, brewDt, flow, floor, level, onImpact);
    ice.update(
      dt,
      level,
      (x, z, v) => {
        // The cube punches in: a crown of coffee thrown up, the column behind it, the whole
        // surface heaving and sloshing back
        ripple(x, z, 3);
        drip.splash(x, z, level, v, 0.6);
        surgeV += Math.min(1.6, v * 0.03);
        events.onHaptic('plunk');
      },
      () => events.onHaptic('clink')
    );
    if (spoon.update(dt, GLASS.floor)) {
      events.onHaptic('clink');
      ripple(0, 0, 0.6);
    }
    brew.swirl.value = spoon.swirl;
    brew.vortex.value += (spoon.swirl * spoon.swirl - brew.vortex.value) * Math.min(1, dt * 4);

    // ---- Lay out the parts ----
    ORDER.forEach((id, i) => {
      const g = parts[id];
      const x = springs[id].x;
      const bob = Math.sin(t * 1.3 + i * 1.1) * 0.045 * Math.min(1, x);
      g.position.set(0, SEAT[id] + LIFT[id] * x + bob + phinAway * (7.5 + i * 0.25), 0);
      g.rotation.set(Math.sin(i * 2.1) * 0.06 * x, x * (i % 2 ? 0.4 : -0.4), Math.cos(i * 1.7) * 0.05 * x);
    });
    if (lidAway > 0.0001) {
      // Off to the camera's left, tipped, as if held; worked out in the world and turned back into
      // the stack's frame so it goes the same way however the stack has turned
      const dx = -2.0 * lidAway;
      const dy = 0.35 * lidAway + 0.7 * Math.sin(Math.PI * Math.min(1, lidAway));
      const lid = parts.lid;
      lid.position.x += dx * Math.cos(yaw);
      lid.position.z += dx * Math.sin(yaw);
      lid.position.y += dy;
      lid.rotation.set(0, -yaw, 0.5 * lidAway);
    }
    parts.grounds.scale.set(1, 1 + swell * 0.08, 1);

    // The water in the chamber
    water.visible = chamberMl > 0.3 && phinAway < 0.5;
    water.position.y = 0.06 + GROUNDS_HEIGHT * (1 + swell * 0.08) + 0.01 + (chamberMl / CHAMBER_ML) * 0.78;
    brew.wet.value = wet;
    // The glass
    surgeV += (-surge * 140 - surgeV * 7) * dt;
    surge += surgeV * dt;
    brew.top.value = level + surge * 0.12;
    brew.milkTop.value = GLASS.floor + MILK;
    brew.stir.value = stir;
    brew.foam.value = foam;

    // ---- The kettle and its stream ----
    kettle.visible = kettleIn > 0.001;
    kettle.position.set(tip.x + (1 - kettleIn) * 3.6, tip.y + (1 - kettleIn) * 2.8, tip.z);
    kettle.rotation.z = (1 - kettleIn) * -0.25 + brew.pour.value * 0.07;
    const waterY = SEAT.chamber + water.position.y;
    const pouring = phase === 'bloom' || phase === 'pouring';
    // The stream reaches down from the spout; when the pour stops its tail falls after it
    if (pouring) {
      streamBottom = Math.max(waterY, (streamBottom || tip.y) - dt * 14);
      streamTop = tip.y - 0.02;
    } else if (streamTop > 0) {
      streamTop -= dt * 14;
      if (streamTop <= streamBottom) streamTop = streamBottom = 0;
    }
    stream.visible = streamTop > streamBottom + 0.01;
    brew.pour.value += ((pouring ? 1 : 0) - brew.pour.value) * Math.min(1, dt * 3);
    if (stream.visible) {
      streamOn.value = 1;
      const wobble = Math.sin(t * 17) * 0.004;
      stream.position.set(tip.x - 0.02 + wobble, streamTop, tip.z);
      stream.scale.set(1, streamTop - streamBottom, 1);
    }

    // ---- Steam ----
    steamPhinU.value = steamPhin * (0.25 + 0.75 * lidAway);
    steamGlassU.value = steamGlass;
    steam.forEach(({ mesh, at, offset }) => {
      const amount = at === 'phin' ? steamPhinU.value : steamGlassU.value;
      mesh.visible = amount > 0.01;
      if (!mesh.visible) return;
      const y = at === 'phin' ? CHAMBER_TOP + parts.chamber.position.y - SEAT.chamber - 0.05 : GLASS.height - 0.25;
      mesh.position.set(Math.sin(offset) * 0.15, y, 0);
      mesh.quaternion.copy(camera.quaternion);
    });

    // ---- The camera: a shot per moment, eased between, wider and to the side when it's apart ----
    const want =
      phase === 'opening' || phase === 'bloom' || phase === 'blooming' || phase === 'pouring' || phase === 'closing'
        ? SHOTS.pour
        : phase === 'dripping' || phase === 'ready'
          ? SHOTS.drip
          : phase === 'lifting' || phase === 'stirring' || phase === 'stirred' || phase === 'icing' || phase === 'done'
            ? SHOTS.glass
            : SHOTS.whole;
    const a = smooth(0, 1, Math.min(1, spread));
    const blend = 1 - Math.exp(-dt * 2.6);
    (Object.keys(shot) as (keyof Shot)[]).forEach((k) => {
      shot[k] += (want[k] + (SHOTS.apart[k] - want[k]) * a - shot[k]) * blend;
    });
    const aspect = width / height;
    const d = Math.max(shot.h / 2 / TAN, shot.w / 2 / (TAN * aspect));
    const visibleW = 2 * d * TAN * aspect;
    const p = pitch + shot.tilt;
    target.set(visibleW * shot.shift, shot.ty, 0);
    camera.position.set(target.x, target.y + Math.sin(p) * d, Math.cos(p) * d);
    camera.lookAt(target);
    camera.updateMatrixWorld();

    // ---- Callouts ----
    const k = pointScale(camera, height);
    const column = width * 0.6;
    callouts.forEach((c) => {
      const x = c.part === 'glass' ? 0 : springs[c.part].x;
      const fade = c.part === 'glass' ? smooth(0.55, 0.95, a) : smooth(0.55, 0.95, x);
      const y = c.part === 'glass' ? c.mid : parts[c.part].position.y + c.mid;
      c.at.set(c.radius + 0.05, y, 0);
      vec.copy(c.at).project(camera);
      const sx = (vec.x * 0.5 + 0.5) * width;
      c.sprite.place(c.at, Math.max(14, column - sx), fade, k);
    });

    if (!warmed) {
      // Compile every shader now, not on the first pour
      warmed = true;
      const hidden: THREE.Object3D[] = [];
      scene.traverse((o) => {
        if (!o.visible) {
          hidden.push(o);
          o.visible = true;
        }
      });
      renderer.render(scene, camera);
      hidden.forEach((o) => (o.visible = false));
    }
    renderer.render(scene, camera);
    context.present();
    if (onFirstFrame) {
      const cb = onFirstFrame;
      onFirstFrame = null;
      cb();
    }
  });

  const busy = () => phase !== 'idle';

  return {
    /** Drag to turn: across spins it, up and down tips the view */
    turn(dx: number, dy: number) {
      idleFor = 0;
      yawVel = 0;
      yaw += dx * 0.011;
      pitch = Math.min(0.62, Math.max(0.02, pitch + dy * 0.0032));
    },
    fling(vx: number) {
      idleFor = 0;
      yawVel = Math.max(-9, Math.min(9, vx * 0.011));
    },
    /** Holding the screen: the time-lapse slows to real time */
    hold(on: boolean) {
      holding = on;
    },
    pinchStart() {
      if (busy()) return;
      idleFor = 0;
      pinching = true;
      pinchFrom = explode;
    },
    pinch(scale: number) {
      if (!pinching) return;
      const e = pinchFrom + (scale >= 1 ? (scale - 1) * 0.9 : (scale - 1) * 1.8);
      explode = Math.max(-0.05, Math.min(1.25, e));
    },
    pinchEnd(velocity: number) {
      if (!pinching) return;
      pinching = false;
      setApart(velocity > 0.35 ? true : velocity < -0.35 ? false : explode > 0.45);
    },
    toggleApart() {
      if (busy()) return;
      idleFor = 0;
      setApart(!apart);
    },
    brew() {
      if (phase !== 'idle' || pendingBrew) return;
      if (apart || ORDER.some((id) => springs[id].x > 0.004)) {
        setApart(false);
        pendingBrew = true;
      } else startBrew();
    },
    stir() {
      if (phase === 'ready') setPhase('lifting');
    },
    ice() {
      if (phase !== 'stirred') return;
      // The spoon comes out first, then the ice goes in
      spoon.leave();
      iceDropped = false;
      setPhase('icing');
    },
    again() {
      if (phase !== 'done' && phase !== 'stirred' && phase !== 'ready') return;
      rewindFrom = { coffeeMl, stir, foam, phinAway, steamGlass, wet, swell };
      spoon.leave();
      drip.reset();
      setPhase('rewinding');
    },
    onFirstFrame(cb: () => void) {
      onFirstFrame = cb;
    },
    stats() {
      const total = gaps.reduce((s, g) => s + g, 0);
      return {
        fps: Math.round((gaps.length * 1000) / Math.max(1, total)),
        worstMs: Math.round(Math.max(0, ...gaps)),
        over20: gaps.filter((g) => g > 20).length,
        phase,
        clock: Math.round(clock),
        speed: Math.round(speed * 10) / 10,
        coffeeMl: Math.round(coffeeMl),
      };
    },
    dispose() {
      renderer.setAnimationLoop(null);
      callouts.forEach((c) => c.sprite.dispose());
      renderer.dispose();
    },
  };
}

export type PhinScene = ReturnType<typeof createPhinScene>;
