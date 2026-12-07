import React from 'react';
import { View } from 'react-native';
import { ArrowDownLeft, ArrowUpRight, Share2 } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { MoneyText } from '../../../components/ui/MoneyText';
import { PressScale } from '../../../components/ui/PressScale';
import { LCard, LProgress, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_RADIUS, LAPIS_TYPE } from '../../../theme/lapis';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { formatCompactToman, formatTomanLabel, type DisplayCurrency } from '../../../utils/currency/money';
import { interpolate, t } from '../../../i18n';
import type { DaySummary } from '../../../engine/insights/dailyLedger';

/**
 * The selected day at a glance: money out and in, and on today how much of the day's
 * share of the budget is spent.
 */
export function DaySummaryCard({
  summary,
  budgetHint,
  hidden,
  currency,
  isToday,
  prefix,
  dateLabel,
  onShare,
}: {
  summary: DaySummary;
  budgetHint: { remainingMonthRial: number; dailyAllowanceRial: number } | null;
  hidden: boolean;
  currency: DisplayCurrency;
  isToday: boolean;
  /** «امروز —» or the weekday, shown before the date. */
  prefix: string;
  dateLabel: string;
  onShare?: () => void;
}) {
  const { p } = useLapis();
  const dict = t();
  const money = (value: number) => (hidden ? '••••' : formatTomanLabel(value, { displayCurrency: currency }));
  const share =
    budgetHint && isToday && budgetHint.remainingMonthRial > 0 ? budgetHint.dailyAllowanceRial + summary.expenseRial : null;
  const ratio = share ? summary.expenseRial / share : 0;
  const shareColor = ratio > 1 ? p.warn : ratio > 0.8 ? p.warn : p.positive;

  const half = (kind: 'out' | 'in') => {
    const out = kind === 'out';
    const fg = out ? p.expense : p.positive;
    const value = out ? summary.expenseRial : summary.incomeRial;
    const Icon = out ? ArrowUpRight : ArrowDownLeft;
    return (
      <View style={{ flex: 1, minWidth: 0, borderRadius: LAPIS_RADIUS.tile, padding: 12, backgroundColor: out ? p.expenseSoft : p.positiveSoft }}>
        <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}>
          <AppText style={[LAPIS_TYPE.kicker, { color: fg }]}>{out ? dict.daily.expense : dict.daily.income}</AppText>
          <Icon size={15} color={fg} />
        </View>
        <MoneyText align="right" style={[LAPIS_TYPE.figure, { color: fg, width: '100%' }]}>
          {hidden ? '••••' : value ? `${out ? '−' : '+'}${money(value)}` : money(0)}
        </MoneyText>
      </View>
    );
  };

  return (
    <LCard nested style={{ marginHorizontal: 16, marginTop: 12 }}>
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', margin: 8, gap: 8 }}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 4, flex: 1 }}>
          {prefix ? <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink }]}>{prefix}</AppText> : null}
          <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink }]}>{dateLabel}</AppText>
        </View>
        <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>
          {interpolate(dict.daily.txCount, { count: toPersianDigits(summary.txCount) })}
        </AppText>
        {onShare ? (
          <PressScale onPress={onShare} accessibilityRole="button" accessibilityLabel={dict.daily.share} hitSlop={10}>
            <Share2 size={16} color={p.muted} />
          </PressScale>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
        {half('out')}
        {half('in')}
      </View>
      {budgetHint && isToday ? (
        <View style={{ margin: 8, marginTop: 12 }}>
          {hidden ? (
            <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>{dict.daily.budgetHidden}</AppText>
          ) : share ? (
            <>
              <LProgress value={ratio} color={shareColor} />
              <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', marginTop: 6 }}>
                <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>
                  {`${toPersianDigits(Math.round(Math.min(ratio, 9.99) * 100))}٪ سهم امروز خرج شده`}
                </AppText>
                <AppText style={[LAPIS_TYPE.caption, { color: shareColor, fontFamily: LAPIS_FONT.semibold }]}>
                  {ratio > 1 ? `${formatCompactToman(summary.expenseRial - share)} بیشتر` : `${formatCompactToman(share - summary.expenseRial)} مانده`}
                </AppText>
              </View>
            </>
          ) : (
            <AppText style={[LAPIS_TYPE.caption, { color: budgetHint.remainingMonthRial < 0 ? p.expense : p.muted, textAlign: 'right' }]}>
              {budgetHint.remainingMonthRial < 0 ? dict.daily.budgetOver : dict.daily.budgetReached}
            </AppText>
          )}
        </View>
      ) : (
        <View style={{ height: 8 }} />
      )}
    </LCard>
  );
}
