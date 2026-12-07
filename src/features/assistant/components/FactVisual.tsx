import React from 'react';
import { View } from 'react-native';
import { ArrowLeftRight, ChevronLeft, Inbox, MessageSquareWarning, Wallet } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { MoneyText } from '../../../components/ui/MoneyText';
import { PressScale } from '../../../components/ui/PressScale';
import { LAmount, LIconTile, LProgress, LRing, useLapis } from '../../../components/lapis/Lapis';
import { categoryIcons } from '../../../components/lists/TransactionRow';
import type { Fact } from '../../../engine/ai';
import { LAPIS_FONT, LAPIS_RADIUS, LAPIS_TYPE, lapisCategoryHue, type LapisPalette } from '../../../theme/lapis';
import { formatCompactToman, formatTomanFromRial } from '../../../utils/currency/money';
import { toPersianDigits } from '../../../utils/numbers/digits';
import type { CategoryId } from '../../../types/finance';

type FactOf<K extends Fact['kind']> = Extract<Fact, { kind: K }>;
type Money = { full: (rial: number) => string; compact: (rial: number) => string };
type PartProps<K extends Fact['kind']> = { fact: FactOf<K>; money: Money; p: LapisPalette; mode: 'light' | 'dark' };

const MASK = '••••';

/** A visual for each kind of answer. Returns null for answers whose sentence says it all. */
export function FactVisual({ fact, hidden }: { fact: Fact; hidden: boolean }) {
  const { p, mode } = useLapis();
  const money: Money = hidden
    ? { full: () => MASK, compact: () => MASK }
    : { full: rial => formatTomanFromRial(Math.abs(rial)), compact: rial => formatCompactToman(Math.abs(rial)) };
  const props = { money, p, mode };
  switch (fact.kind) {
    case 'monthSummary':
      return <MonthSummaryVisual fact={fact} {...props} />;
    case 'categorySpend':
      return <CategoryVisual fact={fact} {...props} />;
    case 'topCategories':
      return <TopCategoriesVisual fact={fact} {...props} />;
    case 'forecast':
      return <ForecastVisual fact={fact} {...props} />;
    case 'safeToSpend':
      return <SafeToSpendVisual fact={fact} {...props} />;
    case 'monthChange':
      return <MonthChangeVisual fact={fact} {...props} />;
    case 'topMerchants':
      return <TopMerchantsVisual fact={fact} {...props} />;
    case 'balance':
      return fact.accountCount > 0 ? (
        <Figure icon={Wallet} label={`${toPersianDigits(fact.accountCount)} حساب`} value={money.full(fact.totalRial)} p={p} />
      ) : null;
    case 'transfers':
      return fact.count > 0 ? (
        <Figure icon={ArrowLeftRight} label={`${toPersianDigits(fact.count)} انتقال`} value={money.full(fact.totalRial)} p={p} />
      ) : null;
    case 'reviewQueue':
      return <ReviewVisual fact={fact} {...props} />;
    case 'lastTransaction':
    case 'noData':
      return null;
  }
}

function Tile({ children, p, active }: { children: React.ReactNode; p: LapisPalette; active?: boolean }) {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: active ? p.lapisSoft : p.tile,
        borderRadius: LAPIS_RADIUS.tile,
        paddingVertical: 10,
        paddingHorizontal: 12,
        gap: 2,
      }}>
      {children}
    </View>
  );
}

function TileLabel({ text, p }: { text: string; p: LapisPalette }) {
  return <AppText style={[LAPIS_TYPE.micro, { color: p.muted, textAlign: 'right' }]}>{text}</AppText>;
}

function MonthSummaryVisual({ fact, money, p }: PartProps<'monthSummary'>) {
  const cells = [
    { key: 'income', label: 'درآمد', rial: fact.incomeRial, flow: 'in' as const },
    { key: 'expense', label: 'هزینه', rial: fact.expenseRial, flow: 'out' as const },
    { key: 'savings', label: fact.savingsRial >= 0 ? 'پس‌انداز' : 'کسری', rial: fact.savingsRial, flow: 'plain' as const },
  ];
  return (
    <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
      {cells.map(cell => (
        <Tile key={cell.key} p={p} active={fact.focus === cell.key}>
          <TileLabel text={cell.label} p={p} />
          <LAmount text={money.compact(cell.rial)} flow={cell.flow} align="right" />
        </Tile>
      ))}
    </View>
  );
}

