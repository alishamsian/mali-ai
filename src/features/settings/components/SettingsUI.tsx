import React from 'react';
import { Pressable, View } from 'react-native';
import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { PressScale } from '../../../components/ui/PressScale';
import { LCard, LIconTile, LSwitch, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_RADIUS, LAPIS_TYPE, type LapisTone } from '../../../theme/lapis';

/** A titled group of rows on one card (the Lapis settings list). */
export function SettingsSection({ title, children }: { title: string; children: React.ReactNode }) {
  const { p } = useLapis();
  return (
    <View style={{ marginBottom: 18 }}>
      {title ? (
        <AppText style={[LAPIS_TYPE.kicker, { color: p.muted, textAlign: 'right', marginBottom: 8, paddingHorizontal: 6 }]}>{title}</AppText>
      ) : null}
      <LCard style={{ paddingVertical: 2, paddingHorizontal: 14, overflow: 'hidden' }}>{children}</LCard>
    </View>
  );
}

function RowBody({ title, subtitle }: { title: string; subtitle?: string }) {
  const { p } = useLapis();
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <AppText style={[LAPIS_TYPE.label, { alignSelf: 'stretch', textAlign: 'right', color: p.ink, fontFamily: LAPIS_FONT.semibold }]}>{title}</AppText>
      {subtitle ? (
        <AppText style={[LAPIS_TYPE.caption, { alignSelf: 'stretch', textAlign: 'right', color: p.muted, marginTop: 1 }]}>{subtitle}</AppText>
      ) : null}
    </View>
  );
}

const rowStyle = { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10 } as const;

export function SettingsNavRow({
  title,
  subtitle,
  onPress,
  last,
  icon,
  tone = 'neutral',
  value,
  badge,
  testID,
  leading,
}: {
  title: string;
  subtitle?: string;
  onPress: () => void;
  last?: boolean;
  /** Custom leading element (bank logo) instead of an icon tile. */
  leading?: React.ReactNode;
  icon?: LucideIcon;
  tone?: LapisTone;
  /** Short current value shown before the chevron («روشن», «۴ حساب»). */
  value?: string;
  /** Amber count for things that need attention. */
  badge?: string;
  testID?: string;
}) {
  const { p } = useLapis();
  return (
    <PressScale
      onPress={onPress}
      testID={testID}
      style={[rowStyle, !last && { borderBottomWidth: 1, borderBottomColor: p.line }]}
      accessibilityRole="button"
      accessibilityLabel={title}>
      {leading ?? (icon ? <LIconTile icon={icon} tone={tone} size={36} /> : null)}
      <RowBody title={title} subtitle={subtitle} />
      {badge ? (
        <View style={{ backgroundColor: p.warnSoft, borderRadius: LAPIS_RADIUS.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
          <AppText style={[LAPIS_TYPE.micro, { color: p.warn, fontFamily: LAPIS_FONT.semibold }]}>{badge}</AppText>
        </View>
      ) : null}
      {value ? <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>{value}</AppText> : null}
      <ChevronLeft color={p.faint} size={18} />
    </PressScale>
  );
}

export function SettingsToggleRow({
  title,
  subtitle,
  value,
  onValueChange,
  disabled,
  last,
  icon,
  tone = 'neutral',
}: {
  title: string;
  subtitle?: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
  disabled?: boolean;
  last?: boolean;
  icon?: LucideIcon;
  tone?: LapisTone;
}) {
  const { p } = useLapis();
  return (
    <Pressable
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={title}
      style={[rowStyle, !last && { borderBottomWidth: 1, borderBottomColor: p.line }, disabled && { opacity: 0.5 }]}>
      {icon ? <LIconTile icon={icon} tone={tone} size={36} /> : null}
      <RowBody title={title} subtitle={subtitle} />
      <View pointerEvents="none">
        <LSwitch value={value} onChange={onValueChange} />
      </View>
    </Pressable>
  );
}

/** Back button and title for settings sub-screens (inside a padded scroll view). */
export function SettingsScreenHeader({
  title,
  backLabel,
  onBack,
}: {
  title: string;
  backLabel: string;
  onBack: () => void;
}) {
  const { p, mode } = useLapis();
  return (
    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, marginBottom: 16 }}>
      <PressScale
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel={backLabel}
        style={{
          width: 44,
          height: 44,
          borderRadius: LAPIS_RADIUS.tile,
          backgroundColor: p.surface,
          alignItems: 'center',
          justifyContent: 'center',
          shadowColor: '#101840',
          shadowOpacity: mode === 'light' ? 0.06 : 0,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 4 },
          elevation: mode === 'light' ? 2 : 0,
        }}>
        <ChevronRight size={20} color={p.ink} />
      </PressScale>
      <AppText style={[LAPIS_TYPE.title, { flex: 1, color: p.ink, textAlign: 'right' }]}>{title}</AppText>
    </View>
  );
}
