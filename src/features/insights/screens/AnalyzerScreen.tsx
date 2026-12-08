import React, { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { Landmark, Percent, ShoppingBag, TrendingDown, type LucideIcon } from 'lucide-react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppText } from '../../../components/ui/AppText';
import { PressScale } from '../../../components/ui/PressScale';
import { LButton, LCard, LHeader, LHero, LStatusScrim, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_ON_HERO, LAPIS_TYPE } from '../../../theme/lapis';
import { useFinanceStore } from '../../../store/finance/store';
import { monthlyTotals } from '../../../engine/insights/analytics';
import {
  amortize,
  doublingYears,
  instalmentEffectiveRate,
  loanPayment,
  monthsToReach,
  paymentLoad,
  presentValueOfPayments,
  realReturnPct,
} from '../../../engine/calc/analyzer';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { navigateRoot } from '../../../app/navigation/navigateRoot';
import type { RootStackParamList } from '../../../app/navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Analyzer'>;
type Tool = 'loan' | 'inst' | 'dep' | 'real';
type Values = { P: number; rate: number; n: number; cash: number; down: number; mon: number; k: number; amt: number; drate: number; dn: number; real: number; yrs: number; infl: number };
type Tone = 'good' | 'warn' | 'bad' | 'info';

/** Million toman → rial. */
const M_RIAL = 10_000_000;
const TOOLS: { id: Tool; label: string; icon: LucideIcon }[] = [
  { id: 'loan', label: 'وام', icon: Landmark },
  { id: 'inst', label: 'خرید قسطی', icon: ShoppingBag },
  { id: 'dep', label: 'سپرده', icon: Percent },
  { id: 'real', label: 'ارزش واقعی', icon: TrendingDown },
];

const fa = (n: number | string) => toPersianDigits(String(n)).replace('.', '٫');
const r1 = (x: number) => Math.round(x * 10) / 10;
/** Million-toman amount as «۱۲٫۴ م» or «۸۵۰ ه». */
const m = (x: number) => {
  if (!Number.isFinite(x)) {
    return '—';
  }
  const sign = x < 0 ? '−' : '';
  const a = Math.abs(x);
  return a >= 1 ? `${sign}${fa(r1(a))} م` : `${sign}${fa(Math.round(a * 1000))} ه`;
};

/** Loans, instalment offers, deposits and inflation, worked out against the user's own month. */
export function AnalyzerScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { p } = useLapis();
  const transactions = useFinanceStore(s => s.snapshot.transactions);
  const goals = useFinanceStore(s => s.snapshot.goals);
  const inflSetting = useFinanceStore(s => s.snapshot.settings.annualInflationPct) ?? 35;
  const [tool, setTool] = useState<Tool>('loan');
  const [v, setV] = useState<Values>({ P: 200, rate: 23, n: 36, cash: 60, down: 20, mon: 4.2, k: 12, amt: 100, drate: 25, dn: 12, real: 10, yrs: 5, infl: inflSetting });
  const set = (key: keyof Values, value: number) => setV(s => ({
    ...s,
    [key]: Math.max(['n', 'k', 'dn', 'yrs'].includes(key) ? 1 : 0, Math.round(value * 100) / 100),
  }));

  // The user's own month, averaged over the last 90 days, in million toman.
  const { income, free } = useMemo(() => {
    const since = Date.now() - 90 * 86_400_000;
    const t = monthlyTotals(transactions.filter(tx => new Date(tx.transactionDate).getTime() >= since));
    return { income: t.incomeRial / 3 / M_RIAL, free: (t.incomeRial - t.expenseRial) / 3 / M_RIAL };
  }, [transactions]);
  const goal = goals.find(g => g.savedRial < g.targetRial);
  const goalLeft = goal ? (goal.targetRial - goal.savedRial) / M_RIAL : 0;
  const infl = inflSetting;

  type Field = { label: string; key: keyof Values; step: number; show: (x: number) => string; chips: [number, string][] };
  let fields: Field[] = [];
  let hero = { label: '', value: '', sub: '' };
  let donut = { share: 0, label: '' };
  let stats: { k: string; v: string; c: string }[] = [];
  let budgetPay: number | null = null;
  let chart: { title: string; legend: [string, string]; rows: [number, number][]; labels: string[] } = { title: '', legend: ['', ''], rows: [], labels: [] };
  let compare: { n: number; pay: number; int: number; share: number }[] = [];
  let verdict: { title: string; tone: Tone; lines: { tone: Tone; text: string }[] } = { title: '', tone: 'info', lines: [] };
  let cta: { label: string; onPress: () => void } | null = null;

  if (tool === 'loan') {
    const { P, rate, n } = v;
    const pay = loanPayment(P, rate, n);
    const total = pay * n;
    const interest = total - P;
    const realCost = presentValueOfPayments(pay, n, infl) - P;
    const load = paymentLoad(pay, income);
    const next = loanPayment(P, rate, n + 12);
    fields = [
      { label: 'مبلغ وام', key: 'P', step: 10, show: x => `${fa(x)} م`, chips: [[50, '۵۰ م'], [100, '۱۰۰ م'], [200, '۲۰۰ م'], [500, '۵۰۰ م']] },
      { label: 'سود سالانه', key: 'rate', step: 1, show: x => `${fa(x)}٪`, chips: [[4, 'قرض‌الحسنه'], [18, '۱۸٪'], [23, '۲۳٪'], [30, '۳۰٪']] },
      { label: 'مدت', key: 'n', step: 6, show: x => `${fa(x)} ماه`, chips: [[12, '۱ سال'], [24, '۲ سال'], [36, '۳ سال'], [60, '۵ سال']] },
    ];
    hero = { label: 'قسط ماهانه', value: m(pay), sub: `${fa(n)} قسط — جمعاً ${m(total)}` };
    donut = { share: total ? interest / total : 0, label: 'سود' };
    stats = [
      { k: 'سود کل', v: m(interest), c: '#FFC46B' },
      { k: 'اصل وام', v: m(P), c: '#AEB5FF' },
      { k: 'هزینهٔ واقعی', v: m(realCost), c: realCost < 0 ? '#7FE0B4' : '#FF9A9F' },
    ];
    budgetPay = pay;
    chart = { title: 'بازپرداخت سال به سال', legend: ['اصل', 'سود'], rows: amortize(P, rate / 1200, pay, n, 12), labels: [] };
    chart.labels = chart.rows.map((_, i) => `سال ${fa(i + 1)}`);
    compare = [12, 24, 36, 60].map(k => {
      const kp = loanPayment(P, rate, k);
      return { n: k, pay: kp, int: kp * k - P, share: income > 0 ? kp / income : 1 };
    });
    const good = load.level === 'ok' && realCost < 0;
    verdict = {
      title: good ? 'از نظر عددی قابل تحمله' : load.level === 'heavy' ? 'بار این وام روی بودجه سنگینه' : 'شدنیه، ولی با احتیاط',
      tone: good ? 'good' : load.level === 'heavy' ? 'bad' : 'warn',
      lines: [
        realCost < 0
          ? { tone: 'good', text: `با تورم ${fa(infl)}٪، ارزش امروزِ چیزی که پس می‌دی ${m(-realCost)} کمتر از اصل وامه.` }
          : { tone: 'warn', text: `حتی با حساب تورم ${fa(infl)}٪، ${m(realCost)} بیشتر از اصل وام پس می‌دی.` },
        { tone: free - pay >= 0 ? 'good' : 'bad', text: `بعد از قسط، ماهی ${m(Math.max(0, free - pay))} برای هدف‌ها و پس‌انداز می‌مونه.` },
        {
          tone: 'info',
          text: n < 60 ? `اگه ${fa(n + 12)} ماهه بشه، قسط ${m(next)} ولی سود کل ${m(next * (n + 12) - P)} می‌شه.` : 'کمتر کردن مبلغ وام مؤثرترین راه کم کردن فشار قسطه.',
        },
      ],
    };
    cta = { label: 'اضافه کن به پرداخت‌ها', onPress: () => navigation.navigate('AddObligation', { type: 'loan' }) };
  } else if (tool === 'inst') {
    const { cash, down, mon, k } = v;
    const eff = instalmentEffectiveRate(cash, down, mon, k);
    const paid = down + mon * k;
    const extra = paid - cash;
    const financed = Math.max(0.01, cash - down);
    fields = [
      { label: 'قیمت نقدی', key: 'cash', step: 5, show: x => `${fa(x)} م`, chips: [[30, '۳۰ م'], [60, '۶۰ م'], [100, '۱۰۰ م'], [150, '۱۵۰ م']] },
      { label: 'پیش‌پرداخت', key: 'down', step: 5, show: x => `${fa(x)} م`, chips: [[0, 'هیچی'], [10, '۱۰ م'], [20, '۲۰ م'], [30, '۳۰ م']] },
      { label: 'قسط ماهانه', key: 'mon', step: 0.1, show: x => m(x), chips: [[3.5, '۳٫۵ م'], [4.2, '۴٫۲ م'], [5, '۵ م'], [6, '۶ م']] },
      { label: 'تعداد قسط', key: 'k', step: 1, show: x => `${fa(x)} قسط`, chips: [[6, '۶'], [12, '۱۲'], [18, '۱۸'], [24, '۲۴']] },
    ];
    hero = { label: 'سود واقعی این خرید قسطی', value: `${fa(r1(eff))}٪ سالانه`, sub: `یعنی مثل یه وام با سود ${fa(Math.round(eff))}٪` };
    donut = { share: cash > 0 ? Math.max(0, extra) / cash : 0, label: 'گرون‌تر' };
    stats = [
      { k: 'اضافه‌پرداخت', v: m(extra), c: '#FFC46B' },
      { k: 'جمع پرداخت', v: m(paid), c: '#AEB5FF' },
      { k: 'تورم', v: `${fa(infl)}٪`, c: '#FFFFFF' },
    ];
    budgetPay = mon;
    const monthlyRate = Math.pow(1 + eff / 100, 1 / 12) - 1;
    chart = { title: 'هر ۳ ماه چقدر می‌دی', legend: ['اصل', 'اضافه'], rows: amortize(financed, monthlyRate, mon, k, 3), labels: [] };
    chart.labels = chart.rows.map((_, i) => `${fa(Math.min(k, (i + 1) * 3))} ماه`);
    const cheap = eff < infl;
    verdict = {
      title: cheap ? 'سودش از تورم کمتره' : 'از تورم گرون‌تر درمیاد',
      tone: cheap ? 'good' : 'bad',
      lines: [
        { tone: cheap ? 'good' : 'bad', text: `سود ${fa(Math.round(eff))}٪ در برابر تورم ${fa(infl)}٪.` },
        { tone: 'info', text: 'با تغییر پیش‌پرداخت، مبلغ و تعداد قسط‌های پیشنهاد جدید رو هم وارد کن.' },
        { tone: 'info', text: 'قیمت نقدی رو با تخفیف نقدی چک کن؛ گاهی اختلاف واقعی بیشتر از این عدده.' },
      ],
    };
    cta = { label: 'ثبت به‌عنوان قسط', onPress: () => navigation.navigate('AddObligation', { type: 'loan' }) };
  } else if (tool === 'dep') {
    const { amt, drate, dn } = v;
    const monthly = (amt * drate) / 1200;
    const profit = monthly * dn;
    const realR = realReturnPct(drate, infl);
    fields = [
      { label: 'مبلغ سپرده', key: 'amt', step: 10, show: x => `${fa(x)} م`, chips: [[50, '۵۰ م'], [100, '۱۰۰ م'], [200, '۲۰۰ م'], [500, '۵۰۰ م']] },
      { label: 'سود سالانه', key: 'drate', step: 1, show: x => `${fa(x)}٪`, chips: [[18, '۱۸٪'], [22, '۲۲٪'], [25, '۲۵٪'], [30, '۳۰٪']] },
      { label: 'مدت', key: 'dn', step: 3, show: x => `${fa(x)} ماه`, chips: [[3, '۳ ماه'], [6, '۶ ماه'], [12, '۱ سال'], [24, '۲ سال']] },
    ];
    hero = { label: 'سود ماهانه', value: m(monthly), sub: `در ${fa(dn)} ماه جمعاً ${m(profit)}` };
    donut = { share: amt + profit > 0 ? profit / (amt + profit) : 0, label: 'سود' };
    stats = [
      { k: 'سود کل', v: m(profit), c: '#FFC46B' },
      { k: 'تورم', v: `${fa(infl)}٪`, c: '#FFFFFF' },
      { k: 'بازده واقعی', v: `${fa(r1(realR))}٪`, c: realR >= 0 ? '#7FE0B4' : '#FF9A9F' },
    ];
    const steps = Math.max(1, Math.min(8, Math.ceil(dn / 3)));
    chart = {
      title: 'ارزش اسمی و واقعی پولت',
      legend: ['ارزش واقعی', 'کاهش با تورم'],
      rows: Array.from({ length: steps }, (_, i) => {
        const mo = Math.min(dn, (i + 1) * 3);
        const nominal = amt + monthly * mo;
        const realValue = nominal / Math.pow(1 + infl / 100, mo / 12);
        return [realValue, nominal - realValue] as [number, number];
      }),
      labels: Array.from({ length: steps }, (_, i) => `${fa(Math.min(dn, (i + 1) * 3))} ماه`),
    };
    verdict = {
      title: realR >= 0 ? 'سودش از تورم جلوتره' : 'سود اسمی داره، ولی زیر تورمه',
      tone: realR >= 0 ? 'good' : 'warn',
      lines: [
        { tone: realR >= 0 ? 'good' : 'warn', text: `بعد از ${fa(dn)} ماه، قدرت خرید این پول حدود ${fa(Math.abs(r1((realR * dn) / 12)))}٪ ${realR >= 0 ? 'بیشتر' : 'کمتر'} می‌شه.` },
        { tone: 'info', text: 'سود ماهانه رو می‌تونی خودکار به یکی از هدف‌هات بفرستی.' },
        { tone: 'info', text: 'این فقط محاسبه‌ست، نه توصیهٔ سرمایه‌گذاری.' },
      ],
    };
    cta = { label: 'ثبت به‌عنوان دارایی', onPress: () => navigation.navigate('AddWealthAsset', { assetClass: 'bank' }) };
  } else {
    const { real, yrs } = v;
    const rate = v.infl;
    const future = real * Math.pow(1 + rate / 100, yrs);
    const power = real / Math.pow(1 + rate / 100, yrs);
    const dbl = doublingYears(rate);
    fields = [
      { label: 'مبلغ امروز', key: 'real', step: 5, show: x => `${fa(x)} م`, chips: [[10, '۱۰ م'], [Math.max(1, Math.round(income)), 'درآمد ماهم'], [100, '۱۰۰ م'], [1000, '۱ میلیارد']] },
      { label: 'چند سال دیگه', key: 'yrs', step: 1, show: x => `${fa(x)} سال`, chips: [[1, '۱'], [3, '۳'], [5, '۵'], [10, '۱۰']] },
      { label: 'تورم سالانه', key: 'infl', step: 1, show: x => `${fa(x)}٪`, chips: [[25, '۲۵٪'], [35, '۳۵٪'], [40, '۴۰٪'], [50, '۵۰٪']] },
    ];
    hero = { label: 'برای خرید همین چیزها لازم داری', value: m(future), sub: `${fa(yrs)} سال دیگه با تورم ${fa(rate)}٪` };
    donut = { share: real > 0 ? 1 - power / real : 0, label: 'کاهش ارزش' };
    stats = [
      { k: 'امروز', v: m(real), c: '#AEB5FF' },
      { k: 'قدرت خرید بعداً', v: m(power), c: '#FF9A9F' },
      { k: 'دو برابر شدن قیمت', v: Number.isFinite(dbl) ? `${fa(r1(dbl))} سال` : '—', c: '#FFC46B' },
    ];
    const years = Math.max(1, Math.min(10, yrs));
    chart = {
      title: `قدرت خرید ${m(real)} سال به سال`,
      legend: ['می‌مونه', 'از دست می‌ره'],
      rows: Array.from({ length: years }, (_, i) => {
        const left = real / Math.pow(1 + rate / 100, i + 1);
        return [left, real - left] as [number, number];
      }),
      labels: Array.from({ length: years }, (_, i) => fa(i + 1)),
    };
    verdict = {
      title: 'پول نقد بی‌حرکت ارزش از دست می‌ده',
      tone: 'warn',
      lines: [
        { tone: 'warn', text: Number.isFinite(dbl) ? `با تورم ${fa(rate)}٪، قیمت‌ها هر ${fa(r1(dbl))} سال دو برابر می‌شن.` : 'بدون تورم، قیمت‌ها ثابت می‌مونن.' },
        { tone: 'info', text: 'هدف‌هات رو با این عدد تنظیم کن، نه با قیمت امروز.' },
        { tone: 'info', text: 'تورم واقعی هر سال فرق می‌کنه؛ این فقط تخمینه.' },
      ],
    };
    cta = { label: 'برو سراغ هدف‌ها', onPress: () => navigateRoot(navigation, 'Main', { screen: 'Plan', params: { section: 'goals' } }) };
  }

  const toneColor = (t: Tone) => (t === 'good' ? p.positive : t === 'warn' ? p.warn : t === 'bad' ? p.expense : p.lapisText);
  const toneBg = (t: Tone) => (t === 'good' ? p.positiveSoft : t === 'warn' ? p.warnSoft : t === 'bad' ? p.expenseSoft : p.lapisSoft);
  const toneMark = (t: Tone) => (t === 'good' ? '✓' : t === 'warn' || t === 'bad' ? '!' : '←');

  const load = budgetPay != null ? paymentLoad(budgetPay, income) : null;
  const freeAfter = budgetPay != null ? free - budgetPay : 0;
  const goalShift =
    budgetPay != null && goal
      ? (() => {
          const before = monthsToReach(goalLeft, Math.max(0, free));
          const after = monthsToReach(goalLeft, Math.max(0, freeAfter));
          if (!Number.isFinite(after)) {
            return { text: 'متوقف می‌شه', tone: 'bad' as Tone };
          }
          const d = Number.isFinite(before) ? after - before : after;
          return d <= 0 ? { text: 'بدون تغییر', tone: 'good' as Tone } : { text: `${fa(d)} ماه دیرتر`, tone: 'warn' as Tone };
        })()
      : null;
  const maxBar = Math.max(1e-9, ...chart.rows.map(([a, b]) => a + b));
  const R = 38;
  const C = 2 * Math.PI * R;

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 28 }}>
        <LHeader title="تحلیلگر مالی" onBack={() => navigation.goBack()} />
        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
            {TOOLS.map(x => {
              const on = tool === x.id;
              return (
                <PressScale
                  key={x.id}
                  onPress={() => setTool(x.id)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  testID={`calc-${x.id}`}
                  style={{ flex: 1, height: 64, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: on ? p.ink : p.surface, borderWidth: on ? 0 : 1, borderColor: p.line }}>
                  <x.icon size={18} color={on ? p.bg : p.lapis} strokeWidth={1.8} />
                  <AppText style={[LAPIS_TYPE.micro, { color: on ? p.bg : p.ink, fontFamily: LAPIS_FONT.semibold }]}>{x.label}</AppText>
                </PressScale>
              );
            })}
          </View>

          <LCard style={{ paddingVertical: 6 }}>
            {fields.map((f, i) => (
              <View key={f.key} style={{ paddingVertical: 10, gap: 8, borderTopWidth: i ? 1 : 0, borderColor: p.line }}>
                <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
                  <AppText style={[LAPIS_TYPE.caption, { flex: 1, color: p.text2, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>{f.label}</AppText>
                  <Stepper label="−" onPress={() => set(f.key, v[f.key] - f.step)} />
                  <AppText style={[LAPIS_TYPE.label, { minWidth: 84, textAlign: 'center', color: p.ink, fontFamily: LAPIS_FONT.bold }]}>{f.show(v[f.key])}</AppText>
                  <Stepper label="+" onPress={() => set(f.key, v[f.key] + f.step)} />
                </View>
                <View style={{ flexDirection: 'row-reverse', gap: 6, flexWrap: 'wrap' }}>
                  {f.chips.map(([cv, cl]) => {
                    const on = v[f.key] === cv;
                    return (
                      <PressScale
                        key={cl}
                        onPress={() => set(f.key, cv)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                        style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, justifyContent: 'center', backgroundColor: on ? p.ink : p.tile }}>
                        <AppText style={[LAPIS_TYPE.micro, { color: on ? p.bg : p.ink, fontFamily: LAPIS_FONT.semibold }]}>{cl}</AppText>
                      </PressScale>
                    );
                  })}
                </View>
              </View>
            ))}
          </LCard>

          <LHero style={{ padding: 18, gap: 14 }}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 14 }}>
              <View style={{ flex: 1 }}>
                <AppText style={[LAPIS_TYPE.caption, { color: LAPIS_ON_HERO.soft, textAlign: 'right' }]}>{hero.label}</AppText>
                <AppText style={[LAPIS_TYPE.display, { color: '#FFFFFF', textAlign: 'right' }]} numberOfLines={1} adjustsFontSizeToFit testID="calc-hero">
                  {hero.value}
                </AppText>
                <AppText style={[LAPIS_TYPE.caption, { color: LAPIS_ON_HERO.soft, textAlign: 'right' }]}>{hero.sub}</AppText>
              </View>
              <View style={{ width: 92, height: 92, alignItems: 'center', justifyContent: 'center' }}>
                <Svg width={92} height={92} style={{ position: 'absolute' }}>
                  <Circle cx={46} cy={46} r={R} stroke="rgba(255,255,255,0.16)" strokeWidth={10} fill="none" />
                  <Circle
                    cx={46}
                    cy={46}
                    r={R}
                    stroke="#FFC46B"
                    strokeWidth={10}
                    fill="none"
                    strokeLinecap="round"
                    strokeDasharray={`${C} ${C}`}
                    strokeDashoffset={C * (1 - Math.min(1, Math.max(0, donut.share)))}
                    transform="rotate(-90 46 46)"
                  />
                </Svg>
                <AppText style={[LAPIS_TYPE.label, { color: '#FFFFFF', fontFamily: LAPIS_FONT.bold }]}>{`${fa(Math.round(donut.share * 100))}٪`}</AppText>
                <AppText style={[LAPIS_TYPE.micro, { color: LAPIS_ON_HERO.soft }]}>{donut.label}</AppText>
              </View>
            </View>
            <View style={{ flexDirection: 'row-reverse', borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.12)', paddingTop: 12 }}>
              {stats.map(s => (
                <View key={s.k} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
                  <AppText style={[LAPIS_TYPE.micro, { color: LAPIS_ON_HERO.soft }]}>{s.k}</AppText>
                  <AppText style={[LAPIS_TYPE.label, { color: s.c, fontFamily: LAPIS_FONT.bold }]}>{s.v}</AppText>
                </View>
              ))}
            </View>
          </LHero>

          {load && budgetPay != null ? (
            <LCard style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' }}>
                <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink }]}>اثرش روی زندگی‌ت</AppText>
                {income > 0 ? (
                  <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: toneBg(load.level === 'ok' ? 'good' : load.level === 'edge' ? 'warn' : 'bad') }}>
                    <AppText style={[LAPIS_TYPE.micro, { color: toneColor(load.level === 'ok' ? 'good' : load.level === 'edge' ? 'warn' : 'bad'), fontFamily: LAPIS_FONT.bold }]}>
                      {load.level === 'ok' ? 'قابل تحمل' : load.level === 'edge' ? 'مرزی' : 'سنگین'}
                    </AppText>
                  </View>
                ) : null}
              </View>
              {income > 0 ? (
                <>
                  <View style={{ height: 22, justifyContent: 'center' }}>
                    <View style={{ height: 8, borderRadius: 4, overflow: 'hidden', flexDirection: 'row-reverse' }}>
                      <View style={{ flex: 30, backgroundColor: p.positiveSoft }} />
                      <View style={{ flex: 10, backgroundColor: p.warnSoft }} />
                      <View style={{ flex: 20, backgroundColor: p.expenseSoft }} />
                    </View>
                    <View
                      style={{
                        position: 'absolute',
                        right: `${Math.min(97, (load.share * 100) / 0.6)}%`,
                        width: 4,
                        height: 22,
                        borderRadius: 2,
                        backgroundColor: p.ink,
                      }}
                    />
                  </View>
                  <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between' }}>
                    <AppText style={[LAPIS_TYPE.micro, { color: p.positive }]}>امن تا ۳۰٪</AppText>
                    <AppText style={[LAPIS_TYPE.micro, { color: p.warn }]}>۴۰٪</AppText>
                    <AppText style={[LAPIS_TYPE.micro, { color: p.expense }]}>پرخطر</AppText>
                  </View>
                  <AppText style={[LAPIS_TYPE.caption, { color: p.text2, textAlign: 'right' }]}>
                    {`قسط ${fa(Math.round(load.share * 100))}٪ درآمد ماهانه‌ت (${m(income)}) رو می‌گیره${load.level === 'ok' ? '؛ زیر مرز امن ۳۰٪ ـه.' : load.level === 'edge' ? '؛ از مرز امن رد شده، با احتیاط.' : '؛ ریسکش بالاست — مدت رو بیشتر یا مبلغ رو کمتر کن.'}`}
                  </AppText>
                  <ImpactRow label="پول آزاد ماهانه" value={`${m(free)} ← ${m(freeAfter)}`} color={freeAfter < 0 ? p.expense : freeAfter < free * 0.3 ? p.warn : p.positive} />
                  {goal && goalShift ? <ImpactRow label={goal.title} value={goalShift.text} color={toneColor(goalShift.tone)} /> : null}
                </>
              ) : (
                <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>
                  هنوز درآمدی ثبت نشده؛ وقتی چند ماه درآمد و خرجت ثبت بشه، این‌جا می‌گم قسط چقدر از ماهت رو می‌گیره.
                </AppText>
              )}
            </LCard>
          ) : null}

          <LCard style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}>
              <AppText style={[LAPIS_TYPE.cardTitle, { flex: 1, color: p.ink, textAlign: 'right' }]}>{chart.title}</AppText>
              <ChartLegend color={p.lapis} label={chart.legend[0]} />
              <ChartLegend color={p.warn} label={chart.legend[1]} />
            </View>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'flex-end', gap: 6, height: 120 }}>
              {chart.rows.map(([a, b], i) => (
                <View key={i} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: 120 }}>
                  <View style={{ width: '70%', maxWidth: 34, height: (b / maxBar) * 100, backgroundColor: p.warn, borderTopLeftRadius: 6, borderTopRightRadius: 6, opacity: 0.85 }} />
                  <View style={{ width: '70%', maxWidth: 34, height: (a / maxBar) * 100, backgroundColor: p.lapis, borderTopLeftRadius: b > 0.001 ? 0 : 6, borderTopRightRadius: b > 0.001 ? 0 : 6 }} />
                  <AppText style={[LAPIS_TYPE.micro, { color: p.muted, marginTop: 4 }]} numberOfLines={1}>{chart.labels[i]}</AppText>
                </View>
              ))}
            </View>
          </LCard>

          {compare.length ? (
            <LCard style={{ paddingVertical: 6 }}>
              <View style={{ flexDirection: 'row-reverse', paddingVertical: 8 }}>
                {['مدت', 'قسط', 'سود کل', 'از درآمد'].map(h => (
                  <AppText key={h} style={[LAPIS_TYPE.micro, { flex: 1, textAlign: 'center', color: p.muted, fontFamily: LAPIS_FONT.semibold }]}>{h}</AppText>
                ))}
              </View>
              {compare.map(row => {
                const on = row.n === v.n;
                return (
                  <PressScale
                    key={row.n}
                    onPress={() => set('n', row.n)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    style={{ flexDirection: 'row-reverse', paddingVertical: 10, borderRadius: 12, backgroundColor: on ? p.lapisSoft : 'transparent', borderTopWidth: 1, borderColor: on ? 'transparent' : p.line }}>
                    <AppText style={[LAPIS_TYPE.caption, { flex: 1, textAlign: 'center', color: p.ink, fontFamily: LAPIS_FONT.semibold }]}>{`${fa(row.n)} ماه`}</AppText>
                    <AppText style={[LAPIS_TYPE.caption, { flex: 1, textAlign: 'center', color: p.ink }]}>{m(row.pay)}</AppText>
                    <AppText style={[LAPIS_TYPE.caption, { flex: 1, textAlign: 'center', color: p.text2 }]}>{m(row.int)}</AppText>
                    <AppText style={[LAPIS_TYPE.caption, { flex: 1, textAlign: 'center', fontFamily: LAPIS_FONT.bold, color: income > 0 ? toneColor(row.share <= 0.3 ? 'good' : row.share <= 0.4 ? 'warn' : 'bad') : p.muted }]}>
                      {income > 0 ? `${fa(Math.round(row.share * 100))}٪` : '—'}
                    </AppText>
                  </PressScale>
                );
              })}
            </LCard>
          ) : null}

          <View style={{ borderRadius: 20, padding: 16, gap: 10, backgroundColor: toneBg(verdict.tone) }}>
            <AppText style={[LAPIS_TYPE.cardTitle, { color: toneColor(verdict.tone), textAlign: 'right' }]}>{verdict.title}</AppText>
            {verdict.lines.map(line => (
              <View key={line.text} style={{ flexDirection: 'row-reverse', gap: 8, alignItems: 'flex-start' }}>
                <AppText style={[LAPIS_TYPE.label, { width: 16, textAlign: 'center', color: toneColor(line.tone), fontFamily: LAPIS_FONT.bold }]}>{toneMark(line.tone)}</AppText>
                <AppText style={[LAPIS_TYPE.caption, { flex: 1, color: p.text2, textAlign: 'right' }]}>{line.text}</AppText>
              </View>
            ))}
          </View>

          {cta ? <LButton label={cta.label} onPress={cta.onPress} testID="calc-cta" /> : null}
          <AppText style={[LAPIS_TYPE.micro, { color: p.faint, textAlign: 'center' }]}>
            {`محاسبه با تورم ${fa(infl)}٪ (از تنظیمات) و میانگین ۳ ماه درآمد و خرجت. فقط محاسبه‌ست، نه توصیهٔ مالی.`}
          </AppText>
        </View>
      </ScrollView>
      <LStatusScrim />
    </View>
  );
}

