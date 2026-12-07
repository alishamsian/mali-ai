import React, { useEffect } from 'react';
import { View, type PressableProps, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import LinearGradient from 'react-native-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { ChevronLeft, ChevronRight, Minus, Plus, type LucideIcon } from 'lucide-react-native';
import { AppText } from '../ui/AppText';
import { MoneyText } from '../ui/MoneyText';
import { PressScale } from '../ui/PressScale';
import { useAppTheme } from '../../theme/ThemeBridge';
import { useFinanceStore } from '../../store/finance/store';
import { hapticTap } from '../../utils/haptics';
import {
  LAPIS_FONT,
  LAPIS_GRADIENT,
  LAPIS_MOTION,
  LAPIS_RADIUS,
  LAPIS_TYPE,
  lapisCard,
  lapisPalette,
  lapisRaised,
  lapisTone,
  type LapisTone,
} from '../../theme/lapis';

/** Palette for the current mode; every Lapis part reads colours through this. */
export function useLapis() {
  const { mode } = useAppTheme();
  return { p: lapisPalette(mode), mode };
}

/**
 * The one card. `nested` = it holds tiles: padding 8 so the 14-radius tiles stay concentric.
 * `title` / `end` draw the header inside the card (section titles live in their card).
 */
export function LCard({
  style,
  children,
  nested,
  title,
  end,
  ...rest
}: ViewProps & { nested?: boolean; title?: string; end?: React.ReactNode }) {
  const { mode } = useLapis();
  return (
    <View style={[lapisCard(mode), nested && { padding: 8 }, style]} {...rest}>
      {title ? <LCardHeader title={title} end={end} style={nested ? { margin: 8, marginBottom: 4 } : undefined} /> : null}
      {children}
    </View>
  );
}

/** Title row at the top of a card, with an optional action or badge on the other side. */
export function LCardHeader({ title, end, style }: { title: string; end?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { p } = useLapis();
  return (
    <View style={[{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', minHeight: 24, marginBottom: 12 }, style]}>
      <AppText style={[LAPIS_TYPE.cardTitle, { flex: 1, color: p.ink, textAlign: 'right' }]}>{title}</AppText>
      {end}
    </View>
  );
}

/** Section label above a card, with an optional action on the other side. */
export function LKicker({ title, end, style }: { title: string; end?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { p } = useLapis();
  return (
    <View style={[{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: 20, marginTop: 24, marginBottom: 8 }, style]}>
      <AppText style={[LAPIS_TYPE.kicker, { color: p.muted }]}>{title}</AppText>
      {end}
    </View>
  );
}

/** A small text action (“همه”, “تغییر”) for the end of a header row. */
export function LLink({ label, onPress, testID }: { label: string; onPress?: PressableProps['onPress']; testID?: string }) {
  const { p } = useLapis();
  return (
    <PressScale onPress={onPress} testID={testID} accessibilityRole="link" hitSlop={10}>
      <AppText style={[LAPIS_TYPE.kicker, { color: p.lapisText }]}>{label}</AppText>
    </PressScale>
  );
}

/** Small rounded label in a meaning's colour. */
export function LPill({ label, tone = 'brand', style }: { label: string; tone?: LapisTone; style?: StyleProp<ViewStyle> }) {
  const { p } = useLapis();
  const t = lapisTone(p, tone);
  return (
    <View style={[{ alignSelf: 'flex-start', backgroundColor: t.bg, borderRadius: LAPIS_RADIUS.pill, paddingHorizontal: 10, paddingVertical: 3 }, style]}>
      <AppText style={[LAPIS_TYPE.micro, { fontFamily: LAPIS_FONT.semibold, color: t.fg }]}>{label}</AppText>
    </View>
  );
}

/** Any icon component that takes size and colour (lucide icons, category icons). */
export type LIcon = React.ComponentType<{ size: number; color: string; strokeWidth?: number }>;

/** Rounded icon square tinted by meaning (expense rows, income rows, settings…). */
export function LIconTile({ icon: Icon, tone = 'neutral', size = 36 }: { icon: LIcon; tone?: LapisTone; size?: number }) {
  const { p } = useLapis();
  const t = lapisTone(p, tone);
  return (
    <View style={{ width: size, height: size, borderRadius: size >= 44 ? LAPIS_RADIUS.tile : LAPIS_RADIUS.icon, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg }}>
      <Icon size={Math.round(size * 0.5)} color={t.fg} strokeWidth={1.8} />
    </View>
  );
}

/**
 * A money figure in the app-wide flow colours: in = green with +, out = expense red with −,
 * transfer = gray with no sign. `text` is the already formatted amount.
 */
export function LAmount({
  text,
  flow,
  size = 'body',
  align,
}: {
  text: string;
  flow: 'in' | 'out' | 'transfer' | 'plain';
  size?: 'hero' | 'figure' | 'body';
  align?: 'left' | 'right';
}) {
  const { p } = useLapis();
  const color = flow === 'in' ? p.positive : flow === 'out' ? p.expense : flow === 'transfer' ? p.transfer : p.ink;
  const sign = flow === 'in' ? '+' : flow === 'out' ? '−' : '';
  const type = size === 'hero' ? LAPIS_TYPE.display : size === 'figure' ? LAPIS_TYPE.figure : { fontSize: 14, fontFamily: LAPIS_FONT.bold };
  return (
    <MoneyText align={align} style={[type, { color }]}>
      {text.startsWith('•') ? text : `${sign}${text}`}
    </MoneyText>
  );
}

/** Segmented control: tile track, the selected segment raised in surface colour. */
export function LTabs<T extends string>({
  options,
  value,
  onChange,
  labelFor,
  badgeFor,
  style,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  labelFor: (v: T) => string;
  /** Optional count shown in an amber dot (e.g. payments due). */
  badgeFor?: (v: T) => string | undefined;
  style?: StyleProp<ViewStyle>;
}) {
  const { p, mode } = useLapis();
  return (
    <View accessibilityRole="tablist" style={[{ flexDirection: 'row-reverse', backgroundColor: p.tile, borderRadius: LAPIS_RADIUS.tile, padding: 3 }, style]}>
      {options.map(o => {
        const on = o === value;
        const badge = badgeFor?.(o);
        return (
          <PressScale
            key={o}
            onPress={() => {
              if (!on) {
                hapticTap();
                onChange(o);
              }
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[
              { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 40, borderRadius: LAPIS_RADIUS.thumb },
              on && { backgroundColor: p.surface, shadowColor: '#101840', shadowOpacity: mode === 'light' ? 0.12 : 0, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: mode === 'light' ? 1 : 0 },
            ]}>
            <AppText style={[LAPIS_TYPE.label, { fontFamily: LAPIS_FONT.semibold, color: on ? p.ink : p.text2 }]}>{labelFor(o)}</AppText>
            {badge ? (
              <View style={{ minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: p.warn, alignItems: 'center', justifyContent: 'center' }}>
                <AppText style={[LAPIS_TYPE.micro, { color: '#FFFFFF', lineHeight: 18 }]}>{badge}</AppText>
              </View>
            ) : null}
          </PressScale>
        );
      })}
    </View>
  );
}

/** Filter chip: the selected one is ink, the rest surface with a quiet outline. */
export function LChip({
  label,
  selected,
  onPress,
  icon: Icon,
  style,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: LucideIcon;
  style?: StyleProp<ViewStyle>;
}) {
  const { p } = useLapis();
  const fg = selected ? p.onInk : p.ink;
  return (
    <PressScale
      onPress={() => {
        hapticTap();
        onPress?.();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[
        {
          flexDirection: 'row-reverse',
          alignItems: 'center',
          gap: 6,
          minHeight: 36,
          paddingHorizontal: 14,
          borderRadius: LAPIS_RADIUS.pill,
          borderWidth: 1,
          borderColor: selected ? p.ink : p.line2,
          backgroundColor: selected ? p.ink : p.surface,
        },
        style,
      ]}>
      {Icon ? <Icon size={15} color={fg} strokeWidth={2} /> : null}
      <AppText style={[LAPIS_TYPE.label, { fontFamily: LAPIS_FONT.semibold, color: fg }]}>{label}</AppText>
    </PressScale>
  );
}

type ButtonKind = 'primary' | 'soft' | 'outline' | 'danger' | 'ink' | 'ghost';

/**
 * Buttons. `primary` is the one main action of a screen (brand, 56 tall, glowing in daylight);
 * `soft`, `outline` and `ghost` are its quiet companions; `danger` deletes; `ink` is a dark pill.
 */
export function LButton({
  label,
  onPress,
  kind = 'primary',
  size,
  icon: Icon,
  disabled,
  style,
  testID,
  accessibilityLabel,
}: {
  label: string;
  onPress?: PressableProps['onPress'];
  kind?: ButtonKind;
  /** `lg` = 56 (screen CTA), `md` = 48, `sm` = 36. Primary defaults to lg. */
  size?: 'lg' | 'md' | 'sm';
  icon?: LucideIcon;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const { p, mode } = useLapis();
  const s = size ?? (kind === 'primary' ? 'lg' : 'md');
  const height = s === 'lg' ? 56 : s === 'md' ? 48 : 36;
  const look: Record<ButtonKind, { bg: string; fg: string; border?: string }> = {
    primary: { bg: p.lapis, fg: '#FFFFFF' },
    soft: { bg: p.lapisSoft, fg: p.lapisText },
    outline: { bg: 'transparent', fg: p.ink, border: p.line2 },
    danger: { bg: p.expenseSoft, fg: p.expense },
    ink: { bg: p.ink, fg: p.onInk },
    ghost: { bg: 'transparent', fg: p.lapisText },
  };
  const l = disabled ? { bg: p.tile, fg: p.faint } : look[kind];
  return (
    <PressScale
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={[
        {
          flexDirection: 'row-reverse',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          minHeight: height,
          borderRadius: s === 'sm' ? LAPIS_RADIUS.icon + 2 : LAPIS_RADIUS.control,
          paddingHorizontal: s === 'sm' ? 12 : 18,
          backgroundColor: l.bg,
          borderWidth: 'border' in l && l.border ? 1 : 0,
          borderColor: 'border' in l ? l.border : undefined,
        },
        kind === 'primary' && !disabled && lapisRaised(mode),
        style,
      ]}>
      {Icon ? <Icon size={s === 'sm' ? 15 : 18} color={l.fg} strokeWidth={2.2} /> : null}
      <AppText style={[s === 'sm' ? LAPIS_TYPE.label : s === 'lg' ? LAPIS_TYPE.heading : LAPIS_TYPE.cardTitle, { fontFamily: LAPIS_FONT.semibold, color: l.fg }]}>
        {label}
      </AppText>
    </PressScale>
  );
}

/** On/off switch. Knob slides with the base motion; respects reduced motion. */
export function LSwitch({
  value,
  onChange,
  accessibilityLabel,
  testID,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const { p } = useLapis();
  const reduced = useFinanceStore(s => s.snapshot.settings.reducedMotion);
  const x = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    x.value = reduced ? (value ? 1 : 0) : withTiming(value ? 1 : 0, { duration: LAPIS_MOTION.fast + 50 });
  }, [value, reduced, x]);
  // RTL: “on” puts the knob on the left, the side the eye ends on.
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: 18 - x.value * 18 }] }));
  return (
    <PressScale
      onPress={() => {
        hapticTap();
        onChange(!value);
      }}
      testID={testID}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={accessibilityLabel}
      hitSlop={8}
      style={{ width: 48, height: 30, borderRadius: 15, padding: 3, backgroundColor: value ? p.lapis : p.line2 }}>
      <Animated.View
        style={[
          { width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFFFFF', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
          knob,
        ]}
      />
    </PressScale>
  );
}

/** − value + stepper for amounts and counts. */
export function LStepper({
  value,
  onDec,
  onInc,
  decDisabled,
  minWidth = 88,
}: {
  value: string;
  onDec: () => void;
  onInc: () => void;
  decDisabled?: boolean;
  minWidth?: number;
}) {
  const { p } = useLapis();
  const btn = (Icon: LucideIcon, fn: () => void, label: string, disabled?: boolean) => (
    <PressScale
      onPress={() => {
        hapticTap();
        fn();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: p.tile, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : 1 }}>
      <Icon size={18} color={p.ink} strokeWidth={2.4} />
    </PressScale>
  );
  return (
    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
      {btn(Plus, onInc, 'بیشتر')}
      <AppText style={[LAPIS_TYPE.heading, { fontFamily: LAPIS_FONT.bold, color: p.ink, minWidth, textAlign: 'center' }]}>{value}</AppText>
      {btn(Minus, onDec, 'کمتر', decDisabled)}
    </View>
  );
}

/** Thin progress bar, filling from the right. Optional pace marker (0–1) in ink. */
export function LProgress({
  value,
  color,
  height = 8,
  marker,
  track,
  style,
}: {
  value: number;
  color?: string;
  height?: number;
  marker?: number;
  track?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { p } = useLapis();
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={[{ height, borderRadius: height, backgroundColor: track ?? p.tile }, style]}>
      <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: `${v * 100}%`, borderRadius: height, backgroundColor: color ?? p.lapis }} />
      {marker != null ? (
        <View style={{ position: 'absolute', top: -3, bottom: -3, width: 2, borderRadius: 2, right: `${Math.max(0, Math.min(1, marker)) * 100}%`, backgroundColor: p.ink }} />
      ) : null}
    </View>
  );
}

/** Progress ring with an optional centre label (percent, score). */
export function LRing({
  value,
  size = 48,
  stroke = 5,
  color,
  track,
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  track?: string;
  children?: React.ReactNode;
}) {
  const { p } = useLapis();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track ?? p.tile} strokeWidth={stroke} />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color ?? p.lapis}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={c * (1 - v)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' }}>{children}</View>
    </View>
  );
}

