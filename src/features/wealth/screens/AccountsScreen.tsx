import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Plus } from 'lucide-react-native';
import { useAppTheme } from '../../../theme/ThemeBridge';
import { useThemedStyles } from '../../../theme/useThemedStyles';
import { AppText } from '../../../components/ui/AppText';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { NightCanvas } from '../../../components/ui/NightCanvas';
import { Skeleton } from '../../../components/ui/Skeleton';
import { t, interpolate } from '../../../i18n';
import { jalaliDayKey, jalaliDayLabel, toTimeLabel } from '../../../utils/dates/jalali';
import { useFinanceStore } from '../../../store/finance/store';
import type { RootStackParamList } from '../../../app/navigation/types';
import type { WealthRange } from '../../../types/wealth';
import {
  buildAllocation,
  filterNetWorthHistory,
  rebuildNetWorthHistory,
  summarizeWealth,
} from '../engine/portfolio';
import { supportsLivePrice } from '../pricing/symbols';
import { AllocationTargetCard } from '../components/AllocationTargetCard';
import { RANGES } from '../components/NetWorthHero';
import {
  AllocationBar,
  BankWallet,
  CashRow,
  DebtsCard,
  InvestmentTiles,
  VaultHero,
} from '../components/VaultParts';
import type { FinancialAccount } from '../../../types/finance';
import { resolveAssetClass } from '../catalog/classes';
import { InflationCard } from '../../obligations/components/InflationCard';
import { debtRemainingRial, planStatus } from '../../../engine/obligations/schedule';

/** Prices move slowly enough that every 10 minutes while the Vault is open is plenty. */
const PRICE_REFRESH_MS = 10 * 60_000;

