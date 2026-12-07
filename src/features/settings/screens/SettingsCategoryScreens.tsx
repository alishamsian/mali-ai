import { requestWidgetPin } from '../../../services/widget/widgetState';
import { appAlert, appToast } from '../../../components/ui/AppAlert';
import {
  importInBackground,
  initialImportWindow,
  verifiedSenders,
} from '../../sms/import/historyImport';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Share, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { NightCanvas } from '../../../components/ui/NightCanvas';
import { AppText } from '../../../components/ui/AppText';
import { PrimaryButton } from '../../../components/ui/PrimaryButton';
import { theme } from '../../../theme';
import type { ThemeSnapshot } from '../../../theme/runtime';
import { useThemedStyles } from '../../../theme/useThemedStyles';
import { interpolate, t } from '../../../i18n';
import { useFinanceStore } from '../../../store/finance/store';
import { exportTransactionCsv } from '../../../services/exports/exportTransactionCsv';
import { isCloudSyncAvailable, APP_FEATURES } from '../../../app/config/features';
import { navigateSmsHub } from '../../../app/navigation/smsNavigation';
import type { RootStackParamList } from '../../../app/navigation/types';
import { navigateRoot } from '../../../app/navigation/navigateRoot';
import {
  SettingsNavRow,
  SettingsScreenHeader,
  SettingsSection,
  SettingsToggleRow,
} from '../components/SettingsUI';
import { withSettingsDefaults } from '../lib/settingsDefaults';
import { resolveBankName } from '../../banks/names';
import { useSettings } from '../lib/useSettings';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { addJalaliMonths, jalaliDayKey, toJalaliLabel, toJalaliMonthYear } from '../../../utils/dates/jalali';
import {
  clearPinHash,
  hasStoredPin,
  pinLooksValid,
  storePin,
} from '../../../services/security/pin';
import {
  biometricAvailable,
  clearVaultToken,
  enrollVaultToken,
} from '../../../services/security/vault';
import { BackupFilePanel } from '../components/BackupFilePanel';
import { useAuthStore } from '../../../store/auth/store';
import { hapticSuccess, hapticWarn } from '../../../utils/haptics';
import { providerForClass } from '../../wealth/pricing/providers';
import { ACCENT_PRESETS } from '../../../theme/accentPresets';
import { useAppTheme } from '../../../theme/ThemeBridge';
import { formatCrashReport, getCrashLog } from '../../../services/crash/crashLog';
import { APP_VERSION } from '../../../app/config/version';
import { LButton, LCard, LChip, LStatusScrim, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_TYPE } from '../../../theme/lapis';
import { BankEmblem } from '../../../components/banks/BankEmblem';
import { Bug, FlaskConical, HeartPulse, History, Inbox, Lock, MessageSquare, Plus, RefreshCw } from 'lucide-react-native';
import { appDownloadUrl, DISTRIBUTION_CHANNEL, STORE_NAMES } from '../../../app/config/distribution';
import { openAppDownloadPage, shareAppDownload } from '../../../services/update/distributionActions';
import { isSupabaseConfigured } from '../../../services/supabase/client';
import {
  emailLooksValid,
  getCloudUser,
  onCloudUserChange,
  sendEmailCode,
  signOutCloud,
  verifyEmailCode,
  type CloudUser,
} from '../../../services/supabase/auth';
type Nav = NativeStackNavigationProp<RootStackParamList>;

function createCategoryStyles(colors: ThemeSnapshot['colors'], th: typeof theme) {
  return {
    hint: {
      textAlign: 'right' as const,
      color: colors.textMuted,
      fontSize: 11,
      lineHeight: 18,
      marginTop: 8,
      marginBottom: 12,
    },
    dayRow: { flexDirection: 'row-reverse' as const, gap: 8, padding: 12 },
    dayChip: {
      minWidth: 48,
      paddingVertical: 10,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center' as const,
    },
    dayChipOn: {
      borderColor: colors.primary,
      backgroundColor: th.palette.primaryGlow,
    },
    input: {
      minHeight: 48,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      color: colors.text,
      paddingHorizontal: 14,
      backgroundColor: colors.surfaceSolid,
      marginBottom: 8,
    },
    about: { alignItems: 'center' as const, paddingVertical: 32, gap: 8 },
    aboutName: {
      fontSize: 28,
      fontFamily: th.typography.fontFamily.semibold,
    },
    aboutMeta: { fontSize: 13, color: colors.textMuted, textAlign: 'center' as const },
    aboutMaker: {
      marginTop: 12,
      fontSize: 14,
      textAlign: 'center' as const,
      fontFamily: th.typography.fontFamily.medium,
    },
    accentGrid: {
      flexDirection: 'row-reverse' as const,
      flexWrap: 'wrap' as const,
      gap: 10,
      padding: 14,
    },
    accentChip: {
      width: '30%' as const,
      minWidth: 96,
      flexGrow: 1,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.1)',
      paddingVertical: 12,
      paddingHorizontal: 10,
      alignItems: 'center' as const,
      gap: 8,
    },
    accentDot: {
      width: 22,
      height: 22,
      borderRadius: 11,
    },
    accentLabel: {
      fontSize: 12,
      color: colors.text,
      textAlign: 'center' as const,
    },
  };
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const dict = t();
  return (
    <NightCanvas>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 10,
          paddingBottom: 48,
          paddingHorizontal: 16,
        }}
        keyboardShouldPersistTaps="handled">
        <SettingsScreenHeader
          title={title}
          backLabel={dict.common.back}
          onBack={() => {
            if (navigation.canGoBack()) {
              navigation.goBack();
            } else {
              navigateRoot(navigation, 'Settings');
            }
          }}
        />
        {children}
      </ScrollView>
      <LStatusScrim />
    </NightCanvas>
  );
}

export function SettingsFinancialScreen() {
  const styles = useThemedStyles(createCategoryStyles);
  const dict = t();
  const settings = useSettings();
  const update = useFinanceStore(s => s.updateSettings);
  return (
    <Shell title={dict.settings.categories.financial}>
      <SettingsSection title={dict.settings.sections.currency}>
        <SettingsToggleRow
          title={dict.settings.displayAsToman}
          subtitle={dict.settings.displayAsTomanHint}
          value={settings.displayCurrency === 'IRT'}
          onValueChange={v => update({ displayCurrency: v ? 'IRT' : 'IRR' })}
        />
        <SettingsNavRow
          title={dict.settings.calendarJalali}
          subtitle={
            settings.calendar === 'jalali'
              ? dict.settings.status.active
              : dict.settings.calendarGregorian
          }
          onPress={() =>
            update({ calendar: settings.calendar === 'jalali' ? 'gregorian' : 'jalali' })
          }
          last
        />
      </SettingsSection>
      <SettingsSection title={dict.settings.sections.month}>
        <AppText style={styles.hint}>{dict.settings.monthStartHint}</AppText>
        <View style={styles.dayRow}>
          {[1, 15, 21, 25].map(d => (
            <LChip
              key={d}
              label={toPersianDigits(String(d))}
              selected={settings.financialMonthStartDay === d}
              onPress={() => update({ financialMonthStartDay: d })}
            />
          ))}
        </View>
      </SettingsSection>
    </Shell>
  );
}

