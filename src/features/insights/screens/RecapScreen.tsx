import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, Share, StatusBar, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import Svg, { Circle } from 'react-native-svg';
import { Award, CalendarCheck, Flame, PiggyBank, Share2, Sparkles, Trophy, TriangleAlert, X, type LucideIcon } from 'lucide-react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppText } from '../../../components/ui/AppText';
import { PressScale } from '../../../components/ui/PressScale';
import { LAPIS_FONT, LAPIS_ON_HERO } from '../../../theme/lapis';
import { useFinanceStore } from '../../../store/finance/store';
import { buildRecapStory, type RecapPeriod, type RecapStory } from '../../../engine/insights/recapStory';
import { currentMonthlyBudget } from '../../../engine/insights/safeToSpend';
import { challengeTemplate, slotSaveRial } from '../../../engine/challenges/challenges';
import { JALALI_MONTHS } from '../../../engine/insights/spendSeries';
import { formatCompactToman } from '../../../utils/currency/money';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { toJalaliYmd } from '../../../utils/dates/jalali';
import { hapticSuccess, hapticTap } from '../../../utils/haptics';
import { t } from '../../../i18n';
import type { CategoryId } from '../../../types/finance';
import type { RootStackParamList } from '../../../app/navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Recap'>;

const SLIDE_MS = 7000;
const H = LAPIS_ON_HERO;
/** One deep gradient per slide, from the Recap canvas. */
const GRADIENTS = [
  ['#2631B0', '#1B1F4D', '#0E1220'],
  ['#0F5C45', '#0E2A24', '#0B1210'],
  ['#5A2A82', '#2A1745', '#120A1F'],
  ['#8A5A0B', '#3D2A08', '#140E04'],
  ['#1D4E9A', '#13274D', '#0A1222'],
  ['#A8452B', '#4D1E14', '#1A0A07'],
] as const;
const PERIODS: { id: RecapPeriod; label: string; title: string; unit: string; prev: string }[] = [
  { id: 'week', label: 'هفته', title: 'مرور هفتگی', unit: 'این هفته', prev: 'هفتهٔ قبل' },
  { id: 'month', label: 'ماه', title: 'مرور ماهانه', unit: 'این ماه', prev: 'ماه قبل' },
  { id: 'year', label: 'سال', title: 'مرور سالانه', unit: 'امسال', prev: 'پارسال' },
];
const GRADE: Record<RecapStory['grade'], string> = { A: 'عالی', B: 'خوب', C: 'متوسط', D: 'نیاز به توجه' };
const SLIDES = 6;

const fa = (n: number) => toPersianDigits(Math.round(n));

function rangeLabel(story: RecapStory): string {
  const first = toJalaliYmd(story.start.toISOString());
  const last = toJalaliYmd(new Date(story.end.getTime() - 43_200_000).toISOString());
  if (story.period === 'year') {
    return `سال ${fa(first.year)}`;
  }
  const month = (m: number) => JALALI_MONTHS[m - 1];
  return first.month === last.month
    ? `${fa(first.day)} تا ${fa(last.day)} ${month(last.month)}`
    : `${fa(first.day)} ${month(first.month)} تا ${fa(last.day)} ${month(last.month)}`;
}

