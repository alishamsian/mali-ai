import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  FadeInDown,
  FadeInUp,
  FadeOut,
  FadeOutUp,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import { Coins, Gem, HandCoins, Landmark, Plus, Wallet } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { MoneyText } from '../../../components/ui/MoneyText';
import { PressScale } from '../../../components/ui/PressScale';
import { BankEmblem } from '../../../components/banks/BankEmblem';
import { useAppTheme } from '../../../theme/ThemeBridge';
import { lapisPalette } from '../../../theme/lapis';
import { interpolate, t } from '../../../i18n';
import { displayUnitLabel, formatCompactToman, formatTomanFromRial } from '../../../utils/currency/money';
import { hapticTap } from '../../../utils/haptics';
import { RollingNumber } from '../../../components/ui/RollingNumber';
import { toPersianDigits } from '../../../utils/numbers/digits';
import type { FinancialAccount } from '../../../types/finance';
import type { NetWorthSnapshot, WealthRange } from '../../../types/wealth';
import { holdingPerformance, type AllocationSlice, type PortfolioSummary } from '../engine/portfolio';
import { resolveAssetClass } from '../catalog/classes';

const MASK = '••••';
const BOLD = 'Vazirmatn-Bold';
const SEMI = 'Vazirmatn-SemiBold';

function usePalette() {
  const { mode } = useAppTheme();
  const p = lapisPalette(mode);
  const card = {
    backgroundColor: p.surface,
    borderRadius: 20,
    shadowColor: '#101840',
    shadowOpacity: mode === 'light' ? 0.06 : 0,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: mode === 'light' ? 2 : 0,
  } as const;
  return { p, card, mode };
}

const pct = (n: number) => `${n >= 0 ? '+' : '−'}${toPersianDigits(Math.round(Math.abs(n)))}٪`;

export function Kicker({ title, end }: { title: string; end?: React.ReactNode }) {
  const { p } = usePalette();
  return (
    <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: 20, marginTop: 18, marginBottom: 8 }}>
      <AppText style={{ color: p.muted, fontSize: 12, fontFamily: SEMI }}>{title}</AppText>
      {end}
    </View>
  );
}

export type HeroSegment = 'own' | 'owed' | 'debt';
type HeroPoint = { ms: number; own: number; owed: number; debt: number };
const DAY = 86_400_000;

/**
 * Net worth as an odometer over its trend. Drag along the chart to roll every figure back to that
 * day; tap a slice of the bar (assets, owed to you, debts) to turn the card into that slice.
 */
