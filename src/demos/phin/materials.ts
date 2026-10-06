import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

import { GLASS } from './model';

/**
 * Everything is lit by one imagined studio: a warm dark room with a big softbox front left, a
 * strip light behind on the right and a lamp overhead. Metal and glass reflect it (looked up by
 * the reflection vector, so highlights slide across the parts as they turn), the rest takes a
 * soft key from the same softbox. No lights or environment maps: react-native-webgpu renders
 * straight to the canvas, and these are cheap enough to run at 120 Hz.
 */

type F = THREE.Node<'float'>;
type V3 = THREE.Node<'vec3'>;

const { float, vec2, vec3, uniform, mix, smoothstep, pow, exp, sin, length, dot, abs, step } = TSL;
const { oneMinus, saturate, atan, normalize, uv, Fn } = TSL;

export const time = uniform(0);

/** Toward the softbox */
export const KEY = new THREE.Vector3(-0.55, 0.62, 0.56).normalize();
const key = vec3(KEY.x, KEY.y, KEY.z);

/** The studio seen along a direction */
export const studio = Fn(([d]: [V3]) => {
  const dir = normalize(d);
  const room = mix(vec3(0.05, 0.043, 0.038), vec3(0.17, 0.155, 0.14), saturate(dir.y.mul(0.6).add(0.5)));
  const az = atan(dir.x, dir.z);
  // The camera looks down, so a wall facing it reflects the space below eye level: the lights
  // stand tall, down to the table, and a white card leans in front, as in a product shoot
  const card = smoothstep(0.8, 0.38, abs(az.sub(0.08)))
    .mul(smoothstep(-0.62, -0.4, dir.y))
    .mul(smoothstep(0.45, 0.2, dir.y));
  const box = smoothstep(0.42, 0.28, abs(az.add(0.85)))
    .mul(smoothstep(-0.6, -0.42, dir.y))
    .mul(smoothstep(0.8, 0.62, dir.y));
  const strip = smoothstep(0.1, 0.035, abs(az.sub(2.3)))
    .mul(smoothstep(-0.6, -0.4, dir.y))
    .mul(smoothstep(0.88, 0.66, dir.y));
  const fill = smoothstep(0.55, 0.2, abs(az.sub(1.05)))
    .mul(smoothstep(-0.1, 0.1, dir.y))
    .mul(smoothstep(0.5, 0.3, dir.y));
  const top = smoothstep(0.8, 0.96, dir.y);
  const table = smoothstep(-0.45, -0.75, dir.y);
  return room
    .add(vec3(0.5, 0.48, 0.46).mul(card))
    .add(vec3(1.85, 1.65, 1.42).mul(box))
    .add(vec3(1.3, 1.24, 1.18).mul(strip))
    .add(vec3(0.3, 0.23, 0.17).mul(fill))
    .add(vec3(1.0, 0.9, 0.78).mul(top))
    .mul(oneMinus(table.mul(0.65)))
    .add(vec3(0.085, 0.048, 0.03).mul(table));
});

const facing = () => saturate(abs(dot(TSL.normalView, TSL.positionViewDirection)));
const softKey = () => pow(saturate(dot(TSL.normalWorld, key).mul(0.5).add(0.5)), 1.5);

/**
 * Turned aluminium: the studio in its reflection, blurred a little for the brushed finish, with
 * the fine concentric rings a lathe leaves (`rings` 0 for parts that weren't turned)
 */
export function metal(tint: [number, number, number], rough = 0.3, rings = 1) {
  const material = new THREE.MeshBasicNodeMaterial();
  const n = TSL.normalWorld;
  const r = TSL.reflectVector;
  const env = mix(studio(r), studio(normalize(mix(r, n, 0.6))), rough);
  const fres = pow(oneMinus(facing()), 4);
  const radius = length(TSL.positionGeometry.xz);
  const lines = TSL.mx_noise_float(vec3(radius.mul(240), 0.3, 0.7)).mul(rings);
  material.colorNode = env
    .mul(0.84)
    .add(vec3(0.3, 0.29, 0.28).mul(softKey()))
    .mul(vec3(...tint))
    .mul(lines.mul(0.09).add(1))
    .add(env.mul(fres).mul(0.3));
  return material;
}

