import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

import { chem, filmBack, filmEdge, filmFront, look, LOOKS, photoTexture, setPhoto } from './film';
import { dialTexture, SPEEDS } from './dials';
import {
  backdropMaterial,
  cameraBody,
  chrome,
  darkGlass,
  engraved,
  flashMaterial,
  gloss,
  knurled,
  lampMaterial,
  leatherette,
  lensGlass,
  markedRing,
  shadowMaterial,
  time as timeU,
} from './materials';
import {
  barrelGeometry,
  bezelGeometry,
  BODY,
  counterGeometry,
  doorGeometry,
  EYEPIECE,
  eyepieceGeometry,
  eyepieceGlassGeometry,
  FILM,
  filmGeometry,
  finderGeometry,
  flashGeometry,
  LENS,
  LENS_TRAVEL,
  lensGlassGeometry,
  lensRingGeometry,
  ledGeometry,
  lugGeometry,
  DIAL,
  dialFaceGeometry,
  dialGeometry,
  PLATES,
  SHUTTER,
  shutterGeometry,
  SLOT,
  slotGeometry,
  bodyGeometry,
  TOP,
} from './model';

/**
 * The instant camera, in the old rangefinder style, floating in a grey product studio. Pull the lens out and it switches on:
 * the barrel springs forward, the flash whines as it charges, the lamp goes green. Then it turns
 * its back to you and you're pulled in through the eyepiece to aim. On the shutter the flash
 * fires, you're pulled back out and the print comes up out of the slot in the top on the motor,
 * picture side to you as on the real thing; it flies out to you, dark, and develops as you shake it.
 */

export type Phase =
  'off' | 'powering' | 'on' | 'aiming' | 'aim' | 'ejecting' | 'presenting' | 'developing' | 'developed' | 'resetting';

export type Haptic = 'lens' | 'shutter' | 'motor' | 'shake' | 'ready' | 'tick';
export type Sound = 'lens' | 'charge' | 'shutter' | 'eject';

export type InstantEvents = {
  onPhase: (phase: Phase) => void;
  onHaptic: (kind: Haptic) => void;
  onSound: (kind: Sound) => void;
  /** 0..1 as the print develops, a few times a second */
  onDevelop: (progress: number) => void;
  /** Shaken hard for a while: the camera's maker would like a word */
  onTooHard: () => void;
};

/** Motion from the phone, each frame: acceleration and gravity in m/s², or null without sensors */
export type Motion = () => { ax: number; ay: number; az: number; gx: number; gy: number; gz: number } | null;

/** Finishes: the leatherette and the metal plates, and the colour the dials are engraved in */
export const FINISHES = [
  { id: 'silver', name: 'Silver', leather: '#151517', plate: '#DADBDD', ink: '#141416' },
  { id: 'brown', name: 'Brown', leather: '#5B3B27', plate: '#D7D5D1', ink: '#141416' },
  { id: 'black', name: 'Black', leather: '#141416', plate: '#2B2B2E', ink: '#E8E8E6' },
];

