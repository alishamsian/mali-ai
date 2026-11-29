import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CompositeNavigationProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { CalendarClock, Eye, EyeOff, Inbox, Search, TrendingUp, Wallet } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { MoneyText } from '../../../components/ui/MoneyText';
import { PressScale } from '../../../components/ui/PressScale';
import { PrimaryButton } from '../../../components/ui/PrimaryButton';
import { Skeleton } from '../../../components/ui/Skeleton';
import { SwipeTxRow } from '../../../components/lists/SwipeTxRow';
import { categoryIcons } from '../../../components/lists/TransactionRow';
import { useAppTheme } from '../../../theme/ThemeBridge';
import { useThemedStyles } from '../../../theme/useThemedStyles';
import { lapisPalette } from '../../../theme/lapis';
import { useFinanceStore, selectReviewItems } from '../../../store/finance/store';
import { navigateSmsHub } from '../../../app/navigation/smsNavigation';
import type { MainTabParamList, RootStackParamList } from '../../../app/navigation/types';
import { toJalaliWeekdayDate, toTimeLabel } from '../../../utils/dates/jalali';
import {
  formatCompactToman,
  formatTomanFromRial,
  displayUnitLabel,
} from '../../../utils/currency/money';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { t, interpolate } from '../../../i18n';
import { useHomeDues } from '../../obligations/components/DuesSummaryCard';
import { daysLeftLabel } from '../../obligations/format';
import { MonthSpendChart } from '../components/MonthSpendChart';
import { buildDashboardModel } from '../lib/dashboardModel';
import { useCountUp } from '../../../hooks/useCountUp';
import { useReportingDate } from '../../../hooks/useReportingDate';
import { findBalanceGaps } from '../../../engine/reconcile/balanceGaps';
import { Check, ChevronLeft } from 'lucide-react-native';
import type { CategoryId } from '../../../types/finance';

type Nav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'Home'>,
  NativeStackNavigationProp<RootStackParamList>
>;

function greetingKey(hour: number): 'morning' | 'noon' | 'evening' | 'night' {
  return hour < 5
    ? 'night'
    : hour < 12
    ? 'morning'
    : hour < 17
    ? 'noon'
    : hour < 21
    ? 'evening'
    : 'night';
}

/**
 * Home, «لاجورد»: one question first (how much can I spend today?), the month's spend as
 * a line with its forecast, at most two timely notes, two key figures, and today's money.
 */
