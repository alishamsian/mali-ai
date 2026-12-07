import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../../../components/ui/AppText';
import { PressScale } from '../../../components/ui/PressScale';
import { LButton, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_RADIUS, LAPIS_TYPE } from '../../../theme/lapis';
import { t } from '../../../i18n';
import { useAuthStore } from '../../../store/auth/store';
import { useFinanceStore } from '../../../store/finance/store';
import { toEnglishDigits } from '../../../utils/numbers/digits';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../app/navigation/types';

/** Local sign-in: a name and (optionally) a phone number, kept on this phone only. */
export function AuthScreen({ navigation }: { navigation: NativeStackNavigationProp<RootStackParamList> }) {
  const insets = useSafeAreaInsets();
  const { p } = useLapis();
  const signIn = useAuthStore(s => s.signInLocal);
  const updateProfile = useFinanceStore(s => s.updateProfile);
  const dict = t();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const digits = toEnglishDigits(phone).replace(/\D/g, '').replace(/^0/, '');
  const phoneOk = digits.length === 0 || digits.length === 10;

  const go = (save: boolean) => {
    if (save && name.trim()) {
      updateProfile({ displayName: name.trim(), phone: digits ? `0${digits}` : undefined });
    }
    signIn();
    navigation.replace('Main');
  };

  const field = {
    height: 56,
    borderRadius: LAPIS_RADIUS.control,
    borderWidth: 1,
    borderColor: p.line2,
    backgroundColor: p.surface,
    paddingHorizontal: 16,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 10,
  } as const;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 48, paddingBottom: insets.bottom + 24, paddingHorizontal: 24 }}
        keyboardShouldPersistTaps="handled">
        <View style={{ width: 64, height: 64, borderRadius: 20, backgroundColor: p.lapis, alignItems: 'center', justifyContent: 'center', marginBottom: 20, alignSelf: 'flex-end' }}>
          <AppText style={{ color: '#FFFFFF', fontSize: 32, lineHeight: 46, fontFamily: LAPIS_FONT.bold }}>پ</AppText>
        </View>
        <AppText style={{ color: p.ink, fontSize: 27, lineHeight: 42, fontFamily: LAPIS_FONT.bold, textAlign: 'right' }} accessibilityRole="header">
          سلام! بیا شروع کنیم
        </AppText>
        <AppText style={[LAPIS_TYPE.body, { color: p.text2, textAlign: 'right', marginBottom: 24 }]}>
          اسم و شماره‌ت فقط روی همین گوشی می‌مونه؛ رمز لازم نیست.
        </AppText>

        <View style={[field, { marginBottom: 12 }]}>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={dict.auth.name}
            placeholderTextColor={p.faint}
            textAlign="right"
            maxLength={40}
            style={{ flex: 1, color: p.ink, fontFamily: LAPIS_FONT.semibold, fontSize: 16 }}
            accessibilityLabel={dict.auth.name}
          />
        </View>
        <View style={[field, !phoneOk && { borderColor: p.warn }]}>
          <TextInput
            value={phone}
            onChangeText={setPhone}
            placeholder="۹۱۲ ۰۰۰ ۰۰۰۰"
            placeholderTextColor={p.faint}
            keyboardType="phone-pad"
            maxLength={13}
            textAlign="left"
            style={{ flex: 1, color: p.ink, fontFamily: LAPIS_FONT.semibold, fontSize: 16, letterSpacing: 1 }}
            accessibilityLabel={dict.auth.phone}
          />
          <View style={{ borderRightWidth: 1, borderColor: p.line2, paddingRight: 10 }}>
            <AppText style={[LAPIS_TYPE.label, { color: p.muted, fontFamily: LAPIS_FONT.semibold }]}>+۹۸</AppText>
          </View>
        </View>
        <AppText style={[LAPIS_TYPE.caption, { color: phoneOk ? p.muted : p.warn, textAlign: 'right', marginTop: 6 }]}>
          {phoneOk ? 'شماره اختیاریه؛ برای بازگردانی پشتیبان به کار میاد.' : 'شمارهٔ موبایل ۱۰ رقمه، مثل ۹۱۲۰۰۰۰۰۰۰'}
        </AppText>

        <View style={{ flex: 1, minHeight: 24 }} />
        <LButton label={dict.auth.continue} disabled={!phoneOk} onPress={() => go(true)} />
        <LButton label={dict.auth.later} kind="ghost" size="md" style={{ marginTop: 8 }} onPress={() => go(false)} />
        <View style={{ flexDirection: 'row-reverse', justifyContent: 'center', flexWrap: 'wrap', marginTop: 12 }}>
          <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>با ورود، </AppText>
          <PressScale onPress={() => navigation.navigate('Privacy')} accessibilityRole="link">
            <AppText style={[LAPIS_TYPE.caption, { color: p.lapisText, fontFamily: LAPIS_FONT.semibold }]}>شرایط و حریم خصوصی</AppText>
          </PressScale>
          <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}> رو می‌پذیری</AppText>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
