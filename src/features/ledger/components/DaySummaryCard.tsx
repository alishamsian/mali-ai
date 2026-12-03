import React from 'react';
import { View } from 'react-native';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { MoneyText } from '../../../components/ui/MoneyText';
import { lapisPalette } from '../../../theme/lapis';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { useThemedStyles } from '../../../theme/useThemedStyles';
import { useAppTheme } from '../../../theme/ThemeBridge';
import { formatTomanLabel, type DisplayCurrency } from '../../../utils/currency/money';
import { interpolate, t } from '../../../i18n';
import type { DaySummary } from '../../../engine/insights/dailyLedger';

export function DaySummaryCard({
  summary,
  monthlyNet,
  budgetHint,
  hidden,
  currency,
  isToday,
  dateLabel,
}: {
  summary: DaySummary;
  monthlyNet: number;
  budgetHint: { remainingMonthRial: number; dailyAllowanceRial: number } | null;
  hidden: boolean;
  currency: DisplayCurrency;
  isToday: boolean;
  dateLabel: string;
}) {
  const { mode } = useAppTheme();
  const p = lapisPalette(mode);
  const dict = t();
  const v = dict.daily.v2;
  const styles = useThemedStyles((_c, th) => ({
    card: {
      marginHorizontal: 16,
      padding: 14,
      gap: 10,
      borderRadius: 20,
      backgroundColor: p.surface,
      shadowColor: '#101840',
      shadowOpacity: mode === 'light' ? 0.06 : 0,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 4 },
      elevation: mode === 'light' ? 2 : 0,
    },
    date: { color: p.muted, fontSize: 12, textAlign: 'right' },
    halves: { flexDirection: 'row-reverse', gap: 8 },
    half: { flex: 1, minWidth: 0, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, gap: 2 },
    halfHead: { flexDirection: 'row-reverse', justifyContent: 'space-between' },
    label: { fontSize: 12, fontFamily: th.typography.fontFamily.semibold },
    amount: { fontSize: 20, fontFamily: th.typography.fontFamily.bold, width: '100%' },
    count: { fontSize: 11, textAlign: 'right' },
    track: { height: 8, borderRadius: 4, backgroundColor: p.tile, overflow: 'hidden', flexDirection: 'row-reverse' },
    between: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    detail: { fontSize: 11.5, color: p.muted, textAlign: 'right', lineHeight: 19 },
    net: { fontSize: 12, fontFamily: th.typography.fontFamily.bold },
  }));
  const money = (value: number, sign = false) =>
    hidden ? '••••' : formatTomanLabel(value, { sign, displayCurrency: currency });
  const share =
    budgetHint && isToday && budgetHint.remainingMonthRial > 0
      ? budgetHint.dailyAllowanceRial + summary.expenseRial
      : null;
  const ratio = share ? Math.min(1, summary.expenseRial / share) : 0;

  return (
    <View style={styles.card}>
      <AppText style={styles.date}>{dateLabel}</AppText>
      <View style={styles.halves}>
        <View style={[styles.half, { backgroundColor: p.expenseSoft }]}>
          <View style={styles.halfHead}>
            <AppText style={[styles.label, { color: p.expense }]}>{dict.daily.expense}</AppText>
            <ArrowUpRight size={15} color={p.expense} />
          </View>
          <MoneyText align="right" style={[styles.amount, { color: p.expense }]}>
            {hidden ? '••••' : summary.expenseRial ? `−${money(summary.expenseRial)}` : money(0)}
          </MoneyText>
          <AppText style={[styles.count, { color: p.expense }]}>
            {interpolate(v.expenseCount, { n: toPersianDigits(summary.expenseCount) })}
          </AppText>
        </View>
        <View style={[styles.half, { backgroundColor: p.positiveSoft }]}>
          <View style={styles.halfHead}>
            <AppText style={[styles.label, { color: p.positive }]}>{dict.daily.income}</AppText>
            <ArrowDownLeft size={15} color={p.positive} />
          </View>
          <MoneyText align="right" style={[styles.amount, { color: p.positive }]}>
            {hidden ? '••••' : summary.incomeRial ? `+${money(summary.incomeRial)}` : money(0)}
          </MoneyText>
          <AppText style={[styles.count, { color: p.positive }]}>
            {interpolate(v.incomeCount, { n: toPersianDigits(summary.incomeCount) })}
          </AppText>
        </View>
      </View>
      {share && !hidden ? (
        <>
          <View style={styles.track}>
            <View style={{ width: `${ratio * 100}%`, backgroundColor: p.expenseLine, borderRadius: 4 }} />
          </View>
          <AppText style={styles.detail}>
            {interpolate(v.share, {
              pct: toPersianDigits(Math.round(ratio * 100)),
              amount: money(Math.max(0, share - summary.expenseRial)),
            })}
          </AppText>
        </>
      ) : null}
      <View style={styles.between}>
        <AppText style={styles.detail}>
          {dict.daily.financialMonthNet}: {money(monthlyNet, true)}
        </AppText>
        <AppText
          style={[
            styles.net,
            { color: hidden ? p.ink : summary.netRial < 0 ? p.expense : p.positive },
          ]}>
          {interpolate(v.net, { amount: money(summary.netRial, true) })}
        </AppText>
      </View>
      {summary.refundRial > 0 ? (
        <AppText style={styles.detail}>
          {dict.daily.refund}: {money(summary.refundRial)}
        </AppText>
      ) : null}
      {budgetHint && isToday ? (
        <AppText
          style={[
            styles.detail,
            !hidden && budgetHint.remainingMonthRial < 0 && { color: p.expense },
          ]}>
          {hidden
            ? dict.daily.budgetHidden
            : budgetHint.remainingMonthRial < 0
            ? dict.daily.budgetOver
            : budgetHint.remainingMonthRial === 0
            ? dict.daily.budgetReached
            : interpolate(dict.daily.budgetDaily, {
                amount: formatTomanLabel(budgetHint.dailyAllowanceRial, {
                  displayCurrency: currency,
                }),
              })}
        </AppText>
      ) : null}
    </View>
  );
}