function Stepper({ label, onPress }: { label: string; onPress: () => void }) {
  const { p } = useLapis();
  return (
    <PressScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label === '+' ? 'بیشتر' : 'کمتر'}
      hitSlop={6}
      style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: p.tile, alignItems: 'center', justifyContent: 'center' }}>
      <AppText style={[LAPIS_TYPE.heading, { color: p.ink, lineHeight: 26 }]}>{label}</AppText>
    </PressScale>
  );
}

function ImpactRow({ label, value, color }: { label: string; value: string; color: string }) {
  const { p } = useLapis();
  return (
    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', borderRadius: 12, backgroundColor: p.tile, paddingHorizontal: 12, paddingVertical: 10 }}>
      <AppText style={[LAPIS_TYPE.caption, { color: p.text2, flexShrink: 1 }]} numberOfLines={1}>{label}</AppText>
      <AppText style={[LAPIS_TYPE.label, { color, fontFamily: LAPIS_FONT.bold }]}>{value}</AppText>
    </View>
  );
}

function ChartLegend({ color, label }: { color: string; label: string }) {
  const { p } = useLapis();
  return (
    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 4 }}>
      <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: color }} />
      <AppText style={[LAPIS_TYPE.micro, { color: p.muted }]}>{label}</AppText>
    </View>
  );
}