/** Clear glass: only its reflections and edges show, the solid base a touch greener */
export function glass(side: THREE.Side) {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side });
  const fres = pow(oneMinus(facing()), 2.6);
  const env = studio(TSL.reflectVector);
  const glint = smoothstep(0.7, 1.9, TSL.luminance(env)).mul(0.55);
  const base = smoothstep(0.42, 0.22, TSL.positionGeometry.y);
  material.colorNode = mix(env, vec3(0.78, 0.9, 0.85), fres.mul(0.35).add(base.mul(0.25)));
  material.opacityNode = saturate(fres.mul(0.7).add(glint.mul(0.85)).add(0.03).add(base.mul(0.16))).mul(
    side === THREE.BackSide ? 0.5 : 1
  );
  return material;
}

// ---- The brew ----

/** Milk and coffee in the glass (heights from the glass's bottom), and the state of the brew */
export const brew = {
  top: uniform(GLASS.floor),
  milkTop: uniform(GLASS.floor + 0.42),
  /** 0 layered → 1 stirred together */
  stir: uniform(0),
  /** How hard it's being stirred right now */
  swirl: uniform(0),
  /** The grounds soaked */
  wet: uniform(0),
  /** Water hitting the chamber */
  pour: uniform(0),
  /** The grounds blooming: CO2 bubbling up through the first splash of water */
  bloom: uniform(0),
  /** The dip a fast stir pulls in the middle of the surface */
  vortex: uniform(0),
  /** The pale foam a hard stir whips up from the condensed milk, floating on top */
  foam: uniform(0),
  /** Where drops last landed: x and z on the surface (in units of its radius), when, and how hard */
  ripples: Array.from({ length: 8 }, () => uniform(new THREE.Vector4(0, 0, -100, 0))),
};

/**
 * The liquid's shape: a unit cylinder fitted inside the glass from its floor to `brew.top`, the
 * wall's taper and all, so the level can rise without new geometry
 */
function liquidPosition() {
  const g = TSL.positionGeometry;
  const y = mix(float(GLASS.floor), brew.top, g.y);
  const wall = float(GLASS.r0).add(y.sub(GLASS.y0).mul((GLASS.r1 - GLASS.r0) / (GLASS.y1 - GLASS.y0)));
  const r = mix(float(0.925), wall, saturate(y.sub(GLASS.floor).div(0.03))).sub(0.008);
  const dip = step(0.999, g.y)
    .mul(oneMinus(dot(g.xz, g.xz)))
    .mul(brew.vortex)
    .mul(0.09);
  return vec3(g.x.mul(r), y.sub(dip), g.z.mul(r));
}

/** The liquid seen through the glass: condensed milk under black coffee, marbling as it's stirred */
export function liquidSide() {
  const material = new THREE.MeshBasicNodeMaterial();
  material.positionNode = liquidPosition();
  const g = TSL.positionGeometry;
  const y = mix(float(GLASS.floor), brew.top, g.y);
  const angle = atan(g.x, g.z);
  const wave = sin(angle.mul(3).add(time.mul(5)).add(y.mul(9)))
    .mul(0.1)
    .mul(brew.swirl);
  const line = brew.milkTop.add(wave);
  const milk = smoothstep(line.add(0.025), line.sub(0.025), y);
  const edge = pow(oneMinus(facing()), 1.3);
  const lit = softKey();
  const coffee = mix(vec3(0.045, 0.022, 0.013), vec3(0.42, 0.19, 0.07), edge.mul(0.85).mul(lit.add(0.25)));
  const cream = vec3(0.95, 0.87, 0.67).mul(lit.mul(0.3).add(0.72));
  const mixed = mix(vec3(0.46, 0.27, 0.14), vec3(0.76, 0.53, 0.32), edge.mul(0.75)).mul(lit.mul(0.25).add(0.8));
  const marble = TSL.mx_noise_float(vec3(angle.mul(1.6).add(time.mul(2.4)), y.mul(4.5), time.mul(0.7)))
    .mul(0.5)
    .add(0.5);
  const blend = smoothstep(marble.sub(0.22), marble.add(0.22), brew.stir.mul(1.5).sub(0.25));
  const spec = studio(TSL.reflectVector).mul(0.13);
  // The foam on top, seen edge-on through the glass as a pale band
  const foamLine = brew.top.sub(brew.foam.mul(0.075));
  const band = smoothstep(foamLine.sub(0.012), foamLine.add(0.012), y).mul(step(0.001, brew.foam));
  const froth = vec3(0.88, 0.76, 0.6).mul(lit.mul(0.25).add(0.78));
  material.colorNode = mix(mix(mix(coffee, cream, milk), mixed, blend), froth, band).add(spec.mul(oneMinus(band)));
  return material;
}

