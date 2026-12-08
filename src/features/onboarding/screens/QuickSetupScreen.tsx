import React, { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppText } from '../../../components/ui/AppText';
import { PressScale } from '../../../components/ui/PressScale';
import { LButton, LCard, LStatusScrim, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_RADIUS, LAPIS_TYPE } from '../../../theme/lapis';
import { t } from '../../../i18n';
import { useFinanceStore } from '../../../store/finance/store';
import { toPersianDigits } from '../../../utils/numbers/digits';
import type { RootStackParamList } from '../../../app/navigation/types';
import { startManually } from '../lib/startManually';

type Props = NativeStackScreenProps<RootStackParamList, 'QuickSetup'>;
type Unit = 'IRT' | 'IRR';
const DAYS = Array.from({ length: 28 }, (_, i) => i + 1);

/**
 * Three answers that make every number right from day one: what to call the user, the
 * day their money month starts (usually payday), and toman or rial. All optional.
 */
export function QuickSetupScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { p } = useLapis();
  const dict = t().onboarding;
  const settings = useFinanceStore(s => s.snapshot.settings);
  const [name, setName] = useState(useFinanceStore.getState().snapshot.profile.displayName ?? '');
  const [startDay, setStartDay] = useState(settings.financialMonthStartDay ?? 1);
  const [unit, setUnit] = useState<Unit>(settings.displayCurrency === 'IRR' ? 'IRR' : 'IRT');

  const save = () => {
    const store = useFinanceStore.getState();
    if (name.trim()) {
      store.updateProfile({ displayName: name.trim() });
    }
    store.updateSettings({ financialMonthStartDay: startDay, displayCurrency: unit });
  };

  const field = {
    minHeight: 52,
    borderRadius: LAPIS_RADIUS.control,
    borderWidth: 1,
    borderColor: p.line2,
    backgroundColor: p.surface,
    color: p.ink,
    paddingHorizontal: 16,
    fontFamily: LAPIS_FONT.semibold,
    fontSize: 16,
  };
  const label = (text: string) => (
    <AppText style={[LAPIS_TYPE.label, { color: p.ink, fontFamily: LAPIS_FONT.semibold, textAlign: 'right', alignSelf: 'stretch' }]}>{text}</AppText>
  );

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 28, paddingBottom: insets.bottom + 20, paddingHorizontal: 20, gap: 12 }}
        keyboardShouldPersistTaps="handled">
        <Animated.View entering={FadeInDown.duration(360)}>
          <AppText style={[LAPIS_TYPE.kicker, { color: p.lapisText, textAlign: 'right' }]}>{dict.setupKicker}</AppText>
          <AppText style={{ color: p.ink, fontSize: 26, lineHeight: 40, fontFamily: LAPIS_FONT.bold, textAlign: 'right' }} accessibilityRole="header">
            {dict.setupTitle}
          </AppText>
          <AppText style={[LAPIS_TYPE.body, { color: p.text2, textAlign: 'right', marginBottom: 6 }]}>{dict.setupBody}</AppText>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(80).duration(360)}>
          <LCard style={{ gap: 10 }}>
            {label(dict.nameLabel)}
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={dict.namePlaceholder}
              placeholderTextColor={p.faint}
              textAlign="right"
              returnKeyType="done"
              maxLength={40}
              style={field}
            />
          </LCard>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(160).duration(360)}>
          <LCard style={{ gap: 8 }}>
            {label(dict.monthStartLabel)}
            <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right', alignSelf: 'stretch' }]}>{dict.monthStartHint}</AppText>
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8, marginTop: 4 }}>
              {DAYS.map(d => {
                const on = d === startDay;
                return (
                  <PressScale
                    key={d}
                    onPress={() => setStartDay(d)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`روز ${toPersianDigits(d)}`}
                    style={{ width: '12.6%', height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? p.ink : p.tile }}>
                    <AppText style={[LAPIS_TYPE.label, { color: on ? p.bg : p.ink, fontFamily: on ? LAPIS_FONT.bold : LAPIS_FONT.medium }]}>{toPersianDigits(d)}</AppText>
                  </PressScale>
                );
              })}
            </View>
          </LCard>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(240).duration(360)}>
          <LCard style={{ gap: 10 }}>
            {label(dict.unitLabel)}
            <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
              {(['IRT', 'IRR'] as Unit[]).map(u => {
                const on = unit === u;
                return (
                  <PressScale
                    key={u}
                    onPress={() => setUnit(u)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    style={{ flex: 1, height: 52, borderRadius: LAPIS_RADIUS.control, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? p.lapisSoft : p.surface, borderWidth: on ? 2 : 1, borderColor: on ? p.lapis : p.line2 }}>
                    <AppText style={[LAPIS_TYPE.label, { color: on ? p.lapisText : p.ink, fontFamily: LAPIS_FONT.semibold }]}>{u === 'IRT' ? dict.unitToman : dict.unitRial}</AppText>
                  </PressScale>
                );
              })}
            </View>
          </LCard>
        </Animated.View>

        <View style={{ flex: 1, minHeight: 12 }} />
        <LButton
          label={dict.start}
          onPress={() => {
            save();
            navigation.replace('SmsSetup');
          }}
        />
        <LButton
          label={dict.startManually}
          kind="ghost"
          size="md"
          onPress={() => {
            save();
            startManually(navigation);
          }}
        />
        <PressScale
          style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
          accessibilityRole="button"
          accessibilityLabel={dict.tryExample}
          onPress={() => {
            save();
            useFinanceStore.getState().completeOnboarding();
            navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
          }}>
          <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'center' }]}>{dict.tryExample}</AppText>
        </PressScale>
      </ScrollView>
      <LStatusScrim />
    </View>
  );
}
