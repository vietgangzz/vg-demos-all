import { CameraView, useCameraPermissions, type CameraType } from 'expo-camera';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { PixelRatio, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Presets } from 'react-native-pulsar';
import Animated, {
  FadeIn,
  FadeOut,
  SensorType,
  useAnimatedSensor,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Canvas as Skia2D,
  FillType,
  Image as SkiaImage,
  LinearGradient,
  Path,
  Skia,
  useImage,
  vec,
  type SkImage,
  type SkRect,
} from 'react-native-skia';
import { Canvas, type CanvasRef } from 'react-native-webgpu';

import { GlassView } from 'expo-glass-effect';
import { SymbolView, type SFSymbol } from 'expo-symbols';

import { useSound } from '@/hooks/use-sound';

import { LOOKS } from './film';
import { createInstantScene, FINISHES, PHOTO, type Haptic, type InstantScene, type Phase } from './scene';

/**
 * What the eyepiece looks out at where there's no camera (the simulator): a photo to frame by
 * dragging. Swap in your own: change the file, where in it the subject sits (x, y, 0..1), the place
 * shown in the viewfinder, and the credit (null for a photo of your own).
 */
const SAMPLE = {
  image: require('@/assets/images/instant-phu-quy.jpg'),
  focus: [0.5, 0.45] as [number, number],
  place: 'PHÚ QUÝ ISLAND',
  credit: null as string | null,
};

/**
 * Instant: an instant camera to hold in your hand. Pull the lens to switch it on, look through
 * the eyepiece at the world (the phone's camera, or the lone tree of Phú Quý where there isn't one), and
 * press the shutter: the flash fires and a print slides out of the top. It comes out dark. Shake
 * it and it develops, in Fujifilm-style colour.
 */

const INK = '#2B2530';
const MUTED = 'rgba(43,37,48,0.55)';

const HAPTICS: Record<Haptic, () => void> = {
  lens: () => Presets.System.impactRigid(),
  shutter: () => Presets.System.impactHeavy(),
  motor: () => Presets.zipper(),
  shake: () => Presets.System.impactMedium(),
  ready: () => Presets.System.notificationSuccess(),
  tick: () => Presets.System.selection(),
};

/** Decode a photo file into the print's RGBA pixels: cropped to fill, bottom row first */
async function readPhoto(uri: string) {
  const data = await Skia.Data.fromURI(uri);
  const image = Skia.Image.MakeImageFromEncoded(data);
  if (!image) return null;
  const iw = image.width();
  const ih = image.height();
  const scale = Math.max(PHOTO.w / iw, PHOTO.h / ih);
  const sw = PHOTO.w / scale;
  const sh = PHOTO.h / scale;
  return cropPhoto(image, Skia.XYWHRect((iw - sw) / 2, (ih - sh) / 2, sw, sh));
}

/** The part of `image` inside `src` as the print's pixels */
function cropPhoto(image: SkImage, src: SkRect) {
  const { w, h } = PHOTO;
  const surface = Skia.Surface.Make(w, h);
  if (!surface) return null;
  const canvas = surface.getCanvas();
  canvas.drawImageRect(image, src, Skia.XYWHRect(0, 0, w, h), Skia.Paint());
  surface.flush();
  const read = surface.makeImageSnapshot().readPixels();
  if (!(read instanceof Uint8Array)) return null;
  const pixels = new Uint8Array(read.length);
  const row = w * 4;
  for (let y = 0; y < h; y++) pixels.set(read.subarray(y * row, y * row + row), (h - 1 - y) * row);
  return { pixels, width: w, height: h };
}

