import {
  BlendMode,
  BlurStyle,
  PaintStyle,
  Skia,
  StrokeCap,
  TextAlign,
  TileMode,
  vec,
  type SkCanvas,
  type SkPicture,
  type SkRuntimeEffect,
  type SkTypefaceFontProvider,
} from 'react-native-skia';

/**
 * The four pages, each recorded once as a picture in points: the ground painted by a shader (dó
 * paper, the landscape, the lacquer), brushwork drawn over it with paths, and the words set in a
 * brush hand and an old-style serif. Verses are from Truyện Kiều and ca dao, long in the public
 * domain.
 */

export type Page = {
  id: string;
  name: string;
  title: string;
  verse: [string, string];
  place: string;
  /** Lacquer pages set their words in gold */
  lacquer?: boolean;
};

export const PAGES: Page[] = [
  {
    id: 'son-thuy',
    name: 'Sơn thuỷ',
    title: 'Sơn Thuỷ',
    verse: ['Trăm năm trong cõi người ta,', 'Chữ tài chữ mệnh khéo là ghét nhau.'],
    place: 'TRÀNG AN · NINH BÌNH',
  },
  {
    id: 'sen',
    name: 'Sen',
    title: 'Sen',
    verse: ['Trong đầm gì đẹp bằng sen,', 'Lá xanh bông trắng lại chen nhị vàng.'],
    place: 'ĐẦM SEN · ĐỒNG THÁP',
  },
  {
    id: 'truc',
    name: 'Trúc',
    title: 'Trúc',
    verse: ['Gió đưa cành trúc la đà,', 'Tiếng chuông Trấn Vũ canh gà Thọ Xương.'],
    place: 'HỒ TÂY · HÀ NỘI',
  },
  {
    id: 'son-mai',
    name: 'Sơn mài',
    title: 'Sơn Mài',
    verse: ['Long lanh đáy nước in trời,', 'Thành xây khói biếc non phơi bóng vàng.'],
    place: 'VÀNG LÁ · VỎ TRỨNG · SƠN TA',
    lacquer: true,
  },
];

const INK = '#1A1816';

type Effects = { paper: SkRuntimeEffect; landscape: SkRuntimeEffect; lacquer: SkRuntimeEffect };

/** A seeded random, so the brushwork is the same every time */
const random = (seed: number) => {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};

function ground(canvas: SkCanvas, effect: SkRuntimeEffect, w: number, h: number) {
  const paint = Skia.Paint();
  paint.setShader(effect.makeShader([w, h]));
  canvas.drawRect(Skia.XYWHRect(0, 0, w, h), paint);
}

function inkPaint(alpha: number, blur = 0) {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color(INK));
  paint.setAlphaf(alpha);
  if (blur > 0) paint.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, blur, true));
  return paint;
}

// ---- Words ----

function words(canvas: SkCanvas, page: Page, w: number, h: number, fonts: SkTypefaceFontProvider) {
  const ink = page.lacquer ? '#E7C36E' : INK;
  const soft = page.lacquer ? 'rgba(240,226,196,0.82)' : 'rgba(26,24,22,0.72)';
  const title = Skia.ParagraphBuilder.Make({ textAlign: TextAlign.Left }, fonts)
    .pushStyle({ fontFamilies: ['Brush'], fontSize: page.title.length > 5 ? 74 : 92, color: Skia.Color(ink) })
    .addText(page.title)
    .build();
  title.layout(w - 40);
  const top = h * 0.085;
  title.paint(canvas, 26, top);
  const verse = Skia.ParagraphBuilder.Make({ textAlign: TextAlign.Left }, fonts)
    .pushStyle({
      fontFamilies: ['Garamond Italic'],
      fontSize: 19,
      color: Skia.Color(soft),
      heightMultiplier: 1.35,
    })
    .addText(`${page.verse[0]}\n${page.verse[1]}`)
    .build();
  verse.layout(w - 60);
  verse.paint(canvas, 30, top + title.getHeight() - 6);
  const place = Skia.ParagraphBuilder.Make({ textAlign: TextAlign.Left }, fonts)
    .pushStyle({
      fontFamilies: ['Garamond'],
      fontSize: 11,
      letterSpacing: 2.4,
      color: Skia.Color(page.lacquer ? 'rgba(231,195,110,0.7)' : 'rgba(26,24,22,0.5)'),
    })
    .addText(page.place)
    .build();
  place.layout(w);
  place.paint(canvas, 30, h - 112);
}

