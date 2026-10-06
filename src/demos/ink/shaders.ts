import { Skia, type SkRuntimeEffect } from 'react-native-skia';

/**
 * The SkSL behind the ink: dó paper, an ink-wash landscape of karst peaks in mist, a lacquer
 * panel with gold leaf and eggshell inlay, and the compositor that lets one page bleed into
 * the next through the brush stroke's mask.
 */

const NOISE = `
float hash(float2 p) {
  p = fract(p * float2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(float2 p) {
  float2 i = floor(p);
  float2 f = fract(p);
  float2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + float2(1, 0)), u.x), mix(hash(i + float2(0, 1)), hash(i + float2(1, 1)), u.x), u.y);
}
float fbm(float2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = p * 2.03 + float2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}
// Cellular noise: distance to the nearest cell centre, to the second nearest, and the cell's id
float3 cells(float2 p) {
  float2 i = floor(p);
  float2 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  float id = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      float2 g = float2(float(x), float(y));
      float2 o = float2(hash(i + g), hash(i + g + 31.7));
      float d = length(g + o - f);
      if (d < d1) { d2 = d1; d1 = d; id = hash(i + g + 7.3); } else if (d < d2) { d2 = d; }
    }
  }
  return float3(d1, d2, id);
}
// Dó paper: warm, uneven, its long bark fibres lying every which way, a few dark specks
float3 paper(float2 p) {
  float3 base = float3(0.935, 0.905, 0.835);
  float cloud = fbm(p * 0.006);
  // Fibres: long faint streaks at a few angles, each two octaves so no lattice shows
  float fibre = 0.0;
  for (int k = 0; k < 4; k++) {
    float a = float(k) * 0.83 + 0.4;
    float2 q = float2(cos(a) * p.x + sin(a) * p.y, -sin(a) * p.x + cos(a) * p.y);
    float n = noise(q * float2(0.013, 0.42) + float(k) * 13.0) * 0.6 + noise(q * float2(0.05, 0.85) + float(k) * 5.0) * 0.4;
    fibre += smoothstep(0.66, 0.9, n);
  }
  float speck = smoothstep(0.992, 1.0, hash(floor(p * 0.5)));
  return base * (0.95 + 0.07 * cloud) - fibre * 0.011 - speck * 0.16;
}
`;

/** Plain paper, the ground for the drawn pages */
const PAPER = `
uniform float2 res;
${NOISE}
half4 main(float2 p) {
  float2 uv = p / res;
  float3 c = paper(p);
  // The sheet's edges a touch darker, as old paper is
  c *= 1.0 - 0.08 * smoothstep(0.35, 0.75, length((uv - 0.5) * float2(1.0, 0.8)));
  return half4(half3(c), 1.0);
}
`;

/**
 * Sơn thuỷ: karst towers in four washes, far to near, each dark along its ridge and fading into
 * mist at its foot; a pale vermilion sun; still water with a few dry strokes of ripple
 */
const LANDSCAPE = `
uniform float2 res;
${NOISE}
half4 main(float2 p) {
  float2 uv = p / res;
  float aspect = res.x / res.y;
  float3 c = paper(p);
  float3 ink = float3(0.1, 0.095, 0.09);
  // The sun
  float sd = length((uv - float2(0.77, 0.235)) * float2(aspect, 1.0));
  float sun = smoothstep(0.052, 0.046, sd) * (0.85 + 0.15 * noise(p * 0.05));
  c = mix(c, float3(0.79, 0.27, 0.18), sun * 0.62);
  // Karst towers, far to near: each a dome on near-sheer sides, as at Tràng An and Hạ Long
  for (int k = 0; k < 4; k++) {
    float fk = float(k);
    float base = 0.42 + fk * 0.08;
    float rise = 0.0;
    for (int i = 0; i < 6; i++) {
      float fi = float(i);
      float cx = (fi + 0.25 + 0.5 * hash(float2(fi, fk * 3.1))) / 6.0 * 1.3 - 0.15;
      float halfW = (0.05 + 0.06 * hash(float2(fi + 9.0, fk))) * (1.0 + fk * 0.18);
      float h = (0.1 + 0.16 * hash(float2(fi + 4.0, fk + 2.0))) * (0.75 + fk * 0.2);
      float t = clamp(1.0 - pow(abs(uv.x - cx) / halfW, 2.0), 0.0, 1.0);
      rise = max(rise, h * pow(t, 0.28));
    }
    float rough = (noise(float2(p.x * 0.06, fk * 5.0)) - 0.5) * 0.008 + (noise(float2(p.x * 0.2, fk)) - 0.5) * 0.003;
    float top = base - rise + rough;
    float inside = smoothstep(top - 0.0025, top + 0.0025, uv.y);
    float depth = uv.y - top;
    float ridge = exp(-depth * (34.0 - fk * 6.0));
    float body = exp(-depth * (9.0 - fk * 1.4));
    // Texture strokes down the faces (the brushwork that models rock)
    float cun = smoothstep(0.42, 0.78, fbm(float2(p.x * 0.035 + fk * 5.0, p.y * 0.008)));
    float grain = fbm(p * 0.05 + fk * 11.0);
    float strength = 0.16 + fk * 0.26;
    float d = (ridge * 0.75 + body * 0.45 + cun * body * 0.35) * (0.7 + 0.5 * grain) * strength;
    // Mist eats the foot of each layer
    float mist = smoothstep(base + 0.05, base - 0.06, uv.y);
    c = mix(c, ink, clamp(d * mist, 0.0, 0.95) * inside);
  }
  // Water: below the last mist, a few dry horizontal strokes
  float water = smoothstep(0.7, 0.73, uv.y);
  float ripple = smoothstep(0.62, 0.9, noise(float2(p.x * 0.012, p.y * 0.35))) * smoothstep(0.7, 0.9, noise(float2(p.x * 0.004, p.y * 0.02)));
  c = mix(c, ink, ripple * water * 0.25);
  return half4(half3(c), 1.0);
}
`;

