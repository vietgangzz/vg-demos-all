import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { PixelRatio, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Presets } from 'react-native-pulsar';
import Animated, {
  FadeIn,
  FadeOut,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  Easing,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BlendMode,
  BlurStyle,
  Canvas,
  Fill,
  Group,
  ImageShader,
  Paint,
  Picture,
  Shader,
  Skia,
  useFonts,
  type SkImage,
  type SkPicture,
} from 'react-native-skia';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

import { PAGES, recordPage, recordSeal } from './pages';
import { inkEffects } from './shaders';

/**
 * Thuỷ Mặc: four pages of Vietnamese ink and lacquer painting, turned with a brush. Swipe left
 * and the next page is painted in along your finger: the ink soaks into the dó paper, its edge
 * feathered by the fibres and dark where the pigment piles up at the wet front; let go and it
 * floods the sheet, and the seal goes down. Swipe right and water lifts the ink away, running,
 * and the page before shows through.
 */

const N = PAGES.length;
/** The ink mask is drawn at a quarter of the screen's resolution: it's soft anyway */
const MASK = 0.25;

type Dab = { x: number; y: number; r: number; t: number; splat: number };

/** Bake a page's picture into a texture at the screen's density (on the UI thread) */
function bake(picture: SkPicture, w: number, h: number, dpr: number, target: SharedValue<SkImage | null>) {
  'worklet';
  const surface = Skia.Surface.MakeOffscreen(Math.round(w * dpr), Math.round(h * dpr));
  if (!surface) return;
  const canvas = surface.getCanvas();
  canvas.scale(dpr, dpr);
  canvas.drawPicture(picture);
  surface.flush();
  target.set(surface.makeImageSnapshot());
}

/** A random number for the brush's flicked drops (kept out of render, on the UI thread) */
function jitter() {
  'worklet';
  return Math.random();
}

const brushTick = () => Presets.System.selection();
const floodThud = () => Presets.System.impactSoft();
const stampHaptic = () => Presets.stamp();