// ---- Brushwork ----

/** A little boat on the still water: a crescent hull, a figure in a nón lá, a pole */
function boat(canvas: SkCanvas, x: number, y: number) {
  const hull = Skia.PathBuilder.Make()
    .moveTo(x - 26, y)
    .quadTo(x, y + 9, x + 28, y - 2)
    .quadTo(x + 2, y + 3, x - 26, y)
    .close()
    .detach();
  canvas.drawPath(hull, inkPaint(0.88));
  const hat = Skia.PathBuilder.Make()
    .moveTo(x - 7, y - 11)
    .lineTo(x + 7, y - 11)
    .lineTo(x, y - 17)
    .close()
    .detach();
  canvas.drawPath(hat, inkPaint(0.9));
  const stroke = inkPaint(0.85);
  stroke.setStyle(PaintStyle.Stroke);
  stroke.setStrokeCap(StrokeCap.Round);
  stroke.setStrokeWidth(2.4);
  canvas.drawLine(x, y - 11, x - 1, y - 2, stroke);
  stroke.setStrokeWidth(1.2);
  canvas.drawLine(x + 2, y - 8, x + 16, y + 10, stroke);
  // Its reflection, broken by the water
  const reflection = inkPaint(0.12, 1.5);
  for (let i = 0; i < 4; i++)
    canvas.drawRect(Skia.XYWHRect(x - 22 + i * 3, y + 5 + i * 3, 44 - i * 8, 1.4), reflection);
}

/** A ragged disc, for lotus leaves */
function blob(cx: number, cy: number, r: number, squash: number, rand: () => number) {
  const b = Skia.PathBuilder.Make();
  const N = 56;
  const wobble = Array.from({ length: 6 }, () => rand() * Math.PI * 2);
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const k =
      1 +
      0.05 * Math.sin(a * 3 + wobble[0]) +
      0.04 * Math.sin(a * 7 + wobble[1]) +
      0.025 * Math.sin(a * 13 + wobble[2]);
    const x = cx + Math.cos(a) * r * k;
    const y = cy + Math.sin(a) * r * k * squash;
    if (i === 0) b.moveTo(x, y);
    else b.lineTo(x, y);
  }
  return b.close().detach();
}

function lotusLeaf(canvas: SkCanvas, cx: number, cy: number, r: number, squash: number, seed: number) {
  const rand = random(seed);
  const shape = blob(cx, cy, r, squash, rand);
  const paint = inkPaint(1, 1.2);
  paint.setShader(
    Skia.Shader.MakeRadialGradient(
      vec(cx + r * 0.1, cy),
      r * 1.05,
      [Skia.Color('rgba(26,24,22,0.32)'), Skia.Color('rgba(26,24,22,0.55)'), Skia.Color('rgba(26,24,22,0.82)')],
      [0, 0.7, 1],
      TileMode.Clamp
    )
  );
  canvas.drawPath(shape, paint);
  // Veins, left pale in the wet ink
  const vein = Skia.Paint();
  vein.setAntiAlias(true);
  vein.setStyle(PaintStyle.Stroke);
  vein.setStrokeCap(StrokeCap.Round);
  vein.setStrokeWidth(1.4);
  vein.setColor(Skia.Color('rgba(236,229,214,0.32)'));
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + rand() * 0.2;
    canvas.drawLine(cx, cy, cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.9 * squash, vein);
  }
}

function stem(canvas: SkCanvas, x0: number, y0: number, x1: number, y1: number, bend: number, width: number) {
  const p = Skia.PathBuilder.Make()
    .moveTo(x0, y0)
    .quadTo((x0 + x1) / 2 + bend, (y0 + y1) / 2, x1, y1)
    .detach();
  const paint = inkPaint(0.78);
  paint.setStyle(PaintStyle.Stroke);
  paint.setStrokeCap(StrokeCap.Round);
  paint.setStrokeWidth(width);
  canvas.drawPath(p, paint);
}

