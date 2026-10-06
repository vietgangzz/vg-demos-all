import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { PixelRatio, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Presets } from 'react-native-pulsar';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Canvas, type CanvasRef } from 'react-native-webgpu';

import { GlassView } from 'expo-glass-effect';
import { SymbolView, type SFSymbol } from 'expo-symbols';

import { createPhinScene, type Haptic, type Phase, type PhinScene } from './scene';

/**
 * Phin: a Vietnamese coffee filter, in 3D, taken apart and brewed. Pinch to pull it apart into
 * its five parts and back; drag to turn it; then brew a cà phê sữa đá, start to finish.
 */

const BG = '#120B07';
const CREAM = '#F4E9DA';
const MUTED = 'rgba(244,233,218,0.5)';
const ACCENT = '#D9A066';

const HAPTICS: Record<Haptic, () => void> = {
  seat: () => Presets.System.impactRigid(),
  lift: () => Presets.System.impactLight(),
  drop: () => Presets.System.impactSoft(),
  pour: () => Presets.waterfall(),
  clink: () => Presets.plink(),
  plunk: () => Presets.plunk(),
  done: () => Presets.System.notificationSuccess(),
};

const STATUS: Partial<Record<Phase, string>> = {
  opening: 'Lid off',
  bloom: 'A splash to wet the grounds',
  blooming: 'Blooming',
  pouring: 'Filling to the top',
  closing: 'Lid on',
  dripping: 'Dripping',
  ready: 'Done dripping',
  lifting: 'Phin off',
  stirring: 'Stirring up the condensed milk',
  stirred: 'Cà phê sữa',
  icing: 'Over ice',
  done: 'Cà phê sữa đá',
};

/** The phases the brew clock shows in */
const TIMED: Phase[] = ['bloom', 'blooming', 'pouring', 'closing', 'dripping', 'ready'];

type ClockListener = (seconds: number, speed: number) => void;

const clockText = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function Phin() {
  const insets = useSafeAreaInsets();
  const canvasRef = useRef<CanvasRef>(null);
  const [scene, setScene] = useState<PhinScene | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [apart, setApart] = useState(false);
  const [touched, setTouched] = useState(false);
  const clockRef = useRef<ClockListener | null>(null);
  const curtain = useSharedValue(1);

  useEffect(() => {
    let live: PhinScene | null = null;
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
      // A fresh scene starts assembled and idle (in development a refresh can swap it mid-brew)
      setPhase('idle');
      setApart(false);
      live = createPhinScene(context, device, {
        onPhase: setPhase,
        onApart: (v) => {
          setApart(v);
          if (v) setTouched(true);
        },
        onHaptic: (kind) => HAPTICS[kind](),
        onClock: (s, speed) => clockRef.current?.(s, speed),
      });
      live.onFirstFrame(() => (curtain.value = withTiming(0, { duration: 700 })));
      // Dev builds expose the scene for QA: phinScene.brew()
      if (__DEV__) (globalThis as { phinScene?: PhinScene }).phinScene = live;
      setScene(live);
    })();
    return () => {
      cancelled = true;
      live?.dispose();
    };
  }, [curtain]);

  const pan = Gesture.Pan()
    .maxPointers(1)
    .runOnJS(true)
    .onChange((e) => scene?.turn(e.changeX, e.changeY))
    .onEnd((e) => scene?.fling(e.velocityX));
  const pinch = Gesture.Pinch()
    .runOnJS(true)
    .onStart(() => scene?.pinchStart())
    .onUpdate((e) => scene?.pinch(e.scale))
    .onEnd((e) => scene?.pinchEnd(e.velocity));
  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .runOnJS(true)
    .onEnd((_e, ok) => {
      if (ok) scene?.toggleApart();
    });
  // Holding anywhere slows the time-lapse to real time
  const hold = Gesture.LongPress()
    .minDuration(140)
    .maxDistance(10000)
    .runOnJS(true)
    .onStart(() => scene?.hold(true))
    .onFinalize(() => scene?.hold(false));
  const gesture = Gesture.Race(doubleTap, Gesture.Simultaneous(pan, pinch, hold));

  const curtainStyle = useAnimatedStyle(() => ({ opacity: curtain.value }));

  const idle = phase === 'idle';
  const status = idle
    ? apart
      ? 'Pinch in to put it back together'
      : touched
        ? null
        : 'Pinch to take it apart'
    : (STATUS[phase] ?? null);

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <GestureDetector gesture={gesture}>
        <View style={StyleSheet.absoluteFill} collapsable={false}>
          <Canvas ref={canvasRef} style={StyleSheet.absoluteFill} />
        </View>
      </GestureDetector>

      <View pointerEvents="none" style={[styles.head, { top: insets.top + 12, opacity: idle ? 1 : 0.0 }]}>
        <Text style={styles.eyebrow}>VIETNAMESE DRIP</Text>
        <Text style={styles.title}>Phin</Text>
      </View>

      <View pointerEvents="box-none" style={[styles.foot, { paddingBottom: insets.bottom + 18 }]}>
        <View style={styles.statusRow} pointerEvents="none">
          {status ? (
            <Animated.View
              key={status}
              entering={FadeIn.duration(260)}
              exiting={FadeOut.duration(160)}
              style={styles.statusInner}>
              <Text style={styles.status}>{status}</Text>
              {TIMED.includes(phase) ? <Clock listenerRef={clockRef} /> : null}
            </Animated.View>
          ) : null}
        </View>
        <Animated.View key={idle ? `idle-${apart}` : phase} entering={FadeIn.duration(280)} style={styles.controls}>
          {idle ? (
            <>
              <Pill
                icon={apart ? 'square.stack.3d.down.right' : 'square.stack.3d.up'}
                label={apart ? 'Put together' : 'Take apart'}
                onPress={() => {
                  setTouched(true);
                  scene?.toggleApart();
                }}
              />
              <Pill icon="drop.fill" label="Brew" primary onPress={() => scene?.brew()} />
            </>
          ) : phase === 'ready' ? (
            <Pill icon="arrow.clockwise" label="Stir" primary onPress={() => scene?.stir()} />
          ) : phase === 'stirred' ? (
            <>
              <Pill icon="arrow.counterclockwise" label="Again" onPress={() => scene?.again()} />
              <Pill icon="cube.fill" label="Add ice" primary onPress={() => scene?.ice()} />
            </>
          ) : phase === 'done' ? (
            <Pill icon="arrow.counterclockwise" label="Again" onPress={() => scene?.again()} />
          ) : phase === 'blooming' || phase === 'dripping' ? (
            <Text style={styles.hint}>Hold anywhere to see the real speed</Text>
          ) : null}
        </Animated.View>
      </View>

      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.curtain, curtainStyle]} />
    </View>
  );
}

