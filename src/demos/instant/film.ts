import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

import { studio, time } from './materials';
import { FILM } from './model';

/**
 * Instant film, front and back. The picture is graded like Fujifilm colour film — four looks,
 * after an instant print, a classic negative, a muted chrome slide and a vivid slide — with
 * grain, a red halation round the highlights, soft focus and a vignette, and it develops like
 * the real thing: out of the camera it's a dark slate grey; the dye layers come up one after
 * another, cyan first and the warm reds last. Shaking it (the song says so; the maker says
 * there's no need) stirs the chemistry into swirls and hurries it along.
 */

type F = THREE.Node<'float'>;
type V2 = THREE.Node<'vec2'>;
type V3 = THREE.Node<'vec3'>;

const { float, vec2, vec3, uniform, mix, smoothstep, pow, length, dot, abs, max, min, floor } = TSL;
const { oneMinus, saturate, uv, Fn } = TSL;

export type Look = {
  id: string;
  name: string;
  sat: number;
  contrast: number;
  /** Black lift: film never quite reaches black */
  lift: number;
  /** Split toning: added to the shadows and to the highlights */
  shadow: [number, number, number];
  high: [number, number, number];
  /** Greens pushed toward teal (the negative's cool greens) */
  teal: number;
  /** Blues and cyans pushed deeper and less saturated (the chrome's slate skies) */
  slate: number;
  halation: number;
  grain: number;
  vignette: number;
};

export const LOOKS: Look[] = [
  {
    id: 'instant',
    name: 'Instant',
    sat: 1.12,
    contrast: 1.06,
    lift: 0.055,
    shadow: [-0.02, 0.012, 0.05],
    high: [0.045, 0.02, -0.025],
    teal: 0.25,
    slate: 0,
    halation: 0.55,
    grain: 0.04,
    vignette: 0.28,
  },
  {
    id: 'neg',
    name: 'Classic Neg',
    sat: 0.92,
    contrast: 1.2,
    lift: 0.045,
    shadow: [-0.035, 0.03, 0.045],
    high: [0.05, 0.005, 0.02],
    teal: 0.6,
    slate: 0.15,
    halation: 0.45,
    grain: 0.035,
    vignette: 0.22,
  },
  {
    id: 'chrome',
    name: 'Chrome',
    sat: 0.72,
    contrast: 1.24,
    lift: 0.03,
    shadow: [0.0, 0.004, 0.02],
    high: [0.03, 0.022, -0.008],
    teal: 0.2,
    slate: 0.55,
    halation: 0.3,
    grain: 0.045,
    vignette: 0.32,
  },
  {
    id: 'vivid',
    name: 'Vivid',
    sat: 1.45,
    contrast: 1.26,
    lift: 0.01,
    shadow: [0.008, -0.012, 0.035],
    high: [0.025, 0.004, -0.004],
    teal: 0,
    slate: -0.15,
    halation: 0.35,
    grain: 0.03,
    vignette: 0.24,
  },
];

const color = (c: [number, number, number]) => uniform(new THREE.Color(...c));

/** The look in use, eased between presets by the scene */
export const look = {
  sat: uniform(LOOKS[0].sat),
  contrast: uniform(LOOKS[0].contrast),
  lift: uniform(LOOKS[0].lift),
  shadow: color(LOOKS[0].shadow),
  high: color(LOOKS[0].high),
  teal: uniform(LOOKS[0].teal),
  slate: uniform(LOOKS[0].slate),
  halation: uniform(LOOKS[0].halation),
  grain: uniform(LOOKS[0].grain),
  vignette: uniform(LOOKS[0].vignette),
};

/** The print's chemistry: how far it's developed, and how stirred up it is right now */
export const chem = {
  dev: uniform(0),
  swirl: uniform(0),
  flow: uniform(new THREE.Vector2(0, 0)),
  /** 1 for a photo rendered on the GPU (its rows run the other way), 0 for one from the camera */
  flip: uniform(0),
  /** The flash's light on a close subject */
  exposure: uniform(1),
};

const v3 = (n: unknown) => n as V3;

/** The grade itself: saturation, the greens and blues moved, an S-curve, split toning, lifted blacks */
const grade = Fn(([c]: [V3]) => {
  const l = TSL.luminance(c);
  const x = mix(vec3(l), c, look.sat).toVar();
  const green = saturate(x.g.sub(max(x.r, x.b)).mul(3));
  x.addAssign(vec3(-0.035, -0.02, 0.05).mul(green).mul(look.teal));
  const blue = saturate(x.b.sub(max(x.r, x.g.mul(0.9))).mul(2.5));
  x.assign(mix(x, vec3(TSL.luminance(x)).mul(vec3(0.82, 0.9, 1.05)), blue.mul(look.slate)));
  x.assign(x.sub(0.5).mul(look.contrast).add(0.5));
  x.assign(mix(x, smoothstep(0, 1, saturate(x)), 0.4));
  const l2 = TSL.luminance(saturate(x));
  x.addAssign(v3(look.shadow).mul(pow(oneMinus(l2), 2)));
  x.addAssign(v3(look.high).mul(pow(l2, 2)));
  return look.lift.add(saturate(x).mul(oneMinus(look.lift)));
});

/** Every node that samples the photo, so a new photo can be swapped into all of them */
const samplers: THREE.TextureNode[] = [];
let current: THREE.Texture = new THREE.DataTexture(new Uint8Array([64, 70, 76, 255]), 1, 1);
current.needsUpdate = true;

const sample = (at: V2, level?: number) => {
  const node = TSL.texture(current, at) as unknown as THREE.TextureNode;
  samplers.push(node);
  return (level === undefined
    ? node
    : (node as unknown as { level: (l: F) => unknown }).level(float(level))) as unknown as THREE.Node<'vec4'>;
};

