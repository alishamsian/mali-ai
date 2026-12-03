import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { Sparkles } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { MoneyText } from '../../../components/ui/MoneyText';
import { categoryIcons } from '../../../components/lists/TransactionRow';
import { useAppTheme } from '../../../theme/ThemeBridge';
import { lapisPalette } from '../../../theme/lapis';
import { interpolate, t } from '../../../i18n';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { displayUnitLabel, formatCompactToman, formatTomanFromRial } from '../../../utils/currency/money';
import { categoryTotals, expenseDeltaRial } from '../../../engine/insights/analytics';
import { comparableMonthTransactions, currentMonthWindow, localDaysBetween, transactionsInPeriod } from '../../../engine/insights/monthPeriod';
import { currentMonthlyLimitRial } from '../../../engine/insights/safeToSpend';
import { forecastMonthlySpending } from '../../../engine/insights/forecast';
import type { FinanceSnapshot } from '../../../database/schema/snapshot';
import type { CategoryId, Transaction } from '../../../types/finance';

const H = 112;
const MASK = '••••';

function dailySpend(transactions: Transaction[], start: Date, days: number) {
  const out = new Array<number>(days).fill(0);
  for (const tx of transactions) {
    const i = localDaysBetween(start, new Date(tx.transactionDate));
    if (i >= 0 && i < days) {
      out[i] += expenseDeltaRial(tx);
    }
  }
  let run = 0;
  return out.map(rial => (run = Math.max(0, run + rial)));
}

