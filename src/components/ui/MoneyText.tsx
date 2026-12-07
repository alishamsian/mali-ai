import React, { useSyncExternalStore } from 'react';
import { Text, View, type TextProps } from 'react-native';
import { theme } from '../../theme';
import { getThemeRevision, getThemeSnapshot, subscribeTheme } from '../../theme/runtime';
import { compactText } from '../../theme/typeScale';

type Align = 'left' | 'right' | 'center';

export function MoneyText({
  style,
  minFontScale = 0.58,
  align = 'left',
  color,
  ...rest
}: TextProps & {
  minFontScale?: number;
  align?: Align;
  color?: string;
}) {
  useSyncExternalStore(subscribeTheme, getThemeRevision, getThemeRevision);
  const { colors } = getThemeSnapshot();
  // A hidden amount («••••») is drawn as a quiet bar the size of a number, so cards keep
  // their shape and nothing reads as a glitch.
  if (typeof rest.children === 'string' && /^[•\s]+$/.test(rest.children)) {
    const size = compactText(style).fontSize ?? 15;
    return (
      <View
        accessibilityLabel={rest.accessibilityLabel ?? '••••'}
        style={{
          alignSelf: align === 'right' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start',
          width: size * 3.4,
          height: Math.round(size * 0.62),
          marginVertical: Math.round(size * 0.3),
          borderRadius: Math.round(size * 0.22),
          backgroundColor: `${colors.textMuted}2E`,
        }}
      />
    );
  }

  return (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      maxFontSizeMultiplier={1.15}
      minimumFontScale={minFontScale}
      ellipsizeMode="clip"
      style={compactText([
        {
          color: color ?? colors.text,
          fontFamily: theme.typography.fontFamily.semibold,
          writingDirection: 'ltr',
          textAlign: align,
          flexShrink: 1,
        },
        style,
      ])}
      {...rest}
    />
  );
}
