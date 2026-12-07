import React from 'react';
import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { useLapis } from '../lapis/Lapis';
import { LAPIS_RADIUS, lapisCard } from '../../theme/lapis';

type SurfaceLevel = 'base' | 'raised' | 'interactive' | 'glass';

/** Raised surfaces are the «لاجورد» card; `interactive` is a flat tile for rows and inputs. */
export function Surface({
  level = 'raised',
  padded = false,
  style,
  children,
  ...rest
}: ViewProps & {
  level?: SurfaceLevel;
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { p, mode } = useLapis();
  const look =
    level === 'interactive'
      ? { backgroundColor: p.tile, borderRadius: LAPIS_RADIUS.tile }
      : { ...lapisCard(mode), padding: 0 };
  return (
    <View style={[look, padded && { padding: 16 }, style]} {...rest}>
      {children}
    </View>
  );
}