/** This month's running spend against last month and the budget, where it went, and one insight. */
export function MonthSummary({
  snapshot,
  asOf,
  isCurrent,
  hidden,
}: {
  snapshot: FinanceSnapshot;
  asOf: Date;
  isCurrent: boolean;
  hidden: boolean;
}) {
  const { mode } = useAppTheme();
  const p = lapisPalette(mode);
  const dict = t();
  const v = dict.analyticsHub.v2;
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const left = useRef(0);
  const box = useRef<View>(null);

  const m = useMemo(() => {
    const { transactions, settings } = snapshot;
    const win = currentMonthWindow(settings, asOf);
    const days = win.daysInMonth;
    const today = Math.min(days, win.day);
    const cur = dailySpend(transactionsInPeriod(transactions, win.start, win.end, asOf), win.start, days);
    const prev = dailySpend(transactionsInPeriod(transactions, win.previousStart, win.start), win.previousStart, days);
    const prevDays = localDaysBetween(win.previousStart, win.start);
    for (let i = prevDays; i < days; i++) {
      prev[i] = prev[Math.max(0, prevDays - 1)];
    }
    const { current, previous } = comparableMonthTransactions(transactions, win, asOf);
    const now = categoryTotals(current);
    const before = categoryTotals(previous);
    const total = Object.values(now).reduce((a, b) => a + b, 0);
    const cats = (Object.keys({ ...now, ...before }) as CategoryId[])
      .map(id => ({ id, rial: Math.max(0, now[id] ?? 0), last: Math.max(0, before[id] ?? 0) }))
      .filter(c => c.rial > 0)
      .sort((a, b) => b.rial - a.rial)
      .slice(0, 5);
    const limit = currentMonthlyLimitRial(snapshot);
    const projected = isCurrent ? forecastMonthlySpending(snapshot, asOf).projectedRial : null;

    // One insight: a weekday that clearly outspends the rest, else the pace against the budget.
    const recent = transactionsInPeriod(transactions, win.previousStart, win.end, asOf);
    const byDay = new Array<number>(7).fill(0);
    const byDayCat = Array.from({ length: 7 }, () => new Map<CategoryId, number>());
    for (const tx of recent) {
      const rial = expenseDeltaRial(tx);
      if (rial > 0 && tx.categoryId !== 'housing') {
        const d = new Date(tx.transactionDate).getDay();
        byDay[d] += rial;
        byDayCat[d].set(tx.categoryId, (byDayCat[d].get(tx.categoryId) ?? 0) + rial);
      }
    }
    const peak = byDay.indexOf(Math.max(...byDay));
    const others = (byDay.reduce((a, b) => a + b, 0) - byDay[peak]) / 6;
    let insight = '';
    if (byDay[peak] > 0 && others > 0 && byDay[peak] / others >= 1.6) {
      const cat = [...byDayCat[peak].entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      insight = interpolate(v.weekday, {
        day: dict.habits.days[(peak + 1) % 7],
        x: toPersianDigits(String(Math.round((byDay[peak] / others) * 10) / 10).replace('.', '٫')),
        cat: cat ? dict.categories[cat] : '',
      });
    } else if (limit && projected) {
      insight = interpolate(v.onPace, {
        amount: formatCompactToman(projected),
        gap: formatCompactToman(Math.abs(limit - projected)),
        side: projected <= limit ? v.under : v.over,
      });
    } else if (cats.length > 1 && total > 0) {
      insight = interpolate(v.topShare, { cat: dict.categories[cats[0].id], pct: toPersianDigits(Math.round((cats[0].rial / total) * 100)) });
    }
    return { days, today, cur, prev, cats, limit, projected, insight };
  }, [snapshot, asOf, isCurrent, v, dict]);

  const last = m.today - 1;
  const at = hover ?? last;
  const spent = m.cur[at] ?? 0;
  const prevAt = m.prev[at] ?? 0;
  const pct = prevAt > 0 ? Math.round(((m.cur[last] - m.prev[last]) / Math.max(1, m.prev[last])) * 100) : null;
  const max = Math.max(1, m.cur[last], m.prev[m.days - 1], m.limit ?? 0, m.projected ?? 0) * 1.06;
  const X = (i: number) => width - (i / Math.max(1, m.days - 1)) * width;
  const Y = (rial: number) => H - 6 - (rial / max) * (H - 16);
  const path = (values: number[], upto: number) =>
    values.slice(0, upto + 1).map((r, i) => `${i ? 'L' : 'M'}${X(i)} ${Y(r)}`).join(' ');

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (_e, g) => setHover(indexAt(g.x0)),
        onPanResponderMove: (_e, g) => setHover(indexAt(g.moveX)),
        onPanResponderRelease: () => setHover(null),
        onPanResponderTerminate: () => setHover(null),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [width, last, m.days],
  );
  function indexAt(pageX: number) {
    return Math.max(0, Math.min(last, Math.round(((width - (pageX - left.current)) / width) * (m.days - 1))));
  }
  const onLayout = (e: LayoutChangeEvent) => {
    setWidth(e.nativeEvent.layout.width);
    box.current?.measureInWindow(x => {
      left.current = x;
    });
  };

  const card = {
    backgroundColor: p.surface,
    borderRadius: 22,
    padding: 14,
    marginBottom: 12,
    shadowColor: '#101840',
    shadowOpacity: mode === 'light' ? 0.06 : 0,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: mode === 'light' ? 2 : 0,
  } as const;
  const catMax = Math.max(1, ...m.cats.map(c => Math.max(c.rial, c.last)));
  const axis = [1, 10, 20, m.days].map(d => toPersianDigits(d));

  return (
    <View>
      <View style={card}>
        <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <AppText style={{ color: p.muted, fontSize: 12, flexShrink: 1, textAlign: 'right' }}>
            {hover != null && !hidden
              ? interpolate(v.untilDay, { day: toPersianDigits(hover + 1), amount: formatCompactToman(prevAt) })
              : isCurrent
              ? v.spentSoFar
              : v.spentMonth}
          </AppText>
          {pct != null && hover == null && !hidden ? (
            <View style={{ backgroundColor: pct <= 0 ? p.positiveSoft : p.warnSoft, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3 }}>
              <AppText style={{ fontSize: 11.5, fontFamily: 'Vazirmatn-SemiBold', color: pct <= 0 ? p.positive : p.warn }}>
                {pct === 0 ? v.same : interpolate(pct < 0 ? v.less : v.more, { pct: toPersianDigits(Math.abs(pct)) })}
              </AppText>
            </View>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'flex-end', gap: 6, marginTop: 2 }}>
          <MoneyText style={{ color: p.expense, fontSize: 27, lineHeight: 40, fontFamily: 'Vazirmatn-Bold' }}>
            {hidden ? MASK : formatTomanFromRial(spent)}
          </MoneyText>
          <AppText style={{ color: p.muted, fontSize: 12, marginBottom: 8 }}>{displayUnitLabel()}</AppText>
        </View>
        {!hidden ? (
          <>
            <View ref={box} onLayout={onLayout} style={{ height: H, marginTop: 6 }} {...pan.panHandlers}>
              {width ? (
                <Svg width={width} height={H}>
                  {m.limit ? <Line x1={0} x2={width} y1={Y(m.limit)} y2={Y(m.limit)} stroke={p.line} strokeWidth={1.5} /> : null}
                  <Path d={path(m.prev, m.days - 1)} stroke={p.faint} strokeWidth={2} strokeDasharray="4 4" fill="none" />
                  {m.projected && isCurrent ? (
                    <Line x1={X(last)} y1={Y(m.cur[last])} x2={X(m.days - 1)} y2={Y(m.projected)} stroke={p.expenseLine} strokeWidth={2} strokeDasharray="2 5" strokeLinecap="round" />
                  ) : null}
                  <Path d={`${path(m.cur, last)} L${X(last)} ${H - 6} L${width} ${H - 6}Z`} fill={p.expenseLine} fillOpacity={0.12} />
                  <Path d={path(m.cur, last)} stroke={p.expenseLine} strokeWidth={2.6} fill="none" strokeLinejoin="round" />
                  {hover != null ? (
                    <>
                      <Line x1={X(hover)} x2={X(hover)} y1={0} y2={H} stroke={p.ink} strokeOpacity={0.4} strokeDasharray="3 3" />
                      <Circle cx={X(hover)} cy={Y(prevAt)} r={3.5} fill={p.faint} />
                    </>
                  ) : null}
                  <Circle cx={X(at)} cy={Y(spent)} r={5} fill={hover != null ? p.ink : p.expenseLine} stroke={p.surface} strokeWidth={2.5} />
                </Svg>
              ) : null}
              {m.limit ? (
                <AppText style={{ position: 'absolute', left: 2, top: Math.max(0, Y(m.limit) - 16), fontSize: 10, color: p.muted }}>
                  {interpolate(v.budget, { amount: formatCompactToman(m.limit) })}
                </AppText>
              ) : null}
            </View>
            <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', marginTop: 2 }}>
              {axis.map((d, i) => (
                <AppText key={i} style={{ fontSize: 10, color: p.muted }}>
                  {d}
                </AppText>
              ))}
            </View>
            <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, gap: 8 }}>
              <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 5 }}>
                <View style={{ width: 14, borderTopWidth: 2, borderStyle: 'dashed', borderColor: p.faint }} />
                <AppText style={{ fontSize: 11, color: p.text2 }}>{v.lastMonth}</AppText>
              </View>
              {m.projected && isCurrent ? (
                <AppText style={{ fontSize: 11, color: p.text2, flexShrink: 1 }} numberOfLines={1}>
                  {m.limit
                    ? interpolate(v.forecastOf, { amount: formatCompactToman(m.projected), limit: formatCompactToman(m.limit) })
                    : interpolate(v.forecast, { amount: formatCompactToman(m.projected) })}
                </AppText>
              ) : null}
            </View>
          </>
        ) : null}
      </View>

      <View style={card}>
        <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', marginBottom: 4 }}>
          <AppText style={{ fontSize: 13.5, color: p.ink, fontFamily: 'Vazirmatn-SemiBold' }}>{v.where}</AppText>
          <AppText style={{ fontSize: 11.5, color: p.muted }}>{v.vsLast}</AppText>
        </View>
        {m.cats.length === 0 ? (
          <AppText style={{ fontSize: 12.5, color: p.muted, textAlign: 'right', paddingVertical: 8 }}>{v.noSpend}</AppText>
        ) : (
          m.cats.map(c => {
            const Icon = categoryIcons[c.id];
            const diff = c.rial - c.last;
            const flat = Math.abs(diff) < Math.max(10_000, c.last * 0.05);
            return (
              <View key={c.id} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: p.line }}>
                <View style={{ width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: p.expenseSoft }}>
                  {Icon ? <Icon size={16} color={p.expense} /> : null}
                </View>
                <View style={{ flex: 1, gap: 5 }}>
                  <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}>
                    <AppText style={{ fontSize: 13, color: p.ink }}>{dict.categories[c.id]}</AppText>
                    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
                      <MoneyText style={{ fontSize: 13, color: p.expense, fontFamily: 'Vazirmatn-SemiBold' }}>
                        {hidden ? MASK : `−${formatCompactToman(c.rial)}`}
                      </MoneyText>
                      {!hidden ? (
                        <AppText style={{ fontSize: 11, color: flat ? p.muted : diff > 0 ? p.warn : p.positive }}>
                          {flat ? v.likeLast : `${diff > 0 ? '▲' : '▼'} ${formatCompactToman(Math.abs(diff))}`}
                        </AppText>
                      ) : null}
                    </View>
                  </View>
                  <View style={{ height: 7, borderRadius: 4, backgroundColor: p.tile }}>
                    <View style={{ position: 'absolute', right: 0, height: 7, borderRadius: 4, width: `${(c.rial / catMax) * 100}%`, backgroundColor: p.expenseLine }} />
                    {c.last > 0 ? (
                      <View style={{ position: 'absolute', right: `${Math.min(99, (c.last / catMax) * 100)}%`, top: -3, width: 2, height: 13, borderRadius: 1, backgroundColor: p.ink }} />
                    ) : null}
                  </View>
                </View>
              </View>
            );
          })
        )}
      </View>

      {m.insight && !hidden ? (
        <View style={[card, { flexDirection: 'row-reverse', gap: 10, alignItems: 'flex-start', backgroundColor: p.lapisSoft, shadowOpacity: 0, elevation: 0 }]}>
          <Sparkles size={17} color={p.lapis} />
          <AppText style={{ flex: 1, fontSize: 12.5, lineHeight: 21, color: p.ink, textAlign: 'right' }}>{m.insight}</AppText>
        </View>
      ) : null}
    </View>
  );
}