export function SettingsBanksSmsScreen() {
  const styles = useThemedStyles(createCategoryStyles);
  const dict = t();
  const navigation = useNavigation<Nav>();
  const { p: lp } = useLapis();
  const snapshot = useFinanceStore(s => s.snapshot);
  const smsSync = useFinanceStore(s => s.smsSync);
  const runSmsSync = useFinanceStore(s => s.runIncrementalSmsSync);
  const settings = withSettingsDefaults(snapshot.settings);
  const connections = settings.bankConnections ?? [];
  const unknown = snapshot.unknownSms.length;
  const review = snapshot.transactions.filter(tx => tx.needsReview && !tx.isConfirmed).length;
  const last = smsSync.lastResult;
  // Setup brings in three months; anything older is the user's call, in the background.
  const importOlder = () => {
    const senders = verifiedSenders();
    if (!senders.length) {
      navigateRoot(navigation, 'SmsSetup');
      return;
    }
    const { historyFromMs } = initialImportWindow();
    const run = (months: number | null) => {
      const fromMs = months == null ? 0 : Date.now() - months * 30 * 86_400_000;
      appToast(dict.settings.olderHistoryStarted);
      void importInBackground({
        senders,
        fromMs,
        toMs: historyFromMs - 1,
        message: dict.settings.olderHistoryRunning,
      }).then(result => {
        if (result) {
          appToast(
            interpolate(dict.settings.olderHistoryDone, { n: toPersianDigits(result.created) }),
          );
        }
      });
    };
    appAlert(dict.settings.olderHistory, dict.settings.olderHistoryBody, [
      { text: dict.settings.olderHistory6, onPress: () => run(6) },
      { text: dict.settings.olderHistory12, onPress: () => run(12) },
      { text: dict.settings.olderHistoryAll, onPress: () => run(null) },
      { text: dict.common.cancel, style: 'cancel' },
    ]);
  };
  const syncDebug =
    last &&
    `اسکن ${last.scannedCount} · تراکنش ${last.createdCount} · ناشناس ${last.unknownCount} · تکراری ${last.duplicateCount}`;

  const sms = snapshot.transactions.filter(tx => tx.source === 'android_sms' || tx.source === 'ios_message_filter');
  const monthKey = (iso: string) => jalaliDayKey(iso).slice(0, 7);
  const months = Array.from({ length: 6 }, (_, i) => monthKey(addJalaliMonths(new Date().toISOString(), i - 5)));
  const byMonth = months.map(m => {
    const all = sms.filter(tx => monthKey(tx.transactionDate) === m);
    const sure = all.filter(tx => tx.confidence >= 0.8 && !tx.needsReview).length;
    return { total: all.length, pct: all.length ? Math.round((sure / all.length) * 100) : 0 };
  });
  const current = byMonth[5];
  const currentMonth = toJalaliMonthYear(new Date().toISOString()).split(' ')[0];
  const smsCount = (bankId: string) => {
    const ids = new Set(snapshot.accounts.filter(a => a.bankId === bankId).map(a => a.id));
    const own = sms.filter(tx => ids.has(tx.accountId));
    const lastAt = own.reduce<string | undefined>((m, tx) => (!m || tx.transactionDate > m ? tx.transactionDate : m), undefined);
    return { n: own.length, lastAt };
  };
  const pending = unknown + review;

  return (
    <Shell title={dict.settings.categories.banksSms}>
      {settings.smsProcessingEnabled ? (
        <LCard style={{ marginBottom: 18, gap: 12 }} testID="sms-auto-card">
          <View style={{ flexDirection: 'row-reverse', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <AppText style={[LAPIS_TYPE.caption, { color: lp.muted, textAlign: 'right' }]}>خودکار تشخیص داده شد</AppText>
              <AppText style={{ fontSize: 34, lineHeight: 46, fontFamily: LAPIS_FONT.bold, color: lp.ink, textAlign: 'right' }}>
                {current.total ? `${toPersianDigits(current.pct)}٪` : '—'}
              </AppText>
              <AppText style={[LAPIS_TYPE.caption, { color: lp.text2, textAlign: 'right' }]}>
                {current.total
                  ? `${toPersianDigits(Math.round((current.pct * current.total) / 100))} از ${toPersianDigits(current.total)} پیامک ${currentMonth}`
                  : `هنوز پیامکی از ${currentMonth} نیومده`}
              </AppText>
            </View>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'flex-end', gap: 5, height: 64 }}>
              {byMonth.map((m, i) => (
                <View
                  key={months[i]}
                  style={{ width: 12, borderRadius: 4, height: Math.max(6, Math.round((m.pct / 100) * 64)), backgroundColor: i === 5 ? lp.lapis : lp.lapisSoft }}
                />
              ))}
            </View>
          </View>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6, borderTopWidth: 1, borderColor: lp.line, paddingTop: 10 }}>
            <Lock size={12} color={lp.muted} />
            <AppText style={[LAPIS_TYPE.caption, { flex: 1, color: lp.muted, textAlign: 'right' }]}>متن پیامک‌ها هیچ‌وقت از گوشیت بیرون نمی‌ره</AppText>
          </View>
        </LCard>
      ) : (
        <LCard style={{ marginBottom: 18, gap: 10 }}>
          <AppText style={[LAPIS_TYPE.cardTitle, { color: lp.ink, textAlign: 'right' }]}>پردازش پیامک خاموشه</AppText>
          <AppText style={[LAPIS_TYPE.caption, { color: lp.muted, textAlign: 'right', lineHeight: 20 }]}>
            روشنش کن تا خرج‌ها از پیامک بانک خودکار ثبت بشن. متن پیامک‌ها از گوشیت بیرون نمی‌ره.
          </AppText>
          <LButton label="روشن کن" size="md" onPress={() => navigateSmsHub(navigation, false)} />
        </LCard>
      )}

      {pending ? (
        <SettingsSection title="">
          <SettingsNavRow
            icon={Inbox}
            tone="warn"
            title="پیامک‌های منتظر تأیید"
            subtitle={unknown ? `${toPersianDigits(unknown)} پیامک ناشناخته` : undefined}
            badge={toPersianDigits(pending)}
            onPress={() => navigateRoot(navigation, 'ReviewInbox')}
            last
          />
        </SettingsSection>
      ) : null}

      <SettingsSection title="بانک‌های تو">
        {connections.map(conn => {
          const senders = conn.verifiedSenders?.map(x => `«${x.sender}»`).join('، ') || dict.sms.pendingSender;
          const c = smsCount(conn.bankId);
          return (
            <SettingsNavRow
              key={conn.id}
              leading={<BankEmblem bankId={conn.bankId} size={36} />}
              title={resolveBankName(conn.bankId)}
              subtitle={`${senders}${c.n ? ` — ${toPersianDigits(c.n)} پیامک` : ''}${c.lastAt ? ` — آخری ${toJalaliLabel(c.lastAt)}` : ''}`}
              onPress={() => navigateRoot(navigation, 'BankSendersManage', { bankId: conn.bankId })}
            />
          );
        })}
        <SettingsNavRow icon={Plus} tone="brand" title={dict.sms.addBankConnection} subtitle={dict.sms.connectBankHint} onPress={() => navigateRoot(navigation, 'SmsSetup')} last />
      </SettingsSection>

      <SettingsSection title={dict.settings.sections.actions}>
        {settings.smsProcessingEnabled ? (
          <SettingsNavRow
            icon={RefreshCw}
            tone="brand"
            title={dict.sms.scanInbox}
            subtitle={smsSync.status === 'scanning' ? smsSync.message ?? '…' : `${dict.settings.lastScan}: ${settings.smsLastInboxAt ? toJalaliLabel(settings.smsLastInboxAt) : dict.settings.syncNever}`}
            onPress={() => void runSmsSync()}
          />
        ) : null}
        {settings.smsProcessingEnabled ? (
          <SettingsNavRow icon={History} title={dict.settings.olderHistory} subtitle={dict.settings.olderHistoryHint} onPress={importOlder} />
        ) : null}
        <SettingsNavRow
          icon={MessageSquare}
          title={dict.settings.smsAccess}
          value={settings.smsProcessingEnabled ? 'روشن' : 'خاموش'}
          onPress={() => navigateSmsHub(navigation, settings.smsProcessingEnabled)}
        />
        <SettingsNavRow icon={HeartPulse} tone="warn" title={dict.health.title} subtitle={dict.health.match} onPress={() => navigateRoot(navigation, 'DataHealth')} last={!APP_FEATURES.devTools} />
        {APP_FEATURES.devTools ? (
          <>
            {syncDebug ? <SettingsNavRow icon={Bug} title="آخرین همگام‌سازی (دیباگ)" subtitle={syncDebug} onPress={() => navigateRoot(navigation, 'ReviewInbox')} /> : null}
            <SettingsNavRow icon={FlaskConical} title={dict.settings.openSmsTest} onPress={() => navigateRoot(navigation, 'SmsTest')} />
            <SettingsNavRow icon={FlaskConical} title={dict.settings.openParserLab} onPress={() => navigateRoot(navigation, 'SmsParserLab')} last />
          </>
        ) : null}
      </SettingsSection>
      <AppText style={styles.hint}>{dict.settings.smsNoDuplicateHint}</AppText>
    </Shell>
  );
}