export default function Ink() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const dpr = Math.min(PixelRatio.get(), 3);
  const fonts = useFonts({
    Brush: [require('@expo-google-fonts/comforter-brush/400Regular/ComforterBrush_400Regular.ttf')],
    Garamond: [require('@expo-google-fonts/cormorant-garamond/600SemiBold/CormorantGaramond_600SemiBold.ttf')],
    'Garamond Italic': [
      require('@expo-google-fonts/cormorant-garamond/500Medium_Italic/CormorantGaramond_500Medium_Italic.ttf'),
    ],
  });
  const effects = useMemo(() => inkEffects(), []);
  const art = useMemo(
    () =>
      fonts
        ? { pages: PAGES.map((_, i) => recordPage(i, width, height, effects, fonts)), seal: recordSeal(fonts) }
        : null,
    [fonts, width, height, effects]
  );

  const t0 = useSharedValue<SkImage | null>(null);
  const t1 = useSharedValue<SkImage | null>(null);
  const t2 = useSharedValue<SkImage | null>(null);
  const t3 = useSharedValue<SkImage | null>(null);
  useEffect(() => {
    if (!art) return;
    const targets = [t0, t1, t2, t3];
    art.pages.forEach((picture, i) => scheduleOnUI(bake, picture, width, height, dpr, targets[i]));
  }, [art, width, height, dpr, t0, t1, t2, t3]);

  // ---- The stroke ----
  const current = useSharedValue(0);
  const target = useSharedValue(0);
  /** 0 painting the next page in, 1 washing back to the one before */
  const mode = useSharedValue(0);
  const active = useSharedValue(false);
  const flooding = useSharedValue(false);
  const cancelling = useSharedValue(false);
  const flood = useSharedValue(0);
  const fade = useSharedValue(1);
  const clock = useSharedValue(0);
  const dabs = useSharedValue<Dab[]>([]);
  const travelled = useSharedValue(0);
  const sinceTick = useSharedValue(0);
  const lastX = useSharedValue(0);
  const lastY = useSharedValue(0);

  const [page, setPage] = useState(0);
  const [turned, setTurned] = useState(0);
  const sealScale = useSharedValue(1);
  const sealOpacity = useSharedValue(1);
  const onCommit = (next: number) => {
    setPage(next);
    setTurned((n) => n + 1);
    // The seal is pressed down: it comes in a little large and lands with a thump
    sealScale.set(1.32);
    setTimeout(() => {
      sealOpacity.set(withTiming(1, { duration: 120 }));
      sealScale.set(
        withSequence(
          withTiming(0.97, { duration: 150, easing: Easing.in(Easing.cubic) }),
          withSpring(1, { damping: 18, stiffness: 320 })
        )
      );
      setTimeout(stampHaptic, 150);
    }, 220);
  };

  useFrameCallback((info) => {
    if (!active.get()) return;
    const dt = Math.min(0.05, (info.timeSincePreviousFrame ?? 16) / 1000);
    clock.set(clock.get() + dt);
    if (flooding.get()) {
      flood.set(Math.min(1, flood.get() + dt / 0.95));
      if (flood.get() >= 1) {
        current.set(target.get());
        dabs.set([]);
        flooding.set(false);
        active.set(false);
        flood.set(0);
        scheduleOnRN(onCommit, target.get());
      }
    } else if (cancelling.get()) {
      fade.set(Math.max(0, fade.get() - dt / 0.35));
      if (fade.get() <= 0) {
        dabs.set([]);
        cancelling.set(false);
        active.set(false);
        target.set(current.get());
        sealOpacity.set(withTiming(1, { duration: 200 }));
      }
    }
  });

  const pan = Gesture.Pan()
    .onStart((e) => {
      if (flooding.get() || cancelling.get()) return;
      active.set(false);
      dabs.set([]);
      travelled.set(0);
      lastX.set(e.x);
      lastY.set(e.y);
    })
    .onUpdate((e) => {
      if (flooding.get() || cancelling.get()) return;
      if (!active.get()) {
        // Which way: left paints the next page in, right washes back to the last
        if (Math.abs(e.translationX) < 14) return;
        const forward = e.translationX < 0;
        target.set((current.get() + (forward ? 1 : N - 1)) % N);
        mode.set(forward ? 0 : 1);
        fade.set(1);
        flood.set(0);
        active.set(true);
        // The old page's seal lifts off as the new page goes down
        sealOpacity.set(withTiming(0, { duration: 180 }));
        // The brush touches down: a few drops flick off it
        const splats: Dab[] = [];
        if (forward) {
          for (let i = 0; i < 5; i++) {
            const a = jitter() * Math.PI * 2;
            const d = 30 + jitter() * 60;
            splats.push({
              x: e.x + Math.cos(a) * d,
              y: e.y + Math.sin(a) * d,
              r: 3 + jitter() * 6,
              t: clock.get(),
              splat: 1,
            });
          }
        }
        dabs.set(splats);
      }
      const dx = e.x - lastX.get();
      const dy = e.y - lastY.get();
      const step = Math.hypot(dx, dy);
      if (step < 6 && dabs.get().length > 0) return;
      lastX.set(e.x);
      lastY.set(e.y);
      travelled.set(travelled.get() + step);
      sinceTick.set(sinceTick.get() + step);
      const speed = Math.hypot(e.velocityX, e.velocityY);
      // A slow brush lays down more ink; a quick one a thinner, drier line
      const r =
        mode.get() === 0
          ? Math.min(56, Math.max(18, 58 - speed * 0.013))
          : Math.min(74, Math.max(42, 76 - speed * 0.01));
      const t = clock.get();
      const mx = e.x;
      const my = e.y;
      dabs.modify((list) => {
        'worklet';
        list.push({ x: mx, y: my, r, t, splat: 0 });
        // A fast flick throws drops ahead of the brush
        if (mode.get() === 0 && speed > 1600 && jitter() < 0.35) {
          const ux = dx / Math.max(1, step);
          const uy = dy / Math.max(1, step);
          const d = 40 + jitter() * 50;
          list.push({
            x: mx + ux * d + (jitter() - 0.5) * 30,
            y: my + uy * d + (jitter() - 0.5) * 30,
            r: 2 + jitter() * 5,
            t,
            splat: 1,
          });
        }
        return list;
      });
      if (sinceTick.get() > 42) {
        sinceTick.set(0);
        scheduleOnRN(brushTick);
      }
    })
    .onEnd(() => {
      if (!active.get() || flooding.get()) return;
      if (travelled.get() < 50) {
        cancelling.set(true);
        return;
      }
      flooding.set(true);
      scheduleOnRN(floodThud);
    });

  // ---- The mask: every dab as a soft disc, soaking outward as it ages ----
  const diag = Math.hypot(width, height);
  const mw = Math.ceil(width * MASK);
  const mh = Math.ceil(height * MASK);
  const mask = useDerivedValue(() => {
    const list = dabs.get();
    const now = clock.get();
    const f = flood.get();
    const surface = Skia.Surface.MakeOffscreen(mw, mh);
    if (!surface) return null;
    const canvas = surface.getCanvas();
    canvas.clear(Skia.Color('black'));
    canvas.scale(MASK, MASK);
    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    paint.setBlendMode(BlendMode.Lighten);
    paint.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 12, true));
    const spread = f * f * diag * 0.9;
    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      const age = Math.max(0, now - d.t);
      if (d.splat) {
        paint.setColor(Skia.Color([0, 0, 1, 1]));
        canvas.drawCircle(d.x, d.y, d.r * (1 + 0.5 * Math.sqrt(Math.min(age, 4))), paint);
      } else {
        // Wet ink keeps creeping into the paper, slowing as it dries
        const wet = Math.exp(-age / 1.8);
        paint.setColor(Skia.Color([1, wet, 0, 1]));
        canvas.drawCircle(d.x, d.y, d.r * (1 + 0.42 * Math.sqrt(Math.min(age, 6))) + spread * 0.35, paint);
      }
    }
    // Let go, and the ink floods out from where the brush lifted
    if (f > 0 && list.length > 0) {
      const tail = list[list.length - 1];
      paint.setColor(Skia.Color([1, 1 - f * 0.6, 0, 1]));
      canvas.drawCircle(tail.x, tail.y, spread * 1.25, paint);
    }
    surface.flush();
    return surface.makeImageSnapshot();
  });

  const textures = [t0, t1, t2, t3];
  const fromImage = useDerivedValue(() => textures[current.get()].value);
  const toImage = useDerivedValue(() => textures[target.get()].value);
  const uniforms = useDerivedValue(() => ({
    res: [width, height],
    time: clock.get(),
    mode: mode.get(),
    fade: fade.get(),
    flood: flood.get(),
  }));
  const sealTransform = useDerivedValue(() => [
    { translateX: width - 82 + 27 },
    { translateY: height - 168 + 27 },
    { scale: sealScale.get() },
    { translateX: -27 },
    { translateY: -27 },
    { rotate: -0.04 },
  ]);
  const sealAlpha = useDerivedValue(() => sealOpacity.get());

  const ready = art !== null;
  const rect = { x: 0, y: 0, width, height };
  const lacquer = PAGES[page].lacquer === true;

  return (
    <View style={styles.root}>
      <StatusBar style={lacquer ? 'light' : 'dark'} />
      <GestureDetector gesture={pan}>
        <View style={StyleSheet.absoluteFill} collapsable={false}>
          <Canvas style={StyleSheet.absoluteFill}>
            {ready ? (
              <>
                <Fill>
                  <Shader source={effects.composite} uniforms={uniforms}>
                    <ImageShader image={fromImage} fit="fill" rect={rect} />
                    <ImageShader image={toImage} fit="fill" rect={rect} />
                    <ImageShader image={mask} fit="fill" rect={rect} />
                  </Shader>
                </Fill>
                {/* In a layer of its own: a picture ignores its group's opacity otherwise */}
                <Group transform={sealTransform} layer={<Paint opacity={sealAlpha} />}>
                  <Picture picture={art.seal} />
                </Group>
              </>
            ) : (
              <Fill color="#EEE7D6" />
            )}
          </Canvas>
        </View>
      </GestureDetector>

      <View pointerEvents="none" style={[styles.foot, { paddingBottom: insets.bottom + 22 }]}>
        <View style={styles.dots}>
          {PAGES.map((p, i) => (
            <View
              key={p.id}
              style={[
                styles.dot,
                lacquer && styles.dotLight,
                i === page && (lacquer ? styles.dotOnLight : styles.dotOn),
              ]}
            />
          ))}
        </View>
        {turned < 2 ? (
          <Animated.Text
            key={turned}
            entering={FadeIn.duration(400)}
            exiting={FadeOut.duration(200)}
            style={[styles.hint, lacquer && styles.hintLight]}>
            {turned === 0 ? 'Swipe left to paint the next page' : 'Swipe right to wash it away'}
          </Animated.Text>
        ) : (
          <Text style={[styles.hint, lacquer && styles.hintLight]}>{PAGES[page].name}</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#EEE7D6',
  },
  foot: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    gap: 10,
  },
  dots: {
    flexDirection: 'row',
    gap: 8,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(26,24,22,0.22)',
  },
  dotLight: {
    backgroundColor: 'rgba(231,195,110,0.3)',
  },
  dotOn: {
    backgroundColor: 'rgba(26,24,22,0.85)',
  },
  dotOnLight: {
    backgroundColor: '#E7C36E',
  },
  hint: {
    color: 'rgba(26,24,22,0.55)',
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.3,
  },
  hintLight: {
    color: 'rgba(240,226,196,0.7)',
  },
});
