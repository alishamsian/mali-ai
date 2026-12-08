import { SwipeTxRow } from '../../../components/lists/SwipeTxRow';
import { useRoute } from '@react-navigation/native';
import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronDown, Download, Search, SearchX, SlidersHorizontal, X } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { NightCanvas } from '../../../components/ui/NightCanvas';
import { PressScale } from '../../../components/ui/PressScale';
import { TransactionRow } from '../../../components/lists/TransactionRow';
import { LCard, LChip, LHeader, LIconButton, LStatusScrim, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_RADIUS, LAPIS_TYPE } from '../../../theme/lapis';
import {
  countActiveFilters,
  DEFAULT_TX_FILTERS,
  TransactionFilterSheet,
  type TransactionFilterState,
} from '../components/TransactionFilterSheet';
import { t } from '../../../i18n';
import { useFinanceStore } from '../../../store/finance/store';
import { addJalaliMonths, jalaliDayHeading, jalaliDayKey, toJalaliMonthYear } from '../../../utils/dates/jalali';
import { financialMonthTransactions } from '../../../engine/insights/monthPeriod';
import { useReportingDate } from '../../../hooks/useReportingDate';
import { exportTransactionCsv } from '../../../services/exports/exportTransactionCsv';
import { isExpenseLike, isIncomeLike, isRefund, isTransferLike } from '../../../engine/insights/analytics';
import { formatCompactToman, tomanToRial } from '../../../utils/currency/money';
import { parseIntegerAmount, toEnglishDigits, toPersianDigits } from '../../../utils/numbers/digits';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../app/navigation/types';
import type { Transaction } from '../../../types/finance';

const FILTERS = ['all', 'expense', 'income', 'transfer'] as const;
const FILTER_LABEL = { all: 'همه', expense: 'خرج', income: 'درآمد', transfer: 'انتقال' } as const;

type TxSection = {
  id: string;
  label: string;
  /** Income minus spending that day; transfers don't count. */
  netRial: number;
  transactions: Transaction[];
};

/** Money that came in (+) or went out (−); transfers and refunds-as-transfers are 0. */
function flowOf(tx: Transaction): number {
  if (isTransferLike(tx)) {
    return 0;
  }
  if (isIncomeLike(tx)) {
    return tx.amountRial;
  }
  if (isExpenseLike(tx)) {
    return -tx.amountRial;
  }
  return isRefund(tx) ? tx.amountRial : 0;
}