/** A lotus in bloom: petals in a pink wash fading to white at the heart, a fine ink outline */
function lotus(canvas: SkCanvas, cx: number, cy: number, size: number) {
  const petals = [
    { a: -90, l: 1.0, w: 0.42 },
    { a: -125, l: 0.92, w: 0.4 },
    { a: -55, l: 0.92, w: 0.4 },
    { a: -160, l: 0.78, w: 0.36 },
    { a: -20, l: 0.78, w: 0.36 },
    { a: -105, l: 0.7, w: 0.34 },
    { a: -75, l: 0.7, w: 0.34 },
  ];
  // Back petals first, the front three last
  for (const pt of [...petals].sort((x, y) => x.l - y.l)) {
    const L = size * pt.l;
    const W = size * pt.w;
    canvas.save();
    canvas.translate(cx, cy);
    canvas.rotate(pt.a + 90, 0, 0);
    const path = Skia.PathBuilder.Make()
      .moveTo(0, 0)
      .cubicTo(-W, -L * 0.25, -W * 0.7, -L * 0.85, 0, -L)
      .cubicTo(W * 0.7, -L * 0.85, W, -L * 0.25, 0, 0)
      .close()
      .detach();
    const fill = Skia.Paint();
    fill.setAntiAlias(true);
    fill.setShader(
      Skia.Shader.MakeLinearGradient(
        vec(0, 0),
        vec(0, -L),
        [
          Skia.Color('rgba(250,240,236,0.95)'),
          Skia.Color('rgba(235,150,165,0.92)'),
          Skia.Color('rgba(214,92,118,0.95)'),
        ],
        [0, 0.65, 1],
        TileMode.Clamp
      )
    );
    canvas.drawPath(path, fill);
    const line = inkPaint(0.55);
    line.setStyle(PaintStyle.Stroke);
    line.setStrokeWidth(0.9);
    canvas.drawPath(path, line);
    canvas.restore();
  }
  // The seed head
  const pod = Skia.Paint();
  pod.setAntiAlias(true);
  pod.setColor(Skia.Color('rgba(214,190,86,0.95)'));
  canvas.drawOval(Skia.XYWHRect(cx - size * 0.14, cy - size * 0.2, size * 0.28, size * 0.12), pod);
}

function bud(canvas: SkCanvas, cx: number, cy: number, size: number) {
  const path = Skia.PathBuilder.Make()
    .moveTo(cx, cy)
    .cubicTo(cx - size * 0.45, cy - size * 0.35, cx - size * 0.2, cy - size * 0.9, cx, cy - size)
    .cubicTo(cx + size * 0.2, cy - size * 0.9, cx + size * 0.45, cy - size * 0.35, cx, cy)
    .close()
    .detach();
  const fill = Skia.Paint();
  fill.setAntiAlias(true);
  fill.setShader(
    Skia.Shader.MakeLinearGradient(
      vec(cx, cy),
      vec(cx, cy - size),
      [Skia.Color('rgba(240,210,205,0.95)'), Skia.Color('rgba(212,86,112,0.95)')],
      null,
      TileMode.Clamp
    )
  );
  canvas.drawPath(path, fill);
  const line = inkPaint(0.5);
  line.setStyle(PaintStyle.Stroke);
  line.setStrokeWidth(0.9);
  canvas.drawPath(path, line);
}

