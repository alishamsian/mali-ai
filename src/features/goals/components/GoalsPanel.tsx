import React, { useMemo, useState } from 'react';
import { TextInput, View } from 'react-native';
import { GraduationCap, PiggyBank, Plane, ShieldCheck, Sparkles, Target, Trophy, Wallet, type LucideIcon } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../app/navigation/types';
import { AppText } from '../../../components/ui/AppText';
import { MoneyText } from '../../../components/ui/MoneyText';
import { PressScale } from '../../../components/ui/PressScale';
import { AmountInput } from '../../../components/ui/AmountInput';
import { appAlert } from '../../../components/ui/AppAlert';
import { LButton, LCard, LChip, LHero, LLink, LPill, LProgress, LRing, LRow, LSwitch, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_ON_HERO, LAPIS_RADIUS, LAPIS_TYPE } from '../../../theme/lapis';
import { interpolate, t } from '../../../i18n';
import { formatCompactToman, tomanToRial } from '../../../utils/currency/money';
import { parseIntegerAmount, toPersianDigits } from '../../../utils/numbers/digits';
import { jalaliDayKey, shiftJalaliMonth, toJalaliMonthYear } from '../../../utils/dates/jalali';
import { Check } from 'lucide-react-native';
import { useFinanceStore } from '../../../store/finance/store';
import { hapticSuccess, hapticWarn } from '../../../utils/haptics';
import type { GoalKind, MoneyGoal } from '../../../types/finance';

const KINDS: GoalKind[] = ['savings', 'travel', 'debt', 'other'];
const KIND_ICON: Record<GoalKind, LucideIcon> = { travel: Plane, debt: Wallet, savings: PiggyBank, other: Target };
/** One hue per kind of goal (light, dark): the ring, the bar and the slice in the hero. */
const KIND_HUE: Record<GoalKind, readonly [string, string]> = {
  savings: ['#0F7A55', '#3FC28E'],
  travel: ['#2563C9', '#6FA3FF'],
  debt: ['#7A4FD0', '#B79BFF'],
  other: ['#C2621B', '#F0A060'],
};
const MILESTONES = [0.25, 0.5, 0.75] as const;
const DEADLINES: { label: string; months: number | null }[] = [
  { label: '۶ ماه', months: 6 },
  { label: '۱ سال', months: 12 },
  { label: '۲ سال', months: 24 },
  { label: '۳ سال', months: 36 },
  { label: 'بدون موعد', months: null },
];

/** Months (Jalali «YYYY-MM», oldest first) of the last `count` months including this one. */
function lastMonths(count: number): string[] {
  const [y, m] = jalaliDayKey(new Date()).split('-').map(Number);
  return Array.from({ length: count }, (_, i) => {
    const at = shiftJalaliMonth(y, m, i - count + 1);
    return `${at.year}-${String(at.month).padStart(2, '0')}`;
  });
}