/**
 * List row: icon tile, title + subtitle, and an end slot (amount, value, chevron, switch).
 * Rows after the first in a card get a hairline on top.
 */
export function LRow({
  icon,
  tone,
  leading,
  title,
  subtitle,
  end,
  chevron,
  onPress,
  divider,
  testID,
}: {
  icon?: LucideIcon;
  tone?: LapisTone;
  /** Custom leading element instead of an icon tile (avatar, bank logo). */
  leading?: React.ReactNode;
  title: string;
  subtitle?: string;
  end?: React.ReactNode;
  chevron?: boolean;
  onPress?: () => void;
  divider?: boolean;
  testID?: string;
}) {
  const { p } = useLapis();
  const body = (
    <View
      style={{
        flexDirection: 'row-reverse',
        alignItems: 'center',
        gap: 12,
        minHeight: 56,
        paddingVertical: 8,
        borderTopWidth: divider ? 1 : 0,
        borderTopColor: p.line,
      }}>
      {leading ?? (icon ? <LIconTile icon={icon} tone={tone} /> : null)}
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText numberOfLines={1} style={[LAPIS_TYPE.cardTitle, { color: p.ink, textAlign: 'right' }]}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText numberOfLines={1} style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {end}
      {chevron ? <ChevronLeft size={18} color={p.faint} /> : null}
    </View>
  );
  return onPress ? (
    <PressScale onPress={onPress} testID={testID} accessibilityRole="button">
      {body}
    </PressScale>
  ) : (
    body
  );
}

