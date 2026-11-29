import React, { useMemo } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { appAlert, appToast } from '../../../components/ui/AppAlert';
import { NightCanvas } from '../../../components/ui/NightCanvas';
import { GlassPanel } from '../../../components/ui/GlassPanel';
import { PressScale } from '../../../components/ui/PressScale';
import { ScreenHeader } from '../../../components/ui/ScreenHeader';
import { useFinanceStore } from '../../../store/finance/store';
import { useAppTheme } from '../../../theme/ThemeBridge';
import { useThemedStyles } from '../../../theme/useThemedStyles';
import { BALANCE_FRESHNESS_DAYS, dataHealth } from '../../../engine/reconcile/dataHealth';
import { BALANCE_LOOKBACK_DAYS, type BalanceGap } from '../../../engine/reconcile/balanceGaps';
import { formatTomanLabel } from '../../../utils/currency/money';
import { jalaliDayKey, toJalaliLabel, toTimeLabel } from '../../../utils/dates/jalali';
import { interpolate, t } from '../../../i18n';
import { hapticSuccess, hapticWarn } from '../../../utils/haptics';
import { getVerifiedSenderStrings } from '../../sms/senders/verified';
import { toPersianDigits } from '../../../utils/numbers/digits';
import type { RootStackParamList } from '../../../app/navigation/types';

