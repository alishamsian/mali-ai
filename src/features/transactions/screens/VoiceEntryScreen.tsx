import React, { useEffect, useMemo } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { Lock, Mic, Square } from 'lucide-react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppText } from '../../../components/ui/AppText';
import { PressScale } from '../../../components/ui/PressScale';
import { LButton, LCard, LHeader, LStatusScrim, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_TYPE } from '../../../theme/lapis';
import { VoiceWaveform } from '../../../components/voice/VoiceWaveform';
import { useVoiceEntry } from '../../../hooks/useVoiceEntry';
import { parseVoiceTransaction } from '../../../services/voice/voiceParser';
import { categorize } from '../../../engine/category/engine';
import { useFinanceStore } from '../../../store/finance/store';
import { t } from '../../../i18n';
import { formatTomanFromRial, tomanToRial, displayUnitLabel } from '../../../utils/currency/money';
import type { RootStackParamList } from '../../../app/navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'VoiceEntry'>;

const EXAMPLES = ['تاکسی ۸۰ تومن', 'حقوق گرفتم ۴۲ میلیون', 'ناهار ۴۵۰ هزار از کارت ملت'];

/**
 * Say it, check it, save it: speech becomes a draft that opens the regular add screen
 * prefilled, so wallet creation, duplicate checks and undo all still apply.
 */