export function setPhoto(texture: THREE.Texture) {
  current = texture;
  samplers.forEach((s) => (s.value = texture));
}

/** The picture side: the developing image inside the frame, all of it under a glossy skin */
export function filmFront() {
  const material = new THREE.MeshBasicNodeMaterial();
  const u = uv();
  const px = u.x.mul(FILM.w);
  const py = u.y.mul(FILM.h);
  const iw = FILM.w - FILM.side * 2;
  const ih = FILM.h - FILM.top - FILM.bottom;
  const ix = px.sub(FILM.side).div(iw);
  const iy = py.sub(FILM.bottom).div(ih);
  const at = vec2(saturate(ix), saturate(iy));
  const read = vec2(at.x, mix(at.y, oneMinus(at.y), chem.flip));
  const edge = min(min(ix, oneMinus(ix)).mul(iw), min(iy, oneMinus(iy)).mul(ih));
  const inside = smoothstep(-0.004, 0.004, edge);

  // ---- The photograph, graded ----
  const sharp = sample(read).rgb;
  const soft = sample(read, 1.5).rgb;
  const blur = sample(read, 4.5).rgb;
  const base = grade(mix(sharp, soft, 0.22).mul(chem.exposure));
  const hot = smoothstep(0.6, 0.95, TSL.luminance(blur));
  const halo = vec3(1, 0.32, 0.14).mul(hot).mul(look.halation).mul(0.32);
  const vig = smoothstep(0.95, 0.25, length(at.sub(0.5).mul(vec2(1.25, 1.0))));
  const graded = base.add(halo).mul(mix(oneMinus(look.vignette), float(1), vig));
  const grain = TSL.hash(floor(at.x.mul(1150)).add(floor(at.y.mul(1550)).mul(1777)))
    .sub(0.5)
    .mul(look.grain)
    .mul(float(0.65).add(oneMinus(TSL.luminance(graded)).mul(0.5)));
  const photo = graded.add(grain);

  // ---- Developing: the reagent spreads from the bottom; shaking stirs it ----
  const flow = chem.flow as unknown as V2;
  const warp = TSL.mx_noise_float(vec3(at.mul(2.3).add(flow), time.mul(0.35)));
  const fine = TSL.mx_noise_float(vec3(at.mul(6).sub(flow.mul(1.7)), time.mul(0.6).add(4)));
  const stir = warp
    .mul(0.65)
    .add(fine.mul(0.35))
    .mul(chem.swirl)
    .mul(oneMinus(chem.dev.mul(0.8)));
  const local = saturate(
    chem.dev
      .mul(1.14)
      .sub(0.07)
      .add(stir.mul(0.32))
      .add(oneMinus(at.y).sub(0.5).mul(0.08).mul(oneMinus(chem.dev)))
  );
  const fresh = vec3(0.19, 0.24, 0.27);
  const pR = smoothstep(0.24, 0.98, local);
  const pG = smoothstep(0.1, 0.8, local);
  const pB = smoothstep(0.0, 0.58, local);
  const developing = vec3(mix(fresh.x, photo.x, pR), mix(fresh.y, photo.y, pG), mix(fresh.z, photo.z, pB));
  const streak = smoothstep(0.45, 0.9, warp.mul(0.5).add(0.5)).mul(chem.swirl).mul(oneMinus(chem.dev));
  const picture = developing.add(vec3(0.03, 0.07, 0.1).mul(streak).mul(0.6));

  // ---- The frame: warm white, the picture a hair recessed ----
  const n = TSL.normalWorld;
  const lit = saturate(
    dot(n, vec3(-0.45, 0.7, 0.55))
      .mul(0.4)
      .add(0.75)
  );
  const tooth = TSL.mx_noise_float(vec3(u.mul(vec2(260, 410)), 2)).mul(0.012);
  const shade = smoothstep(0.06, 0.0, max(edge.negate(), 0)).mul(oneMinus(inside)).mul(0.06);
  const frame = vec3(0.955, 0.945, 0.915).mul(lit).sub(shade).add(tooth);
  const face = mix(frame, picture, inside);

  // ---- The glossy skin over all of it ----
  const facing = saturate(abs(dot(TSL.normalView, TSL.positionViewDirection)));
  const fresnel = float(0.04).add(pow(oneMinus(facing), 5).mul(0.96));
  const env = studio(TSL.reflectVector);
  const sheen = smoothstep(1.0, 1.25, TSL.luminance(env)).mul(0.35);
  material.colorNode = face
    .mul(oneMinus(fresnel.mul(0.6)))
    .add(env.mul(fresnel).mul(0.6))
    .add(sheen.mul(mix(float(0.4), float(1), inside)));
  return material;
}

/** The back of a print: black, faintly glossy */
export function filmBack() {
  const material = new THREE.MeshBasicNodeMaterial();
  const env = studio(TSL.reflectVector);
  const facing = saturate(abs(dot(TSL.normalView, TSL.positionViewDirection)));
  material.colorNode = vec3(0.035, 0.035, 0.04).add(env.mul(pow(oneMinus(facing), 3).mul(0.4).add(0.03)));
  return material;
}

/** The print's edges: the same white as the frame */
export function filmEdge() {
  const material = new THREE.MeshBasicNodeMaterial();
  material.colorNode = vec3(0.9, 0.89, 0.86);
  return material;
}

/** A photo as a texture: mipmapped, so the grade can blur it for halation and soft focus */
export function photoTexture(pixels: Uint8Array, width: number, height: number) {
  const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