/** The hero card of a screen: brand gradient, white text, big radius, soft brand glow. */
export function LHero({
  children,
  colors,
  style,
}: {
  children: React.ReactNode;
  colors?: readonly string[];
  style?: StyleProp<ViewStyle>;
}) {
  const { mode } = useLapis();
  return (
    <View
      style={[
        {
          borderRadius: LAPIS_RADIUS.hero,
          shadowColor: '#2631B0',
          shadowOpacity: mode === 'light' ? 0.3 : 0,
          shadowRadius: 30,
          shadowOffset: { width: 0, height: 14 },
          elevation: mode === 'light' ? 8 : 0,
        },
        style,
      ]}>
      <LinearGradient
        colors={[...(colors ?? LAPIS_GRADIENT.hero)]}
        start={{ x: 1, y: 0 }}
        end={{ x: 0.1, y: 1 }}
        style={{ borderRadius: LAPIS_RADIUS.hero, padding: 16, overflow: 'hidden' }}>
        {children}
      </LinearGradient>
    </View>
  );
}

/** Screen title row: back button (right), title, and an optional action (left). */
export function LHeader({
  title,
  subtitle,
  onBack,
  end,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  end?: React.ReactNode;
}) {
  const { p, mode } = useLapis();
  return (
    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 }}>
      {onBack ? (
        <PressScale
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="بازگشت"
          style={[{ width: 44, height: 44, borderRadius: LAPIS_RADIUS.tile, backgroundColor: p.surface, alignItems: 'center', justifyContent: 'center' }, lapisCardShadow(mode)]}>
          <ChevronRight size={20} color={p.ink} />
        </PressScale>
      ) : null}
      <View style={{ flex: 1 }}>
        <AppText style={[LAPIS_TYPE.title, { color: p.ink, textAlign: 'right' }]}>{title}</AppText>
        {subtitle ? <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>{subtitle}</AppText> : null}
      </View>
      {end}
    </View>
  );
}

