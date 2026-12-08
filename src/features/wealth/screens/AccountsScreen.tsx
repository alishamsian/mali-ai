import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Gem, Plus, ShieldCheck } from 'lucide-react-native';
import { LEmptyState, LOfflineNotice } from '../../../components/lapis/LEmptyState';
import { useAppTheme } from '../../../theme/ThemeBridge';
import { useThemedStyles } from '../../../theme/useThemedStyles';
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
import { AllocationTargetCard, pickAllocationTarget } from '../components/AllocationTargetCard';
import { RANGES } from '../components/NetWorthHero';
import { AccountsList, DebtsRow, InvestmentsList, MarketCard, marketQuotes } from '../components/WealthLists';
import { LHeader, LIconButton, LLink, LStatusScrim } from '../../../components/lapis/Lapis';
import {
  AllocationBar,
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
  const { colors } = useAppTheme();

  const [refreshing, setRefreshing] = useState(false);
  /** Only a pull shows the spinner; the 2-minute background price refresh stays quiet. */
  const [pulling, setPulling] = useState(false);
  const [priceError, setPriceError] = useState(false);

  const styles = useThemedStyles(() => ({
    screen: { flex: 1, backgroundColor: 'transparent' },
    skeletonWrap: { paddingHorizontal: 16, gap: 12, paddingTop: 8 },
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
  const quotes = useMemo(
    () => marketQuotes(snapshot.accounts, snapshot.settings.usdRateRial),
    [snapshot.accounts, snapshot.settings.usdRateRial],
  );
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
        <LHeader
          title={dict.vault.title}
          subtitle={dict.vault.subtitle}
          end={<LIconButton icon={Plus} kind="primary" onPress={() => nav.navigate('AddWealthAsset')} accessibilityLabel={dict.wealth.addAsset} testID="wealth-add" />}
        />

        {priceError ? (
          <View style={{ paddingHorizontal: 16, marginBottom: 10 }}>
            <LOfflineNotice onRetry={() => void doRefresh()} />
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

        {slices.length > 1 ? (
          <AllocationBar
            slices={slices}
            hidden={hidden}
            end={<LLink label="ترکیب هدف" onPress={() => pickAllocationTarget(Boolean(snapshot.settings.allocationTargets))} />}
          />
        ) : null}

        <MarketCard
          quotes={quotes}
          updatedLabel={
            refreshing
              ? dict.wealth.pricesRefreshing
              : lastPriceAt
              ? interpolate(dict.wealth.pricesUpdatedAt, { time: toTimeLabel(lastPriceAt) })
              : undefined
          }
          onAlerts={() => nav.navigate('SettingsPrices')}
          onRefresh={hasLiveHoldings ? () => void doRefresh() : undefined}
        />

        <InflationCard hidden={hidden} />

        {snapshot.accounts.length === 0 ? (
          <View style={styles.list}>
            <LEmptyState
              icon={Gem}
              title="دارایی‌هات رو یه‌جا ببین"
              body="حساب بانکی، طلا، دلار یا سهام؛ اضافه‌شون کن تا ارزش کل دارایی‌ت هر روز با قیمت روز حساب بشه."
              primary={{ label: dict.wealth.addAsset, onPress: () => nav.navigate('AddWealthAsset') }}
              secondary={{ label: 'حساب بانکی', onPress: () => nav.navigate('SettingsAccounts') }}
              note="قیمت‌ها فقط خونده می‌شن؛ پولت هیچ معامله‌ای انجام نمی‌ده."
              noteIcon={ShieldCheck}
            />
          </View>
        ) : (
          <>
            <AccountsList
              accounts={[...groups.banks, ...groups.cash]}
              sub={acc => smsLabel(acc, resolveAssetClass(acc) === 'cash')}
              hidden={hidden}
              onOpen={id => nav.navigate('SettingsAccounts', { accountId: id })}
            />
            <InvestmentsList
              accounts={groups.investments}
              hidden={hidden}
              onOpen={id => nav.navigate('AssetDetail', { id })}
            />
          </>
        )}

        <DebtsRow
          owedRial={summary.owedRial ?? 0}
          owedToMeRial={summary.owedToMeRial ?? 0}
          hidden={hidden}
          onPress={() => nav.navigate('Obligations')}
        />
        {snapshot.settings.allocationTargets ? (
          <View style={{ marginTop: 12 }}>
            <AllocationTargetCard />
          </View>
        ) : null}
      </ScrollView>
      <LStatusScrim />
    </NightCanvas>
  );
}