export function DataHealthScreen() {
  const insets = useSafeAreaInsets();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useAppTheme();
  const dict = t();
  const snapshot = useFinanceStore(s => s.snapshot);
  const scanning = useFinanceStore(s => s.smsSync.status === 'scanning');
  const health = useMemo(() => dataHealth(snapshot), [snapshot]);
  const { accountHealth, gaps, reviewCount, scanFailure } = health;
  const { accounts, settings, transactions } = snapshot;
  const hasBank = getVerifiedSenderStrings(settings).length > 0;
  const needsAttention = gaps.length > 0 || reviewCount > 0 || Boolean(scanFailure);
  const allCompared =
    accountHealth.length > 0 && accountHealth.every(item => item.status === 'matched');
  const tone = needsAttention ? colors.warning : allCompared ? colors.income : colors.textSecondary;
  const Icon = needsAttention ? ShieldAlert : allCompared ? ShieldCheck : ShieldQuestion;

  const styles = useThemedStyles((c, th) => ({
    body: { paddingHorizontal: th.spacing.lg, paddingBottom: 60, gap: 14 },
    hero: { padding: 18, flexDirection: 'row-reverse', alignItems: 'center', gap: 14 },
    icon: {
      width: 52,
      height: 52,
      borderRadius: 26,
      alignItems: 'center',
      justifyContent: 'center',
    },
    heroText: { flex: 1, gap: 3 },
    heroTitle: {
      color: c.text,
      fontSize: 18,
      fontFamily: th.typography.fontFamily.bold,
      textAlign: 'right',
    },
    sub: { color: c.textMuted, fontSize: 13, textAlign: 'right', lineHeight: 21 },
    panel: { paddingHorizontal: 16, paddingVertical: 4 },
    row: { minHeight: 56, justifyContent: 'center', paddingVertical: 10, gap: 2 },
    line: { borderBottomWidth: 1, borderBottomColor: c.border },
    title: {
      color: c.text,
      fontSize: 14,
      fontFamily: th.typography.fontFamily.semibold,
      textAlign: 'right',
    },
    action: {
      minHeight: 44,
      alignSelf: 'flex-end',
      justifyContent: 'center',
      paddingHorizontal: 8,
    },
    actionText: { color: c.primary, fontSize: 14, fontFamily: th.typography.fontFamily.semibold },
  }));
  const when = (iso?: string) =>
    iso ? `${toJalaliLabel(iso)} · ${toTimeLabel(iso)}` : dict.health.never;
  const exactAmount = (rial: number) =>
    settings.hideBalances
      ? dict.home.amountHidden
      : formatTomanLabel(Math.abs(rial), {
          displayCurrency: rial % 10 === 0 ? settings.displayCurrency : 'IRR',
        });
  const accountName = (id: string) => {
    const account = accounts.find(item => item.id === id);
    if (!account) return dict.banks.generic;
    return account.cardLast4
      ? interpolate(dict.health.cardName, {
          name: account.name,
          last4: toPersianDigits(account.cardLast4),
        })
      : account.name;
  };
  const gapSummary = (gap: BalanceGap) => {
    const sameDay = jalaliDayKey(gap.fromDate) === jalaliDayKey(gap.toDate);
    return interpolate(gap.gapRial < 0 ? dict.health.gapOut : dict.health.gapIn, {
      amount: exactAmount(gap.gapRial),
      from: sameDay ? when(gap.fromDate) : toJalaliLabel(gap.fromDate),
      to: sameDay ? toTimeLabel(gap.toDate) : toJalaliLabel(gap.toDate),
    });
  };

  const removeCorrection = (id: string) => {
    try {
      useFinanceStore.getState().deleteTransaction(id);
    } catch {
      hapticWarn();
      appAlert(dict.health.removeFixFailed);
    }
  };

  const confirmGap = (gap: BalanceGap) => {
    appAlert(
      interpolate(dict.health.gapTitle, { bank: accountName(gap.accountId) }),
      `${gapSummary(gap)}\n\n${dict.health.fixExplain}`,
      [
        { text: dict.common.cancel, style: 'cancel' },
        {
          text: dict.health.fix,
          onPress: () => {
            try {
              const id = useFinanceStore.getState().reconcileBalanceGap(gap);
              if (!id) {
                appToast(dict.health.gapChanged);
                return;
              }
              hapticSuccess();
              appToast(dict.health.fixDone, {
                label: dict.swipe.undo,
                onPress: () => removeCorrection(id),
              });
            } catch {
              hapticWarn();
              appAlert(dict.health.fixFailed);
            }
          },
        },
      ],
    );
  };

  const corrections = useMemo(
    () =>
      transactions
        .filter(tx => tx.balanceReconciliation)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [transactions],
  );
  const scanStatus = scanning
    ? dict.health.scanning
    : !settings.smsProcessingEnabled
    ? dict.health.scanDisabled
    : !hasBank
    ? dict.health.scanNoBank
    : scanFailure === 'permission'
    ? dict.health.scanPermission
    : scanFailure === 'error'
    ? dict.health.scanFailed
    : when(health.lastScanAt);

  return (
    <NightCanvas>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8 }}>
        <View style={styles.body}>
          <ScreenHeader title={dict.health.title} onBack={() => nav.goBack()} />
          <GlassPanel strong radius={24} style={styles.hero}>
            <View style={[styles.icon, { backgroundColor: `${tone}1F` }]}>
              <Icon size={28} color={tone} />
            </View>
            <View style={styles.heroText}>
              <AppText style={styles.heroTitle}>
                {needsAttention
                  ? dict.health.needsLook
                  : allCompared
                  ? dict.health.allGood
                  : dict.health.insufficient}
              </AppText>
              <AppText style={styles.sub}>
                {interpolate(dict.health.window, { days: BALANCE_LOOKBACK_DAYS })}
              </AppText>
            </View>
          </GlassPanel>
          <GlassPanel radius={22} style={styles.panel}>
            <View style={[styles.row, styles.line]}>
              <AppText style={styles.title}>{dict.health.lastScan}</AppText>
              <AppText accessibilityLiveRegion="polite" style={styles.sub}>
                {scanStatus}
              </AppText>
              {scanFailure && health.lastScanAt ? (
                <AppText style={styles.sub}>{when(health.lastScanAt)}</AppText>
              ) : null}
              {settings.smsProcessingEnabled && hasBank && !scanning ? (
                <PressScale
                  style={styles.action}
                  accessibilityRole="button"
                  onPress={() => {
                    if (scanFailure === 'permission') {
                      void Linking.openSettings().catch(() => appToast(dict.health.scanPermission));
                    } else {
                      void useFinanceStore.getState().runIncrementalSmsSync();
                    }
                  }}>
                  <AppText style={styles.actionText}>
                    {scanFailure === 'permission'
                      ? dict.health.openPermission
                      : dict.health.scanAgain}
                  </AppText>
                </PressScale>
              ) : null}
              {!hasBank && !scanning ? (
                <PressScale
                  style={styles.action}
                  accessibilityRole="button"
                  onPress={() => nav.navigate('SmsSetup')}>
                  <AppText style={styles.actionText}>{dict.health.connectBank}</AppText>
                </PressScale>
              ) : null}
            </View>
            <View style={[styles.row, styles.line]}>
              <AppText style={styles.title}>{dict.health.lastSms}</AppText>
              <AppText style={styles.sub}>{when(health.lastSmsAt)}</AppText>
            </View>
            <View style={styles.row}>
              <AppText style={styles.title}>{dict.health.backup}</AppText>
              <AppText style={styles.sub}>{when(health.lastBackupAt)}</AppText>
              <PressScale
                style={styles.action}
                accessibilityRole="button"
                onPress={() => nav.navigate('SettingsBackup')}>
                <AppText style={styles.actionText}>{dict.health.openBackup}</AppText>
              </PressScale>
            </View>
          </GlassPanel>
          {accountHealth.length ? (
            <GlassPanel radius={22} style={styles.panel}>
              {accountHealth.map((item, index) => (
                <View
                  key={item.account.id}
                  style={[styles.row, index < accountHealth.length - 1 && styles.line]}>
                  <AppText style={styles.title}>{accountName(item.account.id)}</AppText>
                  <AppText style={styles.sub}>
                    {interpolate(dict.health.accountStatus[item.status], {
                      days: BALANCE_FRESHNESS_DAYS,
                    })}
                  </AppText>
                  {item.checked ? (
                    <AppText style={styles.sub}>
                      {interpolate(dict.health.matchSub, {
                        checked: item.checked,
                        matched: item.matched,
                        reconciled: item.reconciled,
                      })}
                    </AppText>
                  ) : null}
                  {item.lastSmsAt ? (
                    <AppText style={styles.sub}>
                      {interpolate(dict.health.lastAccountSms, { date: when(item.lastSmsAt) })}
                    </AppText>
                  ) : null}
                </View>
              ))}
            </GlassPanel>
          ) : null}
          {reviewCount ? (
            <GlassPanel radius={22} style={styles.panel}>
              <PressScale
                style={styles.action}
                accessibilityRole="button"
                onPress={() => nav.navigate('ReviewInbox')}>
                <AppText style={styles.actionText}>
                  {interpolate(dict.health.openReview, { count: reviewCount })}
                </AppText>
              </PressScale>
            </GlassPanel>
          ) : null}
          {gaps.length ? (
            <GlassPanel radius={22} style={styles.panel}>
              {gaps.map((gap, index) => (
                <View
                  key={gap.toTransactionId}
                  style={[styles.row, index < gaps.length - 1 && styles.line]}>
                  <AppText style={styles.title}>
                    {interpolate(dict.health.gapTitle, { bank: accountName(gap.accountId) })}
                  </AppText>
                  <AppText style={styles.sub}>{gapSummary(gap)}</AppText>
                  <PressScale
                    style={styles.action}
                    accessibilityRole="button"
                    onPress={() => confirmGap(gap)}>
                    <AppText style={styles.actionText}>{dict.health.inspectGap}</AppText>
                  </PressScale>
                </View>
              ))}
            </GlassPanel>
          ) : null}
          {corrections.length ? (
            <GlassPanel radius={22} style={styles.panel}>
              {corrections.map((tx, index) => (
                <View
                  key={tx.id}
                  style={[styles.row, index < corrections.length - 1 && styles.line]}>
                  <AppText style={styles.title}>
                    {interpolate(dict.health.correctedAccount, { bank: accountName(tx.accountId) })}
                  </AppText>
                  <AppText style={styles.sub}>
                    {exactAmount(tx.amountRial)} · {toJalaliLabel(tx.transactionDate)}
                  </AppText>
                  <PressScale
                    style={styles.action}
                    accessibilityRole="button"
                    onPress={() =>
                      appAlert(dict.health.removeFix, dict.health.removeFixExplain, [
                        { text: dict.common.cancel, style: 'cancel' },
                        {
                          text: dict.transactions.delete,
                          style: 'destructive',
                          onPress: () => removeCorrection(tx.id),
                        },
                      ])
                    }>
                    <AppText style={styles.actionText}>{dict.health.removeFix}</AppText>
                  </PressScale>
                </View>
              ))}
            </GlassPanel>
          ) : null}
          <AppText style={styles.sub}>{dict.health.note}</AppText>
        </View>
      </ScrollView>
    </NightCanvas>
  );
}
