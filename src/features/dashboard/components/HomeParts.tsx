import React, { useEffect } from 'react';
import { View } from 'react-native';
import * as Reanimated from 'react-native-reanimated';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

const useReducedMotion: () => boolean = Reanimated.useReducedMotion ?? (() => false);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const EASE = Easing.out(Easing.cubic);

/** Fills from empty to `value` (0–1) once, and again whenever the value changes. */
function useFill(value: number, duration: number) {
  const reduce = useReducedMotion();
  const v = useSharedValue(reduce ? value : 0);
  useEffect(() => {
    v.value = reduce ? value : withTiming(value, { duration, easing: EASE });
  }, [value, reduce, duration, v]);
  return v;
}

export function ProgressRing({
  value,
  size = 64,
  stroke = 8,
  color,
  track,
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  color: string;
  track: string;
  children?: React.ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const fill = useFill(Math.max(0, Math.min(1, value)), 1000);
  const props = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - fill.value) }));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c} ${c}`}
          animatedProps={props}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

/** A right-anchored bar (RTL) that grows to `value` (0–1). */
export function GrowBar({ value, color, track }: { value: number; color: string; track: string }) {
  const fill = useFill(Math.max(0, Math.min(1, value)), 900);
  const style = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));
  return (
    <View style={{ height: 10, borderRadius: 5, backgroundColor: track, overflow: 'hidden' }}>
      <Animated.View
        style={[{ height: '100%', borderRadius: 5, backgroundColor: color, alignSelf: 'flex-end' }, style]}
      />
    </View>
  );
}