/** The week, month or year as a six-card story: score, spend, highs and lows, wins, goals, and what to try next. */
export function RecapScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const snapshot = useFinanceStore(s => s.snapshot);
  const [period, setPeriod] = useState<RecapPeriod>(route.params?.period ?? 'week');
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [run, setRun] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    useFinanceStore.getState().settleChallenges();
  }, []);
  const progressNow = useRef(0);
  useEffect(() => {
    const id = progress.addListener(({ value }) => {
      progressNow.current = value;
    });
    return () => progress.removeListener(id);
  }, [progress]);
  const now = useMemo(() => new Date(), []);
  const hidden = snapshot.settings.hideBalances;
  const dict = t();
  const meta = PERIODS.find(x => x.id === period) ?? PERIODS[0];

  const story = useMemo(
    () =>
      buildRecapStory(
        {
          transactions: snapshot.transactions,
          accounts: snapshot.accounts,
          goals: snapshot.goals,
          challenges: snapshot.challenges ?? [],
          settings: snapshot.settings,
          monthlyBudgetRial: currentMonthlyBudget(snapshot)?.totalLimitRial,
        },
        period,
        now,
      ),
    [snapshot, period, now],
  );

  const money = (rial: number) => (hidden ? '••••' : formatCompactToman(rial));
  const cat = (id: CategoryId) => dict.categories[id];

  const go = useCallback(
    (to: number) => {
      if (to >= SLIDES) {
        return;
      }
      progress.setValue(0);
      setIndex(Math.max(0, to));
      setRun(r => r + 1);
    },
    [progress],
  );

  // Each card fills its bar and moves on; the last one waits for the user.
  useEffect(() => {
    if (paused || index >= SLIDES - 1) {
      if (index >= SLIDES - 1) {
        progress.setValue(1);
      }
      return;
    }
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: Math.max(200, SLIDE_MS * (1 - progressNow.current)),
      easing: Easing.linear,
      useNativeDriver: false,
    });
    anim.start(({ finished }) => {
      if (finished) {
        go(index + 1);
      }
    });
    return () => anim.stop();
  }, [index, paused, run, progress, go]);

  const pickPeriod = (id: RecapPeriod) => {
    hapticTap();
    setPeriod(id);
    go(0);
  };

  const share = async () => {
    hapticSuccess();
    const change =
      story.spendChangePct == null
        ? ''
        : `${story.spendChangePct <= 0 ? '↓' : '↑'} ${fa(Math.abs(story.spendChangePct))}٪ ${story.spendChangePct <= 0 ? 'کمتر' : 'بیشتر'} از ${meta.prev}`;
    await Share.share({
      message: [
        `${meta.title} پولت · ${rangeLabel(story)}`,
        `امتیاز سلامت مالی: ${fa(story.score)} از ۱۰۰ (${GRADE[story.grade]})`,
        `خرج ${meta.unit}: ${money(story.expenseRial)} ${change}`.trim(),
        story.wins.length ? `نشان‌ها: ${story.wins.map(w => w.title).join('، ')}` : '',
        story.goalsSavedRial > 0 ? `کنار گذاشته برای هدف‌ها: ${money(story.goalsSavedRial)}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    });
  };

  const acceptNext = () => {
    if (!story.next) {
      navigation.replace('Challenges');
      return;
    }
    useFinanceStore.getState().startChallenge(story.next);
    hapticSuccess();
    navigation.replace('Challenges');
  };

  const onTap = (x: number) => {
    // RTL: the right edge goes back, everything else moves forward.
    go(x > width * 0.72 ? index - 1 : index + 1);
  };

  return (
    <View style={{ flex: 1, backgroundColor: GRADIENTS[index][2] }}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <LinearGradient colors={[...GRADIENTS[index]]} locations={[0, 0.6, 1]} start={{ x: 0.7, y: 0 }} end={{ x: 0.3, y: 1 }} style={{ flex: 1 }}>
        <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 16 }}>
          <View style={{ flexDirection: 'row-reverse', gap: 4 }}>
            {Array.from({ length: SLIDES }, (_, i) => (
              <View key={i} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: H.track, overflow: 'hidden' }}>
                <Animated.View
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: 0,
                    bottom: 0,
                    backgroundColor: H.text,
                    width: i < index ? '100%' : i > index ? '0%' : progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
                  }}
                />
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', marginTop: 14, gap: 10 }}>
            <View style={{ flex: 1 }}>
              <AppText style={{ color: H.text, fontFamily: LAPIS_FONT.bold, fontSize: 15, lineHeight: 24, textAlign: 'right' }}>{meta.title}</AppText>
              <AppText style={{ color: H.soft, fontSize: 12, lineHeight: 19, textAlign: 'right' }}>{rangeLabel(story)}</AppText>
            </View>
            <View style={{ flexDirection: 'row-reverse', backgroundColor: H.line, borderRadius: 12, padding: 3 }}>
              {PERIODS.map(x => (
                <PressScale key={x.id} onPress={() => pickPeriod(x.id)} accessibilityRole="button" accessibilityState={{ selected: x.id === period }}>
                  <View style={{ paddingHorizontal: 11, paddingVertical: 5, borderRadius: 9, backgroundColor: x.id === period ? H.text : 'transparent' }}>
                    <AppText style={{ fontSize: 12, lineHeight: 19, fontFamily: LAPIS_FONT.bold, color: x.id === period ? GRADIENTS[index][1] : H.soft }}>{x.label}</AppText>
                  </View>
                </PressScale>
              ))}
            </View>
            <PressScale onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="بستن" testID="recap-close">
              <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: H.line, alignItems: 'center', justifyContent: 'center' }}>
                <X size={18} color={H.text} />
              </View>
            </PressScale>
          </View>
        </View>

        <Pressable
          style={{ flex: 1 }}
          onPress={e => onTap(e.nativeEvent.pageX)}
          onLongPress={() => setPaused(true)}
          onPressOut={() => setPaused(false)}
          delayLongPress={250}
          accessibilityRole="button"
          accessibilityHint="برای کارت بعدی بزن">
          <View style={{ flex: 1, paddingHorizontal: 24, justifyContent: 'center' }}>
            {index === 0 ? <ScoreSlide story={story} meta={meta} /> : null}
            {index === 1 ? <SpendSlide story={story} meta={meta} money={money} /> : null}
            {index === 2 ? <HighsSlide story={story} meta={meta} money={money} cat={cat} /> : null}
            {index === 3 ? <WinsSlide story={story} meta={meta} /> : null}
            {index === 4 ? <GoalsSlide story={story} meta={meta} money={money} /> : null}
            {index === 5 ? <NextSlide story={story} money={money} /> : null}
          </View>
        </Pressable>

        <View style={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 16, gap: 10 }}>
          {index === SLIDES - 1 ? (
            <>
              <PressScale onPress={acceptNext} accessibilityRole="button" testID="recap-accept">
                <View style={{ height: 52, borderRadius: 16, backgroundColor: H.text, alignItems: 'center', justifyContent: 'center' }}>
                  <AppText style={{ color: GRADIENTS[5][1], fontFamily: LAPIS_FONT.bold, fontSize: 15, lineHeight: 24 }}>
                    {story.next ? 'قبوله، شروع کن' : 'برو به چالش‌ها'}
                  </AppText>
                </View>
              </PressScale>
              <PressScale onPress={share} accessibilityRole="button" testID="recap-share">
                <View style={{ height: 48, borderRadius: 16, borderWidth: 1, borderColor: H.track, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  <Share2 size={17} color={H.text} />
                  <AppText style={{ color: H.text, fontFamily: LAPIS_FONT.bold, fontSize: 14, lineHeight: 22 }}>اشتراک‌گذاری مرور</AppText>
                </View>
              </PressScale>
            </>
          ) : (
            <AppText style={{ color: H.soft, fontSize: 12, lineHeight: 19, textAlign: 'center' }}>
              {paused ? 'مکث شد · رها کن تا ادامه بده' : 'برای ادامه بزن روی صفحه · نگه دار برای مکث'}
            </AppText>
          )}
        </View>
      </LinearGradient>
    </View>
  );
}

type Meta = (typeof PERIODS)[number];
type Money = (rial: number) => string;

function Kicker({ children }: { children: string }) {
  return <AppText style={{ color: H.soft, fontSize: 13, lineHeight: 21, textAlign: 'right', fontFamily: LAPIS_FONT.medium }}>{children}</AppText>;
}

function Title({ children }: { children: string }) {
  return <AppText style={{ color: H.text, fontSize: 24, lineHeight: 38, textAlign: 'right', fontFamily: LAPIS_FONT.bold, alignSelf: 'stretch' }}>{children}</AppText>;
}

function Pill({ text, tone }: { text: string; tone: 'good' | 'bad' | 'plain' }) {
  const color = tone === 'good' ? H.mint : tone === 'bad' ? H.gold : H.soft;
  return (
    <View style={{ alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 99, backgroundColor: H.line }}>
      <AppText style={{ color, fontSize: 13, lineHeight: 21, fontFamily: LAPIS_FONT.bold }}>{text}</AppText>
    </View>
  );
}

function ScoreSlide({ story, meta }: { story: RecapStory; meta: Meta }) {
  const size = 210;
  const r = 90;
  const c = 2 * Math.PI * r;
  const color = story.score >= 65 ? H.mint : story.score >= 48 ? H.text : H.gold;
  const sub = !story.hasData
    ? `${meta.unit} هنوز تراکنشی ثبت نکردی؛ با چند ثبت، مرورت جون می‌گیره.`
    : story.incomeRial === 0
    ? `${meta.unit} درآمدی ثبت نشده؛ امتیاز فقط از روی خرج‌هاته.`
    : story.savingsRate >= 0
    ? `${fa(story.savingsRate * 100)}٪ درآمد ${meta.unit} برات موند.`
    : `${meta.unit} از درآمدت بیشتر خرج کردی.`;
  return (
    <View style={{ alignItems: 'center', gap: 18 }}>
      <Kicker>امتیاز سلامت مالی‌ت</Kicker>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size} style={{ position: 'absolute' }}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={H.track} strokeWidth={14} fill="none" />
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={color}
            strokeWidth={14}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${c} ${c}`}
            strokeDashoffset={c * (1 - story.score / 100)}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        </Svg>
        <AppText style={{ color: H.text, fontSize: 56, lineHeight: 76, fontFamily: LAPIS_FONT.bold }}>{fa(story.score)}</AppText>
        <AppText style={{ color: H.soft, fontSize: 13, lineHeight: 20 }}>از ۱۰۰</AppText>
      </View>
      <AppText style={{ color: H.text, fontSize: 26, lineHeight: 40, fontFamily: LAPIS_FONT.bold }}>{GRADE[story.grade]}</AppText>
      <AppText style={{ color: H.soft, fontSize: 14, lineHeight: 24, textAlign: 'center', alignSelf: 'stretch' }}>{sub}</AppText>
      {story.scoreDelta != null && story.scoreDelta !== 0 ? (
        <Pill
          tone={story.scoreDelta > 0 ? 'good' : 'bad'}
          text={`${story.scoreDelta > 0 ? '↑' : '↓'} ${fa(Math.abs(story.scoreDelta))} امتیاز نسبت به ${meta.prev}`}
        />
      ) : story.scoreDelta === 0 ? (
        <Pill tone="plain" text={`مثل ${meta.prev}`} />
      ) : null}
    </View>
  );
}

function SpendSlide({ story, meta, money }: { story: RecapStory; meta: Meta; money: Money }) {
  const max = Math.max(1, ...story.bars.map(b => Math.max(b.spendRial, b.limitRial ?? 0)));
  const barH = 150;
  const change = story.spendChangePct;
  const colorFor = (tone: string) => (tone === 'under' ? H.mint : tone === 'over' ? H.gold : tone === 'near' ? H.text : H.track);
  return (
    <View style={{ gap: 14 }}>
      <Kicker>{`${meta.unit} خرج کردی`}</Kicker>
      <AppText style={{ color: H.text, fontSize: 40, lineHeight: 60, fontFamily: LAPIS_FONT.bold, textAlign: 'right', alignSelf: 'stretch' }}>
        {money(story.expenseRial)}
      </AppText>
      {change != null ? (
        <AppText style={{ color: change <= 0 ? H.mint : H.gold, fontSize: 15, lineHeight: 24, fontFamily: LAPIS_FONT.bold, textAlign: 'right' }}>
          {change === 0 ? `درست مثل همین موقعِ ${meta.prev}` : `${change < 0 ? '↓' : '↑'} ${fa(Math.abs(change))}٪ ${change < 0 ? 'کمتر' : 'بیشتر'} از همین موقعِ ${meta.prev}`}
        </AppText>
      ) : (
        <AppText style={{ color: H.soft, fontSize: 14, lineHeight: 22, textAlign: 'right' }}>{`از ${meta.prev} داده‌ای نداریم که مقایسه کنیم.`}</AppText>
      )}
      <View style={{ flexDirection: 'row-reverse', alignItems: 'flex-end', height: barH + 26, gap: 8, marginTop: 10 }}>
        {story.bars.map(b => {
          const h = b.tone === 'future' ? 6 : Math.max(6, (b.spendRial / max) * barH);
          const limit = b.limitRial == null ? null : (b.limitRial / max) * barH;
          return (
            <View key={b.label} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
              <View style={{ height: barH, width: '100%', justifyContent: 'flex-end', alignItems: 'center' }}>
                {limit != null ? (
                  <View style={{ position: 'absolute', bottom: limit, left: -3, right: -3, height: 0, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: H.soft }} />
                ) : null}
                <View style={{ width: '78%', height: h, borderRadius: 7, backgroundColor: colorFor(b.tone), opacity: b.tone === 'near' ? 0.85 : 1 }} />
              </View>
              <AppText style={{ color: H.soft, fontSize: 11, lineHeight: 17 }} numberOfLines={1}>{b.label}</AppText>
            </View>
          );
        })}
      </View>
      {story.limitSource ? (
        <AppText style={{ color: H.soft, fontSize: 12, lineHeight: 20, textAlign: 'right' }}>
          {`خط‌چین سقف هر ستونه، از روی ${story.limitSource === 'budget' ? 'بودجهٔ ماهانه‌ت' : `میانگینِ ${meta.prev}`}. سبز یعنی زیر سقف، طلایی یعنی خیلی بالاتر.`}
        </AppText>
      ) : null}
    </View>
  );
}

function HighCard({ icon: Icon, color, label, text, sub }: { icon: LucideIcon; color: string; label: string; text: string; sub?: string }) {
  return (
    <View style={{ borderRadius: 22, backgroundColor: H.line, padding: 18, gap: 8 }}>
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
        <View style={{ width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: H.track }}>
          <Icon size={17} color={color} />
        </View>
        <AppText style={{ color, fontSize: 13, lineHeight: 21, fontFamily: LAPIS_FONT.bold }}>{label}</AppText>
      </View>
      <AppText style={{ color: H.text, fontSize: 18, lineHeight: 30, fontFamily: LAPIS_FONT.bold, textAlign: 'right', alignSelf: 'stretch' }}>{text}</AppText>
      {sub ? <AppText style={{ color: H.soft, fontSize: 13, lineHeight: 21, textAlign: 'right', alignSelf: 'stretch' }}>{sub}</AppText> : null}
    </View>
  );
}

function HighsSlide({ story, meta, money, cat }: { story: RecapStory; meta: Meta; money: Money; cat: (id: CategoryId) => string }) {
  const h = story.hero;
  const w = story.warning;
  const hero =
    h?.kind === 'categoryDown'
      ? { text: `${cat(h.categoryId)}: ${fa(h.pct)}٪ کمتر از ${meta.prev}`, sub: `${money(h.savedRial)} کمتر خرج کردی.` }
      : h?.kind === 'savedShare'
      ? { text: `${fa(h.pct)}٪ درآمدت رو نگه داشتی`, sub: 'همین‌طوری ادامه بده.' }
      : h?.kind === 'noSpendDays'
      ? { text: `${fa(h.days)} روز بی‌خرج داشتی`, sub: 'روزهای بی‌خرج بی‌صدا پول جمع می‌کنن.' }
      : { text: 'هنوز چیزی برای مقایسه نیست', sub: `با ثبت خرج‌های ${meta.unit}، بهترین‌هات اینجا میاد.` };
  const warn =
    w?.kind === 'categoryUp'
      ? { text: `${cat(w.categoryId)}: ${fa(w.pct)}٪ بیشتر از ${meta.prev}`, sub: `${money(w.extraRial)} بیشتر از همین موقعِ ${meta.prev}.` }
      : w?.kind === 'weekend'
      ? { text: `${fa(w.share * 100)}٪ خرجت پنجشنبه و جمعه بود`, sub: 'آخرهفته‌ها بیشترِ پولت می‌ره.' }
      : w?.kind === 'concentration'
      ? { text: `${fa(w.share * 100)}٪ خرجت فقط ${cat(w.categoryId)} بود`, sub: 'یه دسته داره بیشترِ سهم رو می‌بره.' }
      : w?.kind === 'overspent'
      ? { text: `${money(w.rial)} بیشتر از درآمدت خرج کردی`, sub: 'یه نگاه به خرج‌های غیرضروری بنداز.' }
      : null;
  return (
    <View style={{ gap: 14 }}>
      <Kicker>{meta.unit}</Kicker>
      <Title>قهرمان‌ها و هشدارها</Title>
      <HighCard icon={Trophy} color={H.mint} label="بهترین عملکرد" text={hero.text} sub={hero.sub} />
      <HighCard
        icon={TriangleAlert}
        color={warn ? H.gold : H.mint}
        label="حواست باشه"
        text={warn ? warn.text : 'چیز نگران‌کننده‌ای ندیدیم'}
        sub={warn ? warn.sub : 'خرج‌هات متعادل بوده.'}
      />
    </View>
  );
}

const WIN_ICON: Record<string, LucideIcon> = {
  noSpend: CalendarCheck,
  logger: Flame,
  lessSpend: Sparkles,
  saver: PiggyBank,
  challenge: Award,
  goal: PiggyBank,
};

function WinsSlide({ story, meta }: { story: RecapStory; meta: Meta }) {
  return (
    <View style={{ gap: 14 }}>
      <Kicker>{meta.unit}</Kicker>
      <Title>{story.wins.length ? 'نشان‌هایی که گرفتی' : 'نشان‌ها'}</Title>
      {story.wins.length ? (
        <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 10 }}>
          {story.wins.map(w => {
            const Icon = WIN_ICON[w.id] ?? Trophy;
            return (
              <View key={w.id} style={{ width: '47%', flexGrow: 1, borderRadius: 20, backgroundColor: H.line, padding: 14, gap: 8, alignItems: 'flex-end' }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,196,107,0.22)' }}>
                  <Icon size={20} color={H.gold} />
                </View>
                <AppText style={{ color: H.text, fontSize: 15, lineHeight: 24, fontFamily: LAPIS_FONT.bold, textAlign: 'right', alignSelf: 'stretch' }}>{toPersianDigits(w.title)}</AppText>
                <AppText style={{ color: H.soft, fontSize: 12, lineHeight: 19, textAlign: 'right', alignSelf: 'stretch' }}>{w.sub}</AppText>
              </View>
            );
          })}
        </View>
      ) : (
        <AppText style={{ color: H.soft, fontSize: 15, lineHeight: 26, textAlign: 'right', alignSelf: 'stretch' }}>
          {`${meta.unit} هنوز نشونی نگرفتی. یه روز بی‌خرج، چند روز ثبت پشت‌سرهم یا یه واریز به هدف، اولین نشونت رو می‌ده.`}
        </AppText>
      )}
    </View>
  );
}