/** A bamboo culm: segments in one stroke each, darker at the edges, nodes at the joints */
function culm(
  canvas: SkCanvas,
  x: number,
  y0: number,
  y1: number,
  width: number,
  lean: number,
  alpha: number,
  rand: () => number
) {
  canvas.save();
  canvas.rotate(lean, x, y1);
  let y = y1;
  while (y > y0) {
    const len = 70 + rand() * 50;
    const top = Math.max(y0, y - len);
    const seg = Skia.Paint();
    seg.setAntiAlias(true);
    seg.setShader(
      Skia.Shader.MakeLinearGradient(
        vec(x - width / 2, 0),
        vec(x + width / 2, 0),
        [
          Skia.Color(`rgba(26,24,22,${alpha})`),
          Skia.Color(`rgba(26,24,22,${alpha * 0.55})`),
          Skia.Color(`rgba(26,24,22,${alpha * 0.85})`),
        ],
        [0, 0.45, 1],
        TileMode.Clamp
      )
    );
    canvas.drawRRect(
      Skia.RRectXY(Skia.XYWHRect(x - width / 2, top + 3, width, y - top - 6), width * 0.3, width * 0.3),
      seg
    );
    // The node: a short dark stroke across, overhanging a little
    const node = inkPaint(alpha);
    node.setStyle(PaintStyle.Stroke);
    node.setStrokeCap(StrokeCap.Round);
    node.setStrokeWidth(2.2);
    canvas.drawLine(x - width * 0.7, top + 1, x + width * 0.7, top - 1, node);
    y = top;
  }
  canvas.restore();
}

/**
 * A bamboo leaf, in one stroke as the brush is pressed and lifted: it swells from a fine start to
 * its widest a third of the way along and runs out to a needle tip, bowed a little
 */
function leaf(canvas: SkCanvas, x: number, y: number, angle: number, length: number, width: number, alpha: number) {
  canvas.save();
  canvas.translate(x, y);
  canvas.rotate(angle, 0, 0);
  const bow = width * 0.5;
  const path = Skia.PathBuilder.Make()
    .moveTo(0, 0)
    .cubicTo(length * 0.12, -width * 0.6, length * 0.4, -width + bow * 0.2, length, bow)
    .cubicTo(length * 0.45, width * 0.55 + bow * 0.3, length * 0.15, width * 0.45, 0, 0)
    .close()
    .detach();
  canvas.drawPath(path, inkPaint(alpha));
  canvas.restore();
}

/** Leaves in the 个 pattern: three or four from one twig, fanned and drooping with the wind */
function cluster(
  canvas: SkCanvas,
  x: number,
  y: number,
  droop: number,
  size: number,
  alpha: number,
  rand: () => number
) {
  const twig = inkPaint(alpha * 0.9);
  twig.setStyle(PaintStyle.Stroke);
  twig.setStrokeCap(StrokeCap.Round);
  twig.setStrokeWidth(1.6);
  const tx = x - Math.cos((droop * Math.PI) / 180) * 18;
  const ty = y - Math.sin((droop * Math.PI) / 180) * 18;
  canvas.drawLine(tx, ty, x, y, twig);
  const n = 3 + Math.floor(rand() * 2);
  const spreadAngle = [-34, -8, 18, 40];
  for (let i = 0; i < n; i++) {
    const a = droop + spreadAngle[i] + (rand() - 0.5) * 10;
    const l = size * (i === 1 ? 1.15 : 0.8 + rand() * 0.25);
    leaf(canvas, x, y, a, l, size * 0.17, alpha * (0.8 + rand() * 0.2));
  }
}

function bamboo(canvas: SkCanvas, w: number, h: number) {
  const rand = random(11);
  // Far culms pale in the mist, near ones dark
  const culms = [
    { x: w * 0.18, wd: 9, lean: -2, a: 0.28 },
    { x: w * 0.92, wd: 10, lean: 3, a: 0.3 },
    { x: w * 0.55, wd: 13, lean: -4, a: 0.62 },
    { x: w * 0.74, wd: 15, lean: 5, a: 0.82 },
    { x: w * 0.36, wd: 12, lean: 2, a: 0.72 },
  ];
  culms.forEach((c) => culm(canvas, c.x, h * 0.32, h + 20, c.wd, c.lean, c.a, rand));
  // Leaves in clusters off the upper joints, all drooping the same way in the wind off the lake
  const sprays = [
    { x: w * 0.74, y: h * 0.46, a: 0.88, k: 4 },
    { x: w * 0.58, y: h * 0.56, a: 0.7, k: 3 },
    { x: w * 0.38, y: h * 0.62, a: 0.78, k: 3 },
    { x: w * 0.88, y: h * 0.37, a: 0.4, k: 3 },
    { x: w * 0.2, y: h * 0.5, a: 0.32, k: 3 },
  ];
  for (const s of sprays) {
    for (let i = 0; i < s.k; i++) {
      cluster(
        canvas,
        s.x + (rand() - 0.5) * 44,
        s.y + (rand() - 0.5) * 50,
        112 + (rand() - 0.5) * 30,
        52 + rand() * 22,
        s.a,
        rand
      );
    }
  }
}

