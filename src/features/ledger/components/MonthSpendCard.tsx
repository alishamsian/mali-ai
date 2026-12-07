import React from 'react';
import { View } from 'react-native';
import { AppText } from '../../../components/ui/AppText';
import { PressScale } from '../../../components/ui/PressScale';
import { LCard, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_TYPE } from '../../../theme/lapis';
import { formatCompactToman } from '../../../utils/currency/money';
import { toPersianDigits } from '../../../utils/numbers/digits';

const WEEKDAYS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
/** Heat steps for a day's spending against the month's biggest day. */
const LEVELS: readonly number[] = [0.15, 0.45, 0.8];

export type MonthDay = { key: string; n: number; expenseRial: number; future: boolean };

function rgba(hex: string, alpha: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** «ماه» view of Daily: the month's totals and a calendar shaded by how much was spent each day. */
export function MonthSpendCard({
  monthName,
  days,
  offset,
  todayKey,
  incomeRial,
  expenseRial,
  hidden,
  onPick,
}: {
  monthName: string;
  days: MonthDay[];
  /** Blank cells before day 1 (Saturday = 0). */
  offset: number;
  todayKey: string;
  incomeRial: number;
  expenseRial: number;
  hidden: boolean;
  onPick: (key: string) => void;
}) {
  const { p } = useLapis();
  const elapsed = days.filter(d => !d.future).length || 1;
  const max = Math.max(1, ...days.map(d => d.expenseRial));
  const money = (rial: number) => (hidden ? '••••' : formatCompactToman(rial));
  const cells: (MonthDay | null)[] = [...new Array<null>(offset).fill(null), ...days];
  while (cells.length % 7) {
    cells.push(null);
  }
  const rows = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));

  const stat = (label: string, value: string, color: string, divider: boolean) => (
    <View style={{ flex: 1, alignItems: 'center', borderRightWidth: divider ? 1 : 0, borderLeftWidth: divider ? 1 : 0, borderColor: p.line }}>
      <AppText numberOfLines={1} style={[LAPIS_TYPE.caption, { alignSelf: 'stretch', textAlign: 'center', color: p.muted }]}>{label}</AppText>
      <AppText numberOfLines={1} style={[LAPIS_TYPE.heading, { alignSelf: 'stretch', textAlign: 'center', color, fontFamily: LAPIS_FONT.bold }]}>{value}</AppText>
    </View>
  );

  return (
    <>
      <LCard style={{ marginHorizontal: 16, flexDirection: 'row-reverse', paddingVertical: 14, paddingHorizontal: 8 }}>
        {stat(`درآمد ${monthName}`, hidden ? '••••' : `+${formatCompactToman(incomeRial)}`, p.positive, false)}
        {stat(`خرج ${monthName}`, hidden ? '••••' : `−${formatCompactToman(expenseRial)}`, p.expense, true)}
        {stat('میانگین روزانه', money(Math.round(expenseRial / elapsed)), p.ink, false)}
      </LCard>
      <LCard title={`تقویم خرج ${monthName}`} style={{ marginHorizontal: 16, marginTop: 12 }} testID="daily-month-calendar">
        <View style={{ flexDirection: 'row-reverse', marginBottom: 6 }}>
          {WEEKDAYS.map(w => (
            <AppText key={w} style={[LAPIS_TYPE.micro, { flex: 1, textAlign: 'center', color: p.muted }]}>{w}</AppText>
          ))}
        </View>
        <View style={{ gap: 6 }}>
          {rows.map((row, r) => (
            <View key={r} style={{ flexDirection: 'row-reverse', gap: 6 }}>
              {row.map((d, i) => {
                if (!d) {
                  return <View key={`b${i}`} style={{ flex: 1, height: 42 }} />;
                }
                const share = d.expenseRial / max;
                const level = d.expenseRial <= 0 || hidden ? -1 : share > 0.66 ? 2 : share > 0.33 ? 1 : 0;
                const isTodayCell = d.key === todayKey;
                return (
                  <PressScale
                    key={d.key}
                    disabled={d.future}
                    onPress={() => onPick(d.key)}
                    accessibilityRole="button"
                    accessibilityLabel={`${toPersianDigits(d.n)} ${monthName}${hidden || d.future ? '' : `، ${formatCompactToman(d.expenseRial)}`}`}
                    style={{
                      flex: 1,
                      height: 42,
                      borderRadius: 10,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: d.future ? 'transparent' : level < 0 ? p.tile : rgba(p.expense, LEVELS[Math.max(0, level)] ?? LEVELS[0]),
                      borderWidth: isTodayCell ? 2 : 0,
                      borderColor: p.lapis,
                    }}>
                    <AppText style={{ fontSize: 13, lineHeight: 20, fontFamily: LAPIS_FONT.semibold, color: d.future ? p.faint : level === 2 ? '#FFFFFF' : p.ink }}>
                      {toPersianDigits(d.n)}
                    </AppText>
                  </PressScale>
                );
              })}
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6, marginTop: 12 }}>
          <AppText style={[LAPIS_TYPE.micro, { color: p.muted }]}>کم</AppText>
          {LEVELS.map(a => (
            <View key={a} style={{ width: 14, height: 14, borderRadius: 6, backgroundColor: rgba(p.expense, a) }} />
          ))}
          <AppText style={[LAPIS_TYPE.micro, { color: p.muted }]}>زیاد</AppText>
        </View>
      </LCard>
    </>
  );
}
