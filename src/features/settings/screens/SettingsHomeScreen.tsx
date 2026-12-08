import React, { useMemo, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  Bell,
  Calculator,
  FileText,
  ChartLine,
  ChevronLeft,
  CloudUpload,
  CreditCard,
  Database,
  Eye,
  FileSpreadsheet,
  HeartPulse,
  Info,
  LifeBuoy,
  Lock,
  MessageSquare,
  Palette,
  Repeat,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Target,
  Trophy,
  Wrench,
} from 'lucide-react-native';
import { NightCanvas } from '../../../components/ui/NightCanvas';
import { AppText } from '../../../components/ui/AppText';
import { PressScale } from '../../../components/ui/PressScale';
import { LCard, LStatusScrim, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_RADIUS, LAPIS_TYPE } from '../../../theme/lapis';
import { SettingsNavRow, SettingsSection, SettingsToggleRow } from '../components/SettingsUI';
import { t } from '../../../i18n';
import { useFinanceStore } from '../../../store/finance/store';
import { isCloudSyncAvailable } from '../../../app/config/features';
import { APP_VERSION } from '../../../app/config/version';
import type { RootStackParamList } from '../../../app/navigation/types';
import { navigateRoot } from '../../../app/navigation/navigateRoot';
import { searchSettings, type SettingsEntry } from '../catalog/settingsCatalog';
import { countEnabledNotificationPrefs, withSettingsDefaults } from '../lib/settingsDefaults';
import { dataHealth } from '../../../engine/reconcile/dataHealth';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { toJalaliLabel } from '../../../utils/dates/jalali';
import { accentById } from '../../../theme/accentPresets';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * Settings as one list: account and sync on top, then money, tools, display, security
 * and data — each row shows its current value so most visits end without a tap.
 */