/**
 * The brew's clock in real minutes and seconds, and the time-lapse's speed while it runs fast;
 * it updates on its own so the screen doesn't re-render with it
 */
function Clock({ listenerRef }: { listenerRef: React.RefObject<ClockListener | null> }) {
  const [clock, setClock] = useState({ seconds: 0, speed: 1 });
  useEffect(() => {
    listenerRef.current = (seconds, speed) => setClock({ seconds, speed });
    return () => {
      listenerRef.current = null;
    };
  }, [listenerRef]);
  const fast = clock.speed >= 1.5;
  return (
    <>
      <Text style={styles.clock}>{clockText(clock.seconds)}</Text>
      <View style={[styles.speed, fast && styles.speedFast]}>
        <Text style={[styles.speedText, fast && styles.speedTextFast]}>
          {fast ? `×${Math.round(clock.speed)}` : '1×'}
        </Text>
      </View>
    </>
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
        colorScheme="dark"
        tintColor={primary ? 'rgba(217,160,102,0.42)' : undefined}
        style={[styles.pill, primary && styles.pillPrimary]}>
        <SymbolView name={icon} size={15} weight="semibold" tintColor={CREAM} />
        <Text style={styles.pillText}>{label}</Text>
      </GlassView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: BG,
  },
  curtain: {
    backgroundColor: BG,
  },
  head: {
    position: 'absolute',
    left: 24,
  },
  eyebrow: {
    color: ACCENT,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 2.2,
  },
  title: {
    color: CREAM,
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
    gap: 14,
  },
  statusRow: {
    height: 22,
    justifyContent: 'center',
  },
  statusInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  status: {
    color: MUTED,
    fontSize: 14,
    fontWeight: '500',
  },
  clock: {
    color: CREAM,
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  speed: {
    height: 20,
    paddingHorizontal: 7,
    borderRadius: 10,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(244,233,218,0.25)',
  },
  speedFast: {
    backgroundColor: 'rgba(217,160,102,0.22)',
    borderColor: 'rgba(217,160,102,0.5)',
  },
  speedText: {
    color: MUTED,
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  speedTextFast: {
    color: ACCENT,
  },
  hint: {
    color: 'rgba(244,233,218,0.38)',
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 50,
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
    color: CREAM,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
});
