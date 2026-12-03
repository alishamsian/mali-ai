import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { Moon } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { MoneyText } from '../../../components/ui/MoneyText';
import { PressScale } from '../../../components/ui/PressScale';
import { useAppTheme } from '../../../theme/ThemeBridge';
import { useThemedStyles } from '../../../theme/useThemedStyles';
import { lapisPalette } from '../../../theme/lapis';
import { interpolate, t } from '../../../i18n';
import { toPersianDigits } from '../../../utils/numbers/digits';
import type { DayPattern } from '../../../engine/insights/dayPattern';
import type { CategoryId } from '../../../types/finance';

const H = 120;

/**
 * This day's running spend against a typical same weekday: by hour (drag to read any hour)
 * or by category (today's bar with the usual value marked).
 */
export function DayCompareCard({
  pattern,
  weekday,
  nowHour,
  money,
}: {
  pattern: DayPattern;
  weekday: string;
  /** Current hour for today; 23 for past days. */
  nowHour: number;
  money: (rial: number) => string;
}) {
  const { mode } = useAppTheme();
  const p = lapisPalette(mode);
  const dict = t();
  const v = dict.daily.v2;
  const [tab, setTab] = useState<'h' | 'c'>('h');
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const left = useRef(0);
  const box = useRef<View>(null);
  const styles = useThemedStyles((_c, th) => ({
    head: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: 20, marginTop: 16, marginBottom: 6 },
    kicker: { color: p.muted, fontSize: 12, fontFamily: th.typography.fontFamily.semibold },
    tabs: { flexDirection: 'row-reverse', backgroundColor: p.tile, borderRadius: 10, padding: 2 },
    tab: { paddingHorizontal: 11, paddingVertical: 4, borderRadius: 8 },
    tabOn: { backgroundColor: p.surface },
    tabText: { fontSize: 11.5, color: p.text2, fontFamily: th.typography.fontFamily.semibold },
    card: {
      marginHorizontal: 16,
      padding: 14,
      borderRadius: 20,
      backgroundColor: p.surface,
      shadowColor: '#101840',
      shadowOpacity: mode === 'light' ? 0.06 : 0,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 4 },
      elevation: mode === 'light' ? 2 : 0,
    },
    row: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'flex-end' },
    muted: { color: p.muted, fontSize: 12, textAlign: 'right' },
    big: { color: p.expense, fontSize: 20, fontFamily: th.typography.fontFamily.bold },
    usual: { color: p.muted, fontSize: 14, fontFamily: th.typography.fontFamily.bold },
    axis: { flexDirection: 'row-reverse', justifyContent: 'space-between', marginTop: 2 },
    axisText: { color: p.muted, fontSize: 10 },
    note: { flexDirection: 'row-reverse', gap: 8, alignItems: 'center', backgroundColor: p.bg, borderRadius: 12, padding: 10, marginTop: 10 },
    noteText: { flex: 1, color: p.text2, fontSize: 12, lineHeight: 20, textAlign: 'right' },
    cat: { marginBottom: 12, gap: 6 },
    catName: { color: p.ink, fontSize: 13 },
    catValue: { color: p.expense, fontSize: 13, fontFamily: th.typography.fontFamily.bold },
    track: { height: 10, borderRadius: 5, backgroundColor: p.tile },
    legend: { flexDirection: 'row-reverse', gap: 14, alignItems: 'center' },
  }));

  const max = Math.max(1, ...pattern.hours, ...pattern.typicalHours) * 1.08;
  const X = (h: number) => width - (h / 23) * width;
  const Y = (rial: number) => H - 8 - (rial / max) * (H - 16);
  const path = (values: number[], upto: number) =>
    values
      .slice(0, upto + 1)
      .map((rial, h) => `${h ? 'L' : 'M'}${X(h)} ${Y(rial)}`)
      .join(' ');
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderTerminationRequest: () => true,
        onPanResponderGrant: (_e, g) => setHover(hourAt(g.x0)),
        onPanResponderMove: (_e, g) => setHover(hourAt(g.moveX)),
        onPanResponderRelease: () => setHover(null),
        onPanResponderTerminate: () => setHover(null),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [width],
  );
  function hourAt(pageX: number) {
    return Math.max(0, Math.min(23, Math.round(((width - (pageX - left.current)) / width) * 23)));
  }
  const onLayout = (e: LayoutChangeEvent) => {
    setWidth(e.nativeEvent.layout.width);
    box.current?.measureInWindow(x => {
      left.current = x;
    });
  };
  const at = hover ?? nowHour;
  const live = at <= nowHour;
  const hasHistory = pattern.sampleDays > 0;
  const rest = Math.max(0, pattern.typicalHours[23] - pattern.typicalHours[nowHour]);
  const hourLabel = toPersianDigits(at + 1);
  const catMax = Math.max(1, ...pattern.categories.map(c => Math.max(c.rial, c.typicalRial)));

  return (
    <View testID="daily-spend-trend">
      <View style={styles.head}>
        <AppText style={styles.kicker}>{interpolate(v.compare, { weekday })}</AppText>
        <View style={styles.tabs}>
          {(['h', 'c'] as const).map(id => (
            <PressScale
              key={id}
              onPress={() => setTab(id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === id }}
              style={[styles.tab, tab === id && styles.tabOn]}>
              <AppText style={styles.tabText}>{id === 'h' ? v.hours : v.categories}</AppText>
            </PressScale>
          ))}
        </View>
      </View>
      <View style={styles.card}>
        {tab === 'h' ? (
          <>
            <View style={styles.row}>
              <View style={{ alignItems: 'flex-end' }}>
                <AppText style={styles.muted}>
                  {interpolate(live ? v.until : v.ahead, { h: hourLabel })}
                </AppText>
                <MoneyText style={styles.big}>{live ? money(pattern.hours[at]) : '—'}</MoneyText>
              </View>
              {hasHistory ? (
                <View style={{ alignItems: 'flex-start' }}>
                  <AppText style={styles.muted}>{v.usually}</AppText>
                  <MoneyText style={styles.usual}>{money(pattern.typicalHours[at])}</MoneyText>
                </View>
              ) : null}
            </View>
            <View ref={box} onLayout={onLayout} style={{ height: H, marginTop: 8 }} {...pan.panHandlers}>
              {width ? (
                <Svg width={width} height={H}>
                  {hasHistory ? (
                    <Path d={path(pattern.typicalHours, 23)} stroke={p.faint} strokeWidth={2} strokeDasharray="4 4" fill="none" />
                  ) : null}
                  <Path
                    d={`${path(pattern.hours, nowHour)} L${X(nowHour)} ${H - 8} L${width} ${H - 8}Z`}
                    fill={p.expenseLine}
                    fillOpacity={0.12}
                  />
                  <Path d={path(pattern.hours, nowHour)} stroke={p.expenseLine} strokeWidth={2.6} strokeLinejoin="round" fill="none" />
                  {pattern.hours.map((rial, h) => {
                    const step = rial - (h ? pattern.hours[h - 1] : 0);
                    if (step <= 0 || h > nowHour) {
                      return null;
                    }
                    const bar = Math.min(H - 16, (step / max) * (H - 16) * 1.6);
                    return <Rect key={h} x={X(h) - 3} y={H - 8 - bar} width={6} height={bar} rx={3} fill={p.expenseLine} fillOpacity={0.35} />;
                  })}
                  {hasHistory && hover == null ? (
                    <Line x1={X(nowHour)} x2={X(nowHour)} y1={Y(pattern.hours[nowHour])} y2={Y(pattern.typicalHours[nowHour])} stroke={p.positive} strokeWidth={1.5} />
                  ) : null}
                  <Circle cx={X(nowHour)} cy={Y(pattern.hours[nowHour])} r={5} fill={p.expenseLine} stroke={p.surface} strokeWidth={2.5} />
                  {hover != null ? (
                    <>
                      <Line x1={X(hover)} x2={X(hover)} y1={0} y2={H - 8} stroke={p.muted} strokeDasharray="3 3" />
                      <Circle cx={X(hover)} cy={Y(live ? pattern.hours[hover] : pattern.typicalHours[hover])} r={4} fill={p.muted} />
                    </>
                  ) : null}
                </Svg>
              ) : null}
            </View>
            <View style={styles.axis}>
              {v.axis.split('،').map((label, i) => (
                <AppText key={i} style={styles.axisText}>
                  {label}
                </AppText>
              ))}
            </View>
            <View style={styles.note}>
              <Moon size={15} color={p.lapis} />
              <AppText style={styles.noteText}>
                {!hasHistory
                  ? interpolate(v.noHistory, { weekday })
                  : nowHour >= 23 || rest < 10_000
                  ? v.calm
                  : interpolate(v.rest, { amount: money(rest) })}
              </AppText>
            </View>
          </>
        ) : (
          <>
            {pattern.categories.map(c => {
              const diff = c.rial - c.typicalRial;
              return (
                <View key={c.categoryId} style={styles.cat}>
                  <View style={[styles.row, { alignItems: 'center' }]}>
                    <AppText style={styles.catName}>{dict.categories[c.categoryId as CategoryId]}</AppText>
                    <View style={{ flexDirection: 'row-reverse', gap: 6, alignItems: 'center' }}>
                      <MoneyText style={styles.catValue}>{c.rial ? `−${money(c.rial)}` : '۰'}</MoneyText>
                      {hasHistory ? (
                        <AppText style={{ fontSize: 11, color: diff > 0 ? p.warn : p.positive }}>
                          {`${diff > 0 ? '▲' : '▼'} ${money(Math.abs(diff))}`}
                        </AppText>
                      ) : null}
                    </View>
                  </View>
                  <View style={styles.track}>
                    <View style={{ position: 'absolute', right: 0, height: 10, borderRadius: 5, width: `${(c.rial / catMax) * 100}%`, backgroundColor: p.expenseLine }} />
                    {hasHistory ? (
                      <View style={{ position: 'absolute', right: `${(c.typicalRial / catMax) * 100}%`, top: -3, width: 2, height: 16, borderRadius: 1, backgroundColor: p.ink }} />
                    ) : null}
                  </View>
                </View>
              );
            })}
            <View style={styles.legend}>
              <View style={{ flexDirection: 'row-reverse', gap: 5, alignItems: 'center' }}>
                <View style={{ width: 12, height: 6, borderRadius: 3, backgroundColor: p.expenseLine }} />
                <AppText style={styles.axisText}>{v.today}</AppText>
              </View>
              {hasHistory ? (
                <View style={{ flexDirection: 'row-reverse', gap: 5, alignItems: 'center' }}>
                  <View style={{ width: 2, height: 10, backgroundColor: p.ink }} />
                  <AppText style={styles.axisText}>{interpolate(v.typical, { weekday })}</AppText>
                </View>
              ) : null}
            </View>
          </>
        )}
      </View>
    </View>
  );
}
