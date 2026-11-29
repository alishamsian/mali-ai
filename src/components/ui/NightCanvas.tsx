import React from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { useAppTheme } from '../../theme/ThemeBridge';

/** The screen ground: «لاجورد» keeps it plain and calm in both modes. */
export function NightCanvas({ children, style, ...rest }: ViewProps) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.root, { backgroundColor: colors.background }, style]} {...rest}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
  },
});
