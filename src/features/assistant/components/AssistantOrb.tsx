import React, { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import LinearGradient from 'react-native-linear-gradient';
import { Sparkles } from 'lucide-react-native';
import { useFinanceStore } from '../../../store/finance/store';

const ORB_COLORS = ['#7C88FF', '#3341D6', '#1B1F4D'] as const;
const BREATH_MS = 2400;

/**
 * The assistant's face: a lapis orb with a slow breathing halo. `size` 72 for the welcome
 * hero, 28 next to replies. The halo stays still when reduced motion is on.
 */
export function AssistantOrb({ size = 28, breathing = false }: { size?: number; breathing?: boolean }) {
  const reduced = useFinanceStore(s => s.snapshot.settings.reducedMotion);
  const pulse = useSharedValue(0);
  const animate = breathing && !reduced;

  useEffect(() => {
    if (!animate) {
      return;
    }
    pulse.value = withRepeat(withTiming(1, { duration: BREATH_MS, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(pulse);
  }, [animate, pulse]);

  const halo = useAnimatedStyle(() => ({
    opacity: 0.35 - pulse.value * 0.2,
    transform: [{ scale: 1.15 + pulse.value * 0.25 }],
  }));

  const radius = size / 2;
  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {breathing ? (
        <Animated.View
          style={[
            { position: 'absolute', width: size, height: size, borderRadius: radius, backgroundColor: '#7C88FF' },
            halo,
          ]}
        />
      ) : null}
      <LinearGradient
        colors={[...ORB_COLORS]}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={{ width: size, height: size, borderRadius: radius, alignItems: 'center', justifyContent: 'center' }}>
        <Sparkles size={Math.round(size * 0.48)} color="#FFFFFF" strokeWidth={1.8} />
      </LinearGradient>
    </View>
  );
}
