import { appAlert } from '../../../components/ui/AppAlert';
import React, { useMemo } from 'react';
import { ScrollView, View } from 'react-native';
import { Pencil, SearchX } from 'lucide-react-native';
import { LButton, LCard, LCardHeader, LHeader, LIconButton, LStatusScrim, useLapis } from '../../../components/lapis/Lapis';
import { LEmptyState } from '../../../components/lapis/LEmptyState';
import { LAPIS_FONT, LAPIS_TYPE } from '../../../theme/lapis';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { AppText } from '../../../components/ui/AppText';
import { Sparkline } from '../../../components/charts/Charts';
import { t, interpolate } from '../../../i18n';
import { formatCompactToman, formatTomanFromRial, displayUnitLabel } from '../../../utils/currency/money';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { useFinanceStore } from '../../../store/finance/store';
import type { RootStackParamList } from '../../../app/navigation/types';
import { ASSET_CLASS_META, resolveAssetClass } from '../catalog/classes';
import { holdingPerformance } from '../engine/portfolio';

function Rows({ rows }: { rows: { k: string; v: string }[] }) {
  const { p } = useLapis();
  return (
    <>
      {rows.map((r, i) => (
        <View key={r.k} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10, minHeight: 46, borderTopWidth: i ? 1 : 0, borderColor: p.line }}>
          <AppText style={[LAPIS_TYPE.caption, { color: p.text2, textAlign: 'right' }]}>{r.k}</AppText>
          <AppText style={[LAPIS_TYPE.label, { flex: 1, color: p.ink, textAlign: 'left', fontFamily: LAPIS_FONT.semibold }]} numberOfLines={1}>
            {r.v}
          </AppText>
        </View>
      ))}
    </>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  const { p } = useLapis();
  return (
    <LCard style={{ width: '48.5%', paddingVertical: 14, gap: 2 }}>
      <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>{label}</AppText>
      <AppText style={[LAPIS_TYPE.heading, { color: tone ?? p.ink, textAlign: 'right' }]} numberOfLines={1}>
        {value}
      </AppText>
      {sub ? <AppText style={[LAPIS_TYPE.micro, { color: p.muted, textAlign: 'right' }]}>{sub}</AppText> : null}
    </LCard>
  );
}