export function SettingsAccountsScreen() {
  const dict = t();
  const navigation = useNavigation<Nav>();
  const snapshot = useFinanceStore(s => s.snapshot);
  const update = useFinanceStore(s => s.updateSettings);
  const settings = withSettingsDefaults(snapshot.settings);
  const accounts = snapshot.accounts.filter(
    a => a.kind === 'bank' || a.kind === 'cash' || a.kind === 'card',
  );

  const pickDefault = () => {
    if (accounts.length === 0) {
      navigateRoot(navigation, 'Main', { screen: 'Vault' });
      return;
    }
    appAlert(dict.settings.defaultAccount, dict.settings.pickDefaultAccount, [
      ...accounts.map(a => ({
        text: a.id === settings.defaultAccountId ? `✓ ${a.name}` : a.name,
        onPress: () => update({ defaultAccountId: a.id }),
      })),
      { text: dict.common.cancel, style: 'cancel' as const },
    ]);
  };

  return (
    <Shell title={dict.settings.categories.accountsPayments}>
      <SettingsSection title={dict.settings.sections.accounts}>
        <SettingsNavRow
          title={dict.settings.manageAccounts}
          subtitle={`${toPersianDigits(String(snapshot.accounts.length))} ${
            dict.settings.itemUnit
          }`}
          onPress={() => navigateRoot(navigation, 'Main', { screen: 'Vault' })}
        />
        <SettingsNavRow
          title={dict.settings.defaultAccount}
          subtitle={
            accounts.find(a => a.id === settings.defaultAccountId)?.name ?? dict.settings.notSet
          }
          onPress={pickDefault}
        />
        <SettingsNavRow
          title={dict.settings.categories.assetsValuation}
          subtitle={dict.settings.assetsReuseHint}
          onPress={() => navigateRoot(navigation, 'SettingsAssets')}
        />
        <SettingsNavRow
          title={dict.settings.categories.currenciesPrices}
          subtitle={dict.settings.pricesHonestHint}
          onPress={() => navigateRoot(navigation, 'SettingsPrices')}
          last
        />
      </SettingsSection>
    </Shell>
  );
}

export function SettingsBudgetsScreen() {
  const dict = t();
  const navigation = useNavigation<Nav>();
  const settings = useSettings();
  const update = useFinanceStore(s => s.updateSettings);
  return (
    <Shell title={dict.settings.categories.budgetsGoals}>
      <SettingsSection title={dict.settings.sections.prefs}>
        <SettingsToggleRow
          title={dict.settings.budgetAlerts}
          subtitle={dict.settings.budgetAlertsHint}
          value={settings.budgetAlertsEnabled}
          onValueChange={v => update({ budgetAlertsEnabled: v })}
          last
        />
      </SettingsSection>
      <SettingsSection title={dict.settings.sections.open}>
        <SettingsNavRow
          title={dict.budgets.hubTitle}
          onPress={() => navigateRoot(navigation, 'Budgets')}
          last
        />
      </SettingsSection>
    </Shell>
  );
}

export function SettingsReportsScreen() {
  const dict = t();
  const navigation = useNavigation<Nav>();
  return (
    <Shell title={dict.settings.categories.reportsCategories}>
      <SettingsSection title={dict.settings.sections.open}>
        <SettingsNavRow
          title={dict.nav.analytics}
          onPress={() => navigateRoot(navigation, 'Main', { screen: 'Analytics' })}
          last
        />
      </SettingsSection>
    </Shell>
  );
}

