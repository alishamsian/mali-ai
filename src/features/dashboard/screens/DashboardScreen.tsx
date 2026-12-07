import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CompositeNavigationProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import {
  CalendarClock,
  Check,
  CircleCheck,
  Eye,
  EyeOff,
  Flame,
  Inbox,
  Landmark,
  Search,
  Bell,
  Sparkles,
  Target,
  ReceiptText,
  Wallet,
  X,
} from 'lucide-react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { LCardHeader, LStatusScrim } from '../../../components/lapis/Lapis';
import { LEmptyState, LSetupChecklist, type SetupStep } from '../../../components/lapis/LEmptyState';
import { isGuestFingerprint } from '../../../database/seed/guestPreview';
import { QuickActions } from '../components/QuickActions';
import { AskCard } from '../../assistant/components/AskCard';
import { AppText } from '../../../components/ui/AppText';
import { MoneyText } from '../../../components/ui/MoneyText';
import { PressScale } from '../../../components/ui/PressScale';
import { Skeleton } from '../../../components/ui/Skeleton';
import { SwipeTxRow } from '../../../components/lists/SwipeTxRow';
import { categoryIcons } from '../../../components/lists/TransactionRow';
import { useAppTheme } from '../../../theme/ThemeBridge';
import { useThemedStyles } from '../../../theme/useThemedStyles';
import { LAPIS_RADIUS, lapisPalette, lapisShadow } from '../../../theme/lapis';
import { useFinanceStore, selectReviewItems } from '../../../store/finance/store';
import { navigateSmsHub } from '../../../app/navigation/smsNavigation';
import type { MainTabParamList, RootStackParamList } from '../../../app/navigation/types';
import { toJalaliMonthYear, toJalaliWeekdayDate, toTimeLabel } from '../../../utils/dates/jalali';
import {
  formatCompactToman,
  formatTomanFromRial,
  displayUnitLabel,
} from '../../../utils/currency/money';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { t, interpolate } from '../../../i18n';
import { useHomeDues } from '../../obligations/components/DuesSummaryCard';
import { daysLeftLabel } from '../../obligations/format';
import { GrowBar, ProgressRing } from '../components/HomeParts';
import { BalanceCard, type BalanceView } from '../components/BalanceCard';
import type { DueItem } from '../../../engine/obligations/dues';
import { hapticSuccess, hapticTap } from '../../../utils/haptics';
import { appToast } from '../../../components/ui/AppAlert';
import { flowKindForTransaction } from '../../../components/ui/FlowAmount';
import { buildDashboardModel } from '../lib/dashboardModel';
import { useCountUp } from '../../../hooks/useCountUp';
import { useReportingDate } from '../../../hooks/useReportingDate';
import { findBalanceGaps } from '../../../engine/reconcile/balanceGaps';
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
  const applyGoalAutoDeposits = useFinanceStore(s => s.applyGoalAutoDeposits);
  // A new month adds the goals' automatic deposits once the data is loaded.
  useEffect(() => {
    if (hydrated) {
      applyGoalAutoDeposits();
    }
  }, [hydrated, applyGoalAutoDeposits]);
  const toggle = useFinanceStore(s => s.toggleHideBalances);
  const runSmsSync = useFinanceStore(s => s.runIncrementalSmsSync);
  const syncStatus = useFinanceStore(s => s.smsSync.status);
  const dues = useHomeDues();
  const [refreshing, setRefreshing] = useState(false);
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
    borderRadius: LAPIS_RADIUS.card,
    ...lapisShadow(mode),
  } as const;
  const styles = useThemedStyles((_c, th) => {
    const bold = th.typography.fontFamily.bold;
    const row = { flexDirection: 'row-reverse', alignItems: 'center' } as const;
    return {
      root: { flex: 1, backgroundColor: p.bg },
      header: { ...row, gap: 12, paddingHorizontal: 20, marginBottom: 18 },
      avatar: {
        width: 44,
        height: 44,
        borderRadius: LAPIS_RADIUS.tile,
        backgroundColor: p.lapisSoft,
        alignItems: 'center',
        justifyContent: 'center',
      },
      avatarText: { color: p.lapis, fontSize: 18, fontFamily: bold },
      headText: { flex: 1, alignItems: 'flex-end' },
      hello: { color: p.ink, fontSize: 16, fontFamily: bold },
      date: { color: p.muted, fontSize: 12 },
      iconBtn: {
        ...card,
        width: 44,
        height: 44,
        borderRadius: LAPIS_RADIUS.tile,
        alignItems: 'center',
        justifyContent: 'center',
      },
      hero: {
        marginHorizontal: 16,
        marginBottom: 12,
        borderRadius: LAPIS_RADIUS.card,
        padding: 16,
        paddingBottom: 12,
        backgroundColor: p.lapis,
        overflow: 'hidden',
      },
      heroLabel: { color: '#FFFFFFCC', fontSize: 12.5, textAlign: 'right' },
      heroRow: { ...row, alignItems: 'flex-end', gap: 6 },
      heroAmount: {
        color: '#FFFFFF',
        fontSize: 34,
        lineHeight: 48,
        fontFamily: bold,
        letterSpacing: -0.5,
      },
      heroUnit: { color: '#FFFFFFCC', fontSize: 13 },
      pill: {
        alignSelf: 'flex-end',
        backgroundColor: '#FFFFFF2E',
        borderRadius: 99,
        paddingHorizontal: 9,
        paddingVertical: 2,
        marginBottom: 12,
      },
      pillText: { color: '#FFFFFF', fontSize: 11.5, fontFamily: th.typography.fontFamily.semibold },
      chips: { flexDirection: 'row-reverse', gap: 6 },
      chip: {
        backgroundColor: '#FFFFFF24',
        borderRadius: LAPIS_RADIUS.pill,
        paddingHorizontal: 10,
        paddingVertical: 7,
      },
      chipText: { color: '#FFFFFF', fontSize: 11.5 },
      insight: {
        ...row,
        gap: 12,
        marginHorizontal: 16,
        marginBottom: 12,
        borderRadius: LAPIS_RADIUS.card,
        padding: 12,
        backgroundColor: p.lapisSoft,
      },
      insightIcon: {
        width: 36,
        height: 36,
        borderRadius: LAPIS_RADIUS.icon,
        backgroundColor: p.surface,
        alignItems: 'center',
        justifyContent: 'center',
      },
      insightText: { flex: 1, color: p.lapis, fontSize: 12.5, lineHeight: 21, textAlign: 'right' },
      card: { ...card, marginHorizontal: 16, marginBottom: 12, padding: 16 },
      between: { ...row, justifyContent: 'space-between' },
      muted: { color: p.muted, fontSize: 12, textAlign: 'right' },
      big: { color: p.ink, fontSize: 26, lineHeight: 38, fontFamily: bold },
      unit: { color: p.muted, fontSize: 12, marginBottom: 6 },
      ringText: { color: p.ink, fontSize: 13, fontFamily: bold },
      divider: { borderTopWidth: 1, borderTopColor: p.line, marginTop: 12, paddingTop: 10 },
      streak: { color: p.ink, fontSize: 12.5, fontFamily: th.typography.fontFamily.semibold },
      week: { flexDirection: 'row-reverse', justifyContent: 'space-between', marginTop: 8 },
      day: { alignItems: 'center', gap: 3 },
      dot: {
        width: 28,
        height: 28,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
      },
      dayText: { color: p.muted, fontSize: 10.5 },
      flowLabel: { color: p.ink, fontSize: 13 },
      flowValue: { color: p.ink, fontSize: 13.5, fontFamily: bold },
      delta: { fontSize: 11, fontFamily: th.typography.fontFamily.semibold },
      task: { ...row, gap: 10, paddingVertical: 10 },
      line: { borderBottomWidth: 1, borderBottomColor: p.line },
      taskIcon: {
        width: 36,
        height: 36,
        borderRadius: LAPIS_RADIUS.icon,
        alignItems: 'center',
        justifyContent: 'center',
      },
      taskText: { flex: 1, alignItems: 'flex-end' },
      taskTitle: {
        color: p.ink,
        fontSize: 13.5,
        fontFamily: th.typography.fontFamily.semibold,
        textAlign: 'right',
      },
      action: { borderRadius: LAPIS_RADIUS.pill, paddingHorizontal: 11, paddingVertical: 6 },
      actionText: { fontSize: 11.5, fontFamily: th.typography.fontFamily.semibold },
      badge: {
        backgroundColor: p.warn,
        borderRadius: 99,
        minWidth: 20,
        paddingHorizontal: 6,
        alignItems: 'center',
      },
      badgeText: { color: '#FFFFFF', fontSize: 11, fontFamily: bold },
      clear: { ...row, gap: 8, justifyContent: 'center', paddingVertical: 4 },
      clearText: { color: p.positive, fontSize: 13, fontFamily: th.typography.fontFamily.semibold },
      link: { color: p.lapis, fontSize: 13, fontFamily: th.typography.fontFamily.semibold },
      list: {
        ...card,
        marginHorizontal: 16,
        paddingHorizontal: 16,
        paddingTop: 16,
        paddingBottom: 4,
      },
      txRow: { ...row, gap: 12, minHeight: 56, paddingVertical: 10 },
      rowIcon: {
        width: 36,
        height: 36,
        borderRadius: LAPIS_RADIUS.icon,
        alignItems: 'center',
        justifyContent: 'center',
      },
      rowText: { flex: 1, alignItems: 'flex-end' },
      rowTitle: { color: p.ink, fontSize: 14, fontFamily: bold, textAlign: 'right' },
      rowSub: { color: p.muted, fontSize: 12, textAlign: 'right' },
      rowAmount: { fontSize: 14.5, fontFamily: bold },
      empty: { ...card, marginHorizontal: 16, padding: 16, gap: 10, alignItems: 'center' },
      emptyTitle: { color: p.ink, fontSize: 15, fontFamily: bold },
      emptyBody: { color: p.text2, fontSize: 13, textAlign: 'center', lineHeight: 22 },
      skeleton: { padding: 20, gap: 12 },
    };
  });

  const v = dict.home.v2;
  const goals = useFinanceStore(s => s.snapshot.goals);
  const markInstallmentPaid = useFinanceStore(s => s.markInstallmentPaid);
  const setChequeStatus = useFinanceStore(s => s.setChequeStatus);
  const settleDebt = useFinanceStore(s => s.settleDebt);
  const mask = '••••';
  const compact = (rial: number) => (hidden ? mask : formatCompactToman(rial));
  const hasBudget = model.budgetLimitRial != null && model.remainingRial != null;
  const leftShown = useCountUp(Math.max(0, model.todayLeftRial));
  const review = selectReviewItems(snapshot);
  const ownTxCount = useMemo(() => transactions.filter(tx => !isGuestFingerprint(tx.fingerprint, tx.id)).length, [transactions]);
  const setupSteps: SetupStep[] = [
    { key: 'account', title: 'یه حساب بانکی اضافه کن', sub: 'تا موجودی همهٔ کارت‌هات یه‌جا دیده بشه', done: accounts.length > 0, onPress: () => navigation.navigate('SettingsAccounts') },
    { key: 'sms', title: 'پیامک بانک رو روشن کن', sub: 'خرج و درآمدها خودشون ثبت می‌شن', done: settings.smsProcessingEnabled, onPress: onScan },
    { key: 'tx', title: 'اولین تراکنش رو ثبت کن', sub: 'دستی یا با صدا، کمتر از ده ثانیه', done: ownTxCount > 0, onPress: () => navigation.navigate('AddTransaction', { mode: 'expense' }) },
    { key: 'budget', title: 'یه بودجهٔ ماهانه بذار', sub: 'تا بدونی هر روز چقدر می‌تونی خرج کنی', done: hasBudget, onPress: () => navigation.navigate('Plan', { section: 'budgets' }) },
  ];
  const showSetup = ownTxCount < 30 && setupSteps.some(step => !step.done);
  const reviewCount = review.transactions.length + review.unknown.length;
  const gap = useMemo(
    () =>
      findBalanceGaps(transactions).find(item =>
        snapshot.accounts.some(account => account.id === item.accountId),
      ),
    [snapshot.accounts, transactions],
  );
  const pctText = (n: number) => toPersianDigits(Math.round(Math.abs(n)));
  const top = model.topCategories[0];
  const topName = top ? dict.categories[top.id as CategoryId] ?? top.id : '';
  const insight =
    model.month.expenseRial > 0 && model.expensePct != null && model.expensePct <= -3
      ? interpolate(v.less, { pct: pctText(model.expensePct) })
      : model.month.expenseRial > 0 && model.expensePct != null && model.expensePct >= 3 && top
      ? interpolate(v.more, { pct: pctText(model.expensePct), name: topName })
      : top && model.topCategories.length > 1
      ? interpolate(v.top, { name: topName, pct: pctText(top.share * 100) })
      : null;
  const goal = goals
    .filter(g => g.targetRial > 0 && g.savedRial < g.targetRial)
    .sort((a, b) => b.savedRial / b.targetRial - a.savedRial / a.targetRial)[0];
  const savedRial = model.month.incomeRial - model.month.expenseRial;
  const flowMax = Math.max(1, model.month.incomeRial, model.month.expenseRial);
  const weekdays = v.weekdays.split('،');
  const shortName = (name: string) =>
    name
      .replace(/^\s*(بانک|بانك|موسسه|مؤسسه)\s+/, '')
      .trim()
      .split(/\s+/)[0] || name;
  const balanceViews: BalanceView[] = [
    {
      key: 'total',
      chip: 'همه',
      label: v.total,
      rial: model.accountsTotalRial,
      sub:
        model.changeRial != null && model.changeRial !== 0
          ? `${model.changeRial > 0 ? '▲' : '▼'} ${interpolate(
              model.changeRial > 0 ? v.up : v.down,
              {
                amount: formatCompactToman(Math.abs(model.changeRial)),
              },
            )}`
          : interpolate(dict.home.accountsCount, { n: toPersianDigits(accounts.length) }),
      subHidden: interpolate(dict.home.accountsCount, { n: toPersianDigits(accounts.length) }),
    },
    // One chip per account (largest three), each with its own 31-day wave.
    ...model.topAccounts
      .filter(acc => accounts.find(a => a.id === acc.id)?.kind !== 'asset')
      .slice(0, 3)
      .map(acc => {
        const offsets = model.accountOffsets[acc.id];
        const change = offsets ? -offsets[0] : 0;
        const kind = accounts.find(a => a.id === acc.id)?.kind;
        return {
          key: acc.id,
          chip: kind === 'cash' ? 'نقد' : shortName(acc.name),
          label: acc.name,
          rial: acc.rial,
          offsets: offsets ?? new Array<number>(31).fill(0),
          sub: change
            ? `${change > 0 ? '▲' : '▼'} ${formatCompactToman(Math.abs(change))} ${
                change > 0 ? 'بیشتر' : 'کمتر'
              } از ۳۰ روز پیش`
            : 'بدون تغییر در ۳۰ روز اخیر',
          subHidden: acc.name,
        };
      }),
  ];
  const monthName = toJalaliMonthYear(new Date().toISOString()).split(' ')[0];
  // A new bank SMS while Home is open: the figure rolls and a short chip names the cause.
  const [live, setLive] = useState<{ key: string; text: string } | null>(null);
  const lastTotal = useRef<number | null>(null);
  const latest = model.recent[0];
  useEffect(() => {
    const before = lastTotal.current;
    lastTotal.current = model.accountsTotalRial;
    if (before == null || before === model.accountsTotalRial || !latest || hidden) {
      return;
    }
    const incoming = latest.direction === 'in';
    setLive({
      key: `${latest.id}:${model.accountsTotalRial}`,
      text: `${incoming ? '+' : '−'}${formatCompactToman(latest.amountRial)}${
        latest.merchant ? ` · ${latest.merchant}` : ''
      }`,
    });
  }, [model.accountsTotalRial, latest, hidden]);
  useEffect(() => {
    if (!live) {
      return;
    }
    const timer = setTimeout(() => setLive(null), 2800);
    return () => clearTimeout(timer);
  }, [live]);

  const finishDue = (due: DueItem) => {
    if (due.kind === 'installment' && due.index != null) {
      markInstallmentPaid(due.refId, due.index);
    } else if (due.kind === 'cheque') {
      setChequeStatus(due.refId, 'cleared');
    } else if (due.kind === 'debt') {
      settleDebt(due.refId, due.amountRial);
    }
    hapticSuccess();
    appToast(interpolate(v.done, { title: due.title }));
  };
  type Task = {
    key: string;
    title: string;
    sub: string;
    Icon: typeof Inbox;
    tint: string;
    soft: string;
    action: string;
    primary: boolean;
    run: () => void;
  };
  const tasks: Task[] = [];
  if (gap) {
    tasks.push({
      key: 'gap',
      title: dict.home.notes.gap,
      sub: dict.home.notes.gapSub,
      Icon: Inbox,
      tint: p.warn,
      soft: p.warnSoft,
      action: v.open,
      primary: false,
      run: () => navigation.navigate('DataHealth'),
    });
  }
  dues.slice(0, 2).forEach(due => {
    tasks.push({
      key: due.key,
      title: `${due.title} — ${compact(due.amountRial)}`,
      sub: daysLeftLabel(due.daysLeft),
      Icon: due.kind === 'installment' ? Landmark : CalendarClock,
      tint: due.daysLeft <= 3 ? p.warn : p.ink,
      soft: due.daysLeft <= 3 ? p.warnSoft : p.tile,
      action: due.flow === 'in' ? v.received : v.paid,
      primary: due.daysLeft <= 7,
      run: () => finishDue(due),
    });
  });
  if (reviewCount) {
    tasks.push({
      key: 'review',
      title: interpolate(dict.home.notes.review, { n: toPersianDigits(reviewCount) }),
      sub: dict.home.notes.reviewSub,
      Icon: Inbox,
      tint: p.lapis,
      soft: p.lapisSoft,
      action: v.review,
      primary: true,
      run: () => navigation.navigate('ReviewInbox'),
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
      done: hasBudget,
      go: () => navigation.navigate('Plan', { section: 'budgets' }),
    },
    {
      key: 'dues',
      label: dict.home.setup.dues,
      done: installmentPlans.length + cheques.length + debts.length > 0,
      go: () => navigation.navigate('AddObligation'),
    },
  ];
  steps
    .filter(step => !step.done)
    .forEach(step =>
      tasks.push({
        key: step.key,
        title: step.label,
        sub: dict.home.setup.title,
        Icon: Sparkles,
        tint: p.lapis,
        soft: p.lapisSoft,
        action: v.open,
        primary: false,
        run: step.go,
      }),
    );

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
  const deltaColor = (pct: number | null, goodWhenUp: boolean) =>
    pct == null ? p.muted : pct >= 0 === goodWhenUp ? p.positive : p.warn;
  const deltaText = (pct: number | null) =>
    pct == null ? '' : `${pct >= 0 ? '▲' : '▼'} ${pctText(pct)}٪`;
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
            style={styles.avatar}>
            <AppText style={styles.avatarText}>{name.charAt(0) || 'پ'}</AppText>
          </PressScale>
          <View style={styles.headText}>
            <AppText style={styles.hello} numberOfLines={1}>
              {`${dict.home.greet[greetingKey(now.getHours())]}${name ? ` ${name}` : ''}`}
            </AppText>
            <AppText style={styles.date}>{toJalaliWeekdayDate(now.toISOString())}</AppText>
          </View>
          <PressScale
            onPress={() => {
              hapticTap();
              toggle();
            }}
            accessibilityRole="button"
            accessibilityLabel={hidden ? dict.home.showAmounts : dict.home.hideAmounts}
            style={styles.iconBtn}>
            {hidden ? <EyeOff size={19} color={p.ink} /> : <Eye size={19} color={p.ink} />}
          </PressScale>
          <PressScale
            onPress={() => navigation.navigate('Notifications')}
            accessibilityRole="button"
            accessibilityLabel={reviewCount ? `اعلان‌ها، ${toPersianDigits(reviewCount)} مورد تازه` : 'اعلان‌ها'}
            style={styles.iconBtn}>
            <Bell size={19} color={p.ink} />
            {reviewCount ? (
              <View style={{ position: 'absolute', top: 10, right: 11, width: 8, height: 8, borderRadius: 4, backgroundColor: p.expense, borderWidth: 1.5, borderColor: p.surface }} />
            ) : null}
          </PressScale>
          <PressScale
            onPress={() => navigation.navigate('Search')}
            accessibilityRole="button"
            accessibilityLabel={dict.search.a11y}
            style={styles.iconBtn}>
            <Search size={19} color={p.ink} />
          </PressScale>
        </View>

        <BalanceCard
          views={balanceViews}
          offsets={model.balanceOffsets}
          startMs={model.seriesStartMs}
          hidden={hidden}
          color={mode === 'dark' ? '#3B47D1' : p.lapis}
          unit={displayUnitLabel()}
          totalCompact={formatCompactToman(model.accountsTotalRial)}
          totalLabel={v.total}
          todayLabel={v.today}
          daysAgo={n => interpolate(v.daysAgo, { n: toPersianDigits(n) })}
          sinceThen={d =>
            interpolate(d >= 0 ? v.sinceUp : v.sinceDown, {
              amount: formatCompactToman(Math.abs(d)),
            })
          }
          formatFull={formatTomanFromRial}
          dateLabel={ms => toJalaliWeekdayDate(new Date(ms).toISOString())}
          live={live}
          onOpen={() => navigation.navigate('Vault')}
          openLabel={dict.home.openWealth}
          split={{
            incomeLabel: `${dict.dashboard.income} ${monthName}`,
            income: `+${formatCompactToman(model.month.incomeRial)}`,
            expenseLabel: `خرج ${monthName}`,
            expense: `−${formatCompactToman(model.month.expenseRial)}`,
            onPress: () => navigation.navigate('Analytics', { section: 'recap' }),
          }}
        />

        <QuickActions
          onAdd={() => navigation.navigate('AddTransaction', { mode: 'expense' })}
          onSms={() => navigation.navigate('ReviewInbox')}
          onBudget={() => navigation.navigate('Plan', { section: 'budgets' })}
          onReport={() => navigation.navigate('Analytics', { section: 'recap' })}
          smsCount={reviewCount}
        />

        <AskCard onPress={() => navigation.navigate('Assistant')} />

        {showSetup ? (
          <LSetupChecklist title="چند قدم تا یه پولت کامل" steps={setupSteps} style={{ marginHorizontal: 16, marginBottom: 14 }} />
        ) : null}

        {insight && !hidden ? (
          <PressScale
            onPress={() => navigation.navigate('Analytics', { section: 'recap' })}
            accessibilityRole="button"
            style={styles.insight}>
            <View style={styles.insightIcon}>
              <Sparkles size={17} color={p.lapis} />
            </View>
            <AppText style={styles.insightText}>{insight}</AppText>
          </PressScale>
        ) : null}

        {hasBudget ? (
          <PressScale
            onPress={() => navigation.navigate('Plan', { section: 'budgets' })}
            accessibilityRole="button"
            accessibilityLabel={v.canSpend}
            style={styles.card}>
            <LCardHeader title={v.today} />
            <View style={styles.between}>
              <View style={{ flex: 1, alignItems: 'flex-end' }}>
                <AppText style={styles.muted}>{v.canSpend}</AppText>
                <View style={styles.heroRow}>
                  <MoneyText style={styles.big} align="right">
                    {hidden ? mask : formatTomanFromRial(leftShown)}
                  </MoneyText>
                  <AppText style={styles.unit}>{displayUnitLabel()}</AppText>
                </View>
                <AppText style={[styles.muted, model.todayLeftRial < 0 && { color: p.warn }]}>
                  {interpolate(model.todayLeftRial < 0 ? v.over : v.ofShare, {
                    amount: compact(
                      model.todayLeftRial < 0 ? -model.todayLeftRial : model.todayShareRial,
                    ),
                  })}
                </AppText>
              </View>
              <ProgressRing
                value={
                  model.todayShareRial > 0
                    ? Math.max(0, model.todayLeftRial) / model.todayShareRial
                    : 0
                }
                color={model.todayLeftRial < 0 ? p.warn : p.lapis}
                track={p.tile}>
                <AppText style={styles.ringText}>
                  {`${toPersianDigits(
                    Math.round(
                      (model.todayShareRial > 0
                        ? Math.max(0, model.todayLeftRial) / model.todayShareRial
                        : 0) * 100,
                    ),
                  )}٪`}
                </AppText>
              </ProgressRing>
            </View>
            <View style={styles.divider}>
              <View style={styles.between}>
                <View style={[styles.heroRow, { alignItems: 'center' }]}>
                  <Flame size={15} color={p.warn} />
                  <AppText style={styles.streak}>
                    {model.streak
                      ? interpolate(v.streak, { n: toPersianDigits(model.streak) })
                      : v.streakStart}
                  </AppText>
                </View>
                {model.bestStreak > model.streak ? (
                  <AppText style={styles.muted}>
                    {interpolate(v.best, { n: toPersianDigits(model.bestStreak) })}
                  </AppText>
                ) : null}
              </View>
              <View style={styles.week}>
                {model.week.map((day, i) => {
                  const status = model.weekStatus[i];
                  const bg =
                    status === 'under' ? p.lapis : status === 'over' ? p.warnSoft : p.surface;
                  return (
                    <View key={day.key} style={styles.day}>
                      <View
                        style={[
                          styles.dot,
                          { backgroundColor: bg },
                          status === 'today' && {
                            borderWidth: 2,
                            borderColor: p.lapis,
                            borderStyle: 'dashed',
                          },
                        ]}>
                        {status === 'under' ? (
                          <Check size={14} color="#FFFFFF" strokeWidth={3} />
                        ) : status === 'over' ? (
                          <X size={13} color={p.warn} strokeWidth={3} />
                        ) : null}
                      </View>
                      <AppText style={styles.dayText}>
                        {weekdays[new Date(day.date).getDay()]}
                      </AppText>
                    </View>
                  );
                })}
              </View>
            </View>
          </PressScale>
        ) : (
          <PressScale
            onPress={() => navigation.navigate('Plan', { section: 'budgets' })}
            accessibilityRole="button"
            accessibilityLabel={dict.home.setBudget}
            style={styles.card}>
            <LCardHeader title={v.today} />
            <AppText style={styles.muted}>{dict.home.spentToday}</AppText>
            {model.todayRial === 0 && !hidden ? (
              <AppText style={[styles.big, { fontSize: 20, textAlign: 'right' }]}>
                {dict.home.nothingSpentYet}
              </AppText>
            ) : (
              <View style={styles.heroRow}>
                <MoneyText style={styles.big} align="right">
                  {hidden ? mask : formatTomanFromRial(model.todayRial)}
                </MoneyText>
                <AppText style={styles.unit}>{displayUnitLabel()}</AppText>
              </View>
            )}
            <AppText style={[styles.muted, { color: p.lapis }]}>{v.setBudget}</AppText>
          </PressScale>
        )}

        <PressScale
          onPress={() => navigation.navigate('Analytics', { section: 'recap' })}
          accessibilityRole="button"
          style={styles.card}>
          <LCardHeader title={v.month} end={<AppText style={styles.muted}>{v.vsLast}</AppText>} />
          {(
            [
              [dict.dashboard.income, model.month.incomeRial, model.incomePct, true, p.positive],
              [
                dict.dashboard.expense,
                model.month.expenseRial,
                model.expensePct,
                false,
                p.expenseLine,
              ],
            ] as const
          ).map(([label, rial, pct, goodUp, color], i) => (
            <View key={label} style={{ marginTop: i ? 12 : 0, gap: 6 }}>
              <View style={styles.between}>
                <AppText style={styles.flowLabel}>{label}</AppText>
                <View style={[styles.heroRow, { alignItems: 'center' }]}>
                  <MoneyText style={styles.flowValue}>{compact(rial)}</MoneyText>
                  {!hidden && pct != null ? (
                    <AppText style={[styles.delta, { color: deltaColor(pct, goodUp) }]}>
                      {deltaText(pct)}
                    </AppText>
                  ) : null}
                </View>
              </View>
              <GrowBar
                value={rial > 0 ? Math.max(0.03, rial / flowMax) : 0}
                color={color}
                track={p.tile}
              />
            </View>
          ))}
          <View style={[styles.divider, styles.between]}>
            <AppText style={styles.muted}>{v.saved}</AppText>
            <MoneyText style={[styles.flowValue, { color: savedRial >= 0 ? p.positive : p.warn }]}>
              {compact(savedRial)}
            </MoneyText>
          </View>
          {goal ? (
            <PressScale
              onPress={() => navigation.navigate('Plan', { section: 'goals' })}
              accessibilityRole="button"
              style={[styles.task, { paddingBottom: 0 }]}>
              <View style={[styles.taskIcon, { backgroundColor: p.positiveSoft }]}>
                <Target size={17} color={p.positive} />
              </View>
              <View style={styles.taskText}>
                <AppText style={styles.taskTitle}>{goal.title}</AppText>
                <AppText style={styles.muted}>
                  {interpolate(v.goal, {
                    pct: toPersianDigits(Math.round((goal.savedRial / goal.targetRial) * 100)),
                  })}
                </AppText>
              </View>
              <ProgressRing
                value={goal.savedRial / goal.targetRial}
                size={36}
                stroke={5}
                color={p.positive}
                track={p.tile}
              />
            </PressScale>
          ) : null}
        </PressScale>

        <View style={[styles.card, tasks.length ? { paddingBottom: 4 } : null]}>
          <LCardHeader
            title={v.todo}
            style={tasks.length ? { marginBottom: 4 } : undefined}
            end={
              tasks.length ? (
                <View style={styles.badge}>
                  <AppText style={styles.badgeText}>{toPersianDigits(tasks.length)}</AppText>
                </View>
              ) : undefined
            }
          />
          {tasks.length ? (
            tasks.slice(0, 5).map((task, i, list) => (
              <Animated.View
                key={task.key}
                exiting={FadeOut.duration(220)}
                layout={LinearTransition.duration(260)}
                style={[styles.task, i < list.length - 1 && styles.line]}>
                <View style={[styles.taskIcon, { backgroundColor: task.soft }]}>
                  <task.Icon size={17} color={task.tint} />
                </View>
                <View style={styles.taskText}>
                  <AppText style={styles.taskTitle} numberOfLines={1}>
                    {task.title}
                  </AppText>
                  <AppText style={[styles.muted, task.tint === p.warn && { color: p.warn }]}>
                    {task.sub}
                  </AppText>
                </View>
                <PressScale
                  onPress={task.run}
                  accessibilityRole="button"
                  hitSlop={6}
                  style={[styles.action, { backgroundColor: task.primary ? p.lapis : p.tile }]}>
                  <AppText style={[styles.actionText, { color: task.primary ? '#FFFFFF' : p.ink }]}>
                    {task.action}
                  </AppText>
                </PressScale>
              </Animated.View>
            ))
          ) : (
            <Animated.View entering={FadeIn.duration(300)} style={styles.clear}>
              <CircleCheck size={20} color={p.positive} />
              <AppText style={styles.clearText}>{v.allClear}</AppText>
            </Animated.View>
          )}
        </View>

        {recent.length ? (
          <View style={styles.list}>
            <LCardHeader
              title={v.recent}
              style={{ marginBottom: 4 }}
              end={
                <PressScale
                  onPress={() => navigation.navigate('Transactions')}
                  accessibilityRole="button"
                  hitSlop={12}>
                  <AppText style={styles.link}>{dict.dashboard.seeAll}</AppText>
                </PressScale>
              }
            />
            {recent.map((tx, i) => {
              const Icon = categoryIcons[tx.categoryId as CategoryId] ?? Wallet;
              const flow = flowKindForTransaction(tx);
              const incoming = flow === 'income';
              const tone = incoming ? p.positive : flow === 'expense' ? p.expense : p.muted;
              return (
                <SwipeTxRow key={tx.id} tx={tx}>
                  <PressScale
                    onPress={() => navigation.navigate('TransactionDetails', { id: tx.id })}
                    accessibilityRole="button"
                    style={[styles.txRow, i < recent.length - 1 && styles.line]}>
                    <View
                      style={[
                        styles.rowIcon,
                        {
                          backgroundColor: incoming
                            ? p.positiveSoft
                            : flow === 'expense'
                            ? p.expenseSoft
                            : p.tile,
                        },
                      ]}>
                      <Icon size={19} color={tone} strokeWidth={1.8} />
                    </View>
                    <View style={styles.rowText}>
                      <AppText style={styles.rowTitle} numberOfLines={1}>
                        {tx.merchant || dict.categories[tx.categoryId as CategoryId] || '—'}
                      </AppText>
                      <AppText style={styles.rowSub} numberOfLines={1}>
                        {`${dict.categories[tx.categoryId as CategoryId] ?? ''} — ${toTimeLabel(
                          tx.transactionDate,
                        )}`}
                      </AppText>
                    </View>
                    <MoneyText style={[styles.rowAmount, { color: tone }]}>
                      {hidden
                        ? mask
                        : `${incoming ? '+' : flow === 'expense' ? '−' : ''}${formatTomanFromRial(
                            tx.amountRial,
                          )}`}
                    </MoneyText>
                  </PressScale>
                </SwipeTxRow>
              );
            })}
          </View>
        ) : (
          <LEmptyState
            icon={ReceiptText}
            title={dict.dashboard.emptyTitle}
            body={dict.dashboard.emptyBody}
            primary={{ label: settings.smsProcessingEnabled ? dict.dashboard.scanInbox : dict.dashboard.connectSms, onPress: onScan }}
            secondary={{ label: 'ثبت دستی', onPress: () => navigation.navigate('AddTransaction', { mode: 'expense' }) }}
            style={{ marginHorizontal: 16 }}
          />
        )}
      </ScrollView>
      <LStatusScrim />
    </View>
  );
}