function CategoryBadge({ id, mode }: { id: CategoryId; mode: 'light' | 'dark' }) {
  const hue = lapisCategoryHue(id, mode);
  const Icon = categoryIcons[id];
  return (
    <View style={{ width: 36, height: 36, borderRadius: LAPIS_RADIUS.icon, backgroundColor: hue.bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon size={18} color={hue.fg} strokeWidth={1.8} />
    </View>
  );
}

function CategoryVisual({ fact, money, p, mode }: PartProps<'categorySpend'>) {
  return (
    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, backgroundColor: p.tile, borderRadius: LAPIS_RADIUS.tile, padding: 10 }}>
      <CategoryBadge id={fact.category} mode={mode} />
      <AppText style={[LAPIS_TYPE.cardTitle, { flex: 1, color: p.ink, textAlign: 'right' }]}>{fact.label}</AppText>
      <LAmount text={money.full(fact.amountRial)} flow={fact.amountRial > 0 ? 'out' : 'plain'} />
    </View>
  );
}

function TopCategoriesVisual({ fact, money, mode, p }: PartProps<'topCategories'>) {
  const max = Math.max(...fact.rows.map(row => row.amountRial));
  return (
    <View style={{ gap: 12 }}>
      {fact.rows.map(row => {
        const hue = lapisCategoryHue(row.category, mode);
        return (
          <View key={row.category} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}>
            <CategoryBadge id={row.category} mode={mode} />
            <View style={{ flex: 1, gap: 6 }}>
              <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between' }}>
                <AppText style={[LAPIS_TYPE.label, { color: p.ink }]}>{row.label}</AppText>
                <MoneyText style={[LAPIS_TYPE.label, { fontFamily: LAPIS_FONT.semibold, color: p.text2 }]}>{money.compact(row.amountRial)}</MoneyText>
              </View>
              <LProgress value={max > 0 ? row.amountRial / max : 0} color={hue.fg} height={6} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

function ForecastVisual({ fact, money, p }: PartProps<'forecast'>) {
  const scale = Math.max(fact.highRial, fact.lastMonthRial, fact.spentRial, 1);
  const over = fact.lastMonthRial > 0 && fact.projectedRial > fact.lastMonthRial;
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
        <Tile p={p}>
          <TileLabel text="تا امروز" p={p} />
          <LAmount text={money.compact(fact.spentRial)} flow="out" align="right" />
        </Tile>
        <Tile p={p} active>
          <TileLabel text="پیش‌بینی آخر ماه" p={p} />
          <LAmount text={money.compact(fact.projectedRial)} flow="plain" align="right" />
        </Tile>
      </View>
      <LProgress
        value={fact.spentRial / scale}
        color={over ? p.expense : p.lapis}
        height={8}
        marker={fact.lastMonthRial > 0 ? fact.lastMonthRial / scale : undefined}
      />
      <AppText style={[LAPIS_TYPE.micro, { color: p.muted, textAlign: 'right' }]}>
        {fact.lastMonthRial > 0 ? `خط سیاه: ماه قبل (${money.compact(fact.lastMonthRial)})، ` : ''}
        {`${toPersianDigits(fact.daysLeft)} روز تا آخر ماه`}
      </AppText>
    </View>
  );
}

function SafeToSpendVisual({ fact, money, p }: PartProps<'safeToSpend'>) {
  if (fact.basis === 'none') {
    return null;
  }
  const left = Math.max(0, fact.leftRial);
  const ratio = fact.capRial > 0 ? left / fact.capRial : 0;
  const over = fact.leftRial < 0;
  return (
    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 14, backgroundColor: p.tile, borderRadius: LAPIS_RADIUS.tile, padding: 12 }}>
      <LRing value={ratio} size={64} stroke={7} color={over ? p.expense : p.positive} track={p.surface}>
        <AppText style={[LAPIS_TYPE.micro, { fontFamily: LAPIS_FONT.bold, color: p.ink }]}>
          {`${toPersianDigits(Math.round(ratio * 100))}٪`}
        </AppText>
      </LRing>
      <View style={{ flex: 1, gap: 2 }}>
        <TileLabel text={over ? 'بیشتر از سقف امروز' : 'مانده برای امروز'} p={p} />
        <LAmount text={money.full(fact.leftRial)} flow={over ? 'out' : 'plain'} size="figure" align="right" />
        <AppText style={[LAPIS_TYPE.micro, { color: p.muted, textAlign: 'right' }]}>
          {`سقف امروز ${money.compact(fact.capRial)}`}
        </AppText>
      </View>
    </View>
  );
}

function MonthChangeVisual({ fact, money, p, mode }: PartProps<'monthChange'>) {
  const max = Math.max(fact.currentRial, fact.previousRial, 1);
  const bars = [
    { key: 'cur', label: 'این ماه', rial: fact.currentRial, color: p.lapis },
    { key: 'prev', label: 'ماه قبل', rial: fact.previousRial, color: p.lapisMid },
  ];
  return (
    <View style={{ gap: 12 }}>
      {bars.map(bar => (
        <View key={bar.key} style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between' }}>
            <AppText style={[LAPIS_TYPE.label, { color: p.text2 }]}>{bar.label}</AppText>
            <MoneyText style={[LAPIS_TYPE.label, { fontFamily: LAPIS_FONT.semibold, color: p.ink }]}>{money.compact(bar.rial)}</MoneyText>
          </View>
          <LProgress value={bar.rial / max} color={bar.color} height={8} />
        </View>
      ))}
      {fact.movers.filter(row => row.deltaRial !== 0).map(row => (
        <View key={row.category} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}>
          <CategoryBadge id={row.category} mode={mode} />
          <AppText style={[LAPIS_TYPE.label, { flex: 1, color: p.ink, textAlign: 'right' }]}>{row.label}</AppText>
          <DeltaPill rial={row.deltaRial} text={money.compact(row.deltaRial)} p={p} />
        </View>
      ))}
    </View>
  );
}

function DeltaPill({ rial, text, p }: { rial: number; text: string; p: LapisPalette }) {
  const up = rial > 0;
  return (
    <View style={{ backgroundColor: up ? p.expenseSoft : p.positiveSoft, borderRadius: LAPIS_RADIUS.pill, paddingHorizontal: 10, paddingVertical: 2 }}>
      <MoneyText style={[LAPIS_TYPE.micro, { fontFamily: LAPIS_FONT.semibold, color: up ? p.expense : p.positive }]}>
        {`⁦${up ? '+' : '−'}${text}⁩`}
      </MoneyText>
    </View>
  );
}

function TopMerchantsVisual({ fact, money, p }: PartProps<'topMerchants'>) {
  return (
    <View style={{ backgroundColor: p.tile, borderRadius: LAPIS_RADIUS.tile, paddingHorizontal: 12 }}>
      {fact.rows.map((row, index) => (
        <View
          key={row.name}
          style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10, minHeight: 48, borderTopWidth: index ? 1 : 0, borderTopColor: p.line }}>
          <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: index === 0 ? p.lapis : p.surface, alignItems: 'center', justifyContent: 'center' }}>
            <AppText style={[LAPIS_TYPE.micro, { fontFamily: LAPIS_FONT.bold, color: index === 0 ? '#FFFFFF' : p.text2 }]}>
              {toPersianDigits(index + 1)}
            </AppText>
          </View>
          <View style={{ flex: 1 }}>
            <AppText numberOfLines={1} style={[LAPIS_TYPE.label, { color: p.ink, textAlign: 'right' }]}>{row.name}</AppText>
            <AppText style={[LAPIS_TYPE.micro, { color: p.muted, textAlign: 'right' }]}>{`${toPersianDigits(row.count)} خرید`}</AppText>
          </View>
          <MoneyText style={[LAPIS_TYPE.label, { fontFamily: LAPIS_FONT.semibold, color: p.ink }]}>{money.compact(row.totalRial)}</MoneyText>
        </View>
      ))}
    </View>
  );
}