export function SettingsAssetsScreen() {
  const styles = useThemedStyles(createCategoryStyles);
  const dict = t();
  const navigation = useNavigation<Nav>();
  const settings = useSettings();
  const update = useFinanceStore(s => s.updateSettings);
  return (
    <Shell title={dict.settings.categories.assetsValuation}>
      <SettingsSection title={dict.settings.sections.prefs}>
        <SettingsToggleRow
          title={dict.settings.autoPriceUpdates}
          subtitle={dict.settings.autoPriceUpdatesHint}
          value={Boolean(settings.autoPriceUpdates)}
          onValueChange={v => update({ autoPriceUpdates: v })}
          last
        />
      </SettingsSection>
      <SettingsSection title={dict.settings.sections.open}>
        <SettingsNavRow
          title={dict.wealth.title}
          onPress={() => navigateRoot(navigation, 'Main', { screen: 'Vault' })}
        />
        <SettingsNavRow
          title={dict.settings.addAsset}
          onPress={() => navigateRoot(navigation, 'AddWealthAsset')}
          last
        />
      </SettingsSection>
      <AppText style={styles.hint}>{dict.settings.assetsReuseHint}</AppText>
    </Shell>
  );
}

export function SettingsPricesScreen() {
  const styles = useThemedStyles(createCategoryStyles);
  const dict = t();
  const navigation = useNavigation<Nav>();
  const settings = useSettings();
  const update = useFinanceStore(s => s.updateSettings);
  const refreshWealthPrices = useFinanceStore(s => s.refreshWealthPrices);

  const onRefresh = async () => {
    const count = await refreshWealthPrices();
    hapticSuccess();
    appAlert(
      dict.settings.refreshPrices,
      count > 0
        ? interpolate(dict.settings.refreshPricesDone, { count })
        : dict.settings.refreshPricesEmpty,
    );
  };

  return (
    <Shell title={dict.settings.categories.currenciesPrices}>
      <SettingsSection title={dict.settings.sections.prefs}>
        <SettingsToggleRow
          title={dict.settings.autoPriceToggle}
          subtitle={dict.settings.autoPriceUpdatesHint}
          value={Boolean(settings.autoPriceUpdates)}
          onValueChange={v => update({ autoPriceUpdates: v })}
          last
        />
      </SettingsSection>
      <PrimaryButton label={dict.settings.refreshPrices} onPress={() => void onRefresh()} />
      <View style={{ height: 12 }} />
      <SettingsSection title={dict.settings.sections.providers}>
        {(['gold', 'silver', 'currency', 'crypto', 'stock'] as const).map((cls, i, arr) => {
          const provider = providerForClass(cls);
          return (
            <SettingsNavRow
              key={cls}
              title={dict.wealth.classes[cls]}
              subtitle={`${dict.settings.provider}: ${provider.id} · ${dict.settings.sourceLive}`}
              onPress={() => {
                appAlert(dict.settings.providerTitle, dict.settings.providerBody);
              }}
              last={i === arr.length - 1}
            />
          );
        })}
      </SettingsSection>
      <SettingsSection title={dict.settings.sections.open}>
        <SettingsNavRow
          title={dict.settings.openWealth}
          onPress={() => navigateRoot(navigation, 'Main', { screen: 'Vault' })}
          last
        />
      </SettingsSection>
      <AppText style={styles.hint}>{dict.settings.pricesHonestHint}</AppText>
    </Shell>
  );
}

export function SettingsInsightsScreen() {
  const dict = t();
  const navigation = useNavigation<Nav>();
  const settings = useSettings();
  const update = useFinanceStore(s => s.updateSettings);
  return (
    <Shell title={dict.settings.categories.insights}>
      <SettingsSection title={dict.settings.sections.prefs}>
        <SettingsToggleRow
          title={dict.settings.insightsEnabled}
          subtitle={dict.settings.insightsEnabledHint}
          value={Boolean(settings.insightsEnabled)}
          onValueChange={v => update({ insightsEnabled: v })}
          last
        />
      </SettingsSection>
      <SettingsSection title={dict.settings.sections.open}>
        <SettingsNavRow
          title={dict.analyticsHub.intel}
          onPress={() =>
            navigateRoot(navigation, 'Main', { screen: 'Analytics', params: { section: 'intel' } })
          }
          last
        />
      </SettingsSection>
    </Shell>
  );
}

export function SettingsNotificationsPrefsScreen() {
  const dict = t();
  const navigation = useNavigation<Nav>();
  const settings = useSettings();
  const update = useFinanceStore(s => s.updateSettings);
  const prefs = settings.notificationPrefs!;

  return (
    <Shell title={dict.settings.categories.notifications}>
      <SettingsSection title={dict.settings.sections.master}>
        <SettingsToggleRow
          title={dict.settings.masterNotifications}
          value={settings.notificationsEnabled}
          onValueChange={v => update({ notificationsEnabled: v })}
          last
        />
      </SettingsSection>
      <SettingsSection title={dict.settings.sections.categories}>
        {(
          [
            ['transactions', dict.settings.notifTx],
            ['assets', dict.settings.notifAssets],
            ['budgets', dict.settings.notifBudgets],
            ['goals', dict.settings.notifGoals],
            ['system', dict.settings.notifSystem],
          ] as const
        ).map(([key, label], i, arr) => (
          <SettingsToggleRow
            key={key}
            title={label}
            value={prefs[key]}
            disabled={!settings.notificationsEnabled}
            onValueChange={v =>
              update({
                notificationPrefs: { ...prefs, [key]: v },
              })
            }
            last={i === arr.length - 1}
          />
        ))}
      </SettingsSection>
      <SettingsSection title={dict.settings.sections.open}>
        <SettingsNavRow
          title={dict.settings.notificationInbox}
          subtitle={dict.settings.notificationInboxHint}
          onPress={() => navigateRoot(navigation, 'Notifications')}
          last
        />
      </SettingsSection>
    </Shell>
  );
}