export default function Instant() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const canvasRef = useRef<CanvasRef>(null);
  const cameraRef = useRef<CameraView>(null);
  const [scene, setScene] = useState<InstantScene | null>(null);
  const [phase, setPhase] = useState<Phase>('off');
  const [finishIndex, setFinishIndex] = useState(0);
  const [lookIndex, setLookIndex] = useState(0);
  const [live, setLive] = useState(false);
  const [facing, setFacing] = useState<CameraType>('back');
  const [developed, setDeveloped] = useState(0);
  const [tooHard, setTooHard] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  // Without a camera the eyepiece looks out at a real place: a photo you pan across to frame
  const sample = useImage(SAMPLE.image);
  const panX = useSharedValue(0);
  const panY = useSharedValue(0);
  const sway = useSharedValue(0);
  const [usedSample, setUsedSample] = useState(false);
  const curtain = useSharedValue(1);
  const flash = useSharedValue(0);
  const accel = useAnimatedSensor(SensorType.ACCELEROMETER, { interval: 'auto' });
  const gravity = useAnimatedSensor(SensorType.GRAVITY, { interval: 'auto' });
  const motionRef = useRef({ accel, gravity });

  const lens = useSound(require('@/assets/sounds/instant-lens.wav'));
  const charge = useSound(require('@/assets/sounds/instant-charge.wav'));
  const shutterSound = useSound(require('@/assets/sounds/instant-shutter.wav'));
  const eject = useSound(require('@/assets/sounds/instant-eject.wav'));
  const sounds = useRef({ lens, charge, shutter: shutterSound, eject });
  useEffect(() => {
    motionRef.current = { accel, gravity };
    sounds.current = { lens, charge, shutter: shutterSound, eject };
  }, [accel, gravity, lens, charge, shutterSound, eject]);

  useEffect(() => {
    let liveScene: InstantScene | null = null;
    let cancelled = false;
    (async () => {
      const adapter = await navigator.gpu.requestAdapter();
      const device = await adapter?.requestDevice();
      const context = canvasRef.current?.getContext('webgpu');
      if (cancelled || !device || !context) return;
      const canvas = context.canvas as unknown as {
        width: number;
        height: number;
        clientWidth: number;
        clientHeight: number;
      };
      const ratio = Math.min(PixelRatio.get(), 2.5);
      canvas.width = canvas.clientWidth * ratio;
      canvas.height = canvas.clientHeight * ratio;
      setPhase('off');
      liveScene = createInstantScene(
        context,
        device,
        {
          onPhase: setPhase,
          onHaptic: (kind) => HAPTICS[kind](),
          onSound: (kind) => sounds.current[kind](),
          onDevelop: setDeveloped,
          onTooHard: () => {
            setTooHard(true);
            setTimeout(() => setTooHard(false), 4200);
          },
        },
        () => {
          const { accel: a, gravity: g } = motionRef.current;
          if (!a.isAvailable) return null;
          const av = a.sensor.value;
          const gv = g.sensor.value;
          return { ax: av.x, ay: av.y, az: av.z, gx: gv.x, gy: gv.y, gz: gv.z };
        }
      );
      liveScene.onFirstFrame(() => (curtain.value = withTiming(0, { duration: 700 })));
      // Dev builds expose the scene for QA: instantScene.power()
      if (__DEV__) (globalThis as { instantScene?: InstantScene }).instantScene = liveScene;
      setScene(liveScene);
    })();
    return () => {
      cancelled = true;
      liveScene?.dispose();
    };
  }, [curtain]);

  // The eyepiece: a window the shape of the print's picture, the rest dark
  const winW = width * 0.84;
  const winH = winW / (46 / 62);
  const winX = (width - winW) / 2;
  const winY = Math.max(insets.top + 70, (height - winH) / 2 - 40);
  const mask = Skia.PathBuilder.Make()
    .addRect(Skia.XYWHRect(0, 0, width, height))
    .addRRect(Skia.RRectXY(Skia.XYWHRect(winX, winY, winW, winH), 22, 22))
    .setFillType(FillType.EvenOdd)
    .detach();
  const corners = Skia.PathBuilder.Make();
  const c = 26;
  const inset = 18;
  const fx = winX + inset;
  const fy = winY + inset;
  const fw = winW - inset * 2;
  const fh = winH - inset * 2;
  for (const [x, y, sx, sy] of [
    [fx, fy, 1, 1],
    [fx + fw, fy, -1, 1],
    [fx, fy + fh, 1, -1],
    [fx + fw, fy + fh, -1, -1],
  ]) {
    corners.moveTo(x, y + sy * c);
    corners.lineTo(x, y);
    corners.lineTo(x + sx * c, y);
  }
  const frame = corners.detach();
  // The sample, scaled to cover the window with room to drift, its subject in the middle
  const iw = sample?.width() ?? 1;
  const ih = sample?.height() ?? 1;
  const fit = Math.max((winW * 1.08) / iw, (winH * 1.06) / ih);
  const sampleW = iw * fit;
  const sampleH = ih * fit;
  const roomX = (sampleW - winW) / 2 - 6;
  const roomY = (sampleH - winH) / 2 - 6;
  const centreX = Math.max(-roomX, Math.min(roomX, (SAMPLE.focus[0] - 0.5) * sampleW));
  const centreY = Math.max(-roomY, Math.min(roomY, (SAMPLE.focus[1] - 0.5) * sampleH));
  const sampleX = (pan: number, drift: number) => {
    'worklet';
    return winX + (winW - sampleW) / 2 - centreX + pan + Math.sin(drift * Math.PI) * 5 - 2.5;
  };
  const sampleY = (pan: number, drift: number) => {
    'worklet';
    return winY + (winH - sampleH) / 2 - centreY + pan + Math.cos(drift * Math.PI * 0.7) * 3;
  };

  const lookThrough = async () => {
    let ok = false;
    try {
      ok = await CameraView.isAvailableAsync();
      if (ok && !permission?.granted) ok = (await requestPermission()).granted;
    } catch {
      ok = false;
    }
    setLive(ok);
    scene?.aim();
  };

  const press = async () => {
    flash.value = withSequence(withTiming(1, { duration: 40 }), withTiming(0, { duration: 520 }));
    if (live && cameraRef.current) {
      try {
        const picture = await cameraRef.current.takePictureAsync({ quality: 0.85, shutterSound: false });
        const photo = picture?.uri ? await readPhoto(picture.uri) : null;
        if (photo) {
          setUsedSample(false);
          scene?.capture(photo);
          return;
        }
      } catch {
        // Fall back to the sample
      }
    }
    if (!sample) return;
    // Exactly what's in the window
    const s = fit;
    const x = sampleX(panX.value, sway.value);
    const y = sampleY(panY.value, sway.value);
    const photo = cropPhoto(sample, Skia.XYWHRect((winX - x) / s, (winY - y) / s, winW / s, winH / s));
    setUsedSample(true);
    scene?.capture(photo);
  };

  const pan = Gesture.Pan()
    .runOnJS(true)
    .onChange((e) => {
      scene?.turn(e.changeX);
      scene?.shakeBy(e.changeX, e.changeY);
    })
    .onEnd((e) => scene?.fling(e.velocityX));
  const tap = Gesture.Tap()
    .runOnJS(true)
    .onEnd((_e, ok) => {
      if (ok && phase === 'off') scene?.power();
    });
  const gesture = Gesture.Race(pan, tap);

  // Pan across the sample to frame it; it drifts a little, as a hand-held view does
  const aimPan = Gesture.Pan()
    .runOnJS(true)
    .onChange((e) => {
      // Keep the window covered: the pan can't push an edge of the photo inside it
      panX.value = Math.max(centreX - roomX, Math.min(centreX + roomX, panX.value + e.changeX));
      panY.value = Math.max(centreY - roomY, Math.min(centreY + roomY, panY.value + e.changeY));
    });
  useEffect(() => {
    sway.value = withRepeat(withTiming(1, { duration: 2600 }), -1, true);
  }, [sway]);
  const imageX = useDerivedValue(() => sampleX(panX.value, sway.value));
  const imageY = useDerivedValue(() => sampleY(panY.value, sway.value));

  const curtainStyle = useAnimatedStyle(() => ({ opacity: curtain.value }));
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }));
  const wiggle = useSharedValue(0);
  useEffect(() => {
    wiggle.value = withRepeat(
      withSequence(
        withTiming(-1, { duration: 110 }),
        withTiming(1, { duration: 220 }),
        withTiming(0, { duration: 110 })
      ),
      -1
    );
  }, [wiggle]);
  const wiggleStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${wiggle.value * 6}deg` }] }));

  const orbit = phase === 'off' || phase === 'on' || phase === 'powering';
  const aiming = phase === 'aim';
  const developing = phase === 'developing' || phase === 'developed';
  const finish = FINISHES[finishIndex];

  return (
    <View style={styles.root}>
      <StatusBar style={aiming ? 'light' : 'dark'} />
      <GestureDetector gesture={gesture}>
        <View style={StyleSheet.absoluteFill} collapsable={false}>
          <Canvas ref={canvasRef} style={StyleSheet.absoluteFill} />
        </View>
      </GestureDetector>

      {aiming ? (
        <Animated.View entering={FadeIn.duration(220)} exiting={FadeOut.duration(160)} style={StyleSheet.absoluteFill}>
          {live ? (
            <CameraView
              ref={cameraRef}
              style={[styles.feed, { left: winX, top: winY, width: winW, height: winH }]}
              facing={facing}
              mirror={facing === 'front'}
              animateShutter={false}
            />
          ) : null}
          {!live && sample ? (
            <GestureDetector gesture={aimPan}>
              <View style={[styles.feed, { left: winX, top: winY, width: winW, height: winH }]} />
            </GestureDetector>
          ) : null}
          <Skia2D style={StyleSheet.absoluteFill} pointerEvents="none">
            {!live && sample ? (
              <SkiaImage image={sample} x={imageX} y={imageY} width={sampleW} height={sampleH} fit="fill" />
            ) : null}
            <Path path={mask} color="#0B0A0C" />
            <Path path={frame} style="stroke" strokeWidth={2} color="rgba(255,255,255,0.6)" />
          </Skia2D>
          <View pointerEvents="none" style={[styles.finderLabel, { top: winY + winH + 14, left: winX }]}>
            <View style={styles.readyDot} />
            <View>
              <Text style={styles.finderText}>{live ? 'LIVE' : `NO CAMERA · ${SAMPLE.place} · DRAG TO FRAME`}</Text>
              {live || !SAMPLE.credit ? null : (
                <Text style={[styles.finderText, styles.finderCredit]} numberOfLines={1}>
                  {SAMPLE.credit}
                </Text>
              )}
            </View>
          </View>
          <View style={[styles.aimBar, { paddingBottom: insets.bottom + 26 }]}>
            <Pressable onPress={() => scene?.cancelAim()} hitSlop={12} style={styles.roundSmall}>
              <SymbolView name="xmark" size={16} weight="semibold" tintColor="#FFFFFF" />
            </Pressable>
            <Pressable onPress={press} accessibilityLabel="Shutter" style={styles.shutterOuter}>
              <View style={[styles.shutterInner, { backgroundColor: finish.plate }]} />
            </Pressable>
            <Pressable
              onPress={() => setFacing((f) => (f === 'back' ? 'front' : 'back'))}
              hitSlop={12}
              disabled={!live}
              style={[styles.roundSmall, !live && { opacity: 0.25 }]}>
              <SymbolView name="arrow.triangle.2.circlepath.camera" size={18} weight="semibold" tintColor="#FFFFFF" />
            </Pressable>
          </View>
        </Animated.View>
      ) : null}

      {orbit ? (
        <View pointerEvents="none" style={[styles.head, { top: insets.top + 12 }]}>
          <Text style={styles.eyebrow}>INSTANT FILM</Text>
          <Text style={styles.title}>Instant</Text>
        </View>
      ) : null}

      {!aiming ? (
        <View pointerEvents="box-none" style={[styles.foot, { paddingBottom: insets.bottom + 18 }]}>
          {developing ? (
            <Animated.View
              key={`hint-${phase}`}
              entering={FadeIn.duration(300)}
              style={styles.shake}
              pointerEvents="none">
              {phase === 'developing' ? (
                <>
                  <Animated.Text style={[styles.shakeTitle, wiggleStyle]}>Shake it</Animated.Text>
                  <Text style={styles.shakeSub}>
                    {accel.isAvailable ? 'Shake your phone' : 'Drag the print back and forth'} ·{' '}
                    {Math.round(developed * 100)}%
                  </Text>
                </>
              ) : (
                <Text style={styles.shakeSub}>Developed</Text>
              )}
            </Animated.View>
          ) : null}
          {developing && usedSample && SAMPLE.credit ? (
            <Text style={styles.credit} pointerEvents="none">
              {SAMPLE.credit}
            </Text>
          ) : null}
          {phase === 'developed' ? (
            <Animated.View entering={FadeIn.duration(300)} style={styles.looks}>
              {LOOKS.map((l, i) => (
                <Pressable
                  key={l.id}
                  onPress={() => {
                    setLookIndex(i);
                    scene?.setLook(i);
                  }}
                  style={[styles.look, i === lookIndex && styles.lookOn]}>
                  <Text style={[styles.lookText, i === lookIndex && styles.lookTextOn]}>{l.name}</Text>
                </Pressable>
              ))}
            </Animated.View>
          ) : null}
          {orbit ? (
            <View style={styles.swatches}>
              {FINISHES.map((f, i) => (
                <Pressable
                  key={f.id}
                  accessibilityLabel={f.name}
                  onPress={() => {
                    setFinishIndex(i);
                    scene?.setFinish(i);
                    Presets.System.selection();
                  }}
                  style={[styles.swatch, i === finishIndex && styles.swatchOn]}>
                  {/* Two-tone, like the camera: the plate over the leatherette */}
                  <View style={[styles.swatchHalf, { backgroundColor: f.plate }]} />
                  <View style={[styles.swatchHalf, { backgroundColor: f.leather }]} />
                </Pressable>
              ))}
            </View>
          ) : null}
          <Animated.View key={phase} entering={FadeIn.duration(260)} style={styles.controls}>
            {phase === 'off' ? (
              <Pill icon="power" label="Pull the lens" primary onPress={() => scene?.power()} />
            ) : phase === 'on' ? (
              <>
                <Pill icon="power" label="Off" onPress={() => scene?.powerOff()} />
                <Pill icon="viewfinder" label="Look through" primary onPress={lookThrough} />
              </>
            ) : phase === 'developed' || phase === 'developing' ? (
              <Pill icon="camera.fill" label="Another" primary={phase === 'developed'} onPress={() => scene?.again()} />
            ) : null}
          </Animated.View>
        </View>
      ) : null}

      {tooHard ? (
        <Animated.View
          entering={FadeIn.duration(250)}
          exiting={FadeOut.duration(250)}
          style={[styles.toast, { top: insets.top + 64 }]}
          pointerEvents="none">
          <GlassView glassEffectStyle="regular" style={styles.toastGlass}>
            <Text style={styles.toastText}>Psst — real instant film develops fine without the shake.</Text>
          </GlassView>
        </Animated.View>
      ) : null}

      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.flash, flashStyle]} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.curtain, curtainStyle]}>
        <Skia2D style={StyleSheet.absoluteFill}>
          <Path
            path={Skia.PathBuilder.Make()
              .addRect(Skia.XYWHRect(0, 0, width, height))
              .detach()}>
            <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={['#E2E0DC', '#B9B7B3']} />
          </Path>
        </Skia2D>
      </Animated.View>
    </View>
  );
}

function Pill({
  icon,
  label,
  onPress,
  primary,
}: {
  icon: SFSymbol;
  label: string;
  onPress: () => void;
  primary?: boolean;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <GlassView
        glassEffectStyle="regular"
        isInteractive
        colorScheme="light"
        tintColor={primary ? 'rgba(43,37,48,0.88)' : undefined}
        style={[styles.pill, primary && styles.pillPrimary]}>
        <SymbolView name={icon} size={15} weight="semibold" tintColor={primary ? '#FFFFFF' : INK} />
        <Text style={[styles.pillText, primary && { color: '#FFFFFF' }]}>{label}</Text>
      </GlassView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#D4D2CE',
  },
  curtain: {
    backgroundColor: '#D4D2CE',
  },
  flash: {
    backgroundColor: '#FFFFFF',
  },
  feed: {
    position: 'absolute',
    borderRadius: 22,
    overflow: 'hidden',
  },
  head: {
    position: 'absolute',
    left: 24,
  },
  eyebrow: {
    color: MUTED,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 2.2,
  },
  title: {
    color: INK,
    fontSize: 44,
    fontWeight: '800',
    letterSpacing: -1.4,
    marginTop: 2,
  },
  foot: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    gap: 16,
  },
  controls: {
    flexDirection: 'row',
    gap: 10,
    minHeight: 50,
  },
  pill: {
    height: 50,
    borderRadius: 25,
    paddingHorizontal: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pillPrimary: {
    paddingHorizontal: 26,
  },
  pillText: {
    color: INK,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  swatches: {
    flexDirection: 'row',
    gap: 14,
  },
  swatch: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.9)',
    overflow: 'hidden',
    boxShadow: '0 2px 6px rgba(20,20,22,0.25)',
  },
  swatchHalf: {
    flex: 1,
  },
  swatchOn: {
    borderColor: INK,
  },
  shake: {
    alignItems: 'center',
    gap: 4,
  },
  shakeTitle: {
    color: INK,
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  shakeSub: {
    color: MUTED,
    fontSize: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  looks: {
    flexDirection: 'row',
    gap: 8,
  },
  look: {
    height: 34,
    paddingHorizontal: 13,
    borderRadius: 17,
    justifyContent: 'center',
    backgroundColor: 'rgba(43,37,48,0.07)',
  },
  lookOn: {
    backgroundColor: INK,
  },
  lookText: {
    color: INK,
    fontSize: 13,
    fontWeight: '600',
  },
  lookTextOn: {
    color: '#FFFFFF',
  },
  aimBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
  },
  roundSmall: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  shutterOuter: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 4,
    borderColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: 66,
    height: 66,
    borderRadius: 33,
  },
  finderLabel: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  readyDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#55E07A',
  },
  credit: {
    color: 'rgba(43,37,48,0.4)',
    fontSize: 10,
    fontWeight: '500',
  },
  finderCredit: {
    marginTop: 3,
    color: 'rgba(255,255,255,0.35)',
    fontSize: 9,
  },
  finderText: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.6,
  },
  toast: {
    position: 'absolute',
    left: 20,
    right: 20,
    alignItems: 'center',
  },
  toastGlass: {
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  toastText: {
    color: INK,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
});