function GoalsSlide({ story, meta, money }: { story: RecapStory; meta: Meta; money: Money }) {
  return (
    <View style={{ gap: 14 }}>
      <Kicker>{story.goalsSavedRial > 0 ? `${meta.unit} کنار گذاشتی` : 'هدف‌هات'}</Kicker>
      {story.goalsSavedRial > 0 ? (
        <AppText style={{ color: H.mint, fontSize: 36, lineHeight: 54, fontFamily: LAPIS_FONT.bold, textAlign: 'right', alignSelf: 'stretch' }}>{money(story.goalsSavedRial)}</AppText>
      ) : null}
      <Title>{story.goalsSavedRial > 0 ? 'به هدف‌هات نزدیک‌تر شدی' : story.goals.length ? `${meta.unit} واریزی به هدف‌ها نداشتی` : 'هنوز هدفی نساختی'}</Title>
      {story.goals.map(g => (
        <View key={g.id} style={{ gap: 7 }}>
          <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>
            <AppText style={{ color: H.text, fontSize: 14, lineHeight: 22, fontFamily: LAPIS_FONT.bold, flex: 1, textAlign: 'right' }} numberOfLines={1}>{g.title}</AppText>
            <AppText style={{ color: H.soft, fontSize: 13, lineHeight: 21 }}>
              {`${fa(g.share * 100)}٪${g.addedShare > 0 ? ` · +${fa(Math.max(1, g.addedShare * 100))}٪` : ''}`}
            </AppText>
          </View>
          <View style={{ height: 10, borderRadius: 5, backgroundColor: H.track, flexDirection: 'row-reverse', overflow: 'hidden' }}>
            <View style={{ width: `${Math.max(0, g.share - g.addedShare) * 100}%`, backgroundColor: H.text }} />
            <View style={{ width: `${g.addedShare * 100}%`, backgroundColor: H.mint }} />
          </View>
        </View>
      ))}
      {story.goals.some(g => g.addedShare > 0) ? (
        <AppText style={{ color: H.soft, fontSize: 12, lineHeight: 19, textAlign: 'right' }}>{`سبز سهمِ ${meta.unit}ه.`}</AppText>
      ) : null}
      {!story.goals.length ? (
        <AppText style={{ color: H.soft, fontSize: 15, lineHeight: 26, textAlign: 'right', alignSelf: 'stretch' }}>
          یه هدف کوچیک بساز؛ دیدنِ پر شدنش بهترین انگیزه‌ست.
        </AppText>
      ) : null}
    </View>
  );
}