/** Consecutive months with at least one deposit, ending this month (or last month if none yet). */
function depositStreak(goals: MoneyGoal[]) {
  const months = new Set(goals.flatMap(g => (g.deposits ?? []).map(d => jalaliDayKey(d.at).slice(0, 7))));
  const recent = lastMonths(36);
  let i = recent.length - 1;
  const thisMonth = months.has(recent[i] ?? '');
  if (!thisMonth) {
    i -= 1;
  }
  let streak = 0;
  for (; i >= 0 && months.has(recent[i] ?? ''); i--) {
    streak += 1;
  }
  let best = 0;
  let run = 0;
  for (const month of recent) {
    run = months.has(month) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { streak, best, thisMonth, last6: lastMonths(6).map(month => months.has(month)) };
}
const IDEAS: { title: string; hint: string; kind: GoalKind; icon: LucideIcon }[] = [
  { title: 'صندوق اضطراری', hint: 'خرج سه ماه زندگی رو کنار بذار', kind: 'savings', icon: ShieldCheck },
  { title: 'سفر', hint: 'نوروز یا تابستون، بدون قرض', kind: 'travel', icon: Plane },
  { title: 'تسویهٔ بدهی', hint: 'قسط یا قرضی که می‌خوای زودتر تموم بشه', kind: 'debt', icon: Wallet },
  { title: 'آموزش', hint: 'کلاس، دوره یا کتاب', kind: 'other', icon: GraduationCap },
];

/** A round deposit step near a tenth of the target (1, 2 or 5 × 10ⁿ Rial; at least 100 هزار تومان). */
function depositStep(goal: MoneyGoal): number {
  const raw = Math.max(1_000_000, goal.targetRial / 10);
  const pow = 10 ** Math.floor(Math.log10(raw));
  const unit = [1, 2, 5, 10].find(u => u * pow >= raw) ?? 10;
  return Math.min(unit * pow, Math.max(1_000_000, goal.targetRial - goal.savedRial));
}

/** Whole months from now until the deadline (at least one). */
function monthsUntil(iso: string): number {
  const ms = Date.parse(iso) - Date.now();
  return Math.max(1, Math.ceil(ms / (30.44 * 86_400_000)));
}

/** «هدف‌ها» in the Plan tab: what is put aside, one card per goal with a quick deposit, and ideas. */
export function GoalsPanel({ formOpen, onFormOpenChange }: { formOpen: boolean; onFormOpenChange: (open: boolean) => void }) {
  const { p, mode } = useLapis();
  const dict = t();
  const goals = useFinanceStore(s => s.snapshot.goals);
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const activeChallenges = useFinanceStore(s => (s.snapshot.challenges ?? []).filter(c => c.status === 'active').length);
  const userId = useFinanceStore(s => s.snapshot.profile.id);
  const hidden = useFinanceStore(s => s.snapshot.settings.hideBalances);
  const upsertGoal = useFinanceStore(s => s.upsertGoal);
  const deleteGoal = useFinanceStore(s => s.deleteGoal);
  const contributeGoal = useFinanceStore(s => s.contributeGoal);
  const setGoalAutoDeposit = useFinanceStore(s => s.setGoalAutoDeposit);
  const [deadlineMonths, setDeadlineMonths] = useState<number | null>(12);
  const [autoOn, setAutoOn] = useState(true);
  const [auto, setAuto] = useState<string | null>(null);
  const [autoAmount, setAutoAmount] = useState('');
  const streak = useMemo(() => depositStreak(goals), [goals]);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<GoalKind>('savings');
  const [target, setTarget] = useState('');
  const [custom, setCustom] = useState<string | null>(null);
  const [customAmount, setCustomAmount] = useState('');

  const hueOf = (k: GoalKind) => KIND_HUE[k][mode === 'dark' ? 1 : 0];
  const money = (rial: number) => (hidden ? '••••' : formatCompactToman(rial));
  const totals = useMemo(
    () => goals.reduce((acc, g) => ({ saved: acc.saved + Math.min(g.savedRial, g.targetRial), target: acc.target + g.targetRial }), { saved: 0, target: 0 }),
    [goals],
  );
  const showForm = formOpen || goals.length === 0;

  const deposit = (goal: MoneyGoal, rial: number | null) => {
    if (!rial) {
      hapticWarn();
      return;
    }
    contributeGoal(goal.id, rial);
    setCustom(null);
    setCustomAmount('');
    hapticSuccess();
  };

  const add = () => {
    const toman = parseIntegerAmount(target);
    if (!title.trim() || !toman) {
      hapticWarn();
      return;
    }
    const now = new Date().toISOString();
    const deadline =
      deadlineMonths != null ? new Date(Date.now() + deadlineMonths * 30.44 * 86_400_000).toISOString() : undefined;
    const id = `goal_${Date.now()}`;
    upsertGoal({ id, userId, title: title.trim(), kind, targetRial: tomanToRial(toman), savedRial: 0, deadline, createdAt: now, updatedAt: now });
    if (autoOn && deadlineMonths != null) {
      setGoalAutoDeposit(id, Math.round(tomanToRial(toman) / deadlineMonths));
    }
    setDeadlineMonths(12);
    hapticSuccess();
    setTitle('');
    setTarget('');
    onFormOpenChange(false);
  };

  const confirmDelete = (goal: MoneyGoal) =>
    appAlert(goal.title, undefined, [
      { text: dict.transactions.delete, style: 'destructive', onPress: () => deleteGoal(goal.id) },
      { text: dict.common.cancel, style: 'cancel' },
    ]);

  const inputStyle = {
    minHeight: 48,
    borderRadius: LAPIS_RADIUS.control,
    backgroundColor: p.tile,
    borderWidth: 0,
    color: p.ink,
    paddingHorizontal: 14,
    fontFamily: LAPIS_FONT.regular,
    fontSize: 14,
  } as const;

  return (
    <View style={{ gap: 12 }}>
      {goals.length > 0 ? (
        <LHero>
          <AppText style={[LAPIS_TYPE.caption, { color: LAPIS_ON_HERO.soft, textAlign: 'right' }]}>
            {`کنار گذاشتی برای ${toPersianDigits(goals.length)} هدف`}
          </AppText>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'baseline', gap: 8, marginTop: 2 }}>
            <MoneyText style={[LAPIS_TYPE.display, { color: LAPIS_ON_HERO.text }]}>{money(totals.saved)}</MoneyText>
            <AppText style={[LAPIS_TYPE.label, { color: LAPIS_ON_HERO.soft }]}>{`از ${money(totals.target)}`}</AppText>
          </View>
          <View style={{ flexDirection: 'row-reverse', height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: LAPIS_ON_HERO.track, marginTop: 14, gap: 2 }}>
            {goals.map(g => (
              <View key={g.id} style={{ width: `${(Math.min(g.savedRial, g.targetRial) / Math.max(1, totals.target)) * 100}%`, backgroundColor: KIND_HUE[g.kind][1] }} />
            ))}
          </View>
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 12, marginTop: 10 }}>
            {goals.map(g => (
              <View key={g.id} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: KIND_HUE[g.kind][1] }} />
                <AppText style={[LAPIS_TYPE.micro, { color: LAPIS_ON_HERO.soft }]} numberOfLines={1}>{g.title}</AppText>
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: LAPIS_ON_HERO.line }}>
            <View style={{ flex: 1 }}>
              <AppText style={[LAPIS_TYPE.label, { color: LAPIS_ON_HERO.text, fontFamily: LAPIS_FONT.semibold, textAlign: 'right' }]}>
                {streak.streak ? `${toPersianDigits(streak.streak)} ماه پیاپی واریز کردی` : 'هر ماه یه واریز، زنجیره‌ات رو بساز'}
              </AppText>
              <AppText style={[LAPIS_TYPE.micro, { color: LAPIS_ON_HERO.soft, textAlign: 'right' }]}>
                {streak.thisMonth
                  ? 'سهم این ماه رو گذاشتی'
                  : streak.streak && streak.streak >= streak.best
                  ? 'این ماه هم واریز کنی، رکورد تازه می‌زنی'
                  : streak.best
                  ? `رکوردت ${toPersianDigits(streak.best)} ماه پیاپیه`
                  : 'اولین واریز این ماه، شروع زنجیره‌ست'}
              </AppText>
            </View>
            <View style={{ flexDirection: 'row-reverse', gap: 4 }}>
              {streak.last6.map((done, i) => (
                <View
                  key={i}
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 10,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: done ? LAPIS_ON_HERO.periwinkle : 'transparent',
                    borderWidth: done ? 0 : 2,
                    borderStyle: 'dashed',
                    borderColor: 'rgba(255,255,255,0.35)',
                  }}>
                  {done ? <Check size={11} color="#FFFFFF" strokeWidth={3} /> : null}
                </View>
              ))}
            </View>
          </View>
        </LHero>
      ) : null}

      {goals.map(goal => {
        const share = Math.min(1, goal.savedRial / Math.max(1, goal.targetRial));
        const reached = share >= 1;
        const hue = reached ? p.positive : hueOf(goal.kind);
        const left = Math.max(0, goal.targetRial - goal.savedRial);
        const step = depositStep(goal);
        const Icon = KIND_ICON[goal.kind];
        const tip = goal.deadline
          ? `ماهی ${money(Math.ceil(left / monthsUntil(goal.deadline)))} بذاری، سر موقع می‌رسی`
          : interpolate(dict.goals.left, { amount: money(left) });
        return (
          <PressScale key={goal.id} onLongPress={() => confirmDelete(goal)} testID={`goal-${goal.id}`}>
            <LCard style={{ gap: 14 }}>
              <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12 }}>
                <LRing value={share} size={56} stroke={5} color={hue}>
                  <Icon size={20} color={hue} strokeWidth={2} />
                </LRing>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink, textAlign: 'right' }]} numberOfLines={1}>{goal.title}</AppText>
                  <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>
                    {goal.deadline
                      ? `تا ${toJalaliMonthYear(goal.deadline)} — ${toPersianDigits(Math.max(0, Math.ceil((Date.parse(goal.deadline) - Date.now()) / 86_400_000)))} روز مانده`
                      : dict.goals[goal.kind]}
                  </AppText>
                </View>
                <View style={{ alignItems: 'flex-start' }}>
                  <AppText style={[LAPIS_TYPE.figure, { color: hue }]}>{`${toPersianDigits(Math.round(share * 100))}٪`}</AppText>
                </View>
              </View>
              <View>
                <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', marginBottom: 8 }}>
                  <MoneyText style={[LAPIS_TYPE.label, { color: p.ink, fontFamily: LAPIS_FONT.semibold }]}>{money(goal.savedRial)}</MoneyText>
                  <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>{`از ${money(goal.targetRial)}`}</AppText>
                </View>
                <View>
                  <LProgress value={share} color={hue} />
                  {MILESTONES.map(m => (
                    <View
                      key={m}
                      style={{
                        position: 'absolute',
                        top: -2,
                        right: `${m * 100}%`,
                        marginRight: -6,
                        width: 12,
                        height: 12,
                        borderRadius: 6,
                        borderWidth: 2,
                        borderColor: share >= m ? hue : p.line2,
                        backgroundColor: share >= m ? hue : p.surface,
                      }}
                    />
                  ))}
                </View>
                <View style={{ height: 16, marginTop: 6 }}>
                  {MILESTONES.map(m => (
                    <AppText
                      key={m}
                      style={[LAPIS_TYPE.micro, { position: 'absolute', right: `${m * 100}%`, marginRight: -12, width: 24, textAlign: 'center', color: share >= m ? hue : p.faint }]}>
                      {`${toPersianDigits(m * 100)}٪`}
                    </AppText>
                  ))}
                </View>
              </View>
              {reached ? (
                <LPill label={dict.goals.reachedShort} tone="positive" style={{ alignSelf: 'flex-end' }} />
              ) : (
                <>
                  <AppText style={[LAPIS_TYPE.caption, { color: p.text2, textAlign: 'right' }]}>{tip}</AppText>
                  {goal.autoMonthlyRial ? (
                    <AppText style={[LAPIS_TYPE.caption, { color: p.lapisText, textAlign: 'right' }]}>
                      {`واریز خودکار روشنه: اول هر ماه ${money(goal.autoMonthlyRial)}`}
                    </AppText>
                  ) : null}
                  {custom === goal.id ? (
                    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
                      <AmountInput
                        value={customAmount}
                        onChangeValue={setCustomAmount}
                        placeholder={dict.goals.addSaved}
                        placeholderTextColor={p.faint}
                        style={{ flex: 1 }}
                        inputStyle={inputStyle}
                      />
                      <LButton label={dict.common.save} size="md" onPress={() => deposit(goal, tomanToRial(parseIntegerAmount(customAmount) ?? 0))} />
                    </View>
                  ) : auto === goal.id ? (
                    <View style={{ gap: 8 }}>
                      <AmountInput
                        value={autoAmount}
                        onChangeValue={setAutoAmount}
                        placeholder="مبلغ هر ماه (تومان)"
                        placeholderTextColor={p.faint}
                        inputStyle={inputStyle}
                      />
                      <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
                        <LButton
                          label="هر ماه واریز کن"
                          size="sm"
                          style={{ flex: 1 }}
                          onPress={() => {
                            const toman = parseIntegerAmount(autoAmount);
                            if (!toman) {
                              hapticWarn();
                              return;
                            }
                            setGoalAutoDeposit(goal.id, tomanToRial(toman));
                            hapticSuccess();
                            setAuto(null);
                          }}
                        />
                        {goal.autoMonthlyRial ? (
                          <LButton
                            label="خاموش"
                            kind="outline"
                            size="sm"
                            onPress={() => {
                              setGoalAutoDeposit(goal.id, undefined);
                              setAuto(null);
                            }}
                          />
                        ) : null}
                        <LButton label={dict.common.cancel} kind="ghost" size="sm" onPress={() => setAuto(null)} />
                      </View>
                    </View>
                  ) : (
                    <>
                      <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
                        <LButton label={`واریز ${money(step)}`} size="sm" style={{ flex: 1 }} onPress={() => deposit(goal, step)} testID={`goal-deposit-${goal.id}`} />
                        <LButton
                          label="واریز خودکار"
                          kind="outline"
                          size="sm"
                          style={{ flex: 1 }}
                          onPress={() => {
                            setAutoAmount(String(Math.round((goal.autoMonthlyRial ?? step) / 10)));
                            setAuto(goal.id);
                          }}
                        />
                      </View>
                      <View style={{ alignSelf: 'flex-end' }}>
                        <LLink label={dict.goals.otherAmount} onPress={() => setCustom(goal.id)} />
                      </View>
                    </>
                  )}
                </>
              )}
            </LCard>
          </PressScale>
        );
      })}

      {showForm ? (
        <View style={{ gap: 12 }} testID="goal-form">
          {(() => {
            const targetRial = tomanToRial(parseIntegerAmount(target) ?? 0);
            const monthly = deadlineMonths && targetRial ? Math.round(targetRial / deadlineMonths) : 0;
            const KindIcon = KIND_ICON[kind];
            const hue = hueOf(kind);
            const endLabel = deadlineMonths != null ? toJalaliMonthYear(new Date(Date.now() + deadlineMonths * 30.44 * 86_400_000).toISOString()) : null;
            return (
              <LHero>
                <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12 }}>
                  <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: hue, alignItems: 'center', justifyContent: 'center' }}>
                    <KindIcon size={22} color="#FFFFFF" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={[LAPIS_TYPE.cardTitle, { color: LAPIS_ON_HERO.text, textAlign: 'right' }]} numberOfLines={1}>
                      {title.trim() || dict.goals[kind]}
                    </AppText>
                    <AppText style={[LAPIS_TYPE.caption, { color: LAPIS_ON_HERO.soft, textAlign: 'right' }]}>
                      {targetRial ? `${formatCompactToman(targetRial)}${endLabel ? ` تا ${endLabel}` : ''}` : 'چقدر لازم داری؟'}
                    </AppText>
                  </View>
                </View>
                <AppText style={[LAPIS_TYPE.caption, { color: LAPIS_ON_HERO.soft, textAlign: 'right', marginTop: 16 }]}>
                  {deadlineMonths != null ? 'برای رسیدن، ماهی کنار بذار' : 'بدون موعد؛ هر وقت تونستی واریز کن'}
                </AppText>
                <MoneyText style={[LAPIS_TYPE.display, { color: LAPIS_ON_HERO.text, textAlign: 'right' }]}>
                  {monthly ? formatCompactToman(monthly) : '—'}
                </MoneyText>
              </LHero>
            );
          })()}

          <AppText style={[LAPIS_TYPE.caption, { color: p.text2, textAlign: 'right', fontFamily: LAPIS_FONT.semibold, marginTop: 4 }]}>برای چی؟</AppText>
          <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
            {KINDS.map(id => {
              const on = kind === id;
              const Icon = KIND_ICON[id];
              const hue = hueOf(id);
              return (
                <PressScale
                  key={id}
                  onPress={() => setKind(id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={dict.goals[id]}
                  style={{ flex: 1, height: 78, borderRadius: 18, backgroundColor: p.surface, borderWidth: on ? 2 : 1, borderColor: on ? p.ink : p.line, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                  <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: `${hue}22`, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon size={17} color={hue} />
                  </View>
                  <AppText style={[LAPIS_TYPE.micro, { color: p.ink, fontFamily: LAPIS_FONT.semibold }]}>{dict.goals[id]}</AppText>
                </PressScale>
              );
            })}
          </View>

          <LCard style={{ gap: 12 }}>
            {goals.length === 0 ? (
              <AppText style={[LAPIS_TYPE.body, { color: p.text2, textAlign: 'right' }]}>{dict.goals.empty}</AppText>
            ) : null}
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder={dict.goals.titleField}
              placeholderTextColor={p.faint}
              textAlign="right"
              style={inputStyle}
              testID="goal-title"
            />
            <AppText style={[LAPIS_TYPE.caption, { color: p.text2, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>چقدر لازم داری؟</AppText>
            <AmountInput value={target} onChangeValue={setTarget} placeholder={dict.goals.target} placeholderTextColor={p.faint} inputStyle={inputStyle} />
            <AppText style={[LAPIS_TYPE.caption, { color: p.text2, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>تا کی؟</AppText>
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
              {DEADLINES.map(d => (
                <LChip key={d.label} label={d.label} selected={deadlineMonths === d.months} onPress={() => setDeadlineMonths(d.months)} />
              ))}
            </View>
            {deadlineMonths != null ? (
              <PressScale
                onPress={() => setAutoOn(v => !v)}
                accessibilityRole="switch"
                accessibilityState={{ checked: autoOn }}
                accessibilityLabel="واریز خودکار"
                style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, paddingTop: 12, borderTopWidth: 1, borderColor: p.line }}>
                <View style={{ flex: 1 }}>
                  <AppText style={[LAPIS_TYPE.label, { color: p.ink, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>واریز خودکار</AppText>
                  <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>
                    {autoOn ? 'از ماه بعد، هر ماه سهمش خودش کنار گذاشته می‌شه' : 'خودت هر وقت خواستی واریز کن'}
                  </AppText>
                </View>
                <View pointerEvents="none">
                  <LSwitch value={autoOn} onChange={setAutoOn} />
                </View>
              </PressScale>
            ) : null}
          </LCard>
          <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
            <LButton label="بساز و شروع کن" onPress={add} style={{ flex: 1 }} testID="goal-save" />
            {goals.length > 0 ? <LButton label={dict.common.cancel} kind="ghost" onPress={() => onFormOpenChange(false)} /> : null}
          </View>
        </View>
      ) : null}

      <LCard nested>
        <LRow
          icon={Trophy}
          tone="positive"
          title="چالش‌های پس‌انداز"
          subtitle={activeChallenges ? `${toPersianDigits(activeChallenges)} چالش در جریان` : '۳۰ روز بی‌خرج، ۵۲ هفته و چند تای دیگه'}
          chevron
          onPress={() => nav.navigate('Challenges')}
          testID="plan-challenges"
        />
        <LRow
          icon={Sparkles}
          tone="brand"
          title="مرور هفتگی"
          subtitle="امتیاز، خرج، نشان‌ها و قدم بعدی"
          chevron
          divider
          onPress={() => nav.navigate('Recap', { period: 'week' })}
          testID="plan-recap"
        />
      </LCard>

      <LCard nested title="یه هدف تازه بساز">
        <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right', marginHorizontal: 8, marginBottom: 4 }]}>
          با یه لمس شروع کن، بعداً می‌تونی عوضش کنی
        </AppText>
        {IDEAS.map((idea, i) => (
          <LRow
            key={idea.title}
            icon={idea.icon}
            tone="brand"
            title={idea.title}
            subtitle={idea.hint}
            chevron
            divider={i > 0}
            onPress={() => {
              setTitle(idea.title);
              setKind(idea.kind);
              onFormOpenChange(true);
            }}
          />
        ))}
      </LCard>
    </View>
  );
}