/** Square 44 icon button used in headers (bell, eye, add). */
export function LIconButton({
  icon: Icon,
  onPress,
  accessibilityLabel,
  kind = 'surface',
  badge,
  testID,
}: {
  icon: LucideIcon;
  onPress?: () => void;
  accessibilityLabel: string;
  kind?: 'surface' | 'primary';
  badge?: boolean;
  testID?: string;
}) {
  const { p, mode } = useLapis();
  const primary = kind === 'primary';
  return (
    <PressScale
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={[
        { width: 44, height: 44, borderRadius: LAPIS_RADIUS.tile, alignItems: 'center', justifyContent: 'center', backgroundColor: primary ? p.lapis : p.surface },
        primary ? lapisRaised(mode) : lapisCardShadow(mode),
      ]}>
      <Icon size={20} color={primary ? '#FFFFFF' : p.ink} strokeWidth={2} />
      {badge ? <View style={{ position: 'absolute', top: 10, right: 11, width: 8, height: 8, borderRadius: 4, backgroundColor: p.expense, borderWidth: 1.5, borderColor: p.surface }} /> : null}
    </PressScale>
  );
}

function lapisCardShadow(mode: 'light' | 'dark') {
  return {
    shadowColor: '#101840',
    shadowOpacity: mode === 'light' ? 0.06 : 0,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: mode === 'light' ? 2 : 0,
  } as const;
}

/**
 * A strip in the screen colour behind the status bar, so scrolled content never runs
 * under the clock. Render it last, inside the screen's root view.
 */
export function LStatusScrim() {
  const { p } = useLapis();
  const insets = useSafeAreaInsets();
  return <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: p.bg, opacity: 0.96 }} />;
}