export function SettingsSecurityScreen() {
  const styles = useThemedStyles(createCategoryStyles);
  const { colors } = useAppTheme();
  const dict = t();
  const navigation = useNavigation<Nav>();
  const snapshot = useFinanceStore(s => s.snapshot);
  const update = useFinanceStore(s => s.updateSettings);
  const unlockVault = useAuthStore(s => s.unlockVault);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const settings = withSettingsDefaults(snapshot.settings);

  const toggleLock = async (v: boolean) => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      if (!v) {
        update({ appLockEnabled: false, biometricUnlock: false });
        await clearPinHash();
        await clearVaultToken();
        unlockVault();
        setPin('');
        return;
      }
      if (!pinLooksValid(pin)) {
        hapticWarn();
        appAlert(dict.profile.pinNeededTitle, dict.profile.pinNeededBody);
        return;
      }
      await storePin(pin);
      if (!(await hasStoredPin())) {
        appAlert(dict.profile.lockErrorTitle, dict.profile.lockErrorBody);
        return;
      }
      update({ appLockEnabled: true, biometricUnlock: false });
      setPin('');
      unlockVault();
      hapticSuccess();
    } catch {
      update({ appLockEnabled: false });
      appAlert(dict.profile.lockErrorTitle, dict.profile.lockErrorBody);
    } finally {
      setBusy(false);
    }
  };

  const toggleBio = async (v: boolean) => {
    if (busy || !settings.appLockEnabled) {
      return;
    }
    setBusy(true);
    try {
      if (!v) {
        await clearVaultToken();
        update({ biometricUnlock: false });
        return;
      }
      if (!(await biometricAvailable())) {
        appAlert(dict.profile.bioUnavailableTitle, dict.profile.bioUnavailableBody);
        update({ biometricUnlock: false });
        return;
      }
      const ok = await enrollVaultToken();
      update({ biometricUnlock: ok });
      if (!ok) {
        appAlert(dict.profile.bioFailedTitle, dict.profile.bioFailedBody);
      } else {
        hapticSuccess();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell title={dict.settings.categories.security}>
      <SettingsSection title={dict.settings.sections.security}>
        <SettingsToggleRow
          title={dict.profile.appLock}
          value={settings.appLockEnabled}
          onValueChange={v => void toggleLock(v)}
          disabled={busy}
        />
        <SettingsToggleRow
          title={dict.profile.biometric}
          value={Boolean(settings.biometricUnlock)}
          onValueChange={v => void toggleBio(v)}
          disabled={busy || !settings.appLockEnabled}
        />
        <SettingsToggleRow
          title={dict.profile.hideBalance}
          value={settings.hideBalances}
          onValueChange={v => update({ hideBalances: v })}
          last
        />
      </SettingsSection>
      <TextInput
        value={pin}
        onChangeText={v => setPin(v.replace(/\D/g, '').slice(0, 6))}
        placeholder={settings.appLockEnabled ? dict.profile.changePin : dict.profile.setPin}
        placeholderTextColor={colors.textMuted}
        keyboardType="number-pad"
        secureTextEntry
        textAlign="right"
        maxLength={6}
        style={styles.input}
      />
      <AppText style={styles.hint}>{dict.profile.pinSetupHint}</AppText>
      {settings.appLockEnabled ? (
        <PrimaryButton
          label={dict.settings.changePinAction}
          onPress={() => {
            if (!pinLooksValid(pin)) {
              hapticWarn();
              appAlert(dict.profile.pinNeededTitle, dict.profile.pinNeededBody);
              return;
            }
            void (async () => {
              try {
                await storePin(pin);
              } catch {
                // The old PIN is still the one in the Keychain; say so instead of "changed".
                hapticWarn();
                appAlert(dict.profile.lockErrorTitle, dict.profile.lockErrorBody);
                return;
              }
              setPin('');
              hapticSuccess();
              appAlert(dict.profile.pinChangedTitle, dict.profile.pinChangedBody);
            })();
          }}
        />
      ) : null}
      <View style={{ height: 12 }} />
      <SettingsSection title={dict.settings.sections.open}>
        <SettingsNavRow
          title={dict.profile.privacy}
          onPress={() => navigateRoot(navigation, 'Privacy')}
          last
        />
      </SettingsSection>
    </Shell>
  );
}

export function SettingsCloudScreen() {
  const styles = useThemedStyles(createCategoryStyles);
  const { colors } = useAppTheme();
  const dict = t();
  const copy = dict.cloud;
  const lastFlush = useFinanceStore(s => s.snapshot.settings.lastCloudFlushAt);
  const pending = useFinanceStore(s => s.snapshot.syncQueue.length);
  const syncQueue = useFinanceStore(s => s.snapshot.syncQueue);
  // Failed uploads stay queued with their error; surface the newest so problems are visible.
  const failedItems = syncQueue.filter(item => item.status === 'failed');
  const latestError = failedItems.reduce<string | undefined>(
    (latest, item) => item.lastError ?? latest,
    undefined,
  );
  const flushCloud = useFinanceStore(s => s.flushCloud);
  const completeCloudSignIn = useFinanceStore(s => s.completeCloudSignIn);
  const cloudStatus = useFinanceStore(s => s.cloudStatus);
  // Set while this phone still belongs to a cloud account; cleared by sign-out.
  const linkedCloudUser = useFinanceStore(s => s.snapshot.settings.cloudUserId);
  const forgetCloudAccount = useFinanceStore(s => s.forgetCloudAccount);
  const restoreFromCloud = useFinanceStore(s => s.restoreFromCloud);
  const [user, setUser] = useState<CloudUser | null>(null);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void getCloudUser().then(u => alive && setUser(u));
    const unsubscribe = onCloudUserChange(u => alive && setUser(u));
    return () => {
      alive = false;
      unsubscribe();
    };
  }, []);

  const run = async (task: () => Promise<void>) => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      await task();
    } finally {
      setBusy(false);
    }
  };

  const send = () =>
    run(async () => {
      if (!emailLooksValid(email)) {
        hapticWarn();
        appAlert(copy.invalidEmail);
        return;
      }
      const result = await sendEmailCode(email);
      if (!result.ok) {
        hapticWarn();
        appAlert(copy.failedTitle, copy.failedBody);
        return;
      }
      setCodeSentTo(email.trim().toLowerCase());
      setCode('');
    });

  const verify = () =>
    run(async () => {
      if (!codeSentTo) {
        return;
      }
      if (code.replace(/\D/g, '').length < 6) {
        hapticWarn();
        appAlert(copy.invalidCode);
        return;
      }
      const result = await verifyEmailCode(codeSentTo, code);
      if (!result.ok) {
        hapticWarn();
        appAlert(copy.failedTitle, copy.failedBody);
        return;
      }
      setCodeSentTo(null);
      setCode('');
      // Restores onto a fresh phone, then uploads everything once; later edits queue themselves.
      void completeCloudSignIn();
      hapticSuccess();
      appAlert(copy.signedInTitle, copy.signedInBody);
    });

  const restore = () =>
    run(async () => {
      const result = await restoreFromCloud();
      if (!result.ok) {
        hapticWarn();
        appAlert(copy.restore, result.error === 'incomplete-transfer' ? copy.restoreIncompleteTransfer : copy.restoreFailed);
        return;
      }
      hapticSuccess();
      const summary =
        result.addedTransactions + result.addedAccounts === 0
          ? copy.restoreNothing
          : interpolate(copy.restoreDone, {
              transactions: toPersianDigits(result.addedTransactions),
              accounts: toPersianDigits(result.addedAccounts),
            });
      appAlert(
        copy.restore,
        result.skipped > 0
          ? `${summary}\n${interpolate(copy.restoreSkipped, {
              n: toPersianDigits(result.skipped),
            })}`
          : summary,
      );
    });

  if (!isSupabaseConfigured()) {
    return (
      <Shell title={copy.title}>
        <AppText style={styles.hint}>{copy.notConfigured}</AppText>
      </Shell>
    );
  }

  if (!user) {
    return (
      <Shell title={copy.title}>
        <AppText style={styles.hint}>{copy.intro}</AppText>
        {linkedCloudUser ? (
          <AppText style={[styles.hint, { color: colors.expense }]}>{copy.sessionExpired}</AppText>
        ) : null}
        {codeSentTo ? (
          <>
            <AppText style={styles.hint}>
              {interpolate(copy.codeSent, { email: codeSentTo })}
            </AppText>
            <TextInput
              value={code}
              onChangeText={setCode}
              placeholder={copy.codePlaceholder}
              placeholderTextColor={colors.textMuted}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              maxLength={8}
              textAlign="center"
              style={styles.input}
            />
            <PrimaryButton label={copy.verify} onPress={() => void verify()} disabled={busy} />
            <SettingsNavRow title={copy.changeEmail} onPress={() => setCodeSentTo(null)} last />
          </>
        ) : (
          <>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder={copy.emailPlaceholder}
              placeholderTextColor={colors.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textAlign="left"
              style={styles.input}
            />
            <PrimaryButton label={copy.sendCode} onPress={() => void send()} disabled={busy} />
          </>
        )}
      </Shell>
    );
  }

  return (
    <Shell title={copy.title}>
      <AppText style={styles.hint}>{`${copy.signedInAs}: ${user.email ?? user.id}`}</AppText>
      <SettingsSection title={dict.settings.sections.sync}>
        <SettingsNavRow
          title={copy.syncNow}
          subtitle={`${
            lastFlush ? toJalaliLabel(lastFlush) : dict.settings.syncNever
          } · ${interpolate(copy.pending, { count: toPersianDigits(pending) })}`}
          onPress={() => void run(flushCloud)}
        />
        <SettingsNavRow
          title={copy.restore}
          subtitle={copy.restoreHint}
          onPress={() => void restore()}
          last
        />
      </SettingsSection>
      {failedItems.length > 0 ? (
        <AppText style={[styles.hint, { color: colors.expense }]} selectable>
          {interpolate(copy.failed, {
            count: toPersianDigits(failedItems.length),
            error: latestError ?? '—',
          })}
        </AppText>
      ) : cloudStatus.lastError ? (
        <AppText style={[styles.hint, { color: colors.expense }]} selectable>
          {interpolate(copy.syncError, { error: cloudStatus.lastError })}
        </AppText>
      ) : null}
      <SettingsSection title={dict.settings.sections.danger}>
        <SettingsNavRow
          title={copy.signOut}
          subtitle={copy.signOutConfirm}
          onPress={() =>
            appAlert(copy.signOut, copy.signOutConfirm, [
              { text: dict.common.cancel, style: 'cancel' },
              {
                text: dict.common.confirm,
                style: 'destructive',
                onPress: () =>
                  void run(async () => {
                    await signOutCloud();
                    forgetCloudAccount();
                  }),
              },
            ])
          }
          last
        />
      </SettingsSection>
      <AppText style={styles.hint}>{copy.notSynced}</AppText>
    </Shell>
  );
}

