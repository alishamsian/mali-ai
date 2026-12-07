import React, { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, RefreshControl, Share, StyleSheet, View } from 'react-native';
import { LCard, LIconButton, LStatusScrim, LTabs, useLapis } from '../../../components/lapis/Lapis';
import { MonthSpendCard, type MonthDay } from '../components/MonthSpendCard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { CalendarPlus, ChevronLeft, ChevronRight, MessageSquareText, Mic, Search, SlidersHorizontal } from 'lucide-react-native';
import { LEmptyState } from '../../../components/lapis/LEmptyState';
import { useAppTheme } from '../../../theme/ThemeBridge';
import { useThemedStyles } from '../../../theme/useThemedStyles';
import { AppText } from '../../../components/ui/AppText';
import { NightCanvas } from '../../../components/ui/NightCanvas';
import { GlassPanel } from '../../../components/ui/GlassPanel';
import { TransactionRow } from '../../../components/lists/TransactionRow';
import { SwipeTxRow } from '../../../components/lists/SwipeTxRow';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { FilterChip } from '../../../components/ui/FilterChip';
import { PressScale } from '../../../components/ui/PressScale';
import { MoneyText } from '../../../components/ui/MoneyText';
import { Skeleton } from '../../../components/ui/Skeleton';
import { appAlert, appToast } from '../../../components/ui/AppAlert';
import { CATEGORY_COLOR } from '../../../theme/accents';
import { interpolate, t } from '../../../i18n';
import { formatCompactToman, formatTomanLabel } from '../../../utils/currency/money';
import {
  isoForJalaliDayKey,
  jalaliDayLabel,
  jalaliKey,
  jalaliMonthGrid,
  jalaliWeekdayShort,
  toJalaliWeekdayDate,
} from '../../../utils/dates/jalali';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { useFinanceStore } from '../../../store/finance/store';
import {
  buildDayRangeSummaries,
  dayShareText,
  dailySpendAllowance,
  filterDayTransactions,
  reviewCountForDay,
  shiftDayKey,
  sortDayTransactions,
  summarizeDay,
  transactionsForDay,
  type DayFilter,
  type DaySort,
} from '../../../engine/insights/dailyLedger';
import type { CategoryId, Transaction } from '../../../types/finance';
import type { RootStackParamList } from '../../../app/navigation/types';
import { DaySummaryCard } from '../components/DaySummaryCard';
import { useLedgerDay } from '../hooks/useLedgerDay';
import { DayCompareCard } from '../components/DayCompareCard';
import { DayAccountsCard, type DayAccountRow } from '../components/DayAccountsCard';
import { dayPattern } from '../../../engine/insights/dayPattern';
import { LAPIS_FONT, LAPIS_TYPE, lapisPalette } from '../../../theme/lapis';
import { transactionsThrough } from '../../../engine/insights/monthPeriod';

const FILTERS: DayFilter[] = ['all', 'income', 'expense', 'transfer', 'sms'];
const SORTS: DaySort[] = ['time_desc', 'time_asc', 'amount_desc', 'amount_asc'];
const VIEWS = ['day', 'month'] as const;
type LedgerView = (typeof VIEWS)[number];