export function AssetDetailScreen() {
  const insets = useSafeAreaInsets();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'AssetDetail'>>();
  const { p } = useLapis();
  const dict = t();
  const snapshot = useFinanceStore(s => s.snapshot);
  const deleteAccount = useFinanceStore(s => s.deleteAccount);
  const account = snapshot.accounts.find(a => a.id === route.params.id);
  const hidden = snapshot.settings.hideBalances;

  const content = useMemo(() => {
    if (!account) {
      return null;
    }
    const cls = resolveAssetClass(account);
    const meta = ASSET_CLASS_META[cls];
    const perf = holdingPerformance(account);
    const d = account.details;
    const history = (account.valueHistory ?? []).map(h => h.valueRial);
    const plUp = (perf.unrealizedPlPct ?? 0) >= 0;

    const typeRows: Array<{ k: string; v: string }> = [];
    if (d?.class === 'gold') {
      typeRows.push(
        { k: dict.wealth.fields.goldType, v: dict.wealth.goldTypes[d.goldType] },
        {
          k: dict.wealth.fields.weight,
          v: `${toPersianDigits(String(d.weight))} ${dict.wealth.goldUnits[d.unit]}`,
        },
        {
          k: dict.wealth.fields.purity,
          v: d.purity != null ? toPersianDigits(String(d.purity)) : '—',
        },
        {
          k: dict.wealth.fields.unitPrice,
          v: hidden ? '••••' : formatTomanFromRial(d.currentPricePerUnitRial),
        },
        {
          k: dict.wealth.fields.purchasePrice,
          v: hidden ? '••••' : formatTomanFromRial(d.purchasePriceRial),
        },
      );
    } else if (d?.class === 'silver') {
      typeRows.push(
        { k: dict.wealth.fields.silverType, v: dict.wealth.silverTypes[d.silverType] },
        {
          k: dict.wealth.fields.weight,
          v: `${toPersianDigits(String(d.weight))} ${dict.wealth.silverUnits[d.unit]}`,
        },
        { k: dict.wealth.fields.purity, v: toPersianDigits(String(d.purity)) },
        {
          k: dict.wealth.fields.spotPerGram,
          v: hidden ? '••••' : formatTomanFromRial(d.currentPricePerUnitRial),
        },
        {
          k: dict.wealth.fields.purchasePrice,
          v: hidden ? '••••' : formatTomanFromRial(d.purchasePriceRial),
        },
      );
    } else if (d?.class === 'currency') {
      typeRows.push(
        {
          k: dict.wealth.fields.fxAmount,
          v: `${toPersianDigits(String(d.amount))} ${d.currencyCode}`,
        },
        {
          k: dict.wealth.fields.avgRate,
          v: hidden ? '••••' : formatTomanFromRial(d.averagePurchaseRateRial),
        },
        {
          k: dict.wealth.fields.currentRate,
          v: hidden ? '••••' : formatTomanFromRial(d.currentRateRial),
        },
      );
    } else if (d?.class === 'crypto') {
      typeRows.push(
        { k: dict.wealth.fields.quantity, v: `${toPersianDigits(String(d.quantity))} ${d.symbol}` },
        {
          k: dict.wealth.fields.avgBuy,
          v: hidden ? '••••' : formatTomanFromRial(d.averageBuyPriceRial),
        },
        {
          k: dict.wealth.fields.currentPrice,
          v: hidden ? '••••' : formatTomanFromRial(d.currentPriceRial),
        },
        { k: dict.wealth.fields.venue, v: d.venue ?? '—' },
        { k: dict.wealth.fields.network, v: d.network ?? '—' },
        { k: dict.wealth.fields.address, v: d.addressMasked ?? '—' },
      );
    } else if (d?.class === 'real_estate') {
      typeRows.push(
        { k: dict.wealth.fields.city, v: d.city },
        {
          k: dict.wealth.fields.area,
          v: `${toPersianDigits(String(d.areaSqm))} ${dict.wealth.sqm}`,
        },
        {
          k: dict.wealth.fields.ownershipPct,
          v: `${toPersianDigits(String(d.ownershipPercent))}٪`,
        },
        {
          k: dict.wealth.fields.estimatedValue,
          v: hidden ? '••••' : formatTomanFromRial(d.estimatedValueRial),
        },
        {
          k: dict.wealth.fields.mortgage,
          v: hidden ? '••••' : formatTomanFromRial(d.mortgageRial ?? 0),
        },
        {
          k: dict.wealth.fields.monthlyRent,
          v: hidden ? '••••' : formatTomanFromRial(d.monthlyRentRial ?? 0),
        },
      );
    } else if (d?.class === 'vehicle') {
      typeRows.push(
        { k: dict.wealth.fields.brand, v: `${d.brand} ${d.model}` },
        { k: dict.wealth.fields.year, v: toPersianDigits(String(d.year)) },
        {
          k: dict.wealth.fields.purchasePrice,
          v: hidden ? '••••' : formatTomanFromRial(d.purchasePriceRial),
        },
        {
          k: dict.wealth.fields.estimatedValue,
          v: hidden ? '••••' : formatTomanFromRial(d.estimatedValueRial),
        },
      );
    } else if (d?.class === 'bank') {
      typeRows.push(
        { k: dict.wealth.fields.accountType, v: dict.wealth.bankTypes[d.accountType] },
        { k: dict.accounts.card, v: d.cardLast4 ? `•••• ${toPersianDigits(d.cardLast4)}` : '—' },
        { k: dict.wealth.fields.currency, v: d.currency },
      );
    } else if (d?.class === 'stock') {
      typeRows.push(
        { k: dict.wealth.fields.symbol, v: d.symbol },
        { k: dict.wealth.fields.company, v: d.company },
        { k: dict.wealth.fields.quantity, v: toPersianDigits(String(d.quantity)) },
      );
    } else if (d?.class === 'fund') {
      typeRows.push(
        { k: dict.wealth.fields.fundName, v: d.fundName },
        { k: dict.wealth.fields.units, v: toPersianDigits(String(d.units)) },
      );
    } else if (d?.class === 'business') {
      typeRows.push(
        {
          k: dict.wealth.fields.ownershipPct,
          v: `${toPersianDigits(String(d.ownershipPercent))}٪`,
        },
        {
          k: dict.wealth.fields.businessValue,
          v: hidden ? '••••' : formatTomanFromRial(d.estimatedBusinessValueRial),
        },
      );
    }

    return { cls, meta, perf, plUp, history, typeRows };
  }, [account, dict, hidden]);

  if (!account || !content) {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg, paddingTop: insets.top }}>
        <LHeader title={dict.wealth.notFound} onBack={() => nav.goBack()} />
        <LEmptyState
          icon={SearchX}
          title={dict.wealth.notFound}
          body={dict.wealth.notFoundHint}
          primary={{ label: dict.common.back, onPress: () => nav.goBack() }}
          style={{ marginHorizontal: 16 }}
        />
      </View>
    );
  }

  const { cls, meta, perf, plUp, history, typeRows } = content;

  const linkedTxCount = snapshot.transactions.filter(tx => tx.accountId === account.id).length;

  const remove = () => {
    const body =
      linkedTxCount > 0
        ? interpolate(dict.wealth.deleteWithTx, { n: linkedTxCount })
        : dict.accounts.deleteBody;
    appAlert(dict.accounts.deleteTitle, body, [
      { text: dict.common.cancel, style: 'cancel' },
      {
        text: dict.transactions.delete,
        style: 'destructive',
        onPress: () => {
          deleteAccount(account.id);
          nav.goBack();
        },
      },
    ]);
  };

  const mask = (rial: number) => (hidden ? '••••' : formatCompactToman(rial));
  const plTone = plUp ? p.positive : p.expense;
  const plPct = perf.unrealizedPlPct != null ? `${toPersianDigits(Math.abs(perf.unrealizedPlPct).toFixed(1))}٪ ${plUp ? 'سود' : 'زیان'}` : undefined;
  const edit = () => nav.navigate('AddWealthAsset', { id: account.id, assetClass: cls });

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 32 }}>
        <LHeader
          title={account.name}
          onBack={() => nav.goBack()}
          end={<LIconButton icon={Pencil} onPress={edit} accessibilityLabel={dict.accounts.edit} />}
        />
        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          <LCard style={{ gap: 4, overflow: 'hidden' }} testID="asset-hero">
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
                <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: meta.accentMuted, alignItems: 'center', justifyContent: 'center' }}>
                  <AppText style={{ fontSize: 12, lineHeight: 18, color: meta.accent, fontFamily: LAPIS_FONT.bold }}>{dict.wealth.classes[cls].charAt(0)}</AppText>
                </View>
                <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>{`ارزش الان — ${dict.wealth.classes[cls]}`}</AppText>
              </View>
              <AppText style={[LAPIS_TYPE.micro, { color: p.faint }]}>
                {account.priceSource === 'provider' ? dict.wealth.sourceProvider : dict.wealth.sourceManual}
              </AppText>
            </View>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
              <AppText style={[LAPIS_TYPE.display, { color: p.ink }]}>{hidden ? '••••••' : formatTomanFromRial(perf.netValueRial)}</AppText>
              <AppText style={[LAPIS_TYPE.label, { color: p.muted }]}>{displayUnitLabel()}</AppText>
            </View>
            {perf.supportsPl && plPct ? (
              <View style={{ alignSelf: 'flex-end', borderRadius: 99, backgroundColor: plUp ? p.positiveSoft : p.expenseSoft, paddingHorizontal: 10, paddingVertical: 3 }}>
                <AppText style={[LAPIS_TYPE.caption, { color: plTone, fontFamily: LAPIS_FONT.semibold }]}>
                  {`${hidden ? '••••' : formatCompactToman(Math.abs(perf.unrealizedPlRial))} — ${plPct}`}
                </AppText>
              </View>
            ) : null}
            {history.length >= 2 ? (
              <View style={{ marginTop: 10, alignItems: 'center' }}>
                <Sparkline points={history} color={meta.accent} width={320} height={80} />
              </View>
            ) : null}
          </LCard>

          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 }}>
            <Stat label={dict.wealth.currentValue} value={mask(perf.currentValueRial)} />
            <Stat label={dict.wealth.costBasis} value={mask(perf.costBasisRial)} sub="بهای خرید تو" />
            {perf.supportsPl ? <Stat label={dict.wealth.unrealizedPl} value={mask(perf.unrealizedPlRial)} sub={plPct} tone={plTone} /> : null}
            {perf.liabilityRial > 0 ? <Stat label={dict.wealth.liability} value={mask(perf.liabilityRial)} tone={p.expense} /> : null}
            <Stat label={dict.wealth.liquidityLabel} value={dict.wealth.liquidity[account.liquidity ?? meta.defaultLiquidity]} />
          </View>

          {typeRows.length > 0 ? (
            <LCard style={{ paddingVertical: 4 }}>
              <LCardHeader title={dict.wealth.details} />
              <Rows rows={typeRows} />
            </LCard>
          ) : null}

          {account.notes ? (
            <LCard style={{ gap: 6 }}>
              <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink, textAlign: 'right' }]}>{dict.wealth.fields.notes}</AppText>
              <AppText style={[LAPIS_TYPE.body, { color: p.text2, textAlign: 'right' }]}>{account.notes}</AppText>
            </LCard>
          ) : null}

          <View style={{ flexDirection: 'row-reverse', gap: 8, marginTop: 4 }}>
            <LButton label={dict.accounts.edit} onPress={edit} style={{ flex: 1 }} />
            <LButton label={dict.transactions.delete} kind="danger" onPress={remove} style={{ flex: 1 }} />
          </View>
        </View>
      </ScrollView>
      <LStatusScrim />
    </View>
  );
}