export function SettingsBackupScreen() {
  const styles = useThemedStyles(createCategoryStyles);
  const dict = t();
  const navigation = useNavigation<Nav>();
  const snapshot = useFinanceStore(s => s.snapshot);
  const flushCloud = useFinanceStore(s => s.flushCloud);
  const settings = withSettingsDefaults(snapshot.settings);
  const cloud = isCloudSyncAvailable();

  return (
    <Shell title={dict.settings.categories.backupSync}>
      {cloud ? (
        <SettingsSection title={dict.settings.sections.sync}>
          <SettingsNavRow
            title={dict.cloud.title}
            subtitle={
              settings.lastCloudFlushAt
                ? `${dict.settings.lastCloudFlush}: ${toJalaliLabel(settings.lastCloudFlushAt)}`
                : dict.cloud.rowHint
            }
            onPress={() => navigateRoot(navigation, 'SettingsCloud')}
            last
          />
        </SettingsSection>
      ) : null}
      <BackupFilePanel />
      {cloud ? (
        <PrimaryButton label={dict.settings.syncNow} onPress={() => void flushCloud()} />
      ) : null}
      <View style={{ height: 12 }} />
      <PrimaryButton
        label={dict.settings.exportCsv}
        onPress={() => navigateRoot(navigation, 'Export')}
      />
      <View style={{ height: 12 }} />
      <SettingsNavRow
        title={dict.settings.categories.dataManagement}
        subtitle={dict.settings.dataDangerHint}
        onPress={() => navigateRoot(navigation, 'SettingsData')}
      />
      <AppText style={styles.hint}>
        {cloud ? dict.settings.backupHonestHint : dict.settings.backupLocalHint}
      </AppText>
    </Shell>
  );
}

