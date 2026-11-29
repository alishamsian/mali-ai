import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { useAppTheme } from '../../theme/ThemeBridge';

/**
 * A card: opaque white with a soft shadow in daylight («لاجورد»), solid surfaces in the
 * dark theme. `strong` marks the emphasised level (same white in daylight).
 */
export function GlassPanel({
  strong = false,
  radius = 28,
  style,
  children,
  ...rest
}: ViewProps & { strong?: boolean; radius?: number; style?: StyleProp<ViewStyle> }) {
  const { colors, mode } = useAppTheme();
  const light = mode === 'light';
  return (
    <View
      style={[
        styles.base,
        {
          borderRadius: radius,
          backgroundColor: strong ? colors.glassStrong : colors.glass,
          borderColor: colors.glassBorder,
          shadowOpacity: light ? 0.06 : 0,
          // Opaque white in daylight, so Android's elevation shadow is safe there.
          elevation: light ? 2 : 0,
        },
        style,
      ]}
      {...rest}>
      {children}
    </View>
  );
}

// No Android `elevation`: on translucent views it paints a grey rectangle through the glass.
const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
    shadowColor: '#101840',
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
  },
});