/**
 * Sơn mài: black lacquer warming to vermilion, polished deep; a full moon laid in gold leaf, its
 * squares crackled; hills of crushed eggshell inlay; gold dust scattered over the water
 */
const LACQUER = `
uniform float2 res;
${NOISE}
half4 main(float2 p) {
  float2 uv = p / res;
  float aspect = res.x / res.y;
  float3 black = float3(0.03, 0.016, 0.014);
  float3 red = float3(0.45, 0.065, 0.035);
  float3 c = mix(black, red, smoothstep(0.3, 1.1, uv.y + 0.12 * fbm(p * 0.004)));
  // Layers of lacquer under the polish: faint clouds of red in the black
  c += float3(0.05, 0.008, 0.004) * smoothstep(0.55, 0.8, fbm(p * 0.008 + 3.0)) * (1.0 - uv.y);
  // The moon, in gold leaf: laid as small squares, each a shade apart, the lacquer showing in
  // the hairline seams and wherever a corner tore
  float2 mc = float2(0.66, 0.4);
  float md = length((uv - mc) * float2(aspect, 1.0)) / aspect;
  float moon = smoothstep(0.205, 0.199, md);
  // Leaves laid in rows, each row offset, the squares a touch out of true
  float2 sq = p * 0.052;
  sq.x += hash(float2(floor(sq.y), 2.0)) * 0.7;
  sq += float2(noise(p * 0.03), noise(p * 0.03 + 5.0)) * 0.18;
  float2 cell = floor(sq);
  float2 within = fract(sq);
  float seam = 0.55 + 0.45 * smoothstep(0.0, 0.03, min(min(within.x, within.y), min(1.0 - within.x, 1.0 - within.y)));
  float tear = smoothstep(0.9, 0.96, noise(p * 0.09 + 3.0));
  float shade = hash(cell);
  float3 gold = mix(float3(0.68, 0.48, 0.16), float3(0.98, 0.83, 0.46), 0.45 + 0.35 * shade + 0.2 * noise(p * 0.012));
  float3 leafed = mix(c * 0.7, gold, seam * (1.0 - tear * 0.8));
  c = mix(c, leafed, moon);
  // Its glow laid in gold dust round it, thinning out
  float dust = smoothstep(0.995, 1.0, hash(floor(p * 0.7))) * smoothstep(0.42, 0.21, md);
  c = mix(c, float3(0.95, 0.76, 0.38), dust * 0.85);
  // The moon's path on the water: short crisp strokes of leaf, narrowing to the shore
  float shore = 0.79;
  float spread = 0.05 + (uv.y - shore) * 0.25;
  float path = smoothstep(shore, shore + 0.012, uv.y);
  // Each stroke a thin line of leaf across the ripple, its length its own
  float row = floor(p.y * 0.2);
  float inRow = smoothstep(0.0, 0.12, fract(p.y * 0.2)) * smoothstep(0.62, 0.48, fract(p.y * 0.2));
  float reach = (0.25 + 0.75 * hash(float2(row, 1.0))) * spread * res.x * 0.9;
  float off = (hash(float2(row, 2.0)) - 0.5) * spread * res.x * 0.6;
  float strokes = inRow * smoothstep(reach, reach * 0.8, abs(p.x - mc.x * res.x - off)) * step(0.25, hash(float2(row, 4.0)));
  float2 sp = float2(0.0, row);
  c = mix(c, float3(0.93, 0.74, 0.38) * (0.8 + 0.25 * hash(float2(sp.y, 3.0))), path * strokes * 0.9);
  // Hills of eggshell: pale fragments, every one cracked off another, set close
  float ridge = 0.65 + 0.07 * pow(noise(float2(uv.x * 2.6, 3.0)), 1.4) - 0.06 * noise(float2(uv.x * 6.0, 8.0));
  float hill = smoothstep(ridge, ridge + 0.003, uv.y) * smoothstep(shore + 0.004, shore, uv.y);
  float3 shell = cells(p * 0.16);
  float gap = smoothstep(0.015, 0.045, shell.y - shell.x);
  float3 ivory = float3(0.93, 0.89, 0.79) * (0.84 + 0.18 * shell.z) * (0.9 + 0.12 * noise(p * 0.03));
  // Toward the top of each hill the shell thins into lacquer, as the painter sands it back
  float sanded = smoothstep(ridge + 0.03, ridge + 0.002, uv.y) * smoothstep(0.4, 0.75, noise(p * 0.06));
  c = mix(c, mix(c, mix(c * 0.55, ivory, gap), 1.0 - sanded), hill);
  // Polish: a broad soft reflection across the panel
  float gloss = exp(-pow((uv.x * 0.8 - uv.y * 0.55 + 0.05) * 4.0, 2.0));
  c += gloss * 0.06;
  return half4(half3(c), 1.0);
}
`;

