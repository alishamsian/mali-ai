import React from 'react';
import { View } from 'react-native';
import { LTabs } from '../lapis/Lapis';

/** Legacy segmented control: the «لاجورد» tabs (tile track, ink selection). */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  labelFor,
}: {
  options: T[];
  value: T;
  onChange: (v: T) => void;
  labelFor: (v: T) => string;
}) {
  return (
    <View accessibilityRole="tablist">
      <LTabs options={options} value={value} onChange={onChange} labelFor={labelFor} />
    </View>
  );
}