export function AccountsScreen() {
  const insets = useSafeAreaInsets();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const snapshot = useFinanceStore(s => s.snapshot);
  const hydrated = useFinanceStore(s => s.hydrated);
  const refreshWealthPrices = useFinanceStore(s => s.refreshWealthPrices);
  const { colors, mode, accent } = useAppTheme();
  const isLight = mode === 'light';
  const chipBg = isLight ? 'rgba(8,13,16,0.04)' : 'rgba(255,255,255,0.04)';
  const panelBg = isLight ? colors.glass : 'rgba(255,255,255,0.035)';

  const [refreshing, setRefreshing] = useState(false);
  /** Only a pull shows the spinner; the 2-minute background price refresh stays quiet. */
  const [pulling, setPulling] = useState(false);
  const [priceError, setPriceError] = useState(false);

  const styles = useThemedStyles((c, th) => ({
    screen: { flex: 1, backgroundColor: 'transparent' },
    skeletonWrap: { paddingHorizontal: 16, gap: 12, paddingTop: 8 },
    topBar: {
      flexDirection: 'row-reverse',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 16,
      marginBottom: 8,
      gap: 12,
    },
    screenTitle: {
      flex: 1,
      fontSize: 22,
      fontFamily: th.typography.fontFamily.semibold,
      color: c.text,
      textAlign: 'right',
    },
    screenSubtitle: {
      textAlign: 'right' as const,
      paddingHorizontal: 16,
      marginBottom: 6,
      color: c.textMuted,
    },
    addBtn: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: 14,
      borderWidth: 1,
    },
    addBtnText: { fontSize: 13, textAlign: 'center' },
    refreshRow: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      paddingHorizontal: 16,
      marginBottom: 10,
    },
    perfRow: {
      flexDirection: 'row-reverse',
      gap: 10,
      paddingHorizontal: 16,
      marginBottom: 14,
    },
    perfCard: {
      flex: 1,
      borderRadius: 16,
      padding: 12,
      backgroundColor: panelBg,
      borderWidth: 1,
      borderColor: isLight ? c.glassBorder : c.border,
      alignItems: 'center',
    },
    perfLabel: {
      fontSize: 11,
      color: c.textMuted,
      marginBottom: 4,
      textAlign: 'center',
    },
    perfValue: {
      fontSize: 13,
      fontFamily: th.typography.fontFamily.semibold,
      color: c.text,
      textAlign: 'center',
      writingDirection: 'ltr',
    },
    listHeader: { paddingHorizontal: 16, marginBottom: 8, marginTop: 4 },
    listTitle: {
      textAlign: 'right',
      alignSelf: 'stretch',
      fontFamily: th.typography.fontFamily.semibold,
      fontSize: 16,
      color: c.text,
      marginBottom: 2,
    },
    listHint: {
      textAlign: 'right',
      alignSelf: 'stretch',
      fontSize: 12,
      color: c.textMuted,
      marginBottom: 10,
    },
    search: {
      minHeight: 44,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 14,
      color: c.text,
      backgroundColor: chipBg,
    },
    classFilters: {
      paddingHorizontal: 16,
      gap: 6,
      paddingBottom: 8,
      flexDirection: 'row-reverse',
    },
    classChip: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: chipBg,
    },
    classChipText: { fontSize: 11, color: c.text, textAlign: 'center' },
    controls: { flexDirection: 'row-reverse', justifyContent: 'space-between', marginBottom: 8 },
    sortRow: {
      flexDirection: 'row-reverse',
      flexWrap: 'wrap',
      gap: 6,
      paddingHorizontal: 16,
      marginBottom: 8,
    },
    sortChip: {
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: 8,
      backgroundColor: chipBg,
    },
    sortOn: {
      backgroundColor: isLight ? c.primary : accent.primaryGlow,
      borderWidth: 1,
      borderColor: c.primary,
    },
    sortText: { fontSize: 11, color: c.textMuted, textAlign: 'center' },
    list: { paddingHorizontal: 16, marginTop: 4 },
  }));

  const dict = t();
  const hidden = snapshot.settings.hideBalances;

  const [range, setRange] = useState<WealthRange>('3M');

  const summary = useMemo(() => summarizeWealth(snapshot), [snapshot]);
  const ranges = useMemo(
    () =>
      RANGES.filter(
        r => r === 'ALL' || filterNetWorthHistory(snapshot.netWorthHistory ?? [], r).length >= 2,
      ),
    [snapshot.netWorthHistory],
  );
  const activeRange: WealthRange = ranges.includes(range) ? range : 'ALL';
  const history = useMemo(() => {
    const saved = filterNetWorthHistory(snapshot.netWorthHistory ?? [], activeRange);
    if (new Set(saved.map(h => Math.round(h.netWorthRial))).size > 1) {
      return saved;
    }
    const owedToMe = summary.owedToMeRial ?? 0;
    return rebuildNetWorthHistory(
      snapshot.transactions,
      activeRange,
      summary.totalAssetsRial - owedToMe,
      summary.totalLiabilitiesRial - (summary.owedRial ?? 0),
    );
  }, [snapshot.netWorthHistory, snapshot.transactions, activeRange, summary]
  );
  const heroItems = useMemo(() => {
    const now = new Date();
    const calendar = snapshot.settings.calendar ?? 'jalali';
    const own = snapshot.accounts
      .filter(a => a.balanceRial > 0)
      .map(a => ({ label: a.name, rial: a.balanceRial }));
    const owed: { label: string; rial: number }[] = [];
    const debt = snapshot.accounts
      .filter(a => (a.liabilityRial ?? 0) > 0)
      .map(a => ({ label: a.name, rial: a.liabilityRial ?? 0 }));
    for (const plan of snapshot.installmentPlans ?? []) {
      debt.push({ label: plan.title, rial: planStatus(plan, now, calendar).remainingRial });
    }
    for (const d of snapshot.debts ?? []) {
      (d.direction === 'borrowed' ? debt : owed).push({ label: d.person, rial: debtRemainingRial(d) });
    }
    for (const c of snapshot.cheques ?? []) {
      if (c.status === 'pending') {
        (c.direction === 'issued' ? debt : owed).push({ label: c.counterparty, rial: c.amountRial });
      }
    }
    const top = (rows: { label: string; rial: number }[]) =>
      rows.filter(r => r.rial > 0).sort((x, y) => y.rial - x.rial).slice(0, 3);
    return { own: top(own), owed: top(owed), debt: top(debt) };
  }, [snapshot.accounts, snapshot.installmentPlans, snapshot.debts, snapshot.cheques, snapshot.settings.calendar]);
  const slices = useMemo(() => buildAllocation(snapshot.accounts, 'all'), [snapshot.accounts]);
  const groups = useMemo(() => {
    const byValue = [...snapshot.accounts].sort((x, y) => y.balanceRial - x.balanceRial);
    return {
      banks: byValue.filter(a => resolveAssetClass(a) === 'bank'),
      cash: byValue.filter(a => resolveAssetClass(a) === 'cash'),
      investments: byValue.filter(a => !['bank', 'cash'].includes(resolveAssetClass(a))),
    };
  }, [snapshot.accounts]);
  const lastSmsAt = useMemo(() => {
    const out = new Map<string, string>();
    for (const tx of snapshot.transactions) {
      const key = tx.source === 'android_sms' ? tx.accountId : `any:${tx.accountId}`;
      if ((out.get(key) ?? '') < tx.transactionDate) {
        out.set(key, tx.transactionDate);
      }
    }
    return out;
  }, [snapshot.transactions]);
  const smsLabel = (acc: FinancialAccount, cash = false) => {
    const at = lastSmsAt.get(cash ? `any:${acc.id}` : acc.id);
    if (!at) {
      return cash ? '' : dict.vault.v2.noSms;
    }
    const day = jalaliDayKey(new Date(at));
    return interpolate(cash ? dict.vault.v2.lastEntry : dict.vault.v2.lastSms, {
      when:
        day === jalaliDayKey(new Date())
          ? interpolate(dict.vault.v2.today, { time: toTimeLabel(at) })
          : jalaliDayLabel(day),
    });
  };
  const lastPriceAt = useMemo(
    () =>
      snapshot.accounts.reduce<string | undefined>(
        (latest, a) =>
          a.priceUpdatedAt && (!latest || a.priceUpdatedAt > latest) ? a.priceUpdatedAt : latest,
        undefined,
      ),
    [snapshot.accounts],
  );
  const hasLiveHoldings = useMemo(
    () => snapshot.accounts.some(a => supportsLivePrice(a)),
    [snapshot.accounts],
  );

  const autoPrice = snapshot.settings.autoPriceUpdates !== false;

  const doRefresh = useCallback(async () => {
    setPriceError(false);
    setRefreshing(true);
    try {
      const updated = await refreshWealthPrices();
      if (updated === 0 && hasLiveHoldings) {
        setPriceError(true);
      }
    } finally {
      setRefreshing(false);
    }
  }, [hasLiveHoldings, refreshWealthPrices]);

  useFocusEffect(
    useCallback(() => {
      void useFinanceStore.getState().refreshUsdRate();
      // Market feeds are only worth fetching when something here is priced by them.
      if (!autoPrice || !hasLiveHoldings) {
        return;
      }
      void doRefresh();
      const id = setInterval(() => {
        void doRefresh();
      }, PRICE_REFRESH_MS);
      return () => clearInterval(id);
    }, [autoPrice, doRefresh, hasLiveHoldings]),
  );

  if (!hydrated) {
    return (
      <NightCanvas>
        <View style={[styles.skeletonWrap, { paddingTop: insets.top + 8 }]}>
          <Skeleton height={28} radius={8} />
          <Skeleton height={200} radius={26} />
          <Skeleton height={160} radius={24} />
          <Skeleton height={88} radius={18} />
          <Skeleton height={88} radius={18} />
        </View>
      </NightCanvas>
    );
  }

  return (
    <NightCanvas>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 128 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={() => {
              setPulling(true);
              void doRefresh().finally(() => setPulling(false));
            }}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }>
        <View style={styles.topBar}>
          <AppText style={styles.screenTitle}>{dict.vault.title}</AppText>
          <Pressable
            style={[
              styles.addBtn,
              {
                backgroundColor: isLight ? colors.primary : accent.primaryGlow,
                borderColor: colors.primary,
              },
            ]}
            onPress={() => nav.navigate('AddWealthAsset')}>
            <Plus size={16} color={isLight ? colors.onPrimary : colors.primary} strokeWidth={2.4} />
            <AppText
              style={[styles.addBtnText, { color: isLight ? colors.onPrimary : colors.primary }]}>
              {dict.wealth.addAsset}
            </AppText>
          </Pressable>
        </View>
        <AppText variant="caption" style={styles.screenSubtitle}>
          {dict.vault.subtitle}
        </AppText>
        {hasLiveHoldings ? (
          <Pressable onPress={() => void doRefresh()} style={styles.refreshRow}>
            <AppText variant="caption" style={{ color: colors.primary, textAlign: 'right' }}>
              {refreshing
                ? dict.wealth.pricesRefreshing
                : lastPriceAt
                ? interpolate(dict.wealth.pricesUpdatedAt, { time: toTimeLabel(lastPriceAt) })
                : dict.wealth.pricesRefresh}
            </AppText>
          </Pressable>
        ) : null}

        {priceError ? (
          <View style={{ paddingHorizontal: 16, marginBottom: 10 }}>
            <AlertBanner
              tone="warn"
              message={dict.wealth.pricesRefreshFailed}
              onPress={() => void doRefresh()}
            />
          </View>
        ) : null}

        <VaultHero
          summary={summary}
          history={history}
          range={activeRange}
          ranges={ranges}
          onRange={setRange}
          items={heroItems}
          onObligations={() => nav.navigate('Obligations')}
          hidden={hidden}
        />

        {snapshot.accounts.length === 0 ? (
          <View style={styles.list}>
            <EmptyState
              title={dict.wealth.empty}
              subtitle={dict.wealth.emptyHint}
              actionLabel={dict.wealth.addAsset}
              onAction={() => nav.navigate('AddWealthAsset')}
            />
          </View>
        ) : (
          <>
            <BankWallet
              accounts={groups.banks}
              sms={smsLabel}
              hidden={hidden}
              onOpen={id => nav.navigate('AssetDetail', { id })}
            />
            {groups.cash.map(acc => (
              <CashRow
                key={acc.id}
                account={acc}
                sub={smsLabel(acc, true)}
                hidden={hidden}
                onPress={() => nav.navigate('AssetDetail', { id: acc.id })}
              />
            ))}
            <InvestmentTiles
              accounts={groups.investments}
              hidden={hidden}
              onOpen={id => nav.navigate('AssetDetail', { id })}
              onAdd={() => nav.navigate('AddWealthAsset')}
            />
          </>
        )}

        {slices.length > 1 ? <AllocationBar slices={slices} hidden={hidden} /> : null}
        <View style={{ marginTop: 12 }}>
          <AllocationTargetCard />
        </View>
        <DebtsCard
          owedRial={summary.owedRial ?? 0}
          owedToMeRial={summary.owedToMeRial ?? 0}
          hidden={hidden}
          onPress={() => nav.navigate('Obligations')}
        />

        <InflationCard hidden={hidden} />
      </ScrollView>
    </NightCanvas>
  );
}
