import React, { useMemo } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Check, Copy, Landmark, Scale, Tag, Wrench, type LucideIcon } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { appAlert, appToast } from '../../../components/ui/AppAlert';
import { NightCanvas } from '../../../components/ui/NightCanvas';
import { LButton, LCard, LCardHeader, LHeader, LIconTile, LRing, LStatusScrim, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_TYPE, type LapisTone } from '../../../theme/lapis';
import { useFinanceStore } from '../../../store/finance/store';
import { findCrossSourceCandidates } from '../../../engine/duplicate/crossSource';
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
  const { p } = useLapis();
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

  /** SMS that a hand-entered transaction probably already covers (same amount, close in time). */
  const duplicates = useMemo(() => {
    const manual = transactions.filter(tx => tx.source === 'manual');
    const since = Date.now() - 60 * 86400000;
    const out: { sms: (typeof transactions)[number]; manual: (typeof transactions)[number] }[] = [];
    for (const tx of transactions) {
      if (tx.source === 'manual' || Date.parse(tx.transactionDate) < since) continue;
      const twin = findCrossSourceCandidates(manual, tx)[0];
      if (twin) out.push({ sms: tx, manual: twin });
    }
    return out;
  }, [transactions]);
  const uncategorized = useMemo(
    () =>
      transactions
        .filter(tx => tx.direction === 'out' && tx.categoryId === 'other' && Date.now() - Date.parse(tx.transactionDate) < 60 * 86400000)
        .sort((x, y) => y.transactionDate.localeCompare(x.transactionDate)),
    [transactions],
  );
  const monthCategorized = useMemo(() => {
    const key = jalaliDayKey(new Date()).slice(0, 7);
    return transactions.filter(tx => jalaliDayKey(tx.transactionDate).startsWith(key) && tx.categoryId !== 'other').length;
  }, [transactions]);

  const score = Math.max(
    0,
    Math.min(
      100,
      100 -
        gaps.length * 8 -
        Math.min(reviewCount, 10) * 2 -
        Math.min(duplicates.length, 5) * 4 -
        Math.min(uncategorized.length, 10) -
        (scanFailure ? 10 : 0) -
        (health.lastBackupAt && Date.now() - Date.parse(health.lastBackupAt) < 30 * 86400000 ? 0 : 5),
    ),
  );
  const openCount = gaps.length + (reviewCount ? 1 : 0) + (duplicates.length ? 1 : 0) + (uncategorized.length ? 1 : 0);
  const ringColor = needsAttention ? p.warn : allCompared ? p.positive : p.lapis;
  const fmt = (n: number) => toPersianDigits(n);

  const issue = (
    key: string,
    icon: LucideIcon,
    tone: LapisTone,
    title: string,
    sub: string,
    rows: { a: string; b?: string; out?: boolean }[],
    cta?: { label: string; onPress: () => void },
  ) => (
    <LCard key={key} style={{ marginHorizontal: 16, marginTop: 12, gap: 12 }}>
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12 }}>
        <LIconTile icon={icon} tone={tone} size={40} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText style={[LAPIS_TYPE.label, { alignSelf: 'stretch', textAlign: 'right', color: p.ink, fontFamily: LAPIS_FONT.semibold }]}>{title}</AppText>
          <AppText style={[LAPIS_TYPE.caption, { alignSelf: 'stretch', textAlign: 'right', color: p.muted }]}>{sub}</AppText>
        </View>
      </View>
      {rows.length ? (
        <View style={{ backgroundColor: p.tile, borderRadius: 14, paddingHorizontal: 12 }}>
          {rows.map((r, i) => (
            <View key={i} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, minHeight: 40, paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderColor: p.line }}>
              <AppText numberOfLines={2} style={[LAPIS_TYPE.caption, { flex: 1, color: p.text2, textAlign: 'right' }]}>{r.a}</AppText>
              {r.b ? <AppText style={[LAPIS_TYPE.caption, { color: r.out ? p.expense : p.ink, fontFamily: LAPIS_FONT.semibold }]}>{r.b}</AppText> : null}
            </View>
          ))}
        </View>
      ) : null}
      {cta ? <LButton label={cta.label} kind="soft" size="md" onPress={cta.onPress} accessibilityLabel={cta.label} /> : null}
    </LCard>
  );

  const checks = [
    allCompared ? `${fmt(accountHealth.length)} حساب با پیامک بانک هم‌خوانی دارن` : null,
    monthCategorized ? `${fmt(monthCategorized)} تراکنش این ماه دسته دارن` : null,
    health.lastBackupAt ? `آخرین پشتیبان: ${when(health.lastBackupAt)}` : null,
    !reviewCount ? 'پیامکی منتظر بررسی نیست' : null,
  ].filter((x): x is string => Boolean(x));

  return (
    <NightCanvas>
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <LHeader title={dict.health.title} onBack={() => nav.goBack()} />
        <ScrollView contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + 48 }}>
          <LCard style={{ marginHorizontal: 16, flexDirection: 'row-reverse', alignItems: 'center', gap: 16 }}>
            <LRing value={score / 100} size={84} stroke={8} color={ringColor}>
              <View style={{ alignItems: 'center' }}>
                <AppText style={{ fontSize: 24, lineHeight: 32, fontFamily: LAPIS_FONT.bold, color: p.ink }}>{fmt(score)}</AppText>
                <AppText style={[LAPIS_TYPE.micro, { color: p.muted, marginTop: -4 }]}>از ۱۰۰</AppText>
              </View>
            </LRing>
            <View style={{ flex: 1, gap: 4 }}>
              <AppText style={[LAPIS_TYPE.heading, { color: p.ink, textAlign: 'right' }]}>
                {needsAttention ? dict.health.needsLook : allCompared ? dict.health.allGood : dict.health.insufficient}
              </AppText>
              <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>
                {openCount
                  ? `${fmt(openCount)} مورد مونده تا گزارش‌ها کاملاً دقیق بشن.`
                  : interpolate(dict.health.window, { days: BALANCE_LOOKBACK_DAYS })}
              </AppText>
            </View>
          </LCard>

          {gaps.map(gap =>
            issue(
              `gap-${gap.accountId}-${gap.toDate}`,
              Scale,
              'warn',
              interpolate(dict.health.gapTitle, { bank: accountName(gap.accountId) }),
              gapSummary(gap),
              [],
              { label: dict.health.inspectGap, onPress: () => confirmGap(gap) },
            ),
          )}
          {duplicates.length
            ? issue(
                'dup',
                Copy,
                'warn',
                `${fmt(duplicates.length)} تراکنش احتمالاً تکراریه`,
                'هم پیامک اومده، هم دستی ثبت کردی',
                duplicates.slice(0, 2).flatMap(d => [
                  { a: `${d.sms.merchant ?? accountName(d.sms.accountId)} — پیامک`, b: exactAmount(d.sms.amountRial), out: d.sms.direction === 'out' },
                  { a: `${d.manual.merchant ?? dict.categories[d.manual.categoryId]} — دستی`, b: exactAmount(d.manual.amountRial), out: d.manual.direction === 'out' },
                ]),
                { label: 'ثبت دستی رو ببین', onPress: () => nav.navigate('TransactionDetails', { id: duplicates[0].manual.id }) },
              )
            : null}
          {uncategorized.length
            ? issue(
                'cat',
                Tag,
                'brand',
                `${fmt(uncategorized.length)} تراکنش بی‌دسته`,
                'گزارش و بودجه دقیق‌تر می‌شه',
                uncategorized.slice(0, 2).map(tx => ({
                  a: `${tx.merchant ?? dict.categories.other} — ${toJalaliLabel(tx.transactionDate)}`,
                  b: exactAmount(tx.amountRial),
                  out: true,
                })),
                { label: 'دسته‌بندی کن', onPress: () => nav.navigate('TransactionDetails', { id: uncategorized[0].id }) },
              )
            : null}
          {reviewCount
            ? issue('review', Landmark, 'brand', interpolate(dict.health.openReview, { count: reviewCount }), 'پیامک‌هایی که مطمئن نبودیم', [], {
                label: 'بررسی کن',
                onPress: () => nav.navigate('ReviewInbox'),
              })
            : null}

          <LCard style={{ marginHorizontal: 16, marginTop: 12 }}>
            <LCardHeader title="پیامک و پشتیبان" />
            <View style={{ paddingVertical: 8, gap: 2, borderBottomWidth: 1, borderColor: p.line }}>
              <AppText style={[LAPIS_TYPE.label, { color: p.ink, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>{dict.health.lastScan}</AppText>
              <AppText accessibilityLiveRegion="polite" style={[LAPIS_TYPE.caption, { color: scanFailure ? p.warn : p.muted, textAlign: 'right' }]}>
                {scanStatus}
              </AppText>
              {scanFailure && health.lastScanAt ? (
                <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>{when(health.lastScanAt)}</AppText>
              ) : null}
              {settings.smsProcessingEnabled && hasBank && !scanning ? (
                <LButton
                  label={scanFailure === 'permission' ? dict.health.openPermission : dict.health.scanAgain}
                  kind="ghost"
                  size="sm"
                  style={{ alignSelf: 'flex-end' }}
                  onPress={() => {
                    if (scanFailure === 'permission') {
                      void Linking.openSettings().catch(() => appToast(dict.health.scanPermission));
                    } else {
                      void useFinanceStore.getState().runIncrementalSmsSync();
                    }
                  }}
                />
              ) : null}
              {!hasBank && !scanning ? (
                <LButton
                  label={dict.health.connectBank}
                  accessibilityLabel={dict.health.connectBank}
                  kind="ghost"
                  size="sm"
                  style={{ alignSelf: 'flex-end' }}
                  onPress={() => nav.navigate('SmsSetup')}
                />
              ) : null}
            </View>
            <View style={{ paddingVertical: 8, gap: 2, borderBottomWidth: 1, borderColor: p.line }}>
              <AppText style={[LAPIS_TYPE.label, { color: p.ink, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>{dict.health.lastSms}</AppText>
              <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>{when(health.lastSmsAt)}</AppText>
            </View>
            <View style={{ paddingTop: 8, gap: 2 }}>
              <AppText style={[LAPIS_TYPE.label, { color: p.ink, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>{dict.health.backup}</AppText>
              <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>{when(health.lastBackupAt)}</AppText>
              <LButton label={dict.health.openBackup} kind="ghost" size="sm" style={{ alignSelf: 'flex-end' }} onPress={() => nav.navigate('SettingsBackup')} />
            </View>
          </LCard>

          {accountHealth.length ? (
            <LCard style={{ marginHorizontal: 16, marginTop: 12 }}>
              <LCardHeader title="حساب‌ها" />
              {accountHealth.map((item, index) => {
                const ok = item.status === 'matched';
                const bad = item.status === 'gap' || item.status === 'review';
                return (
                  <View key={item.account.id} style={{ flexDirection: 'row-reverse', gap: 10, paddingVertical: 10, borderTopWidth: index ? 1 : 0, borderColor: p.line }}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 8, backgroundColor: ok ? p.positive : bad ? p.warn : p.faint }} />
                    <View style={{ flex: 1, gap: 1 }}>
                      <AppText style={[LAPIS_TYPE.label, { color: p.ink, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>{accountName(item.account.id)}</AppText>
                      <AppText style={[LAPIS_TYPE.caption, { color: p.text2, textAlign: 'right' }]}>
                        {interpolate(dict.health.accountStatus[item.status], { days: BALANCE_FRESHNESS_DAYS })}
                      </AppText>
                      {item.checked ? (
                        <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>
                          {interpolate(dict.health.matchSub, { checked: item.checked, matched: item.matched, reconciled: item.reconciled })}
                        </AppText>
                      ) : null}
                      {item.lastSmsAt ? (
                        <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>
                          {interpolate(dict.health.lastAccountSms, { date: when(item.lastSmsAt) })}
                        </AppText>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </LCard>
          ) : null}

          {corrections.length ? (
            <LCard style={{ marginHorizontal: 16, marginTop: 12 }}>
              <LCardHeader title="اصلاح‌های موجودی" />
              {corrections.map((tx, index) => (
                <View key={tx.id} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: index ? 1 : 0, borderColor: p.line }}>
                  <LIconTile icon={Wrench} size={36} />
                  <View style={{ flex: 1 }}>
                    <AppText style={[LAPIS_TYPE.label, { color: p.ink, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>
                      {interpolate(dict.health.correctedAccount, { bank: accountName(tx.accountId) })}
                    </AppText>
                    <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>
                      {`${exactAmount(tx.amountRial)} — ${toJalaliLabel(tx.transactionDate)}`}
                    </AppText>
                  </View>
                  <LButton
                    label={dict.health.removeFix}
                    kind="ghost"
                    size="sm"
                    onPress={() =>
                      appAlert(dict.health.removeFix, dict.health.removeFixExplain, [
                        { text: dict.common.cancel, style: 'cancel' },
                        { text: dict.transactions.delete, style: 'destructive', onPress: () => removeCorrection(tx.id) },
                      ])
                    }
                  />
                </View>
              ))}
            </LCard>
          ) : null}

          {checks.length ? (
            <LCard style={{ marginHorizontal: 16, marginTop: 12 }}>
              <LCardHeader title="درسته" />
              {checks.map((c, i) => (
                <View key={c} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10, minHeight: 40, borderTopWidth: i ? 1 : 0, borderColor: p.line }}>
                  <Check size={16} color={p.positive} strokeWidth={2.6} />
                  <AppText style={[LAPIS_TYPE.caption, { flex: 1, color: p.text2, textAlign: 'right' }]}>{c}</AppText>
                </View>
              ))}
            </LCard>
          ) : null}

          <AppText style={[LAPIS_TYPE.caption, { color: p.faint, textAlign: 'right', marginHorizontal: 22, marginTop: 14, lineHeight: 20 }]}>{dict.health.note}</AppText>
        </ScrollView>
      </View>
      <LStatusScrim />
    </NightCanvas>
  );
}
