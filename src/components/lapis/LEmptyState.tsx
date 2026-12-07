import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Check, ChevronLeft, RefreshCw, WifiOff, type LucideIcon } from 'lucide-react-native';
import { AppText } from '../ui/AppText';
import { PressScale } from '../ui/PressScale';
import { LButton, LCard, LProgress, useLapis } from './Lapis';
import { LAPIS_FONT, LAPIS_TYPE } from '../../theme/lapis';
import { toPersianDigits } from '../../utils/numbers/digits';

type Action = { label: string; onPress: () => void; icon?: LucideIcon; testID?: string };

/** A friendly “nothing here yet” card: an icon, one line of why, and the next step. */
export function LEmptyState({
  icon: Icon,
  title,
  body,
  primary,
  secondary,
  note,
  noteIcon: NoteIcon,
  style,
  testID,
}: {
  icon: LucideIcon;
  title: string;
  body?: string;
  primary?: Action;
  secondary?: Action;
  note?: string;
  noteIcon?: LucideIcon;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { p } = useLapis();
  return (
    <LCard style={[{ alignItems: 'center', paddingVertical: 24, gap: 6 }, style]} testID={testID}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: p.lapisSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}>
        <Icon size={32} color={p.lapisText} strokeWidth={1.7} />
      </View>
      <AppText style={[LAPIS_TYPE.heading, { color: p.ink, textAlign: 'center', alignSelf: 'stretch' }]}>{title}</AppText>
      {body ? <AppText style={[LAPIS_TYPE.body, { color: p.text2, textAlign: 'center', alignSelf: 'stretch' }]}>{body}</AppText> : null}
      {primary || secondary ? (
        <View style={{ alignSelf: 'stretch', flexDirection: 'row-reverse', gap: 8, marginTop: 12 }}>
          {primary ? <LButton {...primary} size="md" style={{ flex: 1.4 }} /> : null}
          {secondary ? <LButton {...secondary} kind="soft" size="md" style={{ flex: 1 }} /> : null}
        </View>
      ) : null}
      {note ? (
        <View style={{ alignSelf: 'stretch', flexDirection: 'row-reverse', alignItems: 'center', gap: 8, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderColor: p.line }}>
          {NoteIcon ? <NoteIcon size={14} color={p.muted} /> : null}
          <AppText style={[LAPIS_TYPE.caption, { flex: 1, color: p.muted, textAlign: 'right' }]}>{note}</AppText>
        </View>
      ) : null}
    </LCard>
  );
}

export type SetupStep = { key: string; title: string; sub: string; done: boolean; onPress: () => void };

/** First-run checklist: what is left before Polt can do its job on its own. */
export function LSetupChecklist({ title, steps, style }: { title: string; steps: SetupStep[]; style?: StyleProp<ViewStyle> }) {
  const { p } = useLapis();
  const done = steps.filter(s => s.done).length;
  const next = steps.find(s => !s.done);
  return (
    <LCard style={[{ gap: 10 }, style]} testID="setup-checklist">
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' }}>
        <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink }]}>{title}</AppText>
        <AppText style={[LAPIS_TYPE.caption, { color: p.lapisText, fontFamily: LAPIS_FONT.bold }]}>
          {`${toPersianDigits(done)} از ${toPersianDigits(steps.length)}`}
        </AppText>
      </View>
      <LProgress value={steps.length ? done / steps.length : 0} />
      <View style={{ marginTop: 4 }}>
        {steps.map((s, i) => {
          const isNext = s === next;
          return (
            <PressScale
              key={s.key}
              onPress={s.onPress}
              disabled={s.done}
              accessibilityRole="button"
              accessibilityState={{ checked: s.done, disabled: s.done }}
              accessibilityLabel={s.title}
              style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, minHeight: 56, borderTopWidth: i ? 1 : 0, borderColor: p.line }}>
              <View
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: s.done ? p.positive : isNext ? p.lapisSoft : 'transparent',
                  borderWidth: s.done || isNext ? 0 : 2,
                  borderColor: p.line2,
                }}>
                {s.done ? (
                  <Check size={15} color="#FFFFFF" strokeWidth={3} />
                ) : (
                  <AppText style={[LAPIS_TYPE.micro, { color: isNext ? p.lapisText : p.muted, fontFamily: LAPIS_FONT.bold }]}>{toPersianDigits(i + 1)}</AppText>
                )}
              </View>
              <View style={{ flex: 1 }}>
                <AppText
                  style={[
                    LAPIS_TYPE.label,
                    { alignSelf: 'stretch', textAlign: 'right', fontFamily: LAPIS_FONT.semibold, color: s.done ? p.muted : p.ink, textDecorationLine: s.done ? 'line-through' : 'none' },
                  ]}>
                  {s.title}
                </AppText>
                {!s.done ? <AppText style={[LAPIS_TYPE.caption, { alignSelf: 'stretch', textAlign: 'right', color: p.muted }]}>{s.sub}</AppText> : null}
              </View>
              {!s.done ? <ChevronLeft size={18} color={isNext ? p.lapisText : p.faint} /> : null}
            </PressScale>
          );
        })}
      </View>
    </LCard>
  );
}

/** No internet: say what still works (everything local) and offer one retry. */
export function LOfflineNotice({ onRetry, what = 'قیمت‌ها', style }: { onRetry?: () => void; what?: string; style?: StyleProp<ViewStyle> }) {
  const { p } = useLapis();
  return (
    <LCard style={[{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, paddingVertical: 14 }, style]} testID="offline-notice">
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: p.warnSoft, alignItems: 'center', justifyContent: 'center' }}>
        <WifiOff size={19} color={p.warn} />
      </View>
      <View style={{ flex: 1 }}>
        <AppText style={[LAPIS_TYPE.label, { alignSelf: 'stretch', textAlign: 'right', color: p.ink, fontFamily: LAPIS_FONT.semibold }]}>اینترنت وصل نیست</AppText>
        <AppText style={[LAPIS_TYPE.caption, { alignSelf: 'stretch', textAlign: 'right', color: p.muted }]}>
          {`همه‌چی روی گوشی ذخیره شده؛ فقط ${what} تازه نمی‌شن.`}
        </AppText>
      </View>
      {onRetry ? <LButton label="دوباره" kind="soft" size="sm" icon={RefreshCw} onPress={onRetry} /> : null}
    </LCard>
  );
}
