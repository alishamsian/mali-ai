import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';

/**
 * The app's eight text sizes. Any size written in a style is drawn as the nearest role,
 * so stray values (10.5, 13.5, 15, 28…) can't creep back in. Line heights sit on the
 * 4-pt grid and leave Persian dots and descenders room.
 */
export const TYPE_ROLES = [
  { upTo: 11.5, size: 11, line: 18 }, // micro: pills, chart axes
  { upTo: 12.5, size: 12, line: 20 }, // caption: meta lines, hints
  { upTo: 13.5, size: 13, line: 22 }, // label: row subtitles, chips
  { upTo: 15, size: 14, line: 24 }, // body (semibold = card title)
  { upTo: 18, size: 16, line: 28 }, // heading: sheets, buttons
  { upTo: 22, size: 20, line: 32 }, // figure: card numbers
  { upTo: 28, size: 24, line: 36 }, // title: screen titles
  { upTo: 40, size: 32, line: 48 }, // display: the one hero number
] as const;

/** Above the scale (full-screen moments) type still shrinks, since Vazirmatn sets large. */
const BIG_KEEP = 0.82;

function roleFor(size: number) {
  return TYPE_ROLES.find(r => size <= r.upTo);
}

/** A written font size as it is drawn. */
export function compactSize(size: number): number {
  const role = roleFor(size);
  return role ? role.size : Math.round((40 + (size - 40) * BIG_KEEP) * 2) / 2;
}

/**
 * Applied where text is drawn (AppText, MoneyText): snaps the size to its role and, when
 * a line height was given, replaces it with the role's.
 */
export function compactText(style: StyleProp<TextStyle>): TextStyle {
  const flat = StyleSheet.flatten(style) ?? {};
  const { fontSize, lineHeight } = flat;
  if (typeof fontSize !== 'number') {
    return flat;
  }
  const role = roleFor(fontSize);
  const size = compactSize(fontSize);
  return {
    ...flat,
    fontSize: size,
    lineHeight:
      typeof lineHeight !== 'number'
        ? lineHeight
        : role
        ? Math.max(role.line, Math.round((lineHeight * size) / fontSize))
        : Math.round((lineHeight * size) / fontSize),
  };
}