/** The liquid's surface: crema, rings where the drops land, a spiral while it's stirred */
export function liquidTop() {
  const material = new THREE.MeshBasicNodeMaterial();
  material.positionNode = liquidPosition();
  const p = vec2(TSL.positionGeometry.x, TSL.positionGeometry.z);
  const hasCoffee = smoothstep(0.0, 0.05, brew.top.sub(brew.milkTop));
  // Crema: a fine microfoam, paler where it gathers against the glass
  const foam = TSL.mx_worley_noise_float(vec3(p.mul(42), time.mul(0.04)));
  const bubbles = smoothstep(0.04, 0.36, foam);
  const rim = smoothstep(0.55, 0.98, length(p));
  const crema = mix(vec3(0.27, 0.14, 0.065), vec3(0.45, 0.26, 0.12), rim.mul(0.65).add(bubbles.mul(0.22)));
  const milkTop = vec3(0.96, 0.89, 0.71);
  const mixedTop = mix(vec3(0.6, 0.4, 0.23), vec3(0.74, 0.54, 0.34), rim.mul(0.5).add(bubbles.mul(0.18)));
  const stirred = mix(mix(milkTop, crema, hasCoffee), mixedTop, smoothstep(0.3, 0.9, brew.stir));
  // Foam: big soft bubbles over fine ones, spreading in from where the stir pulled it together
  const suds = TSL.mx_worley_noise_float(vec3(p.mul(22), time.mul(0.03)));
  const fines = TSL.mx_worley_noise_float(vec3(p.mul(64), 3.1));
  const froth = mix(
    vec3(0.66, 0.47, 0.3),
    vec3(0.86, 0.72, 0.55),
    smoothstep(0.04, 0.4, suds)
      .mul(0.6)
      .add(smoothstep(0.04, 0.3, fines).mul(0.4))
  );
  // It spreads out from the middle and, once it's beaten up, covers the whole top
  const edge = brew.foam.mul(1.7).add(TSL.mx_noise_float(vec3(p.mul(4), 0.7)).mul(0.12));
  const cover = smoothstep(edge, edge.sub(0.35), length(p)).mul(step(0.001, brew.foam));
  const base = mix(stirred, froth, cover);
  const angle = atan(p.x, p.y);
  const spiral = sin(angle.mul(2).add(length(p).mul(10)).sub(time.mul(10)))
    .mul(0.5)
    .add(0.5);
  let ring: F = float(0);
  // Capillary rings run out fast (about 20 cm/s at this scale), a second slower one behind
  for (const r of brew.ripples) {
    const rip = r as unknown as THREE.Node<'vec4'>;
    const age = time.sub(rip.z);
    const d = length(p.sub(vec2(rip.x, rip.y)));
    const fade = exp(age.mul(-5)).mul(step(0, age)).mul(rip.w);
    const first = smoothstep(0.05, 0, abs(d.sub(age.mul(4.6))));
    const second = smoothstep(0.04, 0, abs(d.sub(age.mul(2.7)))).mul(0.6);
    const crater = smoothstep(0.12, 0, d).mul(exp(age.mul(-30)));
    ring = ring.add(first.add(second).mul(fade)).sub(crater.mul(rip.w).mul(0.5));
  }
  const env = studio(TSL.reflectVector);
  material.colorNode = base
    .mul(spiral.mul(brew.swirl).mul(0.35).add(1))
    .add(env.mul(ring.mul(0.35).add(0.2)).mul(oneMinus(cover.mul(0.75))))
    .add(ring.mul(0.04));
  return material;
}