export function DailyLedgerScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors, mode } = useAppTheme();
  const dict = t();
  const snapshot = useFinanceStore(s => s.snapshot);
  const hydrated = useFinanceStore(s => s.hydrated);
  const runSmsSync = useFinanceStore(s => s.runIncrementalSmsSync);
  const { dayKey, today, now, selectDay, goToday, refreshDate } = useLedgerDay(snapshot.transactions);
  const hidden = snapshot.settings.hideBalances;
  const currency = snapshot.settings.displayCurrency ?? 'IRT';
  const isToday = dayKey === today;
  const [filter, setFilter] = useState<DayFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryId | 'all'>('all');
  const [sort, setSort] = useState<DaySort>('time_desc');
  const [view, setView] = useState<LedgerView>('day');
  const { p: lp } = useLapis();
  const [refreshing, setRefreshing] = useState(false);
  const refreshPending = useRef(false);
  const sharing = useRef(false);

  const styles = useThemedStyles((c, th) => ({
    header: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
    },
    title: { ...LAPIS_TYPE.title, color: c.text },
    icons: { flexDirection: 'row', gap: 2 },
    icon: {
      minWidth: 44,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
    },
    dateNav: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: 6,
      marginHorizontal: 16,
      marginTop: 6,
    },
    dateCenter: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 1 },
    dateLabel: {
      color: c.text,
      fontSize: 14,
      textAlign: 'center',
      fontFamily: th.typography.fontFamily.semibold,
    },
    today: { fontSize: 10, color: c.primary, textAlign: 'center' },
    strip: {
      flexDirection: 'row-reverse',
      marginHorizontal: 16,
      marginTop: 8,
      marginBottom: 12,
      gap: 6,
    },
    chip: {
      flex: 1,
      minWidth: 0,
      minHeight: 70,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
      backgroundColor: c.glass,
    },
    chipOn: { backgroundColor: c.text },
    bars: { height: 20, flexDirection: 'row-reverse', alignItems: 'flex-end', gap: 2 },
    bar: { width: 5, borderRadius: 3 },
    period: { color: c.textMuted, fontSize: 11, textAlign: 'right', paddingTop: 10, paddingHorizontal: 8 },
    weekday: { fontSize: 10, lineHeight: 14, color: c.textMuted },
    dayNum: { fontSize: 15, color: c.text, fontFamily: th.typography.fontFamily.semibold },
    dot: { width: 4, height: 4, borderRadius: 2 },
    pad: { marginHorizontal: 16, marginTop: 12 },
    listHead: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginHorizontal: 16,
      marginTop: 8,
    },
    sectionTitle: {
      fontSize: 14,
      color: c.text,
      textAlign: 'right',
      fontFamily: th.typography.fontFamily.semibold,
    },
    muted: { color: c.textMuted, fontSize: 11, lineHeight: 20, textAlign: 'right' },
    sort: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: 5,
      minHeight: 44,
      paddingHorizontal: 8,
    },
    row: { marginHorizontal: 16, paddingHorizontal: 8, backgroundColor: c.glass },
    rowFirst: { borderTopLeftRadius: 20, borderTopRightRadius: 20 },
    rowLast: { borderBottomLeftRadius: 20, borderBottomRightRadius: 20 },
    empty: { marginHorizontal: 16, marginTop: 8, padding: 16, gap: 8 },
    filterReset: {
      flexDirection: 'row-reverse',
      gap: 8,
      flexWrap: 'wrap',
      marginHorizontal: 16,
      marginTop: 6,
    },
    footer: { marginHorizontal: 16, marginTop: 14, gap: 12 },
    detail: { padding: 14, gap: 10 },
    category: { gap: 7, paddingVertical: 8, minHeight: 44 },
    categoryHead: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
    categoryName: { flex: 1, textAlign: 'right', fontSize: 12, color: c.text },
    categoryMoney: { maxWidth: '55%', fontSize: 12, color: c.textSecondary },
    track: {
      height: 4,
      borderRadius: 4,
      backgroundColor: c.border,
      overflow: 'hidden',
      flexDirection: 'row-reverse',
    },
    notice: { minHeight: 44, justifyContent: 'center', padding: 12 },
    veil: { backgroundColor: 'rgba(255,255,255,0.38)' },
  }));

  const actualTransactions = useMemo(
    () => transactionsThrough(snapshot.transactions, now),
    [snapshot.transactions, now],
  );
  const rawDayTx = useMemo(
    () => transactionsForDay(actualTransactions, dayKey),
    [actualTransactions, dayKey],
  );
  const summary = useMemo(
    () => summarizeDay(actualTransactions, dayKey),
    [actualTransactions, dayKey],
  );
  const weekStrip = useMemo(
    () => buildDayRangeSummaries(actualTransactions, dayKey, 3),
    [actualTransactions, dayKey],
  );
  const budgetHint = useMemo(
    () =>
      dailySpendAllowance(
        {
          transactions: snapshot.transactions,
          budgets: snapshot.budgets,
          budgetCategories: snapshot.budgetCategories,
          settings: snapshot.settings,
        },
        dayKey,
        now,
      ),
    [snapshot.transactions, snapshot.budgets, snapshot.budgetCategories, snapshot.settings, dayKey, now],
  );
  const reviewCount = useMemo(
    () => reviewCountForDay(actualTransactions, dayKey),
    [actualTransactions, dayKey],
  );
  const filteredDay = useMemo(() => filterDayTransactions(rawDayTx, filter), [rawDayTx, filter]);
  const rows = useMemo(
    () =>
      sortDayTransactions(
        categoryFilter === 'all'
          ? filteredDay
          : filteredDay.filter(tx => tx.categoryId === categoryFilter),
        sort,
      ),
    [filteredDay, categoryFilter, sort],
  );
  const categories = useMemo(
    () =>
      summarizeDay(filteredDay, dayKey)
        .categories.filter(c => c.expenseRial > 0)
        .sort((a, b) => b.expenseRial - a.expenseRial),
    [filteredDay, dayKey],
  );
  const p = lapisPalette(mode);
  const pattern = useMemo(() => dayPattern(actualTransactions, dayKey), [actualTransactions, dayKey]);
  const weekday = toJalaliWeekdayDate(isoForJalaliDayKey(dayKey)).split(' ')[0];
  const dayEndMs = useMemo(() => {
    const d = new Date(isoForJalaliDayKey(shiftDayKey(dayKey, 1)));
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }, [dayKey]);
  const accountRows = useMemo<DayAccountRow[]>(
    () =>
      summary.accounts.flatMap(slice => {
        const account = snapshot.accounts.find(a => a.id === slice.accountId);
        if (!account) {
          return [];
        }
        const later = actualTransactions
          .filter(tx => tx.accountId === account.id && Date.parse(tx.transactionDate) >= dayEndMs)
          .reduce((sum, tx) => sum + (tx.direction === 'in' ? tx.amountRial : -tx.amountRial), 0);
        const endRial = account.balanceRial - later;
        return [
          {
            id: account.id,
            name: account.cardLast4 ? `${account.name} ••${account.cardLast4}` : account.name,
            cash: account.kind === 'cash',
            startRial: endRial - slice.incomeRial + slice.expenseRial,
            endRial,
            inRial: slice.incomeRial,
            outRial: slice.expenseRial,
          },
        ];
      }),
    [summary.accounts, snapshot.accounts, actualTransactions, dayEndMs],
  );
  const shortMoney = (rial: number) =>
    hidden ? '••••' : formatTomanLabel(rial, { displayCurrency: currency });
  const weekMax = Math.max(1, ...weekStrip.map(d => Math.max(d.expenseRial, d.incomeRial)));
  const weekSpend = weekStrip.reduce((sum, d) => sum + d.expenseRial, 0);
  const rangeLabel = useMemo(() => {
    const first = jalaliDayLabel(weekStrip[0]?.key ?? dayKey).split(' ');
    const last = jalaliDayLabel(weekStrip[weekStrip.length - 1]?.key ?? dayKey).split(' ');
    return first[1] === last[1] ? `${first[0]} تا ${last[0]} ${last[1]}` : `${first[0]} ${first[1]} تا ${last[0]} ${last[1]}`;
  }, [weekStrip, dayKey]);
  const monthView = useMemo(() => {
    if (view !== 'month') {
      return null;
    }
    const [y, m] = dayKey.split('-').map(Number);
    const grid = jalaliMonthGrid(y, m);
    let incomeRial = 0;
    let expenseRial = 0;
    const days: MonthDay[] = Array.from({ length: grid.days }, (_, i) => {
      const key = jalaliKey(y, m, i + 1);
      const day = summarizeDay(actualTransactions, key);
      incomeRial += day.incomeRial;
      expenseRial += day.expenseRial;
      return { key, n: i + 1, expenseRial: day.expenseRial, future: key > today };
    });
    return { name: grid.name, offset: grid.offset, days, incomeRial, expenseRial };
  }, [view, dayKey, actualTransactions, today]);
  const barH = (rial: number) => (rial > 0 ? Math.max(3, (rial / weekMax) * 20) : 0);
  const periodOf = (iso: string) => {
    const h = new Date(iso).getHours();
    return h < 5 ? 0 : h < 12 ? 1 : h < 16 ? 2 : h < 20 ? 3 : 4;
  };
  const periods = dict.daily.v2.periods.split('،');

  const openAdd = () => navigation.navigate('AddTransaction', { mode: 'expense', dayKey });
  const clearFilters = () => {
    setFilter('all');
    setCategoryFilter('all');
  };
  const onRefresh = useCallback(async () => {
    if (refreshPending.current) {
      return;
    }
    refreshPending.current = true;
    refreshDate();
    setRefreshing(true);
    try {
      if (snapshot.settings.smsProcessingEnabled) {
        await runSmsSync();
      }
    } catch {
      appToast(dict.daily.refreshError);
    } finally {
      refreshPending.current = false;
      setRefreshing(false);
    }
  }, [dict.daily.refreshError, refreshDate, runSmsSync, snapshot.settings.smsProcessingEnabled]);
  const share = async () => {
    if (sharing.current) {
      return;
    }
    sharing.current = true;
    try {
      await Share.share({
        title: dict.daily.title,
        message: dayShareText(
          summary,
          jalaliDayLabel(dayKey),
          {
            income: dict.daily.income,
            expense: dict.daily.expense,
            net: dict.daily.cashFlow,
            transfer: dict.daily.ownTransfers,
            count: dict.daily.txCount,
            refund: dict.daily.refund,
          },
          { hidden, displayCurrency: currency },
        ),
      });
    } catch {
      appToast(dict.daily.shareError);
    } finally {
      sharing.current = false;
    }
  };
  const hasFilter = filter !== 'all' || categoryFilter !== 'all';
  const renderItem = ({ item, index }: { item: Transaction; index: number }) => (
    <View
      style={[
        styles.row,
        index === 0 && styles.rowFirst,
        index === rows.length - 1 && styles.rowLast,
      ]}>
      {sort.startsWith('time') &&
      (index === 0 || periodOf(rows[index - 1].transactionDate) !== periodOf(item.transactionDate)) ? (
        <AppText style={styles.period}>{periods[periodOf(item.transactionDate)]}</AppText>
      ) : null}
      <SwipeTxRow tx={item}>
        <TransactionRow
          tx={item}
          hidden={hidden}
          grouped
          isLast={index === rows.length - 1}
          onPress={() => navigation.navigate('TransactionDetails', { id: item.id })}
        />
      </SwipeTxRow>
    </View>
  );

  if (!hydrated) {
    return (
      <NightCanvas>
        <View style={[styles.pad, { paddingTop: insets.top + 12, gap: 12 }]}>
          <Skeleton height={40} />
          <Skeleton height={60} />
          <Skeleton height={160} />
          <Skeleton height={120} />
        </View>
      </NightCanvas>
    );
  }

  return (
    <NightCanvas>
      {mode === 'light' ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.veil]} />
      ) : null}
      <FlatList
        data={view === 'day' ? rows : []}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        initialNumToRender={12}
        contentContainerStyle={{ paddingTop: insets.top + 6, paddingBottom: insets.bottom + 110 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
        ListHeaderComponent={
          <>
            <View style={styles.header}>
              <AppText style={[styles.title, { flex: 1, textAlign: 'right' }]}>{dict.daily.title}</AppText>
              <LTabs options={VIEWS} value={view} onChange={setView} labelFor={id => (id === 'day' ? 'روز' : 'ماه')} style={{ width: 128 }} />
              <LIconButton icon={Search} onPress={() => navigation.navigate('Transactions')} accessibilityLabel={dict.search?.title ?? 'جستجو'} />
            </View>
            {view === 'month' && monthView ? (
              <View style={{ marginTop: 8 }}>
                <MonthSpendCard
                  monthName={monthView.name}
                  days={monthView.days}
                  offset={monthView.offset}
                  todayKey={today}
                  incomeRial={monthView.incomeRial}
                  expenseRial={monthView.expenseRial}
                  hidden={hidden}
                  onPick={key => {
                    selectDay(key);
                    setView('day');
                  }}
                />
              </View>
            ) : null}
            {view === 'day' ? (
            <>
            <LCard style={{ marginHorizontal: 16, marginTop: 8, paddingVertical: 12, paddingHorizontal: 8 }}>
              <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4, paddingBottom: 8 }}>
                <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 2 }}>
                  <PressScale
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={dict.daily.previousDay}
                    onPress={() => selectDay(shiftDayKey(dayKey, -1))}>
                    <ChevronRight color={lp.muted} size={18} />
                  </PressScale>
                  <PressScale
                    accessibilityRole="button"
                    accessibilityLabel={`${jalaliDayLabel(dayKey)}، ${isToday ? dict.daily.todayBadge : dict.daily.tapToday}`}
                    onPress={goToday}>
                    <AppText style={[LAPIS_TYPE.label, { color: lp.ink, fontFamily: LAPIS_FONT.semibold }]}>{rangeLabel}</AppText>
                  </PressScale>
                  <PressScale
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={dict.daily.nextDay}
                    onPress={() => selectDay(shiftDayKey(dayKey, 1))}>
                    <ChevronLeft color={lp.muted} size={18} />
                  </PressScale>
                </View>
                <AppText style={[LAPIS_TYPE.caption, { color: lp.muted, fontFamily: LAPIS_FONT.medium }]}>
                  {`خرج هفته — ${hidden ? '••••' : formatCompactToman(weekSpend)}`}
                </AppText>
              </View>
              <View style={{ flexDirection: 'row-reverse', gap: 4 }}>
                {weekStrip.map(day => {
                  const active = day.key === dayKey;
                  const future = day.key > today;
                  const fg = active ? lp.onInk : lp.ink;
                  return (
                    <PressScale
                      key={day.key}
                      testID={`daily-day-${day.key}`}
                      disabled={future}
                      style={{ flex: 1, minWidth: 0, height: 84, borderRadius: 14, alignItems: 'center', paddingTop: 8, gap: 2, backgroundColor: active ? lp.ink : 'transparent', opacity: future ? 0.35 : 1 }}
                      accessibilityRole="button"
                      accessibilityLabel={`${jalaliDayLabel(day.key)}${day.key === today ? `، ${dict.daily.todayBadge}` : ''}`}
                      accessibilityState={{ selected: active }}
                      onPress={() => selectDay(day.key)}>
                      <AppText style={{ fontSize: 11, lineHeight: 16, color: fg, opacity: 0.75 }}>{jalaliWeekdayShort(day.key)}</AppText>
                      <AppText style={{ fontSize: 16, lineHeight: 24, color: fg, fontFamily: LAPIS_FONT.bold }}>
                        {toPersianDigits(Number(day.key.split('-')[2]))}
                      </AppText>
                      <View style={{ marginTop: 'auto', marginBottom: 8, height: 18, justifyContent: 'flex-end' }}>
                        {!hidden && day.expenseRial > 0 ? (
                          <View style={{ width: 6, height: Math.min(18, barH(day.expenseRial)), borderRadius: 99, backgroundColor: active ? lp.onInk : lp.expenseLine }} />
                        ) : null}
                      </View>
                    </PressScale>
                  );
                })}
              </View>
            </LCard>
            <DaySummaryCard
              summary={summary}
              budgetHint={budgetHint}
              hidden={hidden}
              currency={currency}
              isToday={isToday}
              prefix={isToday ? `${dict.daily.todayBadge} —` : `${weekday}`}
              dateLabel={jalaliDayLabel(dayKey)}
              onShare={() => void share()}
            />
            {!hidden && (summary.expenseRial > 0 || pattern.sampleDays > 0) ? (
              <DayCompareCard
                pattern={pattern}
                weekday={weekday}
                nowHour={isToday ? now.getHours() : 23}
                money={shortMoney}
              />
            ) : null}
            <DayAccountsCard
              rows={accountRows}
              money={shortMoney}
              compact={rial => (hidden ? '••••' : formatCompactToman(rial))}
            />
            {reviewCount > 0 ? (
              <View style={styles.pad}>
                <PressScale
                  style={styles.notice}
                  accessibilityRole="button"
                  onPress={() => navigation.navigate('ReviewInbox')}>
                  <AppText style={styles.muted}>
                    {interpolate(dict.daily.reviewDayChip, { n: reviewCount })}
                  </AppText>
                </PressScale>
              </View>
            ) : null}
            <View style={styles.pad}>
              <SegmentedControl
                options={FILTERS}
                value={filter}
                labelFor={id => (id === 'sms' ? dict.daily.sms : dict.daily[id])}
                onChange={value => {
                  setFilter(value);
                  setCategoryFilter('all');
                }}
              />
            </View>
            {hasFilter ? (
              <View style={styles.filterReset}>
                <FilterChip label={dict.daily.clearFilters} active onPress={clearFilters} />
                {categoryFilter !== 'all' ? (
                  <FilterChip
                    label={dict.categories[categoryFilter]}
                    active
                    onPress={() => setCategoryFilter('all')}
                  />
                ) : null}
              </View>
            ) : null}
            <View style={styles.listHead}>
              <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
                <AppText style={styles.sectionTitle}>
                  {hasFilter ? `جریان روز · ${toPersianDigits(rows.length)}` : 'جریان روز'}
                </AppText>
                <PressScale
                  onPress={openAdd}
                  accessibilityRole="button"
                  accessibilityLabel={dict.daily.addTransaction}
                  hitSlop={8}
                  style={{ backgroundColor: p.lapisSoft, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3 }}>
                  <AppText style={{ color: p.lapis, fontSize: 12 }}>{`+ ${dict.daily.addTransaction}`}</AppText>
                </PressScale>
              </View>
              <PressScale
                style={styles.sort}
                accessibilityRole="button"
                accessibilityLabel={`${dict.daily.sortBy}: ${dict.daily[sort]}`}
                onPress={() =>
                  appAlert(dict.daily.sortBy, undefined, [
                    ...SORTS.map(id => ({ text: dict.daily[id], onPress: () => setSort(id) })),
                    { text: dict.common.cancel, style: 'cancel' },
                  ])
                }>
                <SlidersHorizontal size={14} color={colors.textMuted} />
                <AppText style={styles.muted}>{dict.daily[sort]}</AppText>
              </PressScale>
            </View>
            {hasFilter ? (
              <View style={{ marginHorizontal: 16, marginBottom: 8 }}>
                <AppText style={styles.muted}>{dict.daily.filterScope}</AppText>
              </View>
            ) : null}
            </>
            ) : null}
          </>
        }
        ListEmptyComponent={view === 'month' ? null : (
          rawDayTx.length ? (
            <LEmptyState
              icon={SlidersHorizontal}
              title={dict.daily.filterEmpty}
              body={dict.daily.filterEmptyHint}
              primary={{ label: dict.daily.clearFilters, onPress: clearFilters }}
              style={{ marginHorizontal: 16, marginTop: 8 }}
            />
          ) : (
            <LEmptyState
              icon={CalendarPlus}
              title={isToday ? 'امروز هنوز خالیه' : dict.daily.empty}
              body={isToday ? 'هر خرجی کردی، همین‌جا ثبتش کن؛ کمتر از ده ثانیه طول می‌کشه.' : dict.daily.emptyHint}
              primary={{ label: isToday ? 'ثبت اولین تراکنش' : 'ثبت برای این روز', onPress: openAdd }}
              secondary={{ label: 'با صدا', icon: Mic, onPress: () => navigation.navigate('VoiceEntry') }}
              note={
                snapshot.settings.smsProcessingEnabled
                  ? 'پیامک بانک که بیاد، خودش اینجا ثبت می‌شه.'
                  : 'پیامک بانک رو روشن کنی، خرج‌ها خودشون اینجا میان.'
              }
              noteIcon={MessageSquareText}
              style={{ marginHorizontal: 16, marginTop: 8 }}
            />
          )
        )}
        ListFooterComponent={
          <View style={styles.footer}>
            {categories.length ? (
              <GlassPanel testID="daily-expense-categories" radius={20} style={styles.detail}>
                <AppText style={styles.sectionTitle}>{dict.daily.byCategory}</AppText>
                {categories.map(category => (
                  <PressScale
                    key={category.categoryId}
                    style={styles.category}
                    accessibilityRole="button"
                    accessibilityLabel={`${dict.categories[category.categoryId]}، ${
                      hidden
                        ? dict.home.amountHidden
                        : formatTomanLabel(category.expenseRial, { displayCurrency: currency })
                    }`}
                    accessibilityState={{ selected: categoryFilter === category.categoryId }}
                    onPress={() =>
                      setCategoryFilter(value =>
                        value === category.categoryId ? 'all' : category.categoryId,
                      )
                    }>
                    <View style={styles.categoryHead}>
                      <View
                        style={[
                          styles.dot,
                          { backgroundColor: CATEGORY_COLOR[category.categoryId] },
                        ]}
                      />
                      <AppText style={styles.categoryName}>
                        {dict.categories[category.categoryId]}
                      </AppText>
                      <MoneyText align="left" style={styles.categoryMoney}>
                        {hidden
                          ? '••••'
                          : formatTomanLabel(category.expenseRial, { displayCurrency: currency })}
                      </MoneyText>
                    </View>
                    {!hidden ? (
                      <View style={styles.track}>
                        <View
                          style={{
                            height: 4,
                            width: `${Math.round(
                              (category.expenseRial / categories[0].expenseRial) * 100,
                            )}%`,
                            backgroundColor: CATEGORY_COLOR[category.categoryId],
                          }}
                        />
                      </View>
                    ) : null}
                  </PressScale>
                ))}
              </GlassPanel>
            ) : null}
          </View>
        }
      />
      <LStatusScrim />
    </NightCanvas>
  );
}