export function SettingsDataScreen() {
  const styles = useThemedStyles(createCategoryStyles);
  const dict = t();
  const snapshot = useFinanceStore(s => s.snapshot);
  const update = useFinanceStore(s => s.updateSettings);
  const clearUnknownSms = useFinanceStore(s => s.clearUnknownSms);
  const wipeAllData = useFinanceStore(s => s.wipeAllData);
  const unlockVault = useAuthStore(s => s.unlockVault);

  const clearUnknown = () => {
    appAlert(dict.settings.clearUnknownTitle, dict.settings.clearUnknownBody, [
      { text: dict.common.cancel, style: 'cancel' },
      {
        text: dict.common.confirm,
        style: 'destructive',
        onPress: () => {
          clearUnknownSms();
          hapticSuccess();
        },
      },
    ]);
  };

  return (
    <Shell title={dict.settings.categories.dataManagement}>
      <SettingsSection title={dict.settings.sections.actions}>
        <SettingsNavRow
          title={dict.settings.exportCsv}
          subtitle={`${toPersianDigits(String(snapshot.transactions.length))} ${
            dict.settings.itemUnit
          }`}
          onPress={() => void exportTransactionCsv(snapshot.transactions, snapshot.accounts)}
        />
        <SettingsNavRow
          title={dict.settings.clearUnknown}
          subtitle={`${toPersianDigits(String(snapshot.unknownSms.length))} ${
            dict.settings.itemUnit
          }`}
          onPress={clearUnknown}
        />
        <SettingsNavRow
          title={dict.settings.resetLocks}
          subtitle={dict.settings.resetLocksHint}
          onPress={() => {
            appAlert(dict.settings.resetLocksTitle, dict.settings.resetLocksBody, [
              { text: dict.common.cancel, style: 'cancel' },
              {
                text: dict.common.confirm,
                style: 'destructive',
                onPress: () => {
                  // The lock is turned off below either way; a leftover record is unused.
                  clearPinHash().catch(() => undefined);
                  void clearVaultToken();
                  update({ appLockEnabled: false, biometricUnlock: false });
                  unlockVault();
                  hapticSuccess();
                },
              },
            ]);
          }}
        />
        <SettingsNavRow
          title={dict.settings.wipeAllData}
          subtitle={dict.settings.wipeAllDataHint}
          onPress={() => {
            appAlert(dict.settings.wipeAllDataTitle, dict.settings.wipeAllDataBody, [
              { text: dict.common.cancel, style: 'cancel' },
              {
                text: dict.common.confirm,
                style: 'destructive',
                onPress: () => {
                  void (async () => {
                    await wipeAllData();
                    unlockVault();
                    update({ appLockEnabled: false, biometricUnlock: false });
                    hapticSuccess();
                    appAlert(dict.settings.wipeAllDataDone);
                  })();
                },
              },
            ]);
          }}
          last
        />
      </SettingsSection>
      <AppText style={styles.hint}>{dict.settings.dataDangerHint}</AppText>
    </Shell>
  );
}

export function SettingsAppearanceScreen() {
  const styles = useThemedStyles(createCategoryStyles);
  const dict = t();
  const themePref = useFinanceStore(s => s.snapshot.settings.theme ?? 'dark');
  const accentId = useFinanceStore(s => s.snapshot.settings.accentId ?? 'emerald');
  const reducedMotion = useFinanceStore(s => Boolean(s.snapshot.settings.reducedMotion));
  const moneySound = useFinanceStore(s => s.snapshot.settings.moneySoundEnabled !== false);
  const settings = useSettings();
  const update = useFinanceStore(s => s.updateSettings);
  const { colors, accent } = useAppTheme();

  const setTheme = (id: 'dark' | 'light' | 'system') => {
    if (themePref === id) {
      return;
    }
    // بدون haptic سنگین — لرزش روی بعضی دستگاه‌ها AppState را مختل می‌کند
    update({ theme: id });
  };

  const setAccent = (id: (typeof ACCENT_PRESETS)[number]['id']) => {
    if (accentId === id) {
      return;
    }
    update({ accentId: id });
  };

  return (
    <Shell title={dict.settings.categories.appearance}>
      <SettingsSection title={dict.settings.sections.theme}>
        {(
          [
            ['dark', dict.settings.themeDark],
            ['light', dict.settings.themeLight],
            ['system', dict.settings.themeSystem],
          ] as const
        ).map(([id, label], i, arr) => (
          <SettingsNavRow
            key={id}
            title={label}
            subtitle={themePref === id ? dict.settings.status.active : undefined}
            onPress={() => setTheme(id)}
            last={i === arr.length - 1}
          />
        ))}
      </SettingsSection>

      <SettingsSection title={dict.settings.accentSection}>
        <View style={styles.accentGrid}>
          {ACCENT_PRESETS.map(preset => {
            const selected = accentId === preset.id;
            return (
              <Pressable
                key={preset.id}
                onPress={() => setAccent(preset.id)}
                style={[
                  styles.accentChip,
                  selected && {
                    borderColor: preset.primary,
                    backgroundColor: preset.primaryGlow,
                  },
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected }}>
                <View style={[styles.accentDot, { backgroundColor: preset.primary }]} />
                <AppText style={[styles.accentLabel, selected && { color: colors.primary }]}>
                  {dict.settings.accents[preset.id]}
                </AppText>
              </Pressable>
            );
          })}
        </View>
        <AppText style={styles.hint}>
          {dict.settings.accentHint} ·{' '}
          {dict.settings.accents[(accent.id ?? 'emerald') as keyof typeof dict.settings.accents]}
        </AppText>
      </SettingsSection>

      <SettingsSection title={dict.settings.sections.motion}>
        <SettingsToggleRow
          title={dict.moments.moneySound}
          subtitle={dict.moments.moneySoundHint}
          value={moneySound}
          onValueChange={v => update({ moneySoundEnabled: v })}
        />
        <SettingsToggleRow
          title={dict.profile.reducedMotion}
          value={reducedMotion}
          onValueChange={v => update({ reducedMotion: v })}
          last
        />
      </SettingsSection>

      <SettingsSection title={dict.settings.sections.currency}>
        <SettingsToggleRow
          title={dict.settings.displayAsToman}
          subtitle={dict.settings.displayAsTomanHint}
          value={settings.displayCurrency === 'IRT'}
          onValueChange={v => update({ displayCurrency: v ? 'IRT' : 'IRR' })}
        />
        <SettingsNavRow
          title={dict.settings.calendarJalali}
          subtitle={
            settings.calendar === 'jalali'
              ? dict.settings.status.active
              : dict.settings.calendarGregorian
          }
          onPress={() =>
            update({ calendar: settings.calendar === 'jalali' ? 'gregorian' : 'jalali' })
          }
          last
        />
      </SettingsSection>

      <SettingsSection title={dict.settings.sections.month}>
        <AppText style={styles.hint}>{dict.settings.monthStartHint}</AppText>
        <View style={styles.dayRow}>
          {[1, 15, 21].map(d => (
            <Pressable
              key={d}
              onPress={() => update({ financialMonthStartDay: d })}
              style={[styles.dayChip, settings.financialMonthStartDay === d && styles.dayChipOn]}>
              <AppText
                style={{
                  color: settings.financialMonthStartDay === d ? colors.primary : colors.text,
                }}>
                {toPersianDigits(String(d))}
              </AppText>
            </Pressable>
          ))}
        </View>
      </SettingsSection>

      <SettingsSection title={dict.widget.sectionTitle}>
        <SettingsNavRow
          title={dict.widget.addSmall}
          subtitle={dict.widget.addSmallHint}
          onPress={() => void addWidget(false)}
        />
        <SettingsNavRow
          title={dict.widget.addWide}
          subtitle={dict.widget.addWideHint}
          onPress={() => void addWidget(true)}
          last
        />
      </SettingsSection>

      <AppText style={styles.hint}>{dict.settings.themePartialHint}</AppText>
    </Shell>
  );
}