export function DashboardScreen({ navigation }: { navigation: Nav }) {
  const insets = useSafeAreaInsets();
  const { mode } = useAppTheme();
  const p = lapisPalette(mode);
  const snapshot = useFinanceStore(s => s.snapshot);
  const hydrated = useFinanceStore(s => s.hydrated);
  const toggle = useFinanceStore(s => s.toggleHideBalances);
  const runSmsSync = useFinanceStore(s => s.runIncrementalSmsSync);
  const syncStatus = useFinanceStore(s => s.smsSync.status);
  const dues = useHomeDues();
  const [refreshing, setRefreshing] = useState(false);
  const [chartWidth, setChartWidth] = useState(0);
  const dict = t();
  const {
    accounts,
    transactions,
    settings,
    budgets,
    budgetCategories,
    netWorthHistory,
    installmentPlans,
    cheques,
    debts,
  } = snapshot;
  const now = useReportingDate(transactions);
  const hidden = settings.hideBalances;
  const model = useMemo(
    () =>
      buildDashboardModel(
        {
          accounts,
          transactions,
          settings,
          budgets,
          budgetCategories,
          netWorthHistory,
          installmentPlans,
          cheques,
          debts,
        },
        now,
      ),
    [
      accounts,
      transactions,
      settings,
      budgets,
      budgetCategories,
      netWorthHistory,
      installmentPlans,
      cheques,
      debts,
      now,
    ],
  );
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (settings.smsProcessingEnabled) {
        await runSmsSync();
      }
    } finally {
      setRefreshing(false);
    }
  }, [settings.smsProcessingEnabled, runSmsSync]);
  const onScan = () =>
    settings.smsProcessingEnabled ? void runSmsSync() : navigateSmsHub(navigation, false);

  const card = {
    backgroundColor: p.surface,
    borderRadius: 20,
    shadowColor: '#101840',
    shadowOpacity: mode === 'light' ? 0.06 : 0,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: mode === 'light' ? 2 : 0,
  } as const;
  const styles = useThemedStyles((_c, th) => ({
    root: { flex: 1, backgroundColor: p.bg },
    header: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, paddingHorizontal: 20 },
    brand: {
      width: 40,
      height: 40,
      borderRadius: 14,
      backgroundColor: p.lapis,
      alignItems: 'center',
      justifyContent: 'center',
    },
    brandText: { color: '#FFFFFF', fontSize: 19, fontFamily: th.typography.fontFamily.bold },
    headText: { flex: 1, alignItems: 'flex-end' },
    date: { color: p.muted, fontSize: 12.5 },
    hello: { color: p.ink, fontSize: 17, fontFamily: th.typography.fontFamily.bold },
    iconBtn: {
      ...card,
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    hero: { paddingHorizontal: 20, paddingTop: 24, gap: 2 },
    heroLabel: { color: p.text2, fontSize: 14, textAlign: 'right' },
    heroRow: { flexDirection: 'row-reverse', alignItems: 'baseline', gap: 10 },
    heroAmount: {
      color: p.ink,
      fontSize: 62,
      lineHeight: 78,
      fontFamily: th.typography.fontFamily.bold,
      letterSpacing: -1.5,
    },
    heroUnit: { color: p.text2, fontSize: 16 },
    heroCalm: {
      color: p.ink,
      fontSize: 30,
      lineHeight: 50,
      fontFamily: th.typography.fontFamily.bold,
      textAlign: 'right',
    },
    heroMeta: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
    meta: { color: p.text2, fontSize: 12.5 },
    chartBox: { marginTop: 6 },
    axis: {
      flexDirection: 'row-reverse',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      marginTop: -2,
    },
    axisText: { color: p.muted, fontSize: 11 },
    notes: { flexDirection: 'row-reverse', gap: 8, paddingHorizontal: 16, marginTop: 14 },
    note: {
      ...card,
      flex: 1,
      padding: 12,
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: 10,
    },
    noteIcon: {
      width: 36,
      height: 36,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    noteText: { flex: 1, alignItems: 'flex-end' },
    noteTitle: {
      color: p.ink,
      fontSize: 13.5,
      fontFamily: th.typography.fontFamily.bold,
      textAlign: 'right',
    },
    noteSub: { color: p.muted, fontSize: 11.5, textAlign: 'right' },
    bento: { flexDirection: 'row-reverse', gap: 8, paddingHorizontal: 16, marginTop: 10 },
    tile: { ...card, flex: 1, padding: 14, gap: 3, alignItems: 'flex-end' },
    tileLabel: { color: p.muted, fontSize: 12.5 },
    tileValue: {
      color: p.ink,
      fontSize: 22,
      fontFamily: th.typography.fontFamily.bold,
      alignSelf: 'stretch',
    },
    tileMeta: { fontSize: 11.5, fontFamily: th.typography.fontFamily.semibold },
    tones: {
      flexDirection: 'row-reverse',
      gap: 2,
      height: 5,
      borderRadius: 3,
      overflow: 'hidden',
      alignSelf: 'stretch',
      marginTop: 4,
    },
    section: {
      flexDirection: 'row-reverse',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 20,
      marginTop: 18,
      minHeight: 32,
    },
    sectionTitle: { color: p.ink, fontSize: 16, fontFamily: th.typography.fontFamily.bold },
    link: { color: p.lapis, fontSize: 13.5, fontFamily: th.typography.fontFamily.semibold },
    list: { ...card, marginHorizontal: 16, paddingHorizontal: 14, marginTop: 4 },
    row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, paddingVertical: 11 },
    rowLine: { borderBottomWidth: 1, borderBottomColor: p.line },
    rowIcon: {
      width: 42,
      height: 42,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowText: { flex: 1, alignItems: 'flex-end' },
    rowTitle: {
      color: p.ink,
      fontSize: 14.5,
      fontFamily: th.typography.fontFamily.bold,
      textAlign: 'right',
    },
    rowSub: { color: p.muted, fontSize: 12, textAlign: 'right' },
    rowAmount: { fontSize: 15, fontFamily: th.typography.fontFamily.bold },
    empty: {
      ...card,
      marginHorizontal: 16,
      padding: 20,
      gap: 10,
      alignItems: 'center',
      marginTop: 4,
    },
    emptyTitle: { color: p.ink, fontSize: 15, fontFamily: th.typography.fontFamily.bold },
    emptyBody: { color: p.text2, fontSize: 13, textAlign: 'center', lineHeight: 22 },
    skeleton: { padding: 20, gap: 12 },
    setup: { ...card, marginHorizontal: 16, marginTop: 14, padding: 16, gap: 4 },
    setupHead: {
      flexDirection: 'row-reverse',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 4,
    },
    setupTitle: { color: p.ink, fontSize: 15, fontFamily: th.typography.fontFamily.bold },
    setupCount: { color: p.muted, fontSize: 12 },
    setupRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, minHeight: 44 },
    setupDot: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 1.5,
      borderColor: p.faint,
      alignItems: 'center',
      justifyContent: 'center',
    },
    setupText: { flex: 1, color: p.ink, fontSize: 14, textAlign: 'right' },
    setupDone: { color: p.muted, textDecorationLine: 'line-through' },
  }));

  const money = (rial: number) => (hidden ? '••••' : formatTomanFromRial(rial));
  const hasBudget = model.budgetLimitRial != null && model.remainingRial != null;
  const heroRial = hasBudget ? Math.max(0, model.todayLeftRial) : model.todayRial;
  const heroShown = useCountUp(heroRial);
  const diff = model.todayRial - model.yesterdayRial;
  const review = selectReviewItems(snapshot);
  const reviewCount = review.transactions.length + review.unknown.length;

  type Note = {
    key: string;
    title: string;
    sub: string;
    Icon: typeof Inbox;
    tint: string;
    soft: string;
    go: () => void;
  };
  const notes: Note[] = [];
  const gap = useMemo(
    () => findBalanceGaps(transactions).find(item => snapshot.accounts.some(account => account.id === item.accountId)),
    [snapshot.accounts, transactions],
  );
  if (gap) {
    notes.push({
      key: 'gap',
      title: dict.home.notes.gap,
      sub: dict.home.notes.gapSub,
      Icon: Inbox,
      tint: p.warn,
      soft: p.warnSoft,
      go: () => navigation.navigate('DataHealth'),
    });
  }
  if (reviewCount) {
    notes.push({
      key: 'review',
      title: interpolate(dict.home.notes.review, { n: toPersianDigits(reviewCount) }),
      sub: dict.home.notes.reviewSub,
      Icon: Inbox,
      tint: p.lapis,
      soft: p.lapisSoft,
      go: () => navigation.navigate('ReviewInbox'),
    });
  }
  if (dues[0]) {
    notes.push({
      key: 'due',
      title: `${dues[0].title} · ${daysLeftLabel(dues[0].daysLeft)}`,
      sub: hidden ? '••••' : formatCompactToman(dues[0].amountRial),
      Icon: CalendarClock,
      tint: p.warn,
      soft: p.warnSoft,
      go: () => navigation.navigate('Obligations'),
    });
  }
  const top = model.topCategories[0];
  if (notes.length < 2 && top) {
    notes.push({
      key: 'top',
      title: interpolate(dict.home.notes.topCategory, {
        name: dict.categories[top.id as CategoryId] ?? top.id,
      }),
      sub: interpolate(dict.home.notes.share, {
        pct: toPersianDigits(Math.round(top.share * 100)),
      }),
      Icon: TrendingUp,
      tint: p.lapis,
      soft: p.lapisSoft,
      go: () => navigation.navigate('Analytics', { section: 'recap' }),
    });
  }

  const steps = [
    {
      key: 'sms',
      label: dict.home.setup.sms,
      done: Boolean(settings.smsProcessingEnabled),
      go: () => navigateSmsHub(navigation, false),
    },
    {
      key: 'budget',
      label: dict.home.setup.budget,
      done: model.budgetLimitRial != null,
      go: () => navigation.navigate('Budgets'),
    },
    {
      key: 'dues',
      label: dict.home.setup.dues,
      done: installmentPlans.length + cheques.length + debts.length > 0,
      go: () => navigation.navigate('AddObligation'),
    },
  ];

  if (!hydrated) {
    return (
      <View style={[styles.root, styles.skeleton, { paddingTop: insets.top + 20 }]}>
        <Skeleton height={120} radius={22} />
        <Skeleton height={110} radius={22} />
        <Skeleton height={200} radius={22} />
      </View>
    );
  }
  const name = (snapshot.profile.displayName ?? '').trim();
  const recent = model.recent;
  return (
    <View style={styles.root}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: insets.top + 14,
          paddingBottom: Math.max(insets.bottom, 10) + 110,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing || syncStatus === 'scanning'}
            onRefresh={onRefresh}
            tintColor={p.lapis}
            colors={[p.lapis]}
          />
        }>
        <View style={styles.header}>
          <PressScale
            onPress={() => navigation.navigate('Settings')}
            accessibilityRole="button"
            accessibilityLabel={dict.a11y.settings}
            style={styles.brand}>
            <AppText style={styles.brandText}>{name.charAt(0) || 'پ'}</AppText>
          </PressScale>
          <View style={styles.headText}>
            <AppText style={styles.date}>{toJalaliWeekdayDate(now.toISOString())}</AppText>
            <AppText style={styles.hello} numberOfLines={1}>
              {`${dict.home.greet[greetingKey(now.getHours())]}${name ? `، ${name}` : ''}`}
            </AppText>
          </View>
          <PressScale
            onPress={toggle}
            accessibilityRole="button"
            accessibilityLabel={hidden ? dict.home.showAmounts : dict.home.hideAmounts}
            style={styles.iconBtn}>
            {hidden ? <EyeOff size={19} color={p.ink} /> : <Eye size={19} color={p.ink} />}
          </PressScale>
          <PressScale
            onPress={() => navigation.navigate('Search')}
            accessibilityRole="button"
            accessibilityLabel={dict.search.a11y}
            style={styles.iconBtn}>
            <Search size={19} color={p.ink} />
          </PressScale>
        </View>

        <PressScale
          onPress={() => navigation.navigate('Budgets')}
          accessibilityRole="button"
          accessibilityLabel={hasBudget ? dict.home.canSpendToday : dict.home.setBudget}
          style={styles.hero}>
          <AppText style={styles.heroLabel}>
            {hasBudget ? dict.home.canSpendToday : dict.home.spentToday}
          </AppText>
          {!hasBudget && model.todayRial === 0 && !hidden ? (
            <AppText style={styles.heroCalm}>{dict.home.nothingSpentYet}</AppText>
          ) : (
            <View style={styles.heroRow}>
              <MoneyText style={styles.heroAmount} align="right" minFontScale={0.6}>
                {money(heroShown)}
              </MoneyText>
              <AppText style={styles.heroUnit}>{displayUnitLabel()}</AppText>
            </View>
          )}
          <View style={styles.heroMeta}>
            {!hidden && (model.todayRial > 0 || model.yesterdayRial > 0) ? (
              <AppText
                style={[
                  styles.meta,
                  { color: diff > 0 ? p.warn : p.positive, fontFamily: 'Vazirmatn-Bold' },
                ]}>
                {interpolate(diff > 0 ? dict.home.moreThanYesterday : dict.home.lessThanYesterday, {
                  amount: formatCompactToman(Math.abs(diff)),
                })}
              </AppText>
            ) : null}
            <AppText style={[styles.meta, { color: p.faint }]}>•</AppText>
            <AppText style={styles.meta}>
              {hasBudget
                ? interpolate(dict.home.daysLeft, { n: toPersianDigits(model.daysLeft) })
                : dict.home.setBudgetHint}
            </AppText>
          </View>
        </PressScale>

        {!hidden && model.spendCurve.some(v => v > 0) ? (
          <View style={styles.chartBox} onLayout={e => setChartWidth(e.nativeEvent.layout.width)}>
            <MonthSpendChart
              values={model.spendCurve}
              days={model.monthDays}
              projectedRial={model.projectedRial}
              color={p.lapis}
              forecastColor={p.lapisMid}
              width={chartWidth}
            />
            <View style={styles.axis}>
              <AppText style={styles.axisText}>{dict.home.monthStart}</AppText>
              <AppText style={styles.axisText}>{dict.home.forecast}</AppText>
            </View>
          </View>
        ) : null}

        {steps.some(step => !step.done) ? (
          <View style={styles.setup}>
            <View style={styles.setupHead}>
              <AppText style={styles.setupTitle}>{dict.home.setup.title}</AppText>
              <AppText style={styles.setupCount}>
                {interpolate(dict.home.setup.count, {
                  n: toPersianDigits(steps.filter(step => step.done).length),
                })}
              </AppText>
            </View>
            {steps.map(step => (
              <PressScale
                key={step.key}
                onPress={step.go}
                disabled={step.done}
                accessibilityRole="button"
                style={styles.setupRow}>
                <View
                  style={[
                    styles.setupDot,
                    step.done && { backgroundColor: p.positive, borderColor: p.positive },
                  ]}>
                  {step.done ? <Check size={14} color="#FFFFFF" strokeWidth={3} /> : null}
                </View>
                <AppText style={[styles.setupText, step.done && styles.setupDone]}>
                  {step.label}
                </AppText>
                {step.done ? null : <ChevronLeft size={18} color={p.lapis} />}
              </PressScale>
            ))}
          </View>
        ) : null}

        {notes.length ? (
          <View style={styles.notes}>
            {notes.slice(0, 2).map(note => (
              <PressScale
                key={note.key}
                onPress={note.go}
                accessibilityRole="button"
                style={styles.note}>
                <View style={[styles.noteIcon, { backgroundColor: note.soft }]}>
                  <note.Icon size={17} color={note.tint} />
                </View>
                <View style={styles.noteText}>
                  <AppText style={styles.noteTitle} numberOfLines={1}>
                    {note.title}
                  </AppText>
                  <AppText style={styles.noteSub} numberOfLines={1}>
                    {note.sub}
                  </AppText>
                </View>
              </PressScale>
            ))}
          </View>
        ) : null}

        <View style={styles.bento}>
          <PressScale
            onPress={() => navigation.navigate('Vault')}
            accessibilityRole="button"
            accessibilityLabel={dict.home.openWealth}
            style={styles.tile}>
            <AppText style={styles.tileLabel}>{dict.home.netWorth}</AppText>
            <MoneyText style={styles.tileValue} align="right">
              {hidden ? '••••' : formatCompactToman(model.netWorthRial)}
            </MoneyText>
            {!hidden && model.changePct != null ? (
              <AppText
                style={[styles.tileMeta, { color: model.changePct >= 0 ? p.positive : p.danger }]}>
                {`${model.changePct >= 0 ? '▲' : '▼'} ${toPersianDigits(
                  Math.abs(model.changePct).toFixed(1),
                ).replace('.', '٫')}٪ ${dict.home.vsSameTimeLastMonth}`}
              </AppText>
            ) : (
              <AppText style={[styles.tileMeta, { color: p.muted }]}>
                {interpolate(dict.home.accountsCount, { n: toPersianDigits(accounts.length) })}
              </AppText>
            )}
          </PressScale>
          <PressScale
            onPress={() => navigation.navigate('Analytics', { section: 'recap' })}
            accessibilityRole="button"
            style={styles.tile}>
            <AppText style={styles.tileLabel}>{dict.home.monthExpense}</AppText>
            <MoneyText style={styles.tileValue} align="right">
              {hidden ? '••••' : formatCompactToman(model.month.expenseRial)}
            </MoneyText>
            <View style={styles.tones}>
              {model.topCategories.length ? (
                model.topCategories.map((c, i) => (
                  <View
                    key={c.id}
                    style={{ flex: Math.max(0.04, c.share), backgroundColor: p.tones[i] }}
                  />
                ))
              ) : (
                <View style={{ flex: 1, backgroundColor: p.tile }} />
              )}
            </View>
          </PressScale>
        </View>

        <View style={styles.section}>
          <AppText style={styles.sectionTitle}>{dict.home.recentTransactions}</AppText>
          <PressScale
            onPress={() => navigation.navigate('Transactions')}
            accessibilityRole="button"
            hitSlop={8}>
            <AppText style={styles.link}>{dict.dashboard.seeAll}</AppText>
          </PressScale>
        </View>
        {recent.length ? (
          <View style={styles.list}>
            {recent.map((tx, i) => {
              const Icon = categoryIcons[tx.categoryId as CategoryId] ?? Wallet;
              const incoming = tx.direction === 'in';
              return (
                <SwipeTxRow key={tx.id} tx={tx}>
                  <PressScale
                    onPress={() => navigation.navigate('TransactionDetails', { id: tx.id })}
                    accessibilityRole="button"
                    style={[styles.row, i < recent.length - 1 && styles.rowLine]}>
                    <View
                      style={[
                        styles.rowIcon,
                        { backgroundColor: incoming ? p.positiveSoft : p.tile },
                      ]}>
                      <Icon size={20} color={incoming ? p.positive : p.ink} strokeWidth={1.8} />
                    </View>
                    <View style={styles.rowText}>
                      <AppText style={styles.rowTitle} numberOfLines={1}>
                        {tx.merchant || dict.categories[tx.categoryId as CategoryId] || '—'}
                      </AppText>
                      <AppText style={styles.rowSub} numberOfLines={1}>
                        {`${dict.categories[tx.categoryId as CategoryId] ?? ''} · ${toTimeLabel(
                          tx.transactionDate,
                        )}`}
                      </AppText>
                    </View>
                    <MoneyText style={[styles.rowAmount, { color: incoming ? p.positive : p.ink }]}>
                      {hidden
                        ? '••••'
                        : `${incoming ? '+' : '−'}${formatTomanFromRial(tx.amountRial)}`}
                    </MoneyText>
                  </PressScale>
                </SwipeTxRow>
              );
            })}
          </View>
        ) : (
          <View style={styles.empty}>
            <AppText style={styles.emptyTitle}>{dict.dashboard.emptyTitle}</AppText>
            <AppText style={styles.emptyBody}>{dict.dashboard.emptyBody}</AppText>
            <View style={{ alignSelf: 'stretch' }}>
              <PrimaryButton
                label={
                  settings.smsProcessingEnabled
                    ? dict.dashboard.scanInbox
                    : dict.dashboard.connectSms
                }
                onPress={onScan}
              />
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}