export function VoiceEntryScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { p } = useLapis();
  const dict = t().voiceEntry;
  const categories = t().categories;
  const userRules = useFinanceStore(s => s.snapshot.rules);
  const { state, transcript, start, stop } = useVoiceEntry();
  const draft = useMemo(() => (transcript ? parseVoiceTransaction(transcript) : null), [transcript]);
  const listening = state === 'listening';
  const showResult = !!draft && !listening;

  // Start listening as soon as the screen opens: the user came here to speak.
  useEffect(() => {
    void start();
  }, [start]);

  const statusText =
    state === 'denied'
      ? dict.denied
      : state === 'unavailable'
      ? dict.unavailable
      : state === 'error'
      ? dict.error
      : listening
      ? 'دارم گوش می‌دم… دکمه رو بزن تا تموم شه'
      : 'دکمه رو بزن و بگو چی خریدی یا چی گرفتی';

  const proceed = () => {
    if (!draft) {
      return;
    }
    navigation.replace('AddTransaction', {
      mode: draft.direction === 'in' ? 'income' : 'expense',
      amountToman: draft.amountToman || undefined,
      merchant: draft.merchant || undefined,
      notes: draft.rawText,
    });
  };

  const category = draft
    ? draft.direction === 'in'
      ? 'income'
      : categorize({ merchant: draft.merchant, description: draft.rawText, userRules })
    : 'other';
  const fields: { k: string; v: string; sure?: boolean }[] = draft
    ? [
        { k: 'نوع', v: draft.direction === 'in' ? dict.income : dict.expense, sure: true },
        { k: 'دسته', v: categories[category], sure: category !== 'other' },
        ...(draft.merchant ? [{ k: dict.for, v: draft.merchant }] : []),
        { k: 'زمان', v: 'همین الان' },
      ]
    : [];

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top, paddingBottom: insets.bottom + 20 }} keyboardShouldPersistTaps="handled">
        <LHeader title="با صدا ثبت کن" onBack={() => navigation.goBack()} />

        {showResult && draft ? (
          <View style={{ paddingHorizontal: 16 }}>
            <View style={{ alignSelf: 'stretch', marginTop: 8, borderRadius: 14, borderBottomLeftRadius: 4, backgroundColor: p.lapis, paddingHorizontal: 14, paddingVertical: 12 }}>
              <AppText style={[LAPIS_TYPE.body, { color: '#FFFFFF', textAlign: 'right' }]}>«{draft.rawText}»</AppText>
            </View>
            <LCard style={{ marginTop: 12, gap: 4 }} testID="voice-result">
              <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>این‌طوری فهمیدم</AppText>
              {draft.amountToman ? (
                <View style={{ flexDirection: 'row-reverse', alignItems: 'baseline', gap: 6 }}>
                  <AppText style={[LAPIS_TYPE.display, { color: draft.direction === 'in' ? p.positive : p.expense }]}>
                    {`${draft.direction === 'in' ? '+' : '−'}${formatTomanFromRial(tomanToRial(draft.amountToman))}`}
                  </AppText>
                  <AppText style={[LAPIS_TYPE.label, { color: p.muted }]}>{displayUnitLabel()}</AppText>
                </View>
              ) : (
                <AppText style={[LAPIS_TYPE.label, { color: p.warn, textAlign: 'right', marginVertical: 6 }]}>{dict.noAmount}</AppText>
              )}
              <View style={{ marginTop: 8, borderRadius: 14, backgroundColor: p.tile, paddingHorizontal: 12, paddingVertical: 2 }}>
                {fields.map((f, i) => (
                  <View key={f.k} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10, minHeight: 46, borderTopWidth: i ? 1 : 0, borderColor: p.line }}>
                    <AppText style={[LAPIS_TYPE.caption, { width: 56, color: p.text2, textAlign: 'right' }]}>{f.k}</AppText>
                    <AppText style={[LAPIS_TYPE.label, { flex: 1, color: p.ink, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]} numberOfLines={1}>
                      {f.v}
                    </AppText>
                    {f.sure ? <AppText style={[LAPIS_TYPE.micro, { color: p.positive, fontFamily: LAPIS_FONT.semibold }]}>مطمئن</AppText> : null}
                  </View>
                ))}
              </View>
              <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right', marginTop: 8 }]}>
                صفحهٔ بعد حساب و جزئیات رو چک می‌کنی، بعد ثبت می‌شه.
              </AppText>
            </LCard>
            <View style={{ flexDirection: 'row-reverse', gap: 8, marginTop: 16 }}>
              <LButton label={dict.continue} onPress={proceed} style={{ flex: 1 }} testID="voice-continue" />
              <LButton label={dict.again} kind="soft" onPress={() => void start()} />
            </View>
          </View>
        ) : (
          <View style={{ alignItems: 'center', paddingHorizontal: 24 }}>
            <AppText style={[LAPIS_TYPE.body, { color: state === 'denied' || state === 'error' || state === 'unavailable' ? p.warn : p.muted, textAlign: 'center', marginTop: 16 }]}>
              {statusText}
            </AppText>
            <View style={{ width: 220, height: 220, marginTop: 24, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ position: 'absolute', width: 220, height: 220, borderRadius: 110, backgroundColor: p.lapisSoft, opacity: listening ? 1 : 0.6 }} />
              <View style={{ position: 'absolute', width: 164, height: 164, borderRadius: 82, backgroundColor: p.lapisSoft }} />
              <PressScale
                accessibilityRole="button"
                accessibilityLabel={listening ? dict.tapToStop : dict.tapToSpeak}
                disabled={state === 'unavailable'}
                onPress={() => (listening ? stop() : void start())}
                style={{ width: 108, height: 108, borderRadius: 54, overflow: 'hidden', elevation: 8, shadowColor: '#2631B0', shadowOpacity: 0.4, shadowRadius: 18, shadowOffset: { width: 0, height: 12 } }}>
                <LinearGradient colors={['#4553E8', '#2631B0']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                  {listening ? <Square size={30} color="#FFFFFF" fill="#FFFFFF" /> : <Mic size={44} color="#FFFFFF" strokeWidth={1.8} />}
                </LinearGradient>
              </PressScale>
            </View>
            <View style={{ height: 48, justifyContent: 'center', marginTop: 12 }}>
              <VoiceWaveform active={listening} />
            </View>
            {transcript ? (
              <AppText style={[LAPIS_TYPE.heading, { color: p.ink, textAlign: 'center', marginTop: 8 }]}>{transcript}</AppText>
            ) : null}
            {state === 'denied' ? (
              <LButton label={dict.openSettings} kind="soft" size="md" style={{ marginTop: 16, alignSelf: 'stretch' }} onPress={() => void Linking.openSettings()} />
            ) : null}
            <AppText style={[LAPIS_TYPE.caption, { color: p.text2, fontFamily: LAPIS_FONT.semibold, marginTop: 28 }]}>مثلاً بگو</AppText>
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 8 }}>
              {EXAMPLES.map(e => (
                <View key={e} style={{ height: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: p.surface, borderWidth: 1, borderColor: p.line, justifyContent: 'center' }}>
                  <AppText style={[LAPIS_TYPE.caption, { color: p.ink }]}>{e}</AppText>
                </View>
              ))}
            </View>
          </View>
        )}

        <View style={{ flex: 1, minHeight: 20 }} />
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 24 }}>
          <Lock size={12} color={p.faint} />
          <AppText style={[LAPIS_TYPE.micro, { color: p.faint, textAlign: 'center', flexShrink: 1 }]}>{dict.privacy}</AppText>
        </View>
      </ScrollView>
      <LStatusScrim />
    </View>
  );
}
