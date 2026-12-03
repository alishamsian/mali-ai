import React, { useMemo } from 'react';
import { Share, View } from 'react-native';
import { ArrowDownLeft, ArrowUpRight, Share2, Trophy } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { MoneyText } from '../../../components/ui/MoneyText';
import { PressScale } from '../../../components/ui/PressScale';
import { useAppTheme } from '../../../theme/ThemeBridge';
import { lapisPalette } from '../../../theme/lapis';
import { interpolate, t } from '../../../i18n';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { formatCompactToman } from '../../../utils/currency/money';
import { categoryTotals, monthlyTotals } from '../../../engine/insights/analytics';
import { currentMonthWindow, transactionsInPeriod } from '../../../engine/insights/monthPeriod';
import { toJalaliMonthYear } from '../../../utils/dates/jalali';
import { hapticSuccess } from '../../../utils/haptics';
import type { FinanceSnapshot } from '../../../database/schema/snapshot';
import type { CategoryId } from '../../../types/finance';

const MASK = '••••';

/** How the month closed: money in and out, and where each 100 toman of income went. */
export function MonthReport({ snapshot, asOf, hidden }: { snapshot: FinanceSnapshot; asOf: Date; hidden: boolean }) {
  const { mode } = useAppTheme();
  const p = lapisPalette(mode);
  const dict = t();
  const v = dict.analyticsHub.v2;
  const r = useMemo(() => {
    const win = currentMonthWindow(snapshot.settings, asOf);
    const tx = transactionsInPeriod(snapshot.transactions, win.start, win.end, asOf);
    const { incomeRial, expenseRial } = monthlyTotals(tx);
    const cats = Object.entries(categoryTotals(tx))
      .filter(([, rial]) => rial > 0)
      .sort((a, b) => b[1] - a[1]) as [CategoryId, number][];
    const base = Math.max(incomeRial, expenseRial, 1);
    const top = cats.slice(0, 2).map(([id, rial]) => ({ label: dict.categories[id], share: rial / base }));
    const rest = Math.max(0, expenseRial - cats.slice(0, 2).reduce((s, [, rial]) => s + rial, 0)) / base;
    const saved = Math.max(0, incomeRial - expenseRial) / base;
    return { incomeRial, expenseRial, top, rest, saved, label: toJalaliMonthYear(win.start.toISOString()) };
  }, [snapshot, asOf, dict]);

  const pct = (share: number) => toPersianDigits(Math.round(share * 100));
  const savedPct = r.incomeRial ? (r.incomeRial - r.expenseRial) / r.incomeRial : 0;
  const line = !r.incomeRial
    ? v.noIncome
    : savedPct < 0
    ? interpolate(v.overspent, { amount: formatCompactToman(r.expenseRial - r.incomeRial) })
    : savedPct >= 0.5
    ? v.savedMost
    : interpolate(v.savedSome, { pct: pct(savedPct) });
  const segs = [
    ...r.top.map((s, i) => ({ ...s, color: p.expenseLine, opacity: i ? 0.7 : 1 })),
    { label: v.rest, share: r.rest, color: p.expenseLine, opacity: 0.45 },
    { label: v.saved, share: r.saved, color: p.positive, opacity: 1 },
  ].filter(s => s.share > 0.005);
  const share = async () => {
    hapticSuccess();
    await Share.share({
      message: `${r.label}\n${v.income}: +${formatCompactToman(r.incomeRial)}\n${v.expense}: −${formatCompactToman(r.expenseRial)}\n${line}`,
    });
  };
  const half = (inFlow: boolean) => (
    <View style={{ flex: 1, borderRadius: 14, padding: 12, gap: 2, backgroundColor: inFlow ? p.positiveSoft : p.expenseSoft }}>
      <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between' }}>
        <AppText style={{ fontSize: 12, color: inFlow ? p.positive : p.expense, fontFamily: 'Vazirmatn-SemiBold' }}>
          {inFlow ? v.income : v.expense}
        </AppText>
        {inFlow ? <ArrowDownLeft size={15} color={p.positive} /> : <ArrowUpRight size={15} color={p.expense} />}
      </View>
      <MoneyText align="right" style={{ fontSize: 19, color: inFlow ? p.positive : p.expense, fontFamily: 'Vazirmatn-Bold' }}>
        {hidden ? MASK : `${inFlow ? '+' : '−'}${formatCompactToman(inFlow ? r.incomeRial : r.expenseRial)}`}
      </MoneyText>
    </View>
  );

  return (
    <View
      style={{
        backgroundColor: p.surface,
        borderRadius: 22,
        padding: 14,
        shadowColor: '#101840',
        shadowOpacity: mode === 'light' ? 0.06 : 0,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 4 },
        elevation: mode === 'light' ? 2 : 0,
      }}>
      <AppText style={{ fontSize: 12, color: p.muted, textAlign: 'right' }}>{r.label}</AppText>
      <View style={{ flexDirection: 'row-reverse', gap: 8, marginTop: 10 }}>
        {half(true)}
        {half(false)}
      </View>
      {!hidden && segs.length ? (
        <>
          <AppText style={{ fontSize: 12, color: p.text2, textAlign: 'right', marginTop: 16 }}>{v.per100}</AppText>
          <View style={{ flexDirection: 'row-reverse', height: 16, gap: 3, marginTop: 6 }}>
            {segs.map(s => (
              <View key={s.label} style={{ flex: s.share, borderRadius: 8, backgroundColor: s.color, opacity: s.opacity }} />
            ))}
          </View>
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 6, gap: 6 }}>
            {segs.map(s => (
              <AppText key={s.label} style={{ fontSize: 11, color: s.color === p.positive ? p.positive : p.text2 }}>
                {`${s.label} ${pct(s.share)}`}
              </AppText>
            ))}
          </View>
        </>
      ) : null}
      {!hidden ? (
        <View style={{ flexDirection: 'row-reverse', gap: 10, alignItems: 'center', backgroundColor: p.bg, borderRadius: 14, padding: 11, marginTop: 14 }}>
          <Trophy size={17} color={savedPct > 0 ? p.positive : p.muted} />
          <AppText style={{ flex: 1, fontSize: 12.5, lineHeight: 21, color: p.ink, textAlign: 'right' }}>{line}</AppText>
        </View>
      ) : null}
      <PressScale
        onPress={() => void share()}
        accessibilityRole="button"
        style={{ marginTop: 12, backgroundColor: p.ink, borderRadius: 14, paddingVertical: 12, flexDirection: 'row-reverse', justifyContent: 'center', alignItems: 'center', gap: 8 }}>
        <Share2 size={16} color={p.surface} />
        <AppText style={{ color: p.surface, fontSize: 13, fontFamily: 'Vazirmatn-SemiBold' }}>{v.share}</AppText>
      </PressScale>
    </View>
  );
}
