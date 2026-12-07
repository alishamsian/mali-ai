import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  FadeInDown,
  FadeInUp,
  FadeOutUp,
} from 'react-native-reanimated';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import LinearGradient from 'react-native-linear-gradient';
import { hapticTap } from '../../../utils/haptics';
import { RollingNumber } from '../../../components/ui/RollingNumber';

const WAVE_H = 78;
const WHITE = '#FFFFFF';

export type BalanceView = {
  key: string;
  /** Short name on the chip row: «همه», «ملت», «نقد». */
  chip: string;
  label: string;
  /** This view's own 31-day offsets; the card's `offsets` when absent. */
  offsets?: number[];
  rial: number;
  sub: string;
  /** Same line without amounts, for hidden mode. */
  subHidden: string;
};

function wavePath(values: number[], width: number) {
  const min = Math.min(...values);
  const span = Math.max(1, Math.max(...values) - min);
  const step = width / (values.length - 1);
  // RTL: the oldest day sits at the right edge, today at the left.
  const pts = values.map((v, i) => [width - i * step, 14 + (1 - (v - min) / span) * (WAVE_H - 24)]);
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const cx = (pts[i - 1][0] + pts[i][0]) / 2;
    d += ` C${cx} ${pts[i - 1][1]} ${cx} ${pts[i][1]} ${pts[i][0]} ${pts[i][1]}`;
  }
  return { d, pts };
}

/**
 * The «لاجورد» balance card: an odometer figure over a 31-day wave. Swipe for spendable and
 * net worth, drag along the wave to roll back to any day; the total always stays in sight.
 */