/** Places a home-screen widget, or explains how to add one by hand. */
async function addWidget(wide: boolean) {
  if (!(await requestWidgetPin(wide))) {
    const dict = t().widget;
    appAlert(dict.manualTitle, dict.manualBody);
  }
}

export function SettingsLanguageScreen() {
  const styles = useThemedStyles(createCategoryStyles);
  const dict = t();
  const settings = useSettings();
  const update = useFinanceStore(s => s.updateSettings);
  return (
    <Shell title={dict.settings.categories.languageRegion}>
      <SettingsSection title={dict.settings.sections.region}>
        <SettingsNavRow
          title={dict.settings.languageFa}
          subtitle={dict.settings.status.active}
          onPress={() => undefined}
        />
        <SettingsToggleRow
          title={dict.settings.displayAsToman}
          subtitle={dict.settings.displayAsTomanHint}
          value={settings.displayCurrency === 'IRT'}
          onValueChange={v => update({ displayCurrency: v ? 'IRT' : 'IRR' })}
        />
      </SettingsSection>
      <SettingsSection title={dict.settings.calendarSection}>
        <SettingsNavRow
          title={dict.settings.calendarJalali}
          subtitle={settings.calendar === 'jalali' ? dict.settings.status.active : undefined}
          onPress={() => {
            update({ calendar: 'jalali' });
            hapticSuccess();
          }}
        />
        <SettingsNavRow
          title={dict.settings.calendarGregorian}
          subtitle={settings.calendar === 'gregorian' ? dict.settings.status.active : undefined}
          onPress={() => {
            update({ calendar: 'gregorian' });
            hapticSuccess();
          }}
          last
        />
      </SettingsSection>
      <AppText style={styles.hint}>{dict.settings.languageHint}</AppText>
    </Shell>
  );
}

export function SettingsDeveloperScreen() {
  const styles = useThemedStyles(createCategoryStyles);
  const dict = t();
  const navigation = useNavigation<Nav>();
  if (!__DEV__) {
    return (
      <Shell title={dict.settings.categories.developer}>
        <AppText style={styles.hint}>{dict.settings.devHidden}</AppText>
      </Shell>
    );
  }
  return (
    <Shell title={dict.settings.categories.developer}>
      <SettingsSection title={dict.settings.sections.devTools}>
        <SettingsNavRow
          title={dict.settings.openParserLab}
          onPress={() => navigateRoot(navigation, 'SmsParserLab')}
        />
        <SettingsNavRow
          title={dict.settings.openSmsTest}
          onPress={() => navigateRoot(navigation, 'SmsTest')}
          last
        />
      </SettingsSection>
      <SettingsSection title="پیش‌نمایش صفحه‌های شروع">
        <SettingsNavRow title="معرفی (Onboarding)" onPress={() => navigateRoot(navigation, 'Onboarding')} />
        <SettingsNavRow title="تنظیم سریع" onPress={() => navigateRoot(navigation, 'QuickSetup')} />
        <SettingsNavRow title="ورود" onPress={() => navigateRoot(navigation, 'Auth')} last />
      </SettingsSection>
    </Shell>
  );
}

export function SettingsSupportScreen() {
  const styles = useThemedStyles(createCategoryStyles);
  const dict = t();
  const navigation = useNavigation<Nav>();
  const crashReportsEnabled = useSettings().crashReportsEnabled;
  const update = useFinanceStore(st => st.updateSettings);
  const downloadUrl = appDownloadUrl();
  return (
    <Shell title={dict.settings.categories.support}>
      <SettingsSection title={dict.settings.sections.help}>
        {downloadUrl ? (
          <SettingsNavRow
            title={dict.settings.inviteFriend}
            onPress={() => void shareAppDownload()}
          />
        ) : null}
        <SettingsNavRow
          title={dict.settings.feedback}
          onPress={() => {
            void Share.share({
              message: dict.settings.feedbackDraft,
              title: dict.settings.feedback,
            });
          }}
        />
        <SettingsNavRow
          title={dict.crash.report}
          subtitle={dict.crash.reportHint}
          onPress={() => {
            const entries = getCrashLog();
            if (entries.length === 0) {
              appAlert(dict.crash.report, dict.crash.reportEmpty);
              return;
            }
            void Share.share({
              message: formatCrashReport(entries, APP_VERSION),
              title: dict.crash.reportShareTitle,
            });
          }}
        />
        <SettingsToggleRow
          title={dict.crash.autoSend}
          subtitle={dict.crash.autoSendHint}
          value={Boolean(crashReportsEnabled)}
          onValueChange={v => update({ crashReportsEnabled: v })}
        />
        <SettingsNavRow
          title={dict.settings.privacyPolicy}
          onPress={() => navigateRoot(navigation, 'Privacy')}
        />
        <SettingsNavRow
          title={dict.settings.categories.about}
          onPress={() => navigateRoot(navigation, 'SettingsAbout')}
          last
        />
      </SettingsSection>
      <AppText style={styles.hint}>{dict.settings.supportHonestHint}</AppText>
    </Shell>
  );
}

export function SettingsAboutScreen() {
  const styles = useThemedStyles(createCategoryStyles);
  const dict = t();
  const navigation = useNavigation<Nav>();
  const { colors } = useAppTheme();
  const downloadUrl = appDownloadUrl();
  const storeName = DISTRIBUTION_CHANNEL === 'bazaar' || DISTRIBUTION_CHANNEL === 'myket'
    ? STORE_NAMES[DISTRIBUTION_CHANNEL]
    : undefined;
  return (
    <Shell title={dict.settings.categories.about}>
      <View style={styles.about}>
        <AppText style={[styles.aboutName, { color: colors.primary }]}>{dict.appName}</AppText>
        <AppText style={styles.aboutMeta}>
          {dict.settings.versionLabel} {toPersianDigits(APP_VERSION)}
        </AppText>
        <AppText style={styles.aboutMeta}>{dict.settings.aboutBody}</AppText>
        <AppText style={[styles.aboutMaker, { color: colors.textSecondary }]}>
          {dict.settings.madeBy}
        </AppText>
      </View>
      <SettingsSection title={dict.settings.sections.help}>
        {downloadUrl ? (
          <SettingsNavRow
            title={storeName ? interpolate(dict.settings.storePage, { store: storeName }) : dict.settings.downloadPage}
            onPress={() => void openAppDownloadPage()}
          />
        ) : null}
        <SettingsNavRow
          title={dict.settings.categories.support}
          onPress={() => navigateRoot(navigation, 'SettingsSupport')}
        />
        {downloadUrl ? (
          <SettingsNavRow
            title={dict.settings.inviteFriend}
            onPress={() => void shareAppDownload()}
            last
          />
        ) : null}
      </SettingsSection>
    </Shell>
  );
}
