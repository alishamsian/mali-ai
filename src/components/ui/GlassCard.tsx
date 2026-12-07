import React from 'react';
import type { ViewProps } from 'react-native';
import { LCard } from '../lapis/Lapis';

/** Legacy name for the one «لاجورد» card; kept so older screens share the same shape. */
export function GlassCard({ style, ...rest }: ViewProps) {
  return <LCard style={[{ padding: 16 }, style]} {...rest} />;
}