export function VaultHero({
  summary,
  history,
  range,
  ranges,
  onRange,
  hidden,
  items,
  onObligations,
}: {
  summary: PortfolioSummary;
  history: NetWorthSnapshot[];
  range: WealthRange;
  ranges: WealthRange[];
  onRange: (r: WealthRange) => void;
  hidden: boolean;
  items: Record<HeroSegment, { label: string; rial: number }[]>;
  onObligations: () => void;
}) {
  const { p, card } = usePalette();
  const dict = t();
  const v = dict.vault.v2;
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const [mode, setMode] = useState<'net' | HeroSegment>('net');
  const left = useRef(0);
  const box = useRef<View>(null);
  const owedToMe = summary.owedToMeRial ?? 0;
  const owedObl = summary.owedRial ?? 0;

  // History holds accounts only, so today's obligations ride along on every point and the line
  // ends exactly on the figure above it.
  const points = useMemo<HeroPoint[]>(() => {
    const today = new Date().toDateString();
    const past = history
      .filter(h => new Date(h.date).toDateString() !== today)
      .map(h => ({ ms: Date.parse(h.date), own: h.assetsRial, owed: owedToMe, debt: h.liabilitiesRial + owedObl }));
    const own = Math.max(0, summary.totalAssetsRial - owedToMe);
    return [...past, { ms: Date.now(), own, owed: owedToMe, debt: summary.totalLiabilitiesRial }];
  }, [history, owedToMe, owedObl, summary.totalAssetsRial, summary.totalLiabilitiesRial]);

  const last = points.length - 1;
  const at = points[hover ?? last];
  const pick = (pt: HeroPoint) => (mode === 'net' ? pt.own + pt.owed - pt.debt : pt[mode]);
  const series = points.map(pick);
  const flat = series.length < 2 || new Set(series.map(n => Math.round(n))).size < 2;
  const tone = mode === 'debt' ? p.expenseLine : mode === 'owed' ? p.positive : p.lapis;
  const H = 96;
  const max = Math.max(...series);
  const min = Math.min(...series);
  const span = Math.max(1, max - min);
  const X = (i: number) => width - (i / Math.max(1, last)) * width;
  const Y = (n: number) => 14 + (1 - (n - min) / span) * (H - 26);
  const path = (upto: number) => series.slice(0, upto + 1).map((n, i) => `${i ? 'L' : 'M'}${X(i)} ${Y(n)}`).join(' ');
  const showChart = !hidden && width > 0 && !flat;

  const indexAt = (pageX: number) =>
    Math.max(0, Math.min(last, Math.round(((width - (pageX - left.current)) / width) * last)));
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (_e, g) => {
          hapticTap();
          setHover(indexAt(g.x0));
        },
        onPanResponderMove: (_e, g) => setHover(indexAt(g.moveX)),
        onPanResponderRelease: () => setHover(null),
        onPanResponderTerminate: () => setHover(null),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [width, last],
  );
  const onLayout = (e: LayoutChangeEvent) => {
    setWidth(e.nativeEvent.layout.width);
    box.current?.measureInWindow(x => {
      left.current = x;
    });
  };

  const netAt = (pt: HeroPoint) => pt.own + pt.owed - pt.debt;
  const value = pick(at);
  const netNow = netAt(points[last]);
  const segLabel = { own: v.assets, owed: v.owedToMe, debt: v.debts };
  const ago = Math.round((points[last].ms - at.ms) / DAY);
  const kicker =
    hover != null
      ? `${ago > 0 ? interpolate(v.daysAgo, { n: toPersianDigits(ago) }) : v.todayShort}${mode === 'net' ? '' : ` — ${segLabel[mode]}`}`
      : mode === 'net'
      ? v.netWorth
      : segLabel[mode];
  const showNet = hover != null || mode !== 'net';
  const delta = netNow - netAt(hover != null ? at : points[0]);
  const total = at.own + at.owed + at.debt || 1;
  const choose = (seg: HeroSegment) => {
    hapticTap();
    setMode(m => (m === seg ? 'net' : seg));
  };
  const segs: { key: HeroSegment; rial: number; color: string }[] = [
    { key: 'own', rial: at.own, color: p.lapis },
    { key: 'owed', rial: at.owed, color: p.positive },
    { key: 'debt', rial: at.debt, color: p.expenseLine },
  ];
  const list = mode !== 'net' && hover == null && !hidden ? items[mode].slice(0, 3) : [];
  const figureColor = mode === 'debt' ? p.expense : mode === 'owed' ? p.positive : p.ink;

  return (
    <View style={[card, { marginHorizontal: 16, padding: 16, borderRadius: 24 }]}>
      <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', minHeight: 24 }}>
        <AppText style={{ color: p.muted, fontSize: 12.5, fontFamily: SEMI }}>{kicker}</AppText>
        {showNet && !hidden ? (
          <Animated.View entering={FadeInUp.duration(220)} exiting={FadeOutUp.duration(180)} style={{ backgroundColor: p.lapisSoft, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3 }}>
            <AppText style={{ color: p.lapis, fontSize: 11, fontFamily: SEMI }}>
              {interpolate(v.netNow, { amount: formatCompactToman(netNow) })}
            </AppText>
          </Animated.View>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row-reverse', alignItems: 'flex-end', gap: 6, marginTop: 4 }}>
        {hidden ? (
          <MoneyText align="right" style={{ color: p.ink, fontSize: 31, lineHeight: 46, fontFamily: BOLD }}>
            {MASK}
          </MoneyText>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {value < 0 || mode === 'debt' ? (
              <AppText style={{ color: figureColor, fontSize: 31, lineHeight: 46, fontFamily: BOLD }}>−</AppText>
            ) : null}
            <RollingNumber text={formatTomanFromRial(Math.abs(value))} size={31} line={46} color={figureColor} fast={hover != null} />
          </View>
        )}
        <AppText style={{ color: p.muted, fontSize: 13, marginBottom: 10 }}>{displayUnitLabel()}</AppText>
      </View>
      {!hidden ? (
        <View style={{ flexDirection: 'row-reverse' }}>
          {mode === 'net' ? (
            points.length > 1 && Math.abs(delta) >= 10_000 ? (
              <View style={{ backgroundColor: delta >= 0 ? p.positiveSoft : p.expenseSoft, borderRadius: 99, paddingHorizontal: 11, paddingVertical: 4 }}>
                <AppText style={{ fontSize: 12, fontFamily: SEMI, color: delta >= 0 ? p.positive : p.expense }}>
                  {hover != null
                    ? interpolate(v.untilNow, { amount: `${delta >= 0 ? '↙ +' : '↗ −'}${formatCompactToman(Math.abs(delta))}` })
                    : `${delta >= 0 ? '↙ +' : '↗ −'}${formatCompactToman(Math.abs(delta))} ${dict.wealth.rangeLabels[range]}`}
                </AppText>
              </View>
            ) : null
          ) : (
            <View style={{ backgroundColor: mode === 'debt' ? p.expenseSoft : mode === 'owed' ? p.positiveSoft : p.lapisSoft, borderRadius: 99, paddingHorizontal: 11, paddingVertical: 4 }}>
              <AppText style={{ fontSize: 12, fontFamily: SEMI, color: figureColor === p.ink ? p.lapis : figureColor }}>
                {interpolate(v.ofTotal, { pct: toPersianDigits(Math.round((value / total) * 100)) })}
              </AppText>
            </View>
          )}
        </View>
      ) : null}
      <View
        ref={box}
        onLayout={onLayout}
        style={{ height: showChart ? H : 6, marginTop: showChart ? 10 : 0 }}
        {...(showChart ? pan.panHandlers : {})}>
        {showChart ? (
          <Svg width={width} height={H}>
            <Defs>
              <LinearGradient id="vaultFill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={tone} stopOpacity={0.18} />
                <Stop offset="1" stopColor={tone} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Line x1={0} x2={width} y1={14} y2={14} stroke={p.faint} strokeDasharray="3 4" />
            <Path d={`${path(hover ?? last)} L${X(hover ?? last)} ${H} L${width} ${H}Z`} fill="url(#vaultFill)" />
            <Path d={path(last)} stroke={tone} strokeOpacity={0.22} strokeWidth={2.6} fill="none" strokeLinejoin="round" />
            <Path d={path(hover ?? last)} stroke={tone} strokeWidth={2.6} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            {hover != null ? (
              <Line x1={X(hover)} x2={X(hover)} y1={0} y2={H} stroke={p.ink} strokeOpacity={0.45} strokeDasharray="3 3" />
            ) : null}
            <Circle cx={X(hover ?? last)} cy={Y(series[hover ?? last])} r={9} fill={tone} fillOpacity={0.15} />
            <Circle cx={X(hover ?? last)} cy={Y(series[hover ?? last])} r={5} fill={hover != null ? p.ink : tone} stroke={p.surface} strokeWidth={2.5} />
          </Svg>
        ) : null}
        {showChart ? (
          <AppText style={{ position: 'absolute', right: 0, top: -3, fontSize: 10, color: p.muted }}>
            {interpolate(v.highest, { amount: formatCompactToman(max) })}
          </AppText>
        ) : null}
      </View>
      {ranges.length > 1 ? (
        <View style={{ flexDirection: 'row-reverse', alignSelf: 'flex-end', backgroundColor: p.tile, borderRadius: 12, padding: 3, marginTop: 6 }}>
          {ranges.map(r => (
            <PressScale
              key={r}
              onPress={() => onRange(r)}
              accessibilityRole="button"
              accessibilityState={{ selected: r === range }}
              style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 9, backgroundColor: r === range ? p.ink : 'transparent' }}>
              <AppText style={{ fontSize: 11.5, fontFamily: SEMI, color: r === range ? p.surface : p.text2 }}>
                {dict.wealth.ranges[r]}
              </AppText>
            </PressScale>
          ))}
        </View>
      ) : null}
      {!hidden ? (
        <View style={{ flexDirection: 'row-reverse', height: 14, gap: 3, marginTop: 14 }}>
          {segs.map(s =>
            s.rial > 0 ? (
              <Pressable
                key={s.key}
                onPress={() => choose(s.key)}
                accessibilityRole="button"
                accessibilityLabel={segLabel[s.key]}
                accessibilityState={{ selected: mode === s.key }}
                hitSlop={{ top: 10, bottom: 10 }}
                style={{ flex: s.rial, borderRadius: 7, backgroundColor: s.color, opacity: mode === 'net' || mode === s.key ? 1 : 0.18 }}
              />
            ) : null,
          )}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', marginTop: 8 }}>
        {segs.map(s =>
          s.key === 'owed' && !s.rial ? null : (
            <Pressable
              key={s.key}
              disabled={hidden || !s.rial}
              onPress={() => choose(s.key)}
              style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 5, opacity: mode === 'net' || mode === s.key ? 1 : 0.4 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: s.color }} />
              <AppText style={{ fontSize: 11.5, color: p.text2 }}>
                {`${segLabel[s.key]} ${hidden ? MASK : s.key === 'debt' && s.rial ? `−${formatCompactToman(s.rial)}` : s.rial ? formatCompactToman(s.rial) : '۰'}`}
              </AppText>
            </Pressable>
          ),
        )}
      </View>
      {list.length ? (
        <Animated.View entering={FadeInDown.duration(260)} exiting={FadeOut.duration(150)} layout={LinearTransition} style={{ marginTop: 10 }}>
          {list.map(row => (
            <View key={row.label} style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', paddingVertical: 9, borderTopWidth: 1, borderTopColor: p.line }}>
              <AppText style={{ fontSize: 13, color: p.ink }} numberOfLines={1}>
                {row.label}
              </AppText>
              <MoneyText style={{ fontSize: 13, fontFamily: SEMI, color: figureColor === p.ink ? p.ink : figureColor }}>
                {`${mode === 'debt' ? '−' : ''}${formatCompactToman(row.rial)}`}
              </MoneyText>
            </View>
          ))}
          {mode === 'owed' || mode === 'debt' ? (
            <PressScale onPress={onObligations} accessibilityRole="button" style={{ paddingTop: 6 }}>
              <AppText style={{ fontSize: 12, color: p.lapis, fontFamily: SEMI, textAlign: 'right' }}>{`${segLabel[mode]} — ${v.seeAll}`}</AppText>
            </PressScale>
          ) : null}
        </Animated.View>
      ) : null}
    </View>
  );
}

