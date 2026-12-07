import React from 'react';
import type { PressableProps } from 'react-native';
import { LButton } from '../lapis/Lapis';

/** Legacy primary button: the «لاجورد» main action. */
export function PrimaryButton({
  label,
  onPress,
  disabled,
  testID,
  accessibilityLabel,
}: PressableProps & { label: string }) {
  return (
    <LButton
      label={label}
      onPress={onPress}
      disabled={disabled ?? undefined}
      testID={testID}
      accessibilityLabel={accessibilityLabel ?? undefined}
      style={{ alignSelf: 'stretch' }}
    />
  );
}
