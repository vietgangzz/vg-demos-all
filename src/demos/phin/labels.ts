import { PixelRatio } from 'react-native';
import { Skia } from 'react-native-skia';
import * as THREE from 'three/webgpu';

import { inkMaterial } from './materials';

/**
 * The exploded view's callouts, drawn in the 3D scene so they keep up with the parts: a dot on
 * the part's rim, a hairline out to a column on the right, and the part's name. The text is
 * rasterised once with Skia (the system font) into a texture; the line and dot are drawn by
 * their shaders. All three are sprites of a fixed on-screen size.
 * Each callout names the part in English, and under it in Vietnamese.
 */

const SCALE = Math.min(3, Math.max(2, PixelRatio.get()));
const CREAM = '#F4E9DA';
const MUTED = 'rgba(244,233,218,0.45)';
const ACCENT = '#D9A066';

export type Callout = {
  index: number;
  title: string;
  /** The part's Vietnamese name */
  vi: string;
};

/** Where the line meets the label: the middle of the title line, in points from the label's top left */
const TITLE_MID = 11;
const INDENT = 24;

function labelTexture({ index, title, vi }: Callout) {
  const head = Skia.ParagraphBuilder.Make()
    .pushStyle({ color: Skia.Color(CREAM), fontSize: 17, fontStyle: { weight: 600 }, letterSpacing: -0.2 })
    .addText(title)
    .build();
  head.layout(1000);
  const sub = Skia.ParagraphBuilder.Make()
    .pushStyle({ color: Skia.Color(ACCENT), fontSize: 12, fontStyle: { weight: 500 }, letterSpacing: 0.2 })
    .addText(vi)
    .build();
  sub.layout(1000);
  const num = Skia.ParagraphBuilder.Make()
    .pushStyle({
      color: Skia.Color(MUTED),
      fontSize: 10,
      fontFamilies: ['Menlo'],
      fontStyle: { weight: 500 },
    })
    .addText(String(index).padStart(2, '0'))
    .build();
  num.layout(100);
  const width = Math.ceil(INDENT + Math.max(head.getMaxIntrinsicWidth(), sub.getMaxIntrinsicWidth()) + 4);
  const height = Math.ceil(head.getHeight() + sub.getHeight() + 2);
  const px = Math.ceil(width * SCALE);
  const py = Math.ceil(height * SCALE);
  const pixels = new Uint8Array(px * py * 4);
  const surface = Skia.Surface.Make(px, py);
  if (surface) {
    const canvas = surface.getCanvas();
    canvas.clear(Skia.Color('transparent'));
    canvas.scale(SCALE, SCALE);
    num.paint(canvas, 0, TITLE_MID - num.getHeight() / 2);
    head.paint(canvas, INDENT, TITLE_MID - head.getHeight() / 2);
    sub.paint(canvas, INDENT, TITLE_MID + head.getHeight() / 2 + 1);
    surface.flush();
    const read = surface.makeImageSnapshot().readPixels();
    if (read instanceof Uint8Array && read.length === pixels.length) pixels.set(read);
  }
  // Skia rows run top-down, texture rows bottom-up
  const flipped = new Uint8Array(pixels.length);
  const row = px * 4;
  for (let y = 0; y < py; y++) flipped.set(pixels.subarray(y * row, y * row + row), (py - 1 - y) * row);
  const texture = new THREE.DataTexture(flipped, px, py, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return { texture, width, height };
}

/** The gap between the end of the line and the label's number */
const GAP = 8;

export class CalloutSprite {
  readonly group = new THREE.Group();
  private dot: THREE.Sprite;
  private line: THREE.Sprite;
  private label: THREE.Sprite;
  private size: { width: number; height: number };
  private materials: THREE.SpriteNodeMaterial[];

  constructor(callout: Callout) {
    const text = labelTexture(callout);
    this.size = text;
    const labelMaterial = new THREE.SpriteNodeMaterial({
      map: text.texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      sizeAttenuation: false,
    });
    const dotMaterial = inkMaterial(true);
    const lineMaterial = inkMaterial(false);
    this.materials = [labelMaterial, dotMaterial, lineMaterial];
    this.dot = new THREE.Sprite(dotMaterial);
    this.line = new THREE.Sprite(lineMaterial);
    this.label = new THREE.Sprite(labelMaterial);
    this.line.center.set(0, 0.5);
    for (const s of [this.line, this.dot, this.label]) {
      s.renderOrder = 50;
      s.frustumCulled = false;
      this.group.add(s);
    }
  }

  /**
   * Place the callout: `at` is the rim point (world), `length` the line's length in points out to
   * the label column, `fade` 0..1 (the line draws on, then the text comes up), `k` the world size
   * of a point at unit depth (see `pointScale`)
   */
  place(at: THREE.Vector3, length: number, fade: number, k: number) {
    this.group.visible = fade > 0.001;
    if (!this.group.visible) return;
    const draw = Math.min(1, fade * 1.6);
    const text = Math.max(0, fade * 1.6 - 0.6);
    this.group.position.copy(at);
    this.dot.scale.set(6 * k, 6 * k, 1);
    this.line.scale.set(Math.max(0.5, length * draw) * k, 1 * k, 1);
    const { width, height } = this.size;
    this.label.scale.set(width * k, height * k, 1);
    // Shift the label right of the line's end, its title on the line
    this.label.center.set(-(length + GAP - (1 - text) * 6) / width, 1 - TITLE_MID / height);
    this.materials[0].opacity = text;
    this.materials[1].opacity = Math.min(1, fade * 3);
    this.materials[2].opacity = draw * 0.55;
  }

  dispose() {
    this.materials.forEach((m) => {
      m.map?.dispose();
      m.dispose();
    });
  }
}

/**
 * Sprite scale for one point on screen: with sizeAttenuation off, three.js multiplies the scale by
 * the view depth, so `points × 2 tan(fov/2) / viewportHeight` covers exactly that many points
 */
export const pointScale = (camera: THREE.PerspectiveCamera, viewportHeight: number) =>
  (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / viewportHeight;
