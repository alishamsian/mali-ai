import React from 'react';
import type { StyleProp, ViewProps, ViewStyle } from 'react-native';
import { LCard } from '../lapis/Lapis';

/** Legacy panel: now the one «لاجورد» card. `strong` and `radius` stay for old call sites. */
export function GlassPanel({
  strong: _strong = false,
  radius,
  style,
  ...rest
}: ViewProps & { strong?: boolean; radius?: number; style?: StyleProp<ViewStyle> }) {
  return <LCard style={[{ padding: 0 }, radius != null && radius < 22 ? { borderRadius: radius } : null, style]} {...rest} />;
}