/** The water in the chamber, seen from above with the lid off: dark, foaming where it's poured */
export function chamberWater() {
  const material = new THREE.MeshBasicNodeMaterial();
  const p = vec2(TSL.positionGeometry.x, TSL.positionGeometry.z);
  const r = length(p);
  const foam = TSL.mx_worley_noise_float(vec3(p.mul(9), time.mul(0.4)));
  const froth = smoothstep(0.1, 0.5, foam).mul(smoothstep(0.75, 0.0, r).mul(brew.pour).add(0.35));
  const swirl = sin(atan(p.x, p.y).mul(3).add(r.mul(12)).sub(time.mul(7)))
    .mul(0.5)
    .add(0.5)
    .mul(brew.pour);
  // Blooming: fat CO2 bubbles rise through the grounds and pop at the top
  const big = TSL.mx_worley_noise_float(vec3(p.mul(5.5), time.mul(0.9)));
  const bubbles = smoothstep(0.32, 0.12, big).mul(brew.bloom);
  const color = mix(
    vec3(0.07, 0.035, 0.018),
    vec3(0.5, 0.31, 0.16),
    froth.mul(0.8).add(swirl.mul(0.12)).add(bubbles.mul(0.9))
  );
  material.colorNode = color.add(studio(TSL.reflectVector).mul(0.22));
  return material;
}

/** Ground robusta: specks of dark and lighter roast, glinting once it's wet */
export function groundsMaterial() {
  const material = new THREE.MeshBasicNodeMaterial();
  const q = TSL.positionGeometry.mul(52);
  const speck = TSL.mx_noise_float(q).mul(0.5).add(0.5);
  const fine = TSL.mx_noise_float(q.mul(2.6)).mul(0.5).add(0.5);
  const dry = mix(
    vec3(0.15, 0.085, 0.048),
    vec3(0.38, 0.23, 0.125),
    smoothstep(0.3, 0.8, speck.mul(0.7).add(fine.mul(0.3)))
  );
  const color = mix(dry, dry.mul(0.48), brew.wet).mul(softKey().mul(0.6).add(0.5));
  const glints = pow(fine, 8).mul(brew.wet).mul(studio(TSL.reflectVector)).mul(0.7);
  material.colorNode = color.add(glints);
  return material;
}

/** A drop of coffee: a dark glossy bead */
/** Toward the middle of the softbox: a wet bead shows it as one sharp point */
const BOX = new THREE.Vector3(Math.sin(-0.85), 0.28, Math.cos(-0.85)).normalize();

/**
 * Coffee in a drop, shaded as a liquid: nearly black through its thick middle, glowing amber at
 * the thin rim, and amber again at the bottom where the drop works as a lens and gathers the
 * light coming through it; over that the room's reflection, by Fresnel (water's 2% head-on,
 * all of it at grazing), with the softbox as a crisp window on the glossy skin
 */