function lotusPond(canvas: SkCanvas, w: number, h: number) {
  stem(canvas, w * 0.62, h * 0.53, w * 0.58, h + 10, -30, 3.2);
  stem(canvas, w * 0.3, h * 0.6, w * 0.34, h + 10, 20, 2.6);
  stem(canvas, w * 0.86, h * 0.64, w * 0.8, h + 10, 14, 2.4);
  lotusLeaf(canvas, w * 0.18, h * 0.83, w * 0.36, 0.45, 3);
  lotusLeaf(canvas, w * 0.9, h * 0.72, w * 0.27, 0.5, 9);
  lotusLeaf(canvas, w * 0.6, h * 0.94, w * 0.42, 0.38, 21);
  lotus(canvas, w * 0.62, h * 0.53, 74);
  bud(canvas, w * 0.3, h * 0.6, 44);
  // A dragonfly, two strokes and a dot
  const fly = inkPaint(0.8);
  fly.setStyle(PaintStyle.Stroke);
  fly.setStrokeCap(StrokeCap.Round);
  fly.setStrokeWidth(1.6);
  const fx = w * 0.4;
  const fy = h * 0.43;
  canvas.drawLine(fx, fy, fx + 22, fy + 6, fly);
  fly.setStrokeWidth(0.8);
  canvas.drawLine(fx + 8, fy + 1, fx + 4, fy - 9, fly);
  canvas.drawLine(fx + 8, fy + 1, fx + 15, fy - 8, fly);
}

/** Record page `i` as a picture, in points */
export function recordPage(
  i: number,
  w: number,
  h: number,
  effects: Effects,
  fonts: SkTypefaceFontProvider
): SkPicture {
  const page = PAGES[i];
  const recorder = Skia.PictureRecorder();
  const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, w, h));
  if (page.id === 'son-thuy') {
    ground(canvas, effects.landscape, w, h);
    boat(canvas, w * 0.38, h * 0.752);
  } else if (page.id === 'son-mai') {
    ground(canvas, effects.lacquer, w, h);
  } else {
    ground(canvas, effects.paper, w, h);
    if (page.id === 'sen') lotusPond(canvas, w, h);
    else bamboo(canvas, w, h);
  }
  words(canvas, page, w, h, fonts);
  return recorder.finishRecordingAsPicture();
}

/** The artist's seal, in vermilion: pressed onto each page as it's finished */
export function recordSeal(fonts: SkTypefaceFontProvider): SkPicture {
  const recorder = Skia.PictureRecorder();
  const size = 54;
  const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, size, size));
  // In its own layer, so the knocked-out specks don't punch through the page beneath
  canvas.saveLayer();
  const red = Skia.Paint();
  red.setAntiAlias(true);
  red.setColor(Skia.Color('#B8321F'));
  canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(0, 0, size, size), 5, 5), red);
  const inner = Skia.Paint();
  inner.setAntiAlias(true);
  inner.setStyle(PaintStyle.Stroke);
  inner.setStrokeWidth(1.4);
  inner.setColor(Skia.Color('rgba(248,232,214,0.9)'));
  canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(4, 4, size - 8, size - 8), 3, 3), inner);
  const mark = Skia.ParagraphBuilder.Make({ textAlign: TextAlign.Center }, fonts)
    .pushStyle({ fontFamilies: ['Brush'], fontSize: 30, color: Skia.Color('rgba(248,232,214,0.95)') })
    .addText('Mặc')
    .build();
  mark.layout(size);
  mark.paint(canvas, 0, (size - mark.getHeight()) / 2 + 2);
  // The stamp never takes evenly: knock a few specks out of it
  const rand = random(5);
  const knock = Skia.Paint();
  knock.setBlendMode(BlendMode.DstOut);
  for (let i = 0; i < 40; i++) canvas.drawCircle(rand() * size, rand() * size, 0.4 + rand() * 1.1, knock);
  canvas.restore();
  return recorder.finishRecordingAsPicture();
}
