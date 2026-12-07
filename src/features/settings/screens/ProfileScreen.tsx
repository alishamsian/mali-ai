import React, { useEffect, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { Bell, LogOut, Mail, ShieldCheck, Lock, Trash2 } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { NightCanvas } from '../../../components/ui/NightCanvas';
import { PressScale } from '../../../components/ui/PressScale';
import { LCard, LChip, LHeader, LStatusScrim, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_RADIUS, LAPIS_TYPE } from '../../../theme/lapis';
import { SettingsNavRow, SettingsSection } from '../components/SettingsUI';
import { t } from '../../../i18n';
import { useFinanceStore } from '../../../store/finance/store';
import { useAuthStore } from '../../../store/auth/store';
import { isCloudSyncAvailable } from '../../../app/config/features';
import { getCloudUser } from '../../../services/supabase/auth';
import { toPersianDigits } from '../../../utils/numbers/digits';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../app/navigation/types';

const STARTS = [
  { day: 1, label: 'اول ماه', hint: 'بودجه و گزارش‌ها از ۱ هر ماه شمسی حساب می‌شن.' },
  { day: 25, label: '۲۵ ام', hint: 'بودجه از روز حقوق تا حقوق بعدی حساب می‌شه — برای حقوق‌بگیرها دقیق‌تره.' },
  { day: 15, label: '۱۵ ام', hint: 'بودجه از ۱۵ هر ماه تا ۱۴ ماه بعد حساب می‌شه.' },
  { day: 21, label: '۲۱ ام', hint: 'بودجه از ۲۱ هر ماه تا ۲۰ ماه بعد حساب می‌شه.' },
];

/** Who you are to the app: name, sign-in, currency and when your financial month starts. */
export function ProfileScreen({ navigation }: { navigation: NativeStackNavigationProp<RootStackParamList> }) {
  const insets = useSafeAreaInsets();
  const { p } = useLapis();
  const snapshot = useFinanceStore(s => s.snapshot);
  const updateProfile = useFinanceStore(s => s.updateProfile);
  const updateSettings = useFinanceStore(s => s.updateSettings);
  const signOut = useAuthStore(s => s.signOut);
  const [name, setName] = useState(snapshot.profile.displayName);
  const [email, setEmail] = useState<string | undefined>();
  const dict = t();
  const cloud = isCloudSyncAvailable();
  const settings = snapshot.settings;
  const start = settings.financialMonthStartDay ?? 1;
  const startHint = STARTS.find(s => s.day === start)?.hint ?? `بودجه از ${toPersianDigits(start)} هر ماه حساب می‌شه.`;

  useEffect(() => {
    if (!cloud) {
      return;
    }
    let alive = true;
    void getCloudUser().then(user => alive && setEmail(user?.email));
    return () => {
      alive = false;
    };
  }, [cloud]);

  const saveName = () => updateProfile({ displayName: name.trim() || snapshot.profile.displayName });
  const initial = (name.trim() || snapshot.profile.displayName || 'پ').charAt(0);

  return (
    <NightCanvas>
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <LHeader title="پروفایل" onBack={() => navigation.goBack()} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 48 }} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: 'center', marginTop: 8, marginBottom: 18 }}>
            <LinearGradient
              colors={['#4553E8', '#2631B0']}
              start={{ x: 1, y: 0 }}
              end={{ x: 0, y: 1 }}
              style={{ width: 84, height: 84, borderRadius: 28, alignItems: 'center', justifyContent: 'center' }}>
              <AppText style={{ fontSize: 36, lineHeight: 50, color: '#FFFFFF', fontFamily: LAPIS_FONT.bold }}>{initial}</AppText>
            </LinearGradient>
          </View>

          <SettingsSection title="">
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, minHeight: 56, borderBottomWidth: 1, borderColor: p.line }}>
              <AppText style={[LAPIS_TYPE.label, { color: p.muted, width: 84, textAlign: 'right' }]}>اسم</AppText>
              <TextInput
                value={name}
                onChangeText={setName}
                onEndEditing={saveName}
                onSubmitEditing={saveName}
                placeholder="اسمت رو بنویس"
                placeholderTextColor={p.faint}
                textAlign="right"
                style={{ flex: 1, color: p.ink, fontFamily: LAPIS_FONT.semibold, fontSize: 15, paddingVertical: 8 }}
                accessibilityLabel={dict.profile.displayName}
              />
            </View>
            <PressScale
              onPress={() => navigation.navigate('SettingsCloud')}
              disabled={!cloud}
              accessibilityRole="button"
              style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, minHeight: 56, borderBottomWidth: 1, borderColor: p.line }}>
              <AppText style={[LAPIS_TYPE.label, { color: p.muted, width: 84, textAlign: 'right' }]}>ورود</AppText>
              <AppText numberOfLines={1} style={[LAPIS_TYPE.label, { flex: 1, color: email ? p.ink : p.faint, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>
                {!cloud ? 'فقط روی همین گوشی' : email ?? 'وارد نشدی'}
              </AppText>
              {email ? (
                <View style={{ backgroundColor: p.positiveSoft, borderRadius: LAPIS_RADIUS.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
                  <AppText style={[LAPIS_TYPE.micro, { color: p.positive, fontFamily: LAPIS_FONT.semibold }]}>تأیید شده</AppText>
                </View>
              ) : null}
            </PressScale>
            <PressScale
              onPress={() => updateSettings({ displayCurrency: settings.displayCurrency === 'IRR' ? 'IRT' : 'IRR' })}
              accessibilityRole="button"
              accessibilityLabel="واحد پول"
              style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, minHeight: 56 }}>
              <AppText style={[LAPIS_TYPE.label, { color: p.muted, width: 84, textAlign: 'right' }]}>واحد پول</AppText>
              <AppText style={[LAPIS_TYPE.label, { flex: 1, color: p.ink, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>
                {settings.displayCurrency === 'IRR' ? 'ریال' : 'تومان'}
              </AppText>
              <AppText style={[LAPIS_TYPE.caption, { color: p.lapisText }]}>تغییر</AppText>
            </PressScale>
          </SettingsSection>

          <LCard style={{ marginBottom: 18, gap: 12 }}>
            <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink, textAlign: 'right' }]}>ماه مالی من از کِی شروع می‌شه؟</AppText>
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
              {STARTS.map(s => (
                <LChip key={s.day} label={s.label} selected={start === s.day} onPress={() => updateSettings({ financialMonthStartDay: s.day })} />
              ))}
            </View>
            <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right', lineHeight: 20 }]}>{startHint}</AppText>
          </LCard>

          <SettingsSection title="">
            <SettingsNavRow icon={Lock} tone="positive" title={dict.settings.categories.security} onPress={() => navigation.navigate('SettingsSecurity')} />
            <SettingsNavRow icon={Bell} tone="warn" title={dict.settings.categories.notifications} onPress={() => navigation.navigate('SettingsNotifications')} />
            <SettingsNavRow icon={ShieldCheck} title={dict.profile.privacy} onPress={() => navigation.navigate('Privacy')} />
            {cloud ? <SettingsNavRow icon={Mail} tone="brand" title="حساب ابری و ورود" onPress={() => navigation.navigate('SettingsCloud')} last /> : null}
            {!cloud ? (
              <SettingsNavRow
                icon={LogOut}
                title={dict.profile.signOut}
                onPress={() => {
                  signOut();
                  navigation.navigate('Auth');
                }}
                last
              />
            ) : null}
          </SettingsSection>

          <PressScale
            onPress={() => navigation.navigate('SettingsData')}
            accessibilityRole="button"
            style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48 }}>
            <Trash2 size={16} color={p.expense} />
            <AppText style={[LAPIS_TYPE.label, { color: p.expense, fontFamily: LAPIS_FONT.semibold }]}>حذف همهٔ داده‌ها</AppText>
          </PressScale>
        </ScrollView>
      </View>
      <LStatusScrim />
    </NightCanvas>
  );
}