export function BalanceCard({
  views,
  offsets,
  startMs,
  hidden,
  color,
  unit,
  totalCompact,
  totalLabel,
  todayLabel,
  daysAgo,
  sinceThen,
  formatFull,
  dateLabel,
  live,
  onOpen,
  openLabel,
  split,
}: {
  views: BalanceView[];
  offsets: number[];
  startMs: number;
  hidden: boolean;
  color: string;
  unit: string;
  totalCompact: string;
  totalLabel: string;
  todayLabel: string;
  daysAgo: (n: number) => string;
  sinceThen: (signed: number) => string;
  formatFull: (rial: number) => string;
  dateLabel: (ms: number) => string;
  live: { key: string; text: string } | null;
  onOpen: () => void;
  openLabel: string;
  /** This month's money in and out, under the wave. */
  split?: { incomeLabel: string; income: string; expenseLabel: string; expense: string; onPress: () => void };
}) {
  const [index, setIndex] = useState(0);
  const [scrub, setScrub] = useState<number | null>(null);
  const [peek, setPeek] = useState(false);
  const [width, setWidth] = useState(0);
  const left = useRef(0);
  const waveRef = useRef<View>(null);
  const view = views[Math.min(index, views.length - 1)];
  const viewOffsets = view.offsets ?? offsets;
  const last = viewOffsets.length - 1;
  const series = useMemo(() => viewOffsets.map(o => view.rial + o), [viewOffsets, view.rial]);
  const wave = useMemo(() => (width ? wavePath(series, width) : null), [series, width]);
  const masked = hidden && !peek;

  const go = (step: number) => {
    hapticTap();
    setIndex(i => (i + step + views.length) % views.length);
  };
  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) =>
          Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderRelease: (_e, g) => {
          if (Math.abs(g.dx) > 40) {
            go(g.dx < 0 ? 1 : -1);
          }
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [views.length],
  );
  const pick = (pageX: number) => {
    const step = width / last;
    return Math.max(0, Math.min(last, Math.round((width - (pageX - left.current)) / step)));
  };
  const scrubber = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) =>
          !masked && Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (_e, g) => {
          hapticTap();
          setScrub(pick(g.moveX || g.x0));
        },
        onPanResponderMove: (_e, g) => setScrub(pick(g.moveX)),
        onPanResponderRelease: () => setScrub(null),
        onPanResponderTerminate: () => setScrub(null),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [width, masked, last],
  );
  useEffect(() => {
    if (!peek) {
      return;
    }
    const timer = setTimeout(() => setPeek(false), 3000);
    return () => clearTimeout(timer);
  }, [peek]);

  const onWaveLayout = (e: LayoutChangeEvent) => {
    setWidth(e.nativeEvent.layout.width);
    waveRef.current?.measureInWindow(x => {
      left.current = x;
    });
  };
  const shownRial = scrub == null ? view.rial : series[scrub];
  const ago = scrub == null ? 0 : last - scrub;
  const label =
    scrub == null ? view.label : ago ? `${daysAgo(ago)} · ${dateLabel(startMs + scrub * 86_400_000)}` : todayLabel;
  const sub = masked
    ? view.subHidden
    : scrub == null || !ago
    ? view.sub
    : sinceThen(view.rial - series[scrub]);
  // The total stays in sight whenever the figure shows something else.
  const showTotal = !masked && (index !== 0 || (scrub != null && ago > 0));
  const point = wave && scrub != null ? wave.pts[scrub] : null;

  return (
    <View style={{ marginHorizontal: 16, marginBottom: 12, borderRadius: 22, overflow: 'hidden' }}>
      <LinearGradient
        colors={[lighten(color), color]}
        start={{ x: 0.85, y: 0 }}
        end={{ x: 0.15, y: 1 }}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
      />
      <View pointerEvents="none" style={{ position: 'absolute', width: 220, height: 220, borderRadius: 110, left: -80, top: -110, backgroundColor: '#FFFFFF12' }} />

      <View {...swipe.panHandlers} style={{ paddingHorizontal: 16, paddingTop: 16 }}>
        {views.length > 1 ? (
          <View accessibilityRole="tablist" style={{ flexDirection: 'row-reverse', gap: 6 }}>
            {views.map((v, i) => {
              const on = i === index;
              return (
                <Pressable
                  key={v.key}
                  onPress={() => i !== index && go(i - index)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={v.label}
                  style={{ height: 32, paddingHorizontal: 12, borderRadius: 99, justifyContent: 'center', backgroundColor: on ? WHITE : '#FFFFFF24' }}>
                  <Text allowFontScaling={false} numberOfLines={1} style={{ color: on ? color : WHITE, fontSize: 12, fontFamily: 'Vazirmatn-SemiBold' }}>
                    {v.chip}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        <Pressable
          onPress={onOpen}
          onLongPress={hidden ? () => setPeek(true) : undefined}
          accessibilityRole="button"
          accessibilityLabel={openLabel}
          style={{ marginTop: views.length > 1 ? 14 : 0 }}>
          <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', minHeight: 24 }}>
            <Text allowFontScaling={false} numberOfLines={1} style={{ flex: 1, color: '#FFFFFFBF', fontSize: 13, fontFamily: 'Vazirmatn-Regular', textAlign: 'right' }}>
              {label}
            </Text>
            {live ? (
              <Animated.View
                key={live.key}
                entering={FadeInUp.springify().damping(14)}
                exiting={FadeOutUp}
                style={pillStyle(true)}>
                <Text allowFontScaling={false} style={{ color: color, fontSize: 11, fontFamily: 'Vazirmatn-SemiBold' }}>
                  {live.text}
                </Text>
              </Animated.View>
            ) : showTotal ? (
              <View style={pillStyle(false)}>
                <Text allowFontScaling={false} style={{ color: WHITE, fontSize: 11, fontFamily: 'Vazirmatn-SemiBold' }}>
                  {`${index === 0 ? todayLabel : totalLabel} · ${totalCompact}`}
                </Text>
              </View>
            ) : null}
          </View>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'flex-end', gap: 6 }}>
            {masked ? (
              <View
                accessibilityLabel="••••"
                style={{ width: 150, height: 22, borderRadius: 8, marginVertical: 14, backgroundColor: '#FFFFFF33' }}
              />
            ) : (
              <RollingNumber text={formatFull(shownRial)} size={32} line={48} color={WHITE} />
            )}
            <Text allowFontScaling={false} style={{ color: '#FFFFFFBF', fontSize: 13, fontFamily: 'Vazirmatn-Regular', marginBottom: 10 }}>
              {unit}
            </Text>
          </View>
          {sub ? (
            <View style={{ alignSelf: 'flex-end', ...pillStyle(false), paddingHorizontal: 10, paddingVertical: 2 }}>
              <Text allowFontScaling={false} numberOfLines={1} style={{ color: WHITE, fontSize: 11, fontFamily: 'Vazirmatn-SemiBold' }}>
                {sub}
              </Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      <Animated.View
        entering={FadeInDown.duration(700)}
        ref={waveRef}
        onLayout={onWaveLayout}
        style={{ height: WAVE_H, marginTop: 4 }}
        {...scrubber.panHandlers}>
        {wave && !masked ? (
          <Svg width={width} height={WAVE_H}>
            <Path d={`${wave.d} L0 ${WAVE_H} L${width} ${WAVE_H}Z`} fill={WHITE} fillOpacity={0.1} />
            <Path d={wave.d} stroke={WHITE} strokeOpacity={0.6} strokeWidth={2} fill="none" />
            {point ? (
              <>
                <Line x1={point[0]} x2={point[0]} y1={0} y2={WAVE_H} stroke={WHITE} strokeOpacity={0.5} strokeDasharray="3 3" />
                <Circle cx={point[0]} cy={point[1]} r={5.5} fill={color} stroke={WHITE} strokeWidth={2.5} />
              </>
            ) : (
              <Circle cx={wave.pts[last][0] + 4} cy={wave.pts[last][1]} r={4.5} fill={color} stroke={WHITE} strokeWidth={2} />
            )}
          </Svg>
        ) : null}
      </Animated.View>

      {split ? (
        <View style={{ flexDirection: 'row-reverse', borderTopWidth: 1, borderTopColor: '#FFFFFF24' }}>
          {[
            [split.incomeLabel, split.income],
            [split.expenseLabel, split.expense],
          ].map(([k, val], i) => (
            <Pressable
              key={k}
              onPress={split.onPress}
              accessibilityRole="button"
              accessibilityLabel={`${k} ${masked ? '' : val}`}
              style={{ flex: 1, paddingHorizontal: 16, paddingVertical: 12, borderLeftWidth: i === 0 ? 1 : 0, borderLeftColor: '#FFFFFF24' }}>
              <Text allowFontScaling={false} style={{ color: '#FFFFFFB3', fontSize: 11, lineHeight: 18, fontFamily: 'Vazirmatn-Regular', textAlign: 'right' }}>{k}</Text>
              <Text allowFontScaling={false} numberOfLines={1} style={{ color: WHITE, fontSize: 16, lineHeight: 26, fontFamily: 'Vazirmatn-Bold', textAlign: 'right' }}>
                {masked ? '••••' : val}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** A slightly lighter tint of the card colour, for the top of its gradient. */
function lighten(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.min(255, Math.round(c + (255 - c) * 0.1));
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

function pillStyle(solid: boolean) {
  return {
    backgroundColor: solid ? WHITE : '#FFFFFF2E',
    borderRadius: 99,
    paddingHorizontal: 9,
    paddingVertical: 3,
  } as const;
}
