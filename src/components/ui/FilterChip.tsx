import React from 'react';
import { AppText } from './AppText';
import { PressScale } from './PressScale';
import { useLapis } from '../lapis/Lapis';
import { LAPIS_FONT, LAPIS_RADIUS } from '../../theme/lapis';

/** «لاجورد» filter chip: tile when idle, ink when selected (same rule as tabs and days). */
export function FilterChip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  const { p } = useLapis();
  return (
    <PressScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(active) }}
      style={{ paddingHorizontal: 14, minHeight: 36, borderRadius: LAPIS_RADIUS.pill, justifyContent: 'center', backgroundColor: active ? p.ink : p.tile }}>
      <AppText style={{ fontSize: 12.5, fontFamily: active ? LAPIS_FONT.semibold : LAPIS_FONT.regular, color: active ? p.surface : p.text2 }}>
        {label}
      </AppText>
    </PressScale>
  );
}