export function TransactionsScreen({
  navigation,
  embedded = false,
}: {
  navigation: NativeStackNavigationProp<RootStackParamList>;
  embedded?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const snapshot = useFinanceStore(s => s.snapshot);
  const { transactions, settings } = snapshot;
  const now = useReportingDate(transactions);
  const runIncrementalSmsSync = useFinanceStore(s => s.runIncrementalSmsSync);
  const smsSyncStatus = useFinanceStore(s => s.smsSync.status);
  const [refreshing, setRefreshing] = useState(false);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  const routeAccountId = (useRoute().params as { accountId?: string } | undefined)?.accountId;
  const [advFilters, setAdvFilters] = useState<TransactionFilterState>(() =>
    routeAccountId ? { ...DEFAULT_TX_FILTERS, accountId: routeAccountId } : DEFAULT_TX_FILTERS,
  );
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const dict = t();
  const { p } = useLapis();
  const activeFilterCount = countActiveFilters(advFilters);
  const { period, accountId, categoryId, minToman, maxToman } = advFilters;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await runIncrementalSmsSync();
    } finally {
      setRefreshing(false);
    }
  }, [runIncrementalSmsSync]);

  const data = useMemo(() => {
    const minRial = parseIntegerAmount(toEnglishDigits(minToman));
    const maxRial = parseIntegerAmount(toEnglishDigits(maxToman));
    const inPeriod = period === 'allTime'
      ? transactions
      : financialMonthTransactions({ transactions, settings }, period === 'thisMonth' ? 0 : -1, now);
    return inPeriod
      .filter(tx => {
        if ((filter === 'expense' && !isExpenseLike(tx) && !isRefund(tx)) ||
          (filter === 'income' && !isIncomeLike(tx)) ||
          (filter === 'transfer' && !isTransferLike(tx))) {
          return false;
        }
        if (accountId !== 'all' && tx.accountId !== accountId) {
          return false;
        }
        if (categoryId !== 'all' && tx.categoryId !== categoryId) {
          return false;
        }
        if (minRial && tx.amountRial < tomanToRial(minRial)) {
          return false;
        }
        if (maxRial && tx.amountRial > tomanToRial(maxRial)) {
          return false;
        }
        if (q) {
          const hay = `${tx.merchant ?? ''} ${tx.description ?? ''} ${tx.notes ?? ''}`;
          if (!hay.includes(q)) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        const cmp = b.transactionDate.localeCompare(a.transactionDate);
        if (cmp !== 0) {
          return cmp;
        }
        return String(b.sourceSmsId ?? '').localeCompare(String(a.sourceSmsId ?? ''), undefined, {
          numeric: true,
        });
      });
  }, [transactions, settings, now, q, filter, period, accountId, categoryId, minToman, maxToman]);

  const todayKey = jalaliDayKey(new Date());
  const sections = useMemo((): TxSection[] => {
    const out: TxSection[] = [];
    for (const tx of data) {
      const key = jalaliDayKey(tx.transactionDate);
      const last = out[out.length - 1];
      if (last?.id === key) {
        last.transactions.push(tx);
        last.netRial += flowOf(tx);
      } else {
        out.push({ id: key, label: jalaliDayHeading(key, todayKey), netRial: flowOf(tx), transactions: [tx] });
      }
    }
    return out;
  }, [data, todayKey]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of data) {
      const f = flowOf(tx);
      if (f > 0) {
        income += f;
      } else {
        expense -= f;
      }
    }
    return { income, expense };
  }, [data]);

  const hidden = settings.hideBalances;
  const periodName =
    period === 'allTime' ? '' : ` ${toJalaliMonthYear(addJalaliMonths(now.toISOString(), period === 'thisMonth' ? 0 : -1)).split(' ')[0]}`;
  const accountLabel =
    accountId === 'all' ? 'همهٔ حساب‌ها' : snapshot.accounts.find(a => a.id === accountId)?.name ?? 'همهٔ حساب‌ها';

  const refreshControl = useMemo(
    () => (
      <RefreshControl
        refreshing={refreshing || smsSyncStatus === 'scanning'}
        onRefresh={() => void onRefresh()}
        tintColor={p.lapis}
        colors={[p.lapis]}
        title={dict.sms.syncRefreshing}
        titleColor={p.muted}
      />
    ),
    [refreshing, smsSyncStatus, onRefresh, p.lapis, p.muted, dict.sms.syncRefreshing],
  );

  const renderSection = useCallback(
    ({ item }: { item: TxSection }) => (
      <View style={{ marginTop: 16 }}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6, marginBottom: 8 }}>
          <AppText style={[LAPIS_TYPE.label, { flex: 1, color: p.text2, fontFamily: LAPIS_FONT.semibold, textAlign: 'right' }]}>{item.label}</AppText>
          {item.netRial !== 0 && !hidden ? (
            <AppText style={[LAPIS_TYPE.caption, { color: item.netRial > 0 ? p.positive : p.expense, fontFamily: LAPIS_FONT.semibold }]}>
              {`${item.netRial > 0 ? '+' : '−'}${formatCompactToman(Math.abs(item.netRial))}`}
            </AppText>
          ) : null}
        </View>
        <LCard style={{ paddingVertical: 2, paddingHorizontal: 10, overflow: 'hidden' }}>
          {item.transactions.map((tx, index) => (
            <SwipeTxRow key={tx.id} tx={tx}>
              <TransactionRow
                tx={tx}
                compact
                grouped
                isLast={index === item.transactions.length - 1}
                showDate={false}
                onPress={() => navigation.navigate('TransactionDetails', { id: tx.id })}
              />
            </SwipeTxRow>
          ))}
        </LCard>
      </View>
    ),
    [navigation, p, hidden],
  );

  const stat = (label: string, value: string, color: string, divider: boolean) => (
    <View style={{ flex: 1, alignItems: 'center', borderLeftWidth: divider ? 1 : 0, borderRightWidth: divider ? 1 : 0, borderColor: p.line }}>
      <AppText numberOfLines={1} style={[LAPIS_TYPE.caption, { alignSelf: 'stretch', textAlign: 'center', color: p.muted }]}>{label}</AppText>
      <AppText numberOfLines={1} style={[LAPIS_TYPE.heading, { alignSelf: 'stretch', textAlign: 'center', color, fontFamily: LAPIS_FONT.bold }]}>{value}</AppText>
    </View>
  );

  const summary = (
    <LCard style={{ flexDirection: 'row-reverse', paddingVertical: 14, paddingHorizontal: 8, marginTop: 4 }}>
      {stat(`درآمد${periodName}`, hidden ? '••••' : `+${formatCompactToman(totals.income)}`, p.positive, false)}
      {stat(`خرج${periodName}`, hidden ? '••••' : `−${formatCompactToman(totals.expense)}`, p.expense, true)}
      {stat('تعداد', toPersianDigits(data.length), p.ink, false)}
    </LCard>
  );

  const empty =
    transactions.length === 0 ? (
      <View style={{ alignItems: 'center', paddingTop: 48, gap: 6 }}>
        <AppText style={[LAPIS_TYPE.heading, { color: p.ink }]}>{dict.transactions.empty}</AppText>
      </View>
    ) : (
      <View style={{ alignItems: 'center', paddingTop: 48, gap: 6 }} testID="transactions-empty">
        <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: p.tile, alignItems: 'center', justifyContent: 'center', marginBottom: 6 }}>
          <SearchX size={24} color={p.muted} />
        </View>
        <AppText style={[LAPIS_TYPE.heading, { color: p.ink }]}>چیزی پیدا نشد</AppText>
        <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'center' }]}>اسم فروشنده، دسته یا مبلغ رو امتحان کن</AppText>
      </View>
    );

  return (
    <NightCanvas>
      <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: embedded ? 108 : insets.bottom }}>
        <LHeader
          title={dict.transactions.title}
          onBack={embedded ? undefined : () => navigation.goBack()}
          end={
            <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
              <LIconButton
                icon={SlidersHorizontal}
                onPress={() => setFilterSheetOpen(true)}
                accessibilityLabel="فیلترها"
                badge={activeFilterCount > 0}
              />
              <LIconButton icon={Download} onPress={() => void exportTransactionCsv(data, snapshot.accounts)} accessibilityLabel={dict.csv.filteredExport} />
            </View>
          }
        />

        <View
          style={{
            marginHorizontal: 16,
            marginTop: 4,
            flexDirection: 'row-reverse',
            alignItems: 'center',
            gap: 8,
            borderRadius: LAPIS_RADIUS.control,
            borderWidth: 1,
            borderColor: p.line2,
            backgroundColor: p.surface,
            paddingHorizontal: 14,
            height: 48,
          }}>
          <Search color={p.muted} size={18} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="فروشنده، دسته یا یادداشت"
            placeholderTextColor={p.faint}
            style={{ flex: 1, color: p.ink, fontFamily: LAPIS_FONT.regular, fontSize: 15, paddingVertical: 0 }}
            textAlign="right"
            accessibilityLabel={dict.transactions.search}
          />
          {q ? (
            <PressScale onPress={() => setQ('')} accessibilityRole="button" accessibilityLabel="پاک کردن" hitSlop={10}>
              <X color={p.muted} size={16} />
            </PressScale>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, transform: [{ scaleX: -1 }] }}
          contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 12 }}>
          {FILTERS.map(f => (
            <View key={f} style={{ transform: [{ scaleX: -1 }] }}>
              <LChip label={FILTER_LABEL[f]} selected={filter === f} onPress={() => setFilter(f)} />
            </View>
          ))}
          <View style={{ transform: [{ scaleX: -1 }] }}>
            <PressScale
              onPress={() => setFilterSheetOpen(true)}
              accessibilityRole="button"
              style={{
                flexDirection: 'row-reverse',
                alignItems: 'center',
                gap: 4,
                minHeight: 36,
                paddingHorizontal: 14,
                borderRadius: LAPIS_RADIUS.pill,
                borderWidth: 1,
                borderColor: accountId === 'all' ? p.line2 : p.lapis,
                backgroundColor: accountId === 'all' ? p.surface : p.lapisSoft,
              }}>
              <AppText style={[LAPIS_TYPE.label, { fontFamily: LAPIS_FONT.semibold, color: accountId === 'all' ? p.ink : p.lapis }]}>{accountLabel}</AppText>
              <ChevronDown size={14} color={accountId === 'all' ? p.muted : p.lapis} />
            </PressScale>
          </View>
        </ScrollView>

        <TransactionFilterSheet
          visible={filterSheetOpen}
          onClose={() => setFilterSheetOpen(false)}
          value={advFilters}
          onChange={setAdvFilters}
          accounts={snapshot.accounts}
        />

        <FlashList
          data={sections}
          keyExtractor={(item: TxSection) => item.id}
          refreshControl={refreshControl}
          renderItem={renderSection}
          ListHeaderComponent={transactions.length ? summary : null}
          ListEmptyComponent={empty}
          drawDistance={250}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: embedded ? 24 : 40 }}
        />
      </View>
      <LStatusScrim />
    </NightCanvas>
  );
}