const FOV = 30;
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
/** The photo's size in pixels (the print's picture is 46 × 62 mm) */
export const PHOTO = { w: 744, h: 1004 };
/** Seconds to develop untouched (a real print takes a minute or two), and how much a hard shake adds */
const DEVELOP = 55;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function createInstantScene(
  context: GPUCanvasContext & { present: () => void },
  device: GPUDevice,
  events: InstantEvents,
  motion: Motion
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
  const eye = new THREE.PerspectiveCamera(FOV, width / height, 0.05, 400);
  scene.add(eye);

  // ---- The studio, in the camera's own colour ----
  const finish = {
    leather: new THREE.Color(FINISHES[0].leather),
    plate: new THREE.Color(FINISHES[0].plate),
    ink: new THREE.Color(FINISHES[0].ink),
  };
  const want = { leather: finish.leather.clone(), plate: finish.plate.clone(), ink: finish.ink.clone() };
  const leatherU = TSL.uniform(finish.leather.clone());
  const plateU = TSL.uniform(finish.plate.clone());
  const inkU = TSL.uniform(finish.ink.clone());
  const accentU = TSL.uniform(new THREE.Color('#D8401E'));
  const topU = TSL.uniform(new THREE.Color(0.87, 0.86, 0.84));
  const bottomU = TSL.uniform(new THREE.Color(0.6, 0.59, 0.57));
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), backdropMaterial(topU, bottomU));
  backdrop.position.z = -300;
  backdrop.renderOrder = -10;
  eye.add(backdrop);
  const shadowU = TSL.uniform(1);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(16, 16).rotateX(-Math.PI / 2), shadowMaterial(shadowU));
  shadow.position.y = -BODY.h / 2 - 2.2;
  shadow.renderOrder = -1;
  scene.add(shadow);

  // ---- The camera ----
  const cam = new THREE.Group();
  scene.add(cam);
  const metal = (center: [number, number], rim: number, axis: 'y' | 'z') => knurled(plateU, center, rim, axis);
  const black = gloss([0.035, 0.035, 0.04], 0.7);
  const rubber = gloss([0.05, 0.05, 0.055], 0.25);
  const fireU = TSL.uniform(0);
  const lampU = TSL.uniform(0);
  const lampColor = TSL.uniform(new THREE.Color(1, 0.45, 0.1));
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = cam) => {
    const o = new THREE.Mesh(g, m);
    parent.add(o);
    return o;
  };
  mesh(bodyGeometry(), cameraBody(leatherU, plateU, PLATES.top, PLATES.bottom, TOP));
  mesh(bezelGeometry(), metal([LENS.x, LENS.y], LENS.bezel, 'z'));
  mesh(flashGeometry(), flashMaterial(fireU));
  mesh(finderGeometry(), darkGlass());
  const shutter = mesh(shutterGeometry(), metal([SHUTTER.x, SHUTTER.z], SHUTTER.r + 0.16, 'y'));
  mesh(dialGeometry(), metal([DIAL.x, DIAL.z], DIAL.r, 'y'));
  mesh(dialFaceGeometry(), engraved(plateU, inkU, accentU, dialTexture(SPEEDS, 0)));
  lugGeometry().forEach((g) => mesh(g, chrome()));
  mesh(slotGeometry(), black);
  mesh(eyepieceGeometry(), rubber);
  mesh(eyepieceGlassGeometry(), darkGlass());
  mesh(doorGeometry(), leatherette(leatherU));
  mesh(counterGeometry(), darkGlass());
  mesh(ledGeometry(), lampMaterial(lampColor, lampU));
  const barrel = new THREE.Group();
  barrel.position.set(LENS.x, LENS.y, 0);
  cam.add(barrel);
  mesh(barrelGeometry(), metal([0, 0], LENS.barrel + 0.3, 'z'), barrel);
  mesh(lensRingGeometry(), markedRing(), barrel);
  mesh(lensGlassGeometry(), lensGlass(), barrel);
  const lensBack = BODY.d / 2 + 0.52 - 0.22 + 0.02;

  // ---- The print ----
  const film = new THREE.Mesh(filmGeometry(), [
    filmEdge(),
    filmEdge(),
    filmEdge(),
    filmEdge(),
    filmFront(),
    filmBack(),
  ]);
  film.visible = false;
  scene.add(film);
  let photoTex: THREE.Texture | null = null;

  // ---- State ----
  let phase: Phase = 'off';
  let phaseT = 0;
  let yaw = -0.45;
  let yawVel = 0;
  let idleFor = 0;
  let lens = 0;
  let lensV = 0;
  let lensOn = false;
  let fire = 0;
  let press = 0;
  let dev = 0;
  let lastDev = -1;
  let energy = 0;
  let hard = 0;
  let warned = false;
  let lastPeak = 0;
  const lp = new THREE.Vector3();
  const hp = new THREE.Vector3();
  let haveMotion = false;
  const wobble = new THREE.Vector2();
  const flow = new THREE.Vector2();
  let tiltX = 0;
  let tiltY = 0;
  let lookFrom = { ...LOOKS[0] };
  let lookTo = LOOKS[0];
  let lookT = 1;

  // Poses for the print, eased between
  const filmFrom = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const filmTo = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const tmpQ = new THREE.Quaternion();
  const tmpE = new THREE.Euler();
  const tmpV = new THREE.Vector3();
  const eyePos = new THREE.Vector3(0, 2, 60);
  const eyeLook = new THREE.Vector3(0, 0.4, 0);
  const wantPos = new THREE.Vector3();
  const eyeFromPos = new THREE.Vector3();
  const eyeFromLook = new THREE.Vector3();
  const wantLook = new THREE.Vector3();

  const setPhase = (p: Phase) => {
    phase = p;
    phaseT = 0;
    events.onPhase(p);
  };

  /** The orbit view: the whole camera, 70% of the screen's width or 55% of its height */
  const orbitDistance = () => {
    const aspect = width / height;
    return Math.max(BODY.h / 0.5 / 2 / TAN, BODY.w / 0.86 / 2 / (TAN * aspect));
  };
  /** The print up close: two thirds of the screen's height */
  const printDistance = () => {
    const aspect = width / height;
    return Math.max(FILM.h / 0.66 / 2 / TAN, FILM.w / 0.82 / 2 / (TAN * aspect));
  };

  const sizeBackdrop = () => {
    const h = 2 * 300 * TAN * 1.04;
    backdrop.scale.set(h * (width / height), h, 1);
  };
  sizeBackdrop();

  /** The eyepiece in the world, and the way out of it (the camera's back) */
  const eyepiece = () => {
    tmpV.set(EYEPIECE.x, EYEPIECE.y, -BODY.d / 2 - 0.3);
    return cam.localToWorld(tmpV.clone());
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
    phaseT += dt;

    if (canvas.clientWidth !== width || canvas.clientHeight !== height) {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      renderer.setSize(canvas.width, canvas.height, false);
      eye.aspect = width / height;
      eye.updateProjectionMatrix();
      sizeBackdrop();
    }

    // ---- Colour ----
    const blendColour = 1 - Math.exp(-dt * 6);
    finish.leather.lerp(want.leather, blendColour);
    finish.plate.lerp(want.plate, blendColour);
    finish.ink.lerp(want.ink, blendColour);
    leatherU.value.copy(finish.leather);
    plateU.value.copy(finish.plate);
    inkU.value.copy(finish.ink);

    // ---- Motion: shakes and tilt from the phone's sensors ----
    const m = motion();
    let shakeNow = 0;
    if (m) {
      haveMotion = true;
      tmpV.set(m.ax, m.ay, m.az);
      lp.lerp(tmpV, 1 - Math.exp(-dt * 4));
      hp.subVectors(tmpV, lp);
      shakeNow = hp.length();
      tiltX += (THREE.MathUtils.clamp(m.gz / 9.81, -1, 1) * 0.45 - tiltX) * Math.min(1, dt * 6);
      tiltY += (THREE.MathUtils.clamp(-m.gx / 9.81, -1, 1) * 0.55 - tiltY) * Math.min(1, dt * 6);
    }
    const shaking = phase === 'developing' || phase === 'developed';
    if (shaking && shakeNow > 0) {
      energy = Math.max(energy, THREE.MathUtils.smoothstep(shakeNow, 3, 16));
      if (shakeNow > 9 && t - lastPeak > 0.13) {
        lastPeak = t;
        flow.x += hp.x * 0.04;
        flow.y += hp.y * 0.04;
        events.onHaptic('shake');
      }
      wobble.x += (hp.x * 0.025 - wobble.x) * Math.min(1, dt * 18);
      wobble.y += (hp.y * 0.025 - wobble.y) * Math.min(1, dt * 18);
    }
    energy *= Math.exp(-dt * 2.2);
    wobble.multiplyScalar(Math.exp(-dt * 5));

    // ---- Turning (orbit views) ----
    idleFor += dt;
    yawVel *= Math.exp(-dt * 2.4);
    if (idleFor > 3 && (phase === 'off' || phase === 'on')) yaw += Math.sin(t * 0.35) * dt * 0.08;
    yaw += yawVel * dt;

    // ---- The lens on its spring ----
    const lensWant = lensOn ? 1 : 0;
    lensV += ((lensWant - lens) * 260 - lensV * 15) * dt;
    lens += lensV * dt;
    barrel.position.z = lensBack + lens * LENS_TRAVEL;
    fire = Math.max(0, fire - dt * 4.5);
    fireU.value = fire * fire;
    press = Math.max(0, press - dt * 6);
    shutter.position.y = -press * 0.1;

    // ---- The phases ----
    switch (phase) {
      case 'powering': {
        // The flash charges with its whine, the lamp breathing orange, then steady green
        lampColor.value.setRGB(1, 0.45, 0.1);
        lampU.value = 0.55 + 0.45 * Math.sin(phaseT * 14);
        if (phaseT >= 1.15) {
          lampColor.value.setRGB(0.3, 1, 0.45);
          lampU.value = 1;
          events.onHaptic('ready');
          setPhase('on');
        }
        break;
      }
      case 'aiming': {
        if (phaseT >= 1.5) setPhase('aim');
        break;
      }
      case 'ejecting': {
        // Out of the slot on the motor, in little steps of the gear train
        const k = clamp01(phaseT / 1.25);
        const stepped = k + Math.sin(k * Math.PI * 22) * 0.008;
        const y = BODY.h / 2 - FILM.h / 2 - 0.2 + stepped * (FILM.h - 1.1);
        film.position.set(SLOT.x, y, SLOT.z);
        film.quaternion.identity();
        film.position.applyMatrix4(cam.matrixWorld);
        film.quaternion.copy(cam.quaternion);
        // The print comes out picture side to the back, as on the real camera
        film.quaternion.multiply(tmpQ.setFromAxisAngle(tmpV.set(0, 1, 0), Math.PI));
        cam.position.x = Math.sin(t * 90) * 0.012 * (k < 1 ? 1 : 0);
        if (phaseT >= 1.35) {
          filmFrom.pos.copy(film.position);
          filmFrom.quat.copy(film.quaternion);
          setPhase('presenting');
        }
        break;
      }
      case 'presenting':
      case 'developing':
      case 'developed': {
        if (phase === 'presenting') {
          const k = ease(phaseT / 1.3);
          filmTo.pos.set(0, 0, 0);
          tmpE.set(0.06, 0, -0.04);
          filmTo.quat.setFromEuler(tmpE);
          film.position.lerpVectors(filmFrom.pos, filmTo.pos, k);
          // A lift and a flip on the way
          film.position.y += Math.sin(Math.PI * k) * 2.5;
          film.quaternion.slerpQuaternions(filmFrom.quat, filmTo.quat, easeOut(phaseT / 1.1));
          if (phaseT >= 1.3) setPhase('developing');
        } else {
          tmpE.set(
            0.06 + tiltX + wobble.y * 0.5,
            tiltY + wobble.x * 0.5 + (haveMotion ? 0 : Math.sin(t * 0.6) * 0.12),
            -0.04 + wobble.x * 0.25
          );
          film.quaternion.slerp(tmpQ.setFromEuler(tmpE), Math.min(1, dt * 8));
          film.position.set(wobble.x * 1.4, wobble.y * 1.4, 0);
        }
        if (phase !== 'presenting') {
          // It develops on its own in about a minute; shaking hurries it and stirs it up
          dev = Math.min(1, dev + dt * (1 / DEVELOP + energy * 0.17));
          if (energy > 0.75) hard += dt;
          else hard = Math.max(0, hard - dt * 0.5);
          if (hard > 2.5 && !warned) {
            warned = true;
            events.onTooHard();
          }
          if (Math.abs(dev - lastDev) > 0.01 || (dev >= 1 && lastDev < 1)) {
            lastDev = dev;
            events.onDevelop(dev);
          }
          if (phase === 'developing' && dev >= 1) {
            events.onHaptic('ready');
            setPhase('developed');
          }
        }
        break;
      }
      case 'resetting': {
        // The print is tossed up and away, spinning, as the camera rises back into view below it
        const k = clamp01(phaseT / 0.75);
        const toss = k * k;
        film.position.set(filmFrom.pos.x + toss * 5, filmFrom.pos.y + toss * 17, filmFrom.pos.z - toss * 2);
        tmpE.set(0.06 + toss * 0.5, toss * 0.6, -0.04 - toss * 0.9);
        film.quaternion.setFromEuler(tmpE);
        if (phaseT >= 0.75) film.visible = false;
        if (phaseT >= 1.35) setPhase('on');
        break;
      }
      default:
        break;
    }
    chem.dev.value = dev;
    chem.swirl.value += (energy - chem.swirl.value) * Math.min(1, dt * 5);
    chem.flow.value.copy(flow);

    // ---- The look, eased ----
    if (lookT < 1) {
      lookT = Math.min(1, lookT + dt * 2.5);
      const k = ease(lookT);
      look.sat.value = lerp(lookFrom.sat, lookTo.sat, k);
      look.contrast.value = lerp(lookFrom.contrast, lookTo.contrast, k);
      look.lift.value = lerp(lookFrom.lift, lookTo.lift, k);
      look.teal.value = lerp(lookFrom.teal, lookTo.teal, k);
      look.slate.value = lerp(lookFrom.slate, lookTo.slate, k);
      look.halation.value = lerp(lookFrom.halation, lookTo.halation, k);
      look.grain.value = lerp(lookFrom.grain, lookTo.grain, k);
      look.vignette.value = lerp(lookFrom.vignette, lookTo.vignette, k);
      look.shadow.value.setRGB(
        ...(lookFrom.shadow.map((v, i) => lerp(v, lookTo.shadow[i], k)) as [number, number, number])
      );
      look.high.value.setRGB(...(lookFrom.high.map((v, i) => lerp(v, lookTo.high[i], k)) as [number, number, number]));
    }

    // ---- Where the camera body and the eye go ----
    const D = orbitDistance();
    const away =
      phase === 'presenting'
        ? ease(phaseT / 1.2)
        : phase === 'developing' || phase === 'developed'
          ? 1
          : phase === 'resetting'
            ? 1 - ease((phaseT - 0.1) / 1.2)
            : 0;
    const rising = phase === 'resetting' ? away : 0;
    const back = phase === 'aiming' ? ease(phaseT / 0.7) : phase === 'aim' ? 1 : 0;
    const showTop = phase === 'ejecting' ? ease(phaseT / 0.5) : phase === 'presenting' ? 1 : 0;
    const floatY = Math.sin(t * 1.1) * 0.25;
    cam.rotation.set(
      lerp(0.08, 0.42, showTop) - rising * 0.35,
      lerp(yaw, Math.PI + 0.08, back) * (1 - showTop) + -0.3 * showTop + rising * 0.5,
      rising * 0.08
    );
    cam.position.y = floatY * (1 - back) - away * 26;
    cam.updateMatrixWorld();
    shadowU.value = 1 - away;
    shadow.position.y = -BODY.h / 2 - 2.2;

    if (phase === 'aiming') {
      // Turned round, then in through the eyepiece until it fills the view
      const k = ease((phaseT - 0.45) / 1.05);
      const at = eyepiece();
      wantLook.lerpVectors(eyeLook.set(0, 0.4, 0), at, ease((phaseT - 0.2) / 0.8));
      wantPos.set(0, 2, D).lerp(tmpV.copy(at).add(new THREE.Vector3(0, 0, -0.9).applyQuaternion(cam.quaternion)), k);
      eyePos.copy(wantPos);
      eyeLook.copy(wantLook);
    } else if (phase === 'developing' || phase === 'developed' || phase === 'presenting') {
      const P = printDistance();
      const k = phase === 'presenting' ? ease(phaseT / 1.3) : 1;
      // The print sits a little above the middle, clear of the words under it
      wantPos.set(0, lerp(2, -0.75, k), lerp(D * 0.8, P, k));
      wantLook.set(0, lerp(1.5, -0.95, k), 0);
      eyePos.lerp(wantPos, Math.min(1, dt * 5));
      eyeLook.lerp(wantLook, Math.min(1, dt * 5));
    } else if (phase === 'ejecting') {
      // Pulled back out of the eyepiece, to see the print come up out of the top
      wantPos.set(0, 6.5, D * 1.02);
      wantLook.set(0, 3.2, 0);
      const k = 1 - Math.exp(-dt * (phaseT < 0.05 ? 60 : 4));
      eyePos.lerp(wantPos, k);
      eyeLook.lerp(wantLook, k);
    } else if (phase === 'resetting') {
      // One eased move from the print back out to the whole camera
      const k = ease(phaseT / 1.3);
      eyePos.lerpVectors(eyeFromPos, tmpV.set(0, 2, D), k);
      eyeLook.lerpVectors(eyeFromLook, wantLook.set(0, 0.4, 0), k);
    } else if (phase !== 'aim') {
      wantPos.set(0, 2, D);
      wantLook.set(0, 0.4, 0);
      eyePos.lerp(wantPos, Math.min(1, dt * 3.5));
      eyeLook.lerp(wantLook, Math.min(1, dt * 3.5));
    }
    eye.position.copy(eyePos);
    eye.lookAt(eyeLook);
    eye.updateMatrixWorld();

    if (!warmed) {
      warmed = true;
      film.visible = true;
      renderer.render(scene, eye);
      film.visible = false;
    }
    renderer.render(scene, eye);
    context.present();
    if (onFirstFrame) {
      const cb = onFirstFrame;
      onFirstFrame = null;
      cb();
    }
  });

  const developedPhoto = (texture: THREE.Texture) => {
    photoTex?.dispose();
    photoTex = texture;
    setPhoto(texture);
  };

  return {
    setFinish(i: number) {
      want.leather.set(FINISHES[i].leather);
      want.plate.set(FINISHES[i].plate);
      want.ink.set(FINISHES[i].ink);
    },
    turn(dx: number) {
      idleFor = 0;
      if (phase === 'off' || phase === 'on') yaw += dx * 0.01;
    },
    fling(vx: number) {
      if (phase === 'off' || phase === 'on') yawVel = THREE.MathUtils.clamp(vx * 0.01, -8, 8);
    },
    /** Pull the lens out: on, and it charges */
    power() {
      if (phase !== 'off') return;
      lensOn = true;
      events.onSound('lens');
      events.onHaptic('lens');
      setTimeout(() => events.onSound('charge'), 180);
      setPhase('powering');
    },
    powerOff() {
      if (phase !== 'on') return;
      lensOn = false;
      lampU.value = 0;
      events.onHaptic('lens');
      events.onSound('lens');
      setPhase('off');
    },
    /** Turn the camera round and go in through the eyepiece */
    aim() {
      if (phase !== 'on') return;
      setPhase('aiming');
    },
    cancelAim() {
      if (phase !== 'aim') return;
      setPhase('on');
    },
    /** The shutter: the flash fires and the print comes out with `photo` on it (RGBA, bottom row first) */
    capture(photo: { pixels: Uint8Array; width: number; height: number } | null) {
      if (phase !== 'aim' || !photo) return;
      press = 1;
      fire = 1;
      events.onSound('shutter');
      events.onHaptic('shutter');
      developedPhoto(photoTexture(photo.pixels, photo.width, photo.height));
      dev = 0;
      lastDev = -1;
      energy = 0;
      hard = 0;
      warned = false;
      flow.set(Math.random() * 10, Math.random() * 10);
      film.visible = true;
      setTimeout(() => {
        events.onSound('eject');
        events.onHaptic('motor');
      }, 260);
      setPhase('ejecting');
    },
    /** Without motion sensors (the simulator) a print can be shaken by dragging it */
    shakeBy(dx: number, dy: number) {
      if (phase !== 'developing' && phase !== 'developed') return;
      const v = Math.hypot(dx, dy);
      energy = Math.max(energy, THREE.MathUtils.smoothstep(v, 4, 40));
      wobble.x += dx * 0.004;
      wobble.y -= dy * 0.004;
      const t = (performance.now() - start) / 1000;
      if (v > 18 && t - lastPeak > 0.12) {
        lastPeak = t;
        flow.x += dx * 0.01;
        flow.y -= dy * 0.01;
        events.onHaptic('shake');
      }
    },
    setLook(i: number) {
      lookFrom = {
        ...lookTo,
        sat: look.sat.value,
        contrast: look.contrast.value,
        lift: look.lift.value,
        teal: look.teal.value,
        slate: look.slate.value,
        halation: look.halation.value,
        grain: look.grain.value,
        vignette: look.vignette.value,
        shadow: [look.shadow.value.r, look.shadow.value.g, look.shadow.value.b],
        high: [look.high.value.r, look.high.value.g, look.high.value.b],
      };
      lookTo = LOOKS[i];
      lookT = 0;
      events.onHaptic('tick');
    },
    /** Toss the print and take another */
    again() {
      if (phase !== 'developed' && phase !== 'developing') return;
      filmFrom.pos.copy(film.position);
      eyeFromPos.copy(eyePos);
      eyeFromLook.copy(eyeLook);
      events.onHaptic('tick');
      setPhase('resetting');
    },
    onFirstFrame(cb: () => void) {
      onFirstFrame = cb;
    },
    stats() {
      const total = gaps.reduce((s, g) => s + g, 0);
      return {
        fps: Math.round((gaps.length * 1000) / Math.max(1, total)),
        worstMs: Math.round(Math.max(0, ...gaps)),
        phase,
        dev: Math.round(dev * 100) / 100,
      };
    },
    dispose() {
      renderer.setAnimationLoop(null);
      photoTex?.dispose();
      renderer.dispose();
    },
  };
}

export type InstantScene = ReturnType<typeof createInstantScene>;
