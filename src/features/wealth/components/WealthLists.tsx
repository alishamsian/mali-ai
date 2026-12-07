import React from 'react';
import { View } from 'react-native';
import { Coins, DollarSign, Gem, Scale, TrendingUp } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { LAmount, LCard, LLink, LRow, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_RADIUS, LAPIS_TYPE } from '../../../theme/lapis';
import { formatCompactToman } from '../../../utils/currency/money';
import { toPersianDigits } from '../../../utils/numbers/digits';
import type { FinancialAccount } from '../../../types/finance';
import { resolveAssetClass } from '../catalog/classes';
import { supportsLivePrice } from '../pricing/symbols';
import { holdingPerformance } from '../engine/portfolio';

const MASK = '••••';
const GOLDISH = new Set(['gold', 'silver', 'jewelry']);

type Quote = { key: string; name: string; unit: string; priceRial: number; kind: 'gold' | 'currency' | 'other' };

/** One quote per live-priced holding (plus the dollar rate the app keeps), most valuable first. */
export function marketQuotes(accounts: FinancialAccount[], usdRateRial?: number): Quote[] {
  const seen = new Set<string>();
  const out: Quote[] = [];
  for (const a of [...accounts].sort((x, y) => y.balanceRial - x.balanceRial)) {
    if (!supportsLivePrice(a) || !a.unitPriceRial) {
      continue;
    }
    const cls = resolveAssetClass(a);
    const key = `${cls}:${a.name}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    const unit = (a.details as { unit?: string } | undefined)?.unit;
    out.push({
      key,
      name: a.name,
      unit: unit === 'gram' ? 'هر گرم' : cls === 'currency' ? 'هر واحد' : 'هر عدد',
      priceRial: a.unitPriceRial,
      kind: GOLDISH.has(cls) ? 'gold' : cls === 'currency' ? 'currency' : 'other',
    });
  }
  if (usdRateRial && !out.some(q => q.kind === 'currency')) {
    out.push({ key: 'usd', name: 'دلار آمریکا', unit: 'هر دلار', priceRial: usdRateRial, kind: 'currency' });
  }
  return out.slice(0, 4);
}

/** «قیمت بازار»: today's unit prices of what you hold, with the way to price alerts. */
export function MarketCard({
  quotes,
  updatedLabel,
  onAlerts,
  onRefresh,
}: {
  quotes: Quote[];
  updatedLabel?: string;
  onAlerts: () => void;
  onRefresh?: () => void;
}) {
  const { p } = useLapis();
  if (quotes.length === 0) {
    return null;
  }
  return (
    <LCard nested title="قیمت بازار" end={<LLink label="رصد و هشدارها" onPress={onAlerts} testID="wealth-market-alerts" />} style={{ marginHorizontal: 16, marginTop: 12 }}>
      {quotes.map((q, i) => (
        <LRow
          key={q.key}
          icon={q.kind === 'gold' ? Gem : q.kind === 'currency' ? DollarSign : Coins}
          tone={q.kind === 'gold' ? 'warn' : 'brand'}
          title={q.name}
          subtitle={q.unit}
          divider={i > 0}
          end={<LAmount text={formatCompactToman(q.priceRial)} flow="plain" />}
        />
      ))}
      {updatedLabel ? (
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 8, marginTop: 4, marginBottom: 4 }}>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
            <TrendingUp size={14} color={p.muted} />
            <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>{updatedLabel}</AppText>
          </View>
          {onRefresh ? <LLink label="به‌روزرسانی" onPress={onRefresh} /> : null}
        </View>
      ) : null}
    </LCard>
  );
}

/** «حساب‌ها»: bank accounts and cash as one quiet list (letter avatar, last activity, balance). */
export function AccountsList({
  accounts,
  sub,
  hidden,
  onOpen,
}: {
  accounts: FinancialAccount[];
  sub: (account: FinancialAccount) => string;
  hidden: boolean;
  onOpen: (id: string) => void;
}) {
  const { p } = useLapis();
  if (accounts.length === 0) {
    return null;
  }
  const total = accounts.reduce((s, a) => s + a.balanceRial, 0);
  return (
    <LCard
      nested
      title="حساب‌ها"
      end={<AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>{hidden ? MASK : `${formatCompactToman(total)} — ${toPersianDigits(accounts.length)} حساب`}</AppText>}
      style={{ marginHorizontal: 16, marginTop: 12 }}>
      {accounts.map((a, i) => (
        <LRow
          key={a.id}
          leading={
            <View style={{ width: 40, height: 40, borderRadius: LAPIS_RADIUS.icon + 2, backgroundColor: p.lapisSoft, alignItems: 'center', justifyContent: 'center' }}>
              <AppText style={{ fontFamily: LAPIS_FONT.bold, fontSize: 16, lineHeight: 24, color: p.lapisText }}>{a.name.replace(/^\s*(بانک|بانك|موسسه|مؤسسه)\s+/, '').trim().charAt(0) || '؟'}</AppText>
            </View>
          }
          title={a.name}
          subtitle={sub(a) || undefined}
          divider={i > 0}
          onPress={() => onOpen(a.id)}
          testID={`wealth-account-${a.id}`}
          end={<LAmount text={hidden ? MASK : formatCompactToman(a.balanceRial)} flow="plain" />}
        />
      ))}
    </LCard>
  );
}

const pctLabel = (pct: number) => `${pct >= 0 ? '+' : '−'}${toPersianDigits(Math.round(Math.abs(pct)))}٪`;

/** «سرمایه‌گذاری»: gold, currency and other holdings as a list (amount held, unit price, gain). */
export function InvestmentsList({
  accounts,
  hidden,
  onOpen,
}: {
  accounts: FinancialAccount[];
  hidden: boolean;
  onOpen: (id: string) => void;
}) {
  const { p, mode } = useLapis();
  if (accounts.length === 0) {
    return null;
  }
  const total = accounts.reduce((sum, a) => sum + a.balanceRial, 0);
  const cost = accounts.reduce((sum, a) => sum + holdingPerformance(a).costBasisRial, 0);
  const gain = total - cost;
  return (
    <LCard
      nested
      title="سرمایه‌گذاری"
      end={
        cost > 0 && !hidden ? (
          <View style={{ backgroundColor: gain >= 0 ? p.positiveSoft : p.expenseSoft, borderRadius: 99, paddingHorizontal: 8, paddingVertical: 1 }}>
            <AppText style={[LAPIS_TYPE.micro, { color: gain >= 0 ? p.positive : p.expense, fontFamily: LAPIS_FONT.semibold }]}>
              {`${gain >= 0 ? 'سود کل +' : 'زیان کل −'}${formatCompactToman(Math.abs(gain))}`}
            </AppText>
          </View>
        ) : undefined
      }
      style={{ marginHorizontal: 16, marginTop: 12 }}>
      {accounts.map((a, i) => {
        const cls = resolveAssetClass(a);
        const gold = GOLDISH.has(cls);
        const perf = holdingPerformance(a);
        const details = a.details as { weight?: number; unit?: string } | undefined;
        const qty = details?.weight
          ? `${toPersianDigits(details.weight)} ${details.unit === 'gram' ? 'گرم' : details.unit ?? ''}`
          : a.quantity
          ? `${toPersianDigits(a.quantity)} ${cls === 'currency' ? 'واحد' : 'عدد'}`
          : '';
        const unit = a.unitPriceRial ? `هر ${details?.unit === 'gram' ? 'گرم' : 'واحد'} ${formatCompactToman(a.unitPriceRial)}` : '';
        const tileBg = gold ? (mode === 'dark' ? '#3A2E12' : '#F6E7C1') : p.lapisSoft;
        const tileFg = gold ? (mode === 'dark' ? '#F2C46B' : '#9A6B0A') : p.lapisText;
        return (
          <LRow
            key={a.id}
            leading={
              <View style={{ width: 40, height: 40, borderRadius: LAPIS_RADIUS.icon + 2, backgroundColor: tileBg, alignItems: 'center', justifyContent: 'center' }}>
                <AppText style={{ fontFamily: LAPIS_FONT.bold, fontSize: 16, lineHeight: 24, color: tileFg }}>
                  {cls === 'currency' ? '$' : a.name.trim().charAt(0) || '؟'}
                </AppText>
              </View>
            }
            title={a.name}
            subtitle={[qty, unit].filter(Boolean).join(' — ') || undefined}
            divider={i > 0}
            onPress={() => onOpen(a.id)}
            testID={`wealth-investment-${a.id}`}
            end={
              <View style={{ alignItems: 'flex-start' }}>
                <LAmount text={hidden ? MASK : formatCompactToman(a.balanceRial)} flow="plain" />
                {perf.unrealizedPlPct != null && !hidden ? (
                  <AppText style={[LAPIS_TYPE.micro, { color: perf.unrealizedPlPct >= 0 ? p.positive : p.expense, fontFamily: LAPIS_FONT.semibold }]}>
                    {pctLabel(perf.unrealizedPlPct)}
                  </AppText>
                ) : null}
              </View>
            }
          />
        );
      })}
    </LCard>
  );
}

/** «بدهی‌ها و طلب‌ها» as one row: both totals, and a reminder they are already in net worth. */
export function DebtsRow({ owedRial, owedToMeRial, hidden, onPress }: { owedRial: number; owedToMeRial: number; hidden: boolean; onPress: () => void }) {
  const { p } = useLapis();
  if (owedRial <= 0 && owedToMeRial <= 0) {
    return null;
  }
  const money = (rial: number) => (hidden ? MASK : formatCompactToman(rial));
  return (
    <LCard nested style={{ marginHorizontal: 16, marginTop: 12 }}>
      <LRow
        icon={Scale}
        tone="neutral"
        title="بدهی‌ها و طلب‌ها"
        end={<AppText style={[LAPIS_TYPE.micro, { color: p.muted }]}>در ارزش خالص</AppText>}
        subtitle={`بدهی ${money(owedRial)} — طلب ${money(owedToMeRial)}`}
        chevron
        onPress={onPress}
        testID="wealth-debts"
      />
    </LCard>
  );
}