function ReviewVisual({ fact, p }: PartProps<'reviewQueue'>) {
  if (fact.reviewCount === 0 && fact.unknownSmsCount === 0) {
    return null;
  }
  return (
    <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
      <Tile p={p}>
        <LIconTile icon={Inbox} tone="warn" size={28} />
        <AppText style={[LAPIS_TYPE.figure, { color: p.ink, textAlign: 'right' }]}>{toPersianDigits(fact.reviewCount)}</AppText>
        <TileLabel text="در صف بررسی" p={p} />
      </Tile>
      <Tile p={p}>
        <LIconTile icon={MessageSquareWarning} tone="neutral" size={28} />
        <AppText style={[LAPIS_TYPE.figure, { color: p.ink, textAlign: 'right' }]}>{toPersianDigits(fact.unknownSmsCount)}</AppText>
        <TileLabel text="پیامک ناشناخته" p={p} />
      </Tile>
    </View>
  );
}

function Figure({ icon, label, value, p }: { icon: typeof Wallet; label: string; value: string; p: LapisPalette }) {
  return (
    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, backgroundColor: p.tile, borderRadius: LAPIS_RADIUS.tile, padding: 12 }}>
      <LIconTile icon={icon} tone="brand" />
      <View style={{ flex: 1 }}>
        <TileLabel text={label} p={p} />
        <LAmount text={value} flow="plain" size="figure" align="right" />
      </View>
    </View>
  );
}

/** A quiet link under an answer that opens the screen with the full picture. */
export function FactLink({ label, onPress }: { label: string; onPress: () => void }) {
  const { p } = useLapis();
  return (
    <PressScale
      onPress={onPress}
      accessibilityRole="link"
      hitSlop={8}
      style={{ flexDirection: 'row-reverse', alignItems: 'center', alignSelf: 'flex-end', gap: 2, paddingTop: 2 }}>
      <AppText style={[LAPIS_TYPE.kicker, { color: p.lapisText }]}>{label}</AppText>
      <ChevronLeft size={16} color={p.lapisText} />
    </PressScale>
  );
}
