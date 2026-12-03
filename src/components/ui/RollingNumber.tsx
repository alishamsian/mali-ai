import React, { useEffect } from 'react';
import { Text, View } from 'react-native';
import * as Reanimated from 'react-native-reanimated';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

const useReducedMotion: () => boolean = Reanimated.useReducedMotion ?? (() => false);
const DIGITS = '۰۱۲۳۴۵۶۷۸۹';

type Look = { size: number; line: number; color: string; fast?: boolean };

/** One odometer column: rolls from 0 on mount, then to each new digit. */
function Digit({ digit, delay, size, line, color, fast }: Look & { digit: number; delay: number }) {
  const reduce = useReducedMotion();
  const y = useSharedValue(reduce ? -digit * line : 0);
  useEffect(() => {
    const to = -digit * line;
    y.value = reduce
      ? to
      : fast
      ? withTiming(to, { duration: 140, easing: Easing.out(Easing.quad) })
      : withDelay(delay, withTiming(to, { duration: 750, easing: Easing.out(Easing.back(1.2)) }));
  }, [digit, delay, reduce, y, line, fast]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <View style={{ height: line, overflow: 'hidden' }}>
      <Animated.View style={style}>
        {DIGITS.split('').map(d => (
          <Text key={d} allowFontScaling={false} style={textStyle(size, line, color)}>
            {d}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

const textStyle = (size: number, line: number, color: string) =>
  ({ fontSize: size, lineHeight: line, height: line, color, fontFamily: 'Vazirmatn-Bold', textAlign: 'center' }) as const;

/** Persian-digit odometer: each digit rolls into place, staggered; `fast` follows a finger. */
export function RollingNumber({ text, size, line, color, fast }: Look & { text: string }) {
  const chars = [...text];
  return (
    <View style={{ flexDirection: 'row', direction: 'ltr' }} accessible accessibilityLabel={text}>
      {chars.map((ch, i) => {
        const d = DIGITS.indexOf(ch);
        const key = chars.length - i;
        return d >= 0 ? (
          <Digit key={key} digit={d} delay={i * 45} size={size} line={line} color={color} fast={fast} />
        ) : (
          <Text key={key} allowFontScaling={false} style={textStyle(size, line, color)}>
            {ch}
          </Text>
        );
      })}
    </View>
  );
}