/**
 * The page change. `ink` is the stroke's mask at low resolution: red is coverage (soft, blurred),
 * green how wet it still is, blue splatter. Painting (mode 0): the next page shows where the ink
 * has soaked in, its edge feathered by the paper's fibres, a dark rim where pigment piles up at
 * the wet front, granulation where it's still wet. Washing back (mode 1): water lifts the ink,
 * which runs downward at the front, a pale bloom where the water stands.
 */
const COMPOSITE = `
uniform shader pageA;
uniform shader pageB;
uniform shader ink;
uniform float2 res;
uniform float time;
uniform float mode;
uniform float fade;
uniform float flood;
${NOISE}
half4 main(float2 p) {
  half4 m = ink.eval(p);
  float cover = m.r * fade;
  float wet = m.g;
  float fibre = noise(p * float2(0.045, 0.18)) * 0.6 + noise(p * float2(0.2, 0.05)) * 0.4;
  float grain = noise(p * 0.55);
  float front = 0.5 + (fibre - 0.5) * 0.42 + (grain - 0.5) * 0.12;
  float inside = smoothstep(front - 0.035, front + 0.035, cover);
  float rim = smoothstep(0.16, 0.0, abs(cover - front)) * step(0.02, cover);
  if (mode < 0.5) {
    half4 a = pageA.eval(p);
    half4 b = pageB.eval(p);
    half3 inkColor = half3(0.07, 0.065, 0.06);
    half3 c = mix(a.rgb, b.rgb, half(inside));
    // Granulation: pigment settling into the paper while it's wet
    float settle = wet * inside * (0.5 + 0.5 * grain) * 0.18;
    c = mix(c, inkColor, half(settle));
    // The rim: darkest at the wet front, softening as it dries
    c = mix(c, inkColor, half(rim * (0.55 + 0.35 * wet) * (0.75 + 0.25 * grain)));
    // Splatter: flicked droplets, soaked in round, swallowed as the ink floods the sheet
    float splat = smoothstep(0.35, 0.6, m.b) * (0.7 + 0.3 * grain) * (1.0 - smoothstep(0.2, 0.7, flood));
    c = mix(c, inkColor, half(splat * fade));
    return half4(c, 1.0);
  }
  // Washing: the ink at the front runs downward and pales before it's gone
  float run = rim * (8.0 + 30.0 * noise(float2(p.x * 0.07, time * 0.5)));
  half4 a = pageA.eval(p - float2(0.0, run));
  half4 b = pageB.eval(p);
  half3 c = mix(a.rgb, b.rgb, half(inside));
  half3 water = half3(0.96, 0.95, 0.92);
  c = mix(c, water, half(rim * 0.35 * wet));
  c = mix(c, c * half3(0.97, 0.98, 1.0), half(wet * inside * 0.3));
  return half4(c, 1.0);
}
`;

function compile(source: string, name: string): SkRuntimeEffect {
  const effect = Skia.RuntimeEffect.Make(source);
  if (!effect) throw new Error(`Ink: ${name} shader failed to compile`);
  return effect;
}

let effects: {
  paper: SkRuntimeEffect;
  landscape: SkRuntimeEffect;
  lacquer: SkRuntimeEffect;
  composite: SkRuntimeEffect;
} | null = null;

export function inkEffects() {
  if (!effects) {
    effects = {
      paper: compile(PAPER, 'paper'),
      landscape: compile(LANDSCAPE, 'landscape'),
      lacquer: compile(LACQUER, 'lacquer'),
      composite: compile(COMPOSITE, 'composite'),
    };
  }
  return effects;
}