export function SettingsHomeScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const { p } = useLapis();
  const snapshot = useFinanceStore(s => s.snapshot);
  const updateSettings = useFinanceStore(s => s.updateSettings);
  const flushCloud = useFinanceStore(s => s.flushCloud);
  const dict = t();
  const [query, setQuery] = useState('');
  const [syncing, setSyncing] = useState(false);
  const settings = withSettingsDefaults(snapshot.settings);
  const cloud = isCloudSyncAvailable();
  const results = useMemo(() => searchSettings(query), [query]);
  const health = useMemo(() => dataHealth(snapshot), [snapshot]);
  const go = (route: keyof RootStackParamList) => navigateRoot(navigation, route);
  const n = (v: number) => toPersianDigits(String(v));

  const goEntry = (entry: SettingsEntry) => {
    if (entry.route === 'MainAccounts') {
      navigateRoot(navigation, 'Main', { screen: 'Vault' });
      return;
    }
    if (entry.route === 'MainProfile' || entry.route === 'AccountProfile') {
      go('AccountProfile');
      return;
    }
    go(entry.route as keyof RootStackParamList);
  };

  const accent = accentById(settings.accentId);
  const themeLabel =
    settings.theme === 'light' ? dict.settings.themeLight : settings.theme === 'system' ? dict.settings.themeSystem : dict.settings.themeDark;
  const notifCount = countEnabledNotificationPrefs(settings);
  const banks = settings.selectedBankIds?.length ?? 0;
  const healthIssues = health.gaps.length + health.reviewCount;
  const name = snapshot.profile.displayName || dict.settings.personalAccount;

  const syncText = !cloud
    ? 'فقط روی همین گوشی — بدون فضای ابری'
    : syncing
      ? 'در حال همگام‌سازی…'
      : settings.lastCloudFlushAt
        ? `همگام با فضای ابری — ${toJalaliLabel(settings.lastCloudFlushAt)}`
        : dict.settings.syncNever;
  const syncTone = !cloud ? p.muted : syncing ? p.lapis : settings.lastCloudFlushAt ? p.positive : p.warn;

  const syncNow = async () => {
    if (syncing) {
      return;
    }
    setSyncing(true);
    try {
      await flushCloud();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <NightCanvas>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 120, paddingHorizontal: 16 }}
        keyboardShouldPersistTaps="handled">
        <AppText style={[LAPIS_TYPE.title, { color: p.ink, textAlign: 'right', marginBottom: 14, paddingHorizontal: 4 }]}>{dict.settings.title}</AppText>

        <LCard style={{ marginBottom: 12, gap: 12 }}>
          <PressScale
            onPress={() => go('AccountProfile')}
            accessibilityRole="button"
            accessibilityLabel={name}
            style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 48, height: 48, borderRadius: LAPIS_RADIUS.tile, backgroundColor: p.lapis, alignItems: 'center', justifyContent: 'center' }}>
              <AppText style={{ fontSize: 22, lineHeight: 32, color: '#FFFFFF', fontFamily: LAPIS_FONT.bold }}>{name.slice(0, 1)}</AppText>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText numberOfLines={1} style={[LAPIS_TYPE.heading, { alignSelf: 'stretch', color: p.ink, textAlign: 'right' }]}>{name}</AppText>
              <AppText numberOfLines={1} style={[LAPIS_TYPE.caption, { alignSelf: 'stretch', color: p.muted, textAlign: 'right' }]}>
                {cloud ? 'حساب کاربری و ورود' : dict.settings.personalAccount}
              </AppText>
            </View>
            <ChevronLeft size={18} color={p.faint} />
          </PressScale>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, backgroundColor: p.tile, borderRadius: LAPIS_RADIUS.tile, paddingHorizontal: 12, minHeight: 44 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: syncTone }} />
            <AppText numberOfLines={1} style={[LAPIS_TYPE.caption, { flex: 1, color: p.text2, textAlign: 'right' }]}>{syncText}</AppText>
            {cloud ? (
              <PressScale onPress={() => void syncNow()} accessibilityRole="button" accessibilityLabel="همگام‌سازی الان" hitSlop={8}>
                <AppText style={[LAPIS_TYPE.label, { color: p.lapisText, fontFamily: LAPIS_FONT.semibold }]}>{syncing ? '…' : 'الان'}</AppText>
              </PressScale>
            ) : null}
          </View>
        </LCard>

        <View
          style={{
            flexDirection: 'row-reverse',
            alignItems: 'center',
            gap: 8,
            height: 46,
            borderRadius: LAPIS_RADIUS.control,
            borderWidth: 1,
            borderColor: p.line2,
            backgroundColor: p.surface,
            paddingHorizontal: 14,
            marginBottom: 18,
          }}>
          <Search size={17} color={p.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={dict.settings.search}
            placeholderTextColor={p.faint}
            textAlign="right"
            style={{ flex: 1, color: p.ink, fontFamily: LAPIS_FONT.regular, fontSize: 14, paddingVertical: 0 }}
          />
        </View>

        {query.trim() ? (
          <SettingsSection title="">
            {results.length === 0 ? (
              <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'center', padding: 20 }]}>{dict.settings.noResults}</AppText>
            ) : (
              results.map((entry, i) => (
                <SettingsNavRow
                  key={entry.id}
                  title={dict.settings.categories[entry.titleKey as keyof typeof dict.settings.categories]}
                  onPress={() => goEntry(entry)}
                  last={i === results.length - 1}
                />
              ))
            )}
          </SettingsSection>
        ) : (
          <>
            <SettingsSection title="پول و حساب‌ها">
              <SettingsNavRow
                icon={CreditCard}
                tone="brand"
                title="حساب‌ها و کارت‌ها"
                value={`${n(snapshot.accounts.length)} حساب`}
                onPress={() => go('SettingsAccounts')}
              />
              <SettingsNavRow
                icon={Tag}
                tone="expense"
                title="دسته‌ها"
                subtitle="رنگ، آیکون و ترتیب"
                onPress={() => go('Categories')}
              />
              <SettingsNavRow
                icon={Repeat}
                tone="positive"
                title="پرداخت‌های تکراری"
                subtitle="اشتراک‌ها، قسط‌ها، اجاره"
                value={snapshot.recurring.length ? `${n(snapshot.recurring.length)} مورد` : undefined}
                onPress={() => go('Recurring')}
              />
              <SettingsNavRow
                icon={MessageSquare}
                tone="brand"
                title="پیامک و بانک‌ها"
                subtitle={banks ? `${n(banks)} بانک وصل` : 'هنوز بانکی وصل نشده'}
                value={settings.smsProcessingEnabled ? 'روشن' : 'خاموش'}
                onPress={() => go('SettingsBanksSms')}
              />
              <SettingsNavRow
                icon={SlidersHorizontal}
                tone="neutral"
                title={dict.settings.categories.financial}
                subtitle="شروع ماه مالی، واحد پول، تورم"
                onPress={() => go('SettingsFinancial')}
                last
              />
            </SettingsSection>

            <SettingsSection title="ابزارها">
              <SettingsNavRow
                icon={ChartLine}
                tone="warn"
                title="رصد قیمت و هشدارها"
                subtitle="طلا، سکه، دلار"
                onPress={() => go('SettingsPrices')}
              />
              <SettingsNavRow
                icon={FileText}
                tone="brand"
                title="چک‌ها"
                value={snapshot.cheques.length ? `${n(snapshot.cheques.length)} چک` : undefined}
                onPress={() => navigateRoot(navigation, 'Cheques')}
              />
              <SettingsNavRow
                icon={Calculator}
                tone="brand"
                title="ماشین‌حساب مالی"
                subtitle="وام، قسطی، سپرده، ارزش واقعی"
                onPress={() => navigateRoot(navigation, 'Analyzer')}
              />
              <SettingsNavRow
                icon={Trophy}
                tone="positive"
                title="چالش‌ها"
                onPress={() => navigateRoot(navigation, 'Challenges')}
              />
              <SettingsNavRow
                icon={Sparkles}
                tone="brand"
                title="مرور هفتگی"
                onPress={() => navigateRoot(navigation, 'Recap', { period: 'week' })}
              />
              <SettingsNavRow
                icon={Target}
                tone="positive"
                title="بودجه و هدف‌ها"
                onPress={() => go('SettingsBudgets')}
                last
              />
            </SettingsSection>

            <SettingsSection title="نمایش">
              <SettingsToggleRow
                icon={Eye}
                title="پنهان کردن مبالغ"
                subtitle="تو جمع، عددها رو با •••• نشون بده"
                value={settings.hideBalances}
                onValueChange={v => updateSettings({ hideBalances: v })}
              />
              <SettingsNavRow
                icon={Palette}
                title={dict.settings.categories.appearance}
                value={`${themeLabel} · ${dict.settings.accents[accent.id]}`}
                onPress={() => go('SettingsAppearance')}
                last
              />
            </SettingsSection>

            <SettingsSection title="امنیت و یادآور">
              <SettingsNavRow
                icon={Lock}
                tone="positive"
                title="قفل برنامه"
                subtitle="رمز یا اثر انگشت موقع باز کردن"
                value={settings.appLockEnabled ? 'روشن' : 'خاموش'}
                onPress={() => go('SettingsSecurity')}
              />
              <SettingsNavRow
                icon={Bell}
                tone="warn"
                title={dict.settings.categories.notifications}
                subtitle="یادآور شبانه، سررسید قسط و چک"
                value={settings.notificationsEnabled ? `${n(notifCount)} روشن` : 'خاموش'}
                onPress={() => go('SettingsNotifications')}
              />
              <SettingsNavRow icon={ShieldCheck} title="حریم خصوصی" subtitle="پیامک‌ها فقط روی همین گوشی می‌مونن" onPress={() => go('Privacy')} last />
            </SettingsSection>

            <SettingsSection title="داده">
              <SettingsNavRow
                icon={CloudUpload}
                tone="brand"
                title="پشتیبان و همگام‌سازی"
                subtitle="فایل پشتیبان یا فضای ابری"
                onPress={() => go('SettingsBackup')}
              />
              <SettingsNavRow
                icon={FileSpreadsheet}
                tone="positive"
                title="خروجی گرفتن"
                subtitle="همهٔ تراکنش‌ها یا یک بازه"
                onPress={() => go('Export')}
              />
              <SettingsNavRow icon={Database} title="مدیریت داده" subtitle="پاک کردن پیامک‌های ناشناخته یا همهٔ داده‌ها" onPress={() => go('SettingsData')} />
              <SettingsNavRow
                icon={HeartPulse}
                tone="warn"
                title="سلامت داده"
                subtitle="تطبیق موجودی، پیامک‌های بررسی‌نشده"
                badge={healthIssues ? `${n(healthIssues)} مورد` : undefined}
                onPress={() => go('DataHealth')}
              />
              <SettingsNavRow icon={LifeBuoy} title="راهنما و پشتیبانی" onPress={() => go('SettingsSupport')} />
              <SettingsNavRow icon={Info} title={dict.settings.categories.about} onPress={() => go('SettingsAbout')} last={!__DEV__} />
              {__DEV__ ? <SettingsNavRow icon={Wrench} title={dict.settings.categories.developer} onPress={() => go('SettingsDeveloper')} last /> : null}
            </SettingsSection>
          </>
        )}

        <AppText style={[LAPIS_TYPE.caption, { color: p.faint, textAlign: 'center', marginTop: 4 }]}>
          {`پولت — نسخهٔ ${toPersianDigits(APP_VERSION)}`}
        </AppText>
      </ScrollView>
      <LStatusScrim />
    </NightCanvas>
  );
}