export function dropMaterial() {
  const material = new THREE.MeshBasicNodeMaterial();
  const f = facing();
  const n = TSL.normalWorld;
  const thin = pow(oneMinus(f), 1.4);
  const lens = smoothstep(-0.15, -0.85, n.y).mul(pow(f, 0.6));
  const body = vec3(0.025, 0.011, 0.005)
    .add(vec3(0.5, 0.21, 0.06).mul(thin).mul(softKey().mul(0.6).add(0.4)))
    .add(vec3(0.62, 0.3, 0.09).mul(lens).mul(0.75));
  const r = normalize(TSL.reflectVector);
  const fresnel = float(0.02).add(pow(oneMinus(f), 5).mul(0.98));
  const window = studio(r);
  const glint = pow(saturate(dot(r, vec3(BOX.x, BOX.y, BOX.z))), 140).mul(2.2);
  material.colorNode = body
    .mul(oneMinus(fresnel))
    .add(window.mul(fresnel.mul(0.9).add(0.05)))
    .add(glint);
  return material;
}

/** Coffee splashed up from the glass: black before it's stirred, cà phê sữa after */
export function splashMaterial() {
  const material = new THREE.MeshBasicNodeMaterial();
  const f = facing();
  const thin = pow(oneMinus(f), 1.4);
  const deep = mix(vec3(0.03, 0.013, 0.006), vec3(0.42, 0.25, 0.13), brew.stir);
  const edge = mix(vec3(0.5, 0.21, 0.06), vec3(0.82, 0.6, 0.38), brew.stir);
  const body = mix(deep, edge, thin.mul(softKey().mul(0.6).add(0.4)));
  const r = normalize(TSL.reflectVector);
  const fresnel = float(0.02).add(pow(oneMinus(f), 5).mul(0.98));
  const glint = pow(saturate(dot(r, vec3(BOX.x, BOX.y, BOX.z))), 140).mul(2.2);
  material.colorNode = body
    .mul(oneMinus(fresnel))
    .add(studio(r).mul(fresnel.mul(0.9).add(0.05)))
    .add(glint);
  return material;
}

/** The kettle's stream: hot water, clear, rippling as it falls */
export function streamMaterial(amount: F) {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const v = uv();
  const flow = TSL.mx_noise_float(vec3(v.x.mul(5), v.y.mul(16).add(time.mul(11)), 0))
    .mul(0.5)
    .add(0.5);
  const env = studio(TSL.reflectVector);
  material.colorNode = env
    .mul(0.85)
    .add(vec3(0.16, 0.13, 0.1))
    .add(flow.mul(0.22));
  material.opacityNode = saturate(
    float(0.22)
      .add(pow(oneMinus(facing()), 1.4).mul(0.6))
      .add(flow.mul(0.25))
  ).mul(amount);
  return material;
}

/** A wisp of steam on a camera-facing card */
export function steamMaterial(amount: F, offset: number) {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const v = uv();
  const sway = sin(v.y.mul(4).sub(time.mul(1.3)).add(offset))
    .mul(0.08)
    .mul(v.y);
  const x = v.x.sub(0.5).add(sway);
  const t = time.mul(0.35).add(offset);
  const a = TSL.mx_noise_float(vec3(x.mul(3.4), v.y.mul(2.3).sub(time.mul(0.62)), t));
  const b = TSL.mx_noise_float(vec3(x.mul(7.5), v.y.mul(5).sub(time.mul(1.15)), t.add(4)));
  const wisps = saturate(a.mul(0.75).add(b.mul(0.35)).add(0.12));
  const column = smoothstep(0.34, 0.0, abs(x))
    .mul(smoothstep(0.0, 0.22, v.y))
    .mul(smoothstep(1.0, 0.42, v.y));
  material.colorNode = vec3(1, 0.97, 0.93);
  material.opacityNode = wisps.mul(column).mul(amount).mul(0.3);
  return material;
}

/**
 * Ice as liquid glass: it bends what's behind it (the coffee, the glass, the room, read back from
 * the frame drawn so far and offset by the surface's slope), frosts at the core, catches the
 * studio along its edges by Fresnel and throws a bright rim where its rounded corners turn away
 */