const WALLET_TONES = ['#3341D6', '#5B64D9', '#1B2330', '#7C5CC4', '#2B6CB0'];
const CARD_H = 150;
const PEEK = 14;
const GAP = 162;

function WalletCard({
  account,
  index,
  count,
  open,
  sms,
  hidden,
  onPress,
}: {
  account: FinancialAccount;
  index: number;
  count: number;
  open: Animated.SharedValue<number>;
  sms: string;
  hidden: boolean;
  onPress: () => void;
}) {
  const v = t().vault.v2;
  // The fullest account sits in front (rendered last, lowest in the stack).
  const slot = count - 1 - index;
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: slot * (PEEK + (GAP - PEEK) * open.value) }],
  }));
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, right: 0, height: CARD_H, zIndex: slot }, style]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={account.name}
        style={{
          flex: 1,
          borderRadius: 22,
          padding: 16,
          backgroundColor: WALLET_TONES[index % WALLET_TONES.length],
          overflow: 'hidden',
          shadowColor: '#101840',
          shadowOpacity: 0.18,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 8 },
          elevation: 6,
        }}>
        <View style={{ position: 'absolute', width: 180, height: 180, borderRadius: 90, backgroundColor: '#FFFFFF14', left: -50, bottom: -90 }} />
        <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
              <BankEmblem bankId={account.bankId} size={22} />
            </View>
            <AppText style={{ color: '#FFFFFF', fontSize: 14, fontFamily: BOLD }} numberOfLines={1}>
              {account.name}
            </AppText>
          </View>
          <AppText style={{ color: '#FFFFFFB3', fontSize: 11 }}>{sms}</AppText>
        </View>
        <View style={{ width: 30, height: 22, borderRadius: 5, backgroundColor: '#D9C68C', marginTop: 14, marginBottom: 10, alignSelf: 'flex-end' }} />
        <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View style={{ alignItems: 'flex-end' }}>
            <AppText style={{ color: '#FFFFFFB3', fontSize: 11 }}>{v.balance}</AppText>
            <MoneyText style={{ color: '#FFFFFF', fontSize: 20, fontFamily: BOLD }}>
              {hidden ? MASK : formatTomanFromRial(account.balanceRial)}
            </MoneyText>
          </View>
          {account.cardLast4 ? (
            <AppText style={{ color: '#FFFFFFD9', fontSize: 13, letterSpacing: 2 }}>
              {`${toPersianDigits(account.cardLast4)} ••••`}
            </AppText>
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}

/** Bank accounts as real cards stacked like a wallet: tap to fan them out, tap a card to open it. */
export function BankWallet({
  accounts,
  sms,
  hidden,
  onOpen,
}: {
  accounts: FinancialAccount[];
  sms: (account: FinancialAccount) => string;
  hidden: boolean;
  onOpen: (id: string) => void;
}) {
  const { p } = usePalette();
  const v = t().vault.v2;
  const [isOpen, setOpen] = useState(accounts.length <= 1);
  const open = useSharedValue(isOpen ? 1 : 0);
  const n = accounts.length;
  const height = useAnimatedStyle(() => ({
    height: CARD_H + Math.max(0, n - 1) * (PEEK + (GAP - PEEK) * open.value),
  }));
  if (!n) {
    return null;
  }
  const toggle = () => {
    const next = !isOpen;
    setOpen(next);
    open.value = withSpring(next ? 1 : 0, { damping: 16, stiffness: 140 });
  };
  return (
    <>
      <Kicker
        title={interpolate(v.wallet, { n: toPersianDigits(n) })}
        end={n > 1 ? (
          <PressScale onPress={toggle} accessibilityRole="button" hitSlop={8}>
            <AppText style={{ color: p.lapis, fontSize: 12 }}>{isOpen ? v.close : v.open}</AppText>
          </PressScale>
        ) : undefined}
      />
      <Animated.View style={[{ marginHorizontal: 16 }, height]}>
        {accounts.map((account, index) => (
          <WalletCard
            key={account.id}
            account={account}
            index={index}
            count={n}
            open={open}
            sms={sms(account)}
            hidden={hidden}
            onPress={() => (isOpen ? onOpen(account.id) : toggle())}
          />
        ))}
      </Animated.View>
    </>
  );
}

export function CashRow({
  account,
  sub,
  hidden,
  onPress,
}: {
  account: FinancialAccount;
  sub: string;
  hidden: boolean;
  onPress: () => void;
}) {
  const { p, card } = usePalette();
  return (
    <PressScale
      onPress={onPress}
      accessibilityRole="button"
      style={[card, { marginHorizontal: 16, marginTop: 10, padding: 12, flexDirection: 'row-reverse', alignItems: 'center', gap: 12 }]}>
      <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: p.positiveSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Wallet size={20} color={p.positive} />
      </View>
      <View style={{ flex: 1, alignItems: 'flex-end' }}>
        <AppText style={{ color: p.ink, fontSize: 13.5, fontFamily: BOLD }} numberOfLines={1}>
          {account.name || t().vault.v2.cash}
        </AppText>
        <AppText style={{ color: p.muted, fontSize: 11.5 }} numberOfLines={1}>
          {sub}
        </AppText>
      </View>
      <MoneyText style={{ color: p.ink, fontSize: 15, fontFamily: BOLD }}>
        {hidden ? MASK : formatCompactToman(account.balanceRial)}
      </MoneyText>
    </PressScale>
  );
}

const GOLDISH = new Set(['gold', 'silver', 'jewelry']);

/** Investments as tiles: value, quantity, overall gain or loss, and an add tile at the end. */
export function InvestmentTiles({
  accounts,
  hidden,
  onOpen,
  onAdd,
}: {
  accounts: FinancialAccount[];
  hidden: boolean;
  onOpen: (id: string) => void;
  onAdd: () => void;
}) {
  const { p, card, mode } = usePalette();
  const dict = t();
  const v = dict.vault.v2;
  const total = accounts.reduce((s, a) => s + a.balanceRial, 0);
  const cost = accounts.reduce((s, a) => s + holdingPerformance(a).costBasisRial, 0);
  const totalPct = cost > 0 ? ((total - cost) / cost) * 100 : null;
  const tileWidth = '48.5%';
  return (
    <>
      <Kicker
        title={`${v.investments}${accounts.length && !hidden ? ` — ${formatCompactToman(total)}` : ''}`}
        end={
          totalPct != null && accounts.length && !hidden ? (
            <View style={{ backgroundColor: totalPct >= 0 ? p.positiveSoft : p.expenseSoft, borderRadius: 99, paddingHorizontal: 8, paddingVertical: 1 }}>
              <AppText style={{ fontSize: 11, fontFamily: SEMI, color: totalPct >= 0 ? p.positive : p.expense }}>
                {interpolate(totalPct >= 0 ? v.totalPl : v.totalLoss, { pct: pct(totalPct) })}
              </AppText>
            </View>
          ) : undefined
        }
      />
      <View style={{ marginHorizontal: 16, flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 }}>
        {accounts.map(account => {
          const perf = holdingPerformance(account);
          const cls = resolveAssetClass(account);
          const gold = GOLDISH.has(cls);
          const Icon = gold ? Gem : cls === 'currency' ? Coins : HandCoins;
          const plPct = perf.unrealizedPlPct;
          const details = account.details as { weight?: number; unit?: string } | undefined;
          const qty = details?.weight
            ? `${toPersianDigits(details.weight)} ${details.unit === 'gram' ? 'گرم' : details.unit ?? ''}`
            : account.quantity
            ? `${toPersianDigits(account.quantity)} عدد`
            : dict.wealth.classes[cls];
          return (
            <PressScale
              key={account.id}
              onPress={() => onOpen(account.id)}
              accessibilityRole="button"
              accessibilityLabel={account.name}
              style={[card, { width: tileWidth, padding: 12, gap: 2, backgroundColor: gold && mode === 'light' ? '#FFF9EC' : p.surface }]}>
              <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ width: 32, height: 32, borderRadius: 11, backgroundColor: gold ? '#F6E7C1' : p.tile, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon size={16} color={gold ? '#9A6B0A' : p.ink} />
                </View>
                {plPct != null && !hidden ? (
                  <View style={{ backgroundColor: plPct >= 0 ? p.positiveSoft : p.expenseSoft, borderRadius: 99, paddingHorizontal: 7, paddingVertical: 1 }}>
                    <AppText style={{ fontSize: 10.5, fontFamily: SEMI, color: plPct >= 0 ? p.positive : p.expense }}>{pct(plPct)}</AppText>
                  </View>
                ) : null}
              </View>
              <AppText style={{ color: p.ink, fontSize: 12.5, fontFamily: SEMI, textAlign: 'right', marginTop: 8 }} numberOfLines={1}>
                {account.name}
              </AppText>
              <AppText style={{ color: p.muted, fontSize: 11, textAlign: 'right' }} numberOfLines={1}>
                {qty}
              </AppText>
              <MoneyText align="right" style={{ color: p.ink, fontSize: 17, fontFamily: BOLD, marginTop: 4 }}>
                {hidden ? MASK : formatCompactToman(account.balanceRial)}
              </MoneyText>
              {perf.supportsPl && !hidden && perf.costBasisRial !== perf.currentValueRial ? (
                <AppText style={{ color: p.muted, fontSize: 11, textAlign: 'right' }}>
                  {interpolate(v.bought, { amount: formatCompactToman(perf.costBasisRial) })}
                </AppText>
              ) : null}
            </PressScale>
          );
        })}
        <PressScale
          onPress={onAdd}
          accessibilityRole="button"
          accessibilityLabel={dict.wealth.addAsset}
          style={{ width: tileWidth, minHeight: 140, borderRadius: 20, borderWidth: 1.5, borderStyle: 'dashed', borderColor: p.faint, alignItems: 'center', justifyContent: 'center', gap: 4, padding: 12 }}>
          <Plus size={22} color={p.lapis} />
          <AppText style={{ color: p.lapis, fontSize: 12, textAlign: 'center' }}>{v.add}</AppText>
        </PressScale>
      </View>
    </>
  );
}

/** One stacked bar in lapis tones instead of a donut, with a short note when cash dominates. */
export function AllocationBar({ slices, hidden }: { slices: AllocationSlice[]; hidden: boolean }) {
  const { p, card } = usePalette();
  const dict = t();
  const tones = [p.lapis, '#6C77E4', '#A7AEF0', '#D5D9F8', '#E9EBFB'];
  const top = slices.slice(0, 4);
  const rest = slices.slice(4).reduce((s, x) => s + x.percent, 0);
  const rows = rest > 0 ? [...top.map(s => ({ key: s.assetClass, label: dict.wealth.classes[s.assetClass], percent: s.percent })), { key: 'rest', label: dict.wealth.classes.other, percent: rest }] : top.map(s => ({ key: s.assetClass, label: dict.wealth.classes[s.assetClass], percent: s.percent }));
  const liquid = slices.filter(s => s.assetClass === 'cash' || s.assetClass === 'bank').reduce((s, x) => s + x.percent, 0);
  return (
    <>
      <Kicker title={dict.vault.v2.allocation} />
      <View style={[card, { marginHorizontal: 16, padding: 14 }]}>
        <View style={{ flexDirection: 'row-reverse', height: 14, borderRadius: 7, overflow: 'hidden', gap: 2 }}>
          {rows.map((row, i) => (
            <View key={row.key} style={{ flex: Math.max(0.5, row.percent), backgroundColor: tones[i] }} />
          ))}
        </View>
        <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', marginTop: 12, rowGap: 8 }}>
          {rows.map((row, i) => (
            <View key={row.key} style={{ width: '50%', flexDirection: 'row-reverse', alignItems: 'center', gap: 6, paddingLeft: 12 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: tones[i] }} />
              <AppText style={{ color: p.ink, fontSize: 12, textAlign: 'right', flexShrink: 1 }} numberOfLines={1}>
                {row.label}
              </AppText>
              <AppText style={{ color: p.ink, fontSize: 12, fontFamily: BOLD }}>
                {hidden ? MASK : `${toPersianDigits(Math.round(row.percent))}٪`}
              </AppText>
            </View>
          ))}
        </View>
        {liquid >= 60 ? (
          <View style={{ backgroundColor: p.bg, borderRadius: 12, padding: 10, marginTop: 10 }}>
            <AppText style={{ color: p.text2, fontSize: 12, lineHeight: 20, textAlign: 'right' }}>{dict.vault.v2.cashHeavy}</AppText>
          </View>
        ) : null}
      </View>
    </>
  );
}

export function DebtsCard({
  owedRial,
  owedToMeRial,
  hidden,
  onPress,
}: {
  owedRial: number;
  owedToMeRial: number;
  hidden: boolean;
  onPress: () => void;
}) {
  const { p, card } = usePalette();
  const v = t().vault.v2;
  if (!owedRial && !owedToMeRial) {
    return null;
  }
  const row = (label: string, rial: number, out: boolean, last: boolean) => (
    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingVertical: 11, borderBottomWidth: last ? 0 : 1, borderBottomColor: p.line }}>
      <View style={{ width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: out ? p.expenseSoft : p.positiveSoft }}>
        {out ? <Landmark size={16} color={p.expense} /> : <HandCoins size={16} color={p.positive} />}
      </View>
      <AppText style={{ flex: 1, color: p.ink, fontSize: 13.5, textAlign: 'right' }}>{label}</AppText>
      <MoneyText style={{ fontSize: 13.5, fontFamily: BOLD, color: out ? p.expense : p.positive }}>
        {hidden ? MASK : `${out ? '−' : '+'}${formatCompactToman(rial)}`}
      </MoneyText>
    </View>
  );
  return (
    <>
      <Kicker title={v.debtsTitle} />
      <PressScale onPress={onPress} accessibilityRole="button" style={[card, { marginHorizontal: 16, paddingHorizontal: 14 }]}>
        {owedRial ? row(v.youOwe, owedRial, true, !owedToMeRial) : null}
        {owedToMeRial ? row(v.owedYou, owedToMeRial, false, true) : null}
      </PressScale>
    </>
  );
}