function NextSlide({ story, money }: { story: RecapStory; money: Money }) {
  if (!story.next) {
    return (
      <View style={{ gap: 14 }}>
        <Kicker>قدم بعدی</Kicker>
        <Title>همهٔ چالش‌ها رو در جریان داری!</Title>
        <AppText style={{ color: H.soft, fontSize: 15, lineHeight: 26, textAlign: 'right' }}>برو سراغ علامت امروزشون.</AppText>
      </View>
    );
  }
  const tpl = challengeTemplate(story.next);
  const estimate = Array.from({ length: tpl.length }, (_, i) => slotSaveRial(tpl, i)).reduce((a, b) => a + b, 0);
  return (
    <View style={{ gap: 14 }}>
      <Kicker>چالش بعدی‌ت</Kicker>
      <Title>{tpl.title}</Title>
      <AppText style={{ color: H.soft, fontSize: 15, lineHeight: 26, textAlign: 'right', alignSelf: 'stretch' }}>{tpl.description}</AppText>
      <View style={{ flexDirection: 'row-reverse', gap: 10 }}>
        <View style={{ flex: 1, borderRadius: 18, backgroundColor: H.line, padding: 14, gap: 4 }}>
          <AppText style={{ color: H.soft, fontSize: 12, lineHeight: 19, textAlign: 'right' }}>مدت</AppText>
          <AppText style={{ color: H.text, fontSize: 17, lineHeight: 27, fontFamily: LAPIS_FONT.bold, textAlign: 'right' }}>
            {`${fa(tpl.length)} ${tpl.cadence === 'weekly' ? 'هفته' : 'روز'}`}
          </AppText>
        </View>
        {estimate > 0 ? (
          <View style={{ flex: 1, borderRadius: 18, backgroundColor: H.line, padding: 14, gap: 4 }}>
            <AppText style={{ color: H.soft, fontSize: 12, lineHeight: 19, textAlign: 'right' }}>پس‌اندازِ احتمالی</AppText>
            <AppText style={{ color: H.mint, fontSize: 17, lineHeight: 27, fontFamily: LAPIS_FONT.bold, textAlign: 'right' }} numberOfLines={1}>
              {money(estimate)}
            </AppText>
          </View>
        ) : null}
      </View>
    </View>
  );
}