export function iceMaterial() {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const p = TSL.positionGeometry;
  const f = facing();
  const nv = TSL.normalView;
  // Refraction: a thick block shifts the view a lot near its edges, little straight through
  const bend = nv.xy.mul(pow(oneMinus(f), 0.8).mul(0.028).add(0.006));
  const behind = TSL.viewportSharedTexture(TSL.viewportSafeUV(TSL.screenUV.sub(bend))).rgb;
  // A second, slightly further sample for each colour fringe: a whisper of dispersion
  const fringe = TSL.viewportSharedTexture(TSL.viewportSafeUV(TSL.screenUV.sub(bend.mul(1.08)))).rgb;
  const seen = vec3(behind.x, mix(behind.y, fringe.y, 0.5), fringe.z);
  const env = studio(TSL.reflectVector);
  const fresnel = float(0.04).add(pow(oneMinus(f), 4).mul(0.96));
  const core = smoothstep(0.34, 0.02, length(p));
  const cracks = smoothstep(0.018, 0.0, abs(TSL.mx_noise_float(p.mul(3.2)))).mul(0.25);
  const rim = smoothstep(0.55, 0.92, oneMinus(f)).mul(0.35);
  const ice = seen.mul(vec3(0.94, 0.98, 1.02)).add(vec3(0.05, 0.055, 0.06));
  material.colorNode = mix(ice, vec3(0.95, 0.97, 1), core.mul(0.32).add(cracks))
    .mul(oneMinus(fresnel))
    .add(env.mul(fresnel))
    .add(rim);
  material.opacityNode = float(1);
  return material;
}

/**
 * The part of a cube under the coffee: drawn only where the coffee is in front of it, as the pale,
 * milky shape a cube makes pressed against the glass in cà phê sữa đá
 */
export function iceUnder() {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  material.depthFunc = THREE.GreaterDepth;
  const below = smoothstep(brew.top.add(0.005), brew.top.sub(0.03), TSL.positionWorld.y);
  const fres = pow(oneMinus(facing()), 1.6);
  material.colorNode = mix(vec3(0.74, 0.52, 0.33), vec3(0.95, 0.88, 0.78), fres.mul(0.55));
  material.opacityNode = below.mul(float(0.22).add(fres.mul(0.45)));
  return material;
}

// ---- The set ----

/** The wall behind: a warm pool of light in a dark room, dithered so it never bands */
export function backdropMaterial(aspect: F) {
  const material = new THREE.MeshBasicNodeMaterial({ depthWrite: false, fog: false });
  const p = uv().sub(0.5).mul(vec2(aspect, 1));
  const d = length(p.sub(vec2(0, 0.06)).mul(vec2(1.05, 0.8)));
  const spot = exp(d.mul(d).mul(-4.4));
  const grain = TSL.hash(TSL.screenCoordinate.x.add(TSL.screenCoordinate.y.mul(4099)))
    .sub(0.5)
    .mul(0.012);
  material.colorNode = mix(vec3(0.028, 0.018, 0.013), vec3(0.2, 0.125, 0.082), spot).add(grain);
  return material;
}

/** The table: a pool of light fading into the room, and the glass's soft shadow off to the back right */
export function tableMaterial() {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const p = vec2(TSL.positionGeometry.x, TSL.positionGeometry.z);
  const r = length(p);
  const pool = exp(r.mul(r).mul(-0.04));
  const contact = smoothstep(1.5, 0.75, length(p.sub(vec2(0.22, -0.2))));
  const cast = smoothstep(2.6, 0.9, length(p.sub(vec2(0.7, -0.75)).mul(vec2(0.8, 1))));
  const shade = oneMinus(contact.mul(0.7)).mul(oneMinus(cast.mul(0.35)));
  material.colorNode = vec3(0.22, 0.135, 0.085).mul(shade);
  material.opacityNode = pool.mul(0.95);
  return material;
}

/** A leader line or dot for the labels, in the labels' ink */
export function inkMaterial(round: boolean) {
  const material = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    sizeAttenuation: false,
  });
  material.colorNode = vec3(0.96, 0.9, 0.82);
  if (round) material.opacityNode = smoothstep(0.5, 0.36, length(uv().sub(0.5))).mul(TSL.materialOpacity);
  return material;
}
