import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { Award, CalendarCheck, Flame, Lock, PiggyBank, Trophy, type LucideIcon } from 'lucide-react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppText } from '../../../components/ui/AppText';
import { PressScale } from '../../../components/ui/PressScale';
import { appAlert } from '../../../components/ui/AppAlert';
import { LButton, LCard, LHeader, LHero, LStatusScrim, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_ON_HERO, LAPIS_RADIUS, LAPIS_TYPE } from '../../../theme/lapis';
import { useFinanceStore } from '../../../store/finance/store';
import { buildDashboardModel } from '../../dashboard/lib/dashboardModel';
import {
  CHALLENGE_TEMPLATES,
  challengeBadges,
  challengeProgress,
  challengeTemplate,
  goalDepositMonths,
  personalChallengePicks,
  loggingStreak,
  slotSaveRial,
  suggestCheckIn,
  type ChallengeCategory,
  type ChallengeTemplate,
} from '../../../engine/challenges/challenges';
import { formatCompactToman } from '../../../utils/currency/money';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { hapticSuccess } from '../../../utils/haptics';
import type { Challenge, ChallengeMark, ChallengeTemplateId } from '../../../types/challenges';
import type { Transaction } from '../../../types/finance';
import type { RootStackParamList } from '../../../app/navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Challenges'>;

const CATS: { id: ChallengeCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'همه' },
  { id: 'save', label: 'پس‌انداز' },
  { id: 'cut', label: 'کم کردن خرج' },
  { id: 'habit', label: 'عادت' },
];
const LEVEL = ['', 'آسون ●○○', 'متوسط ●●○', 'سخت ●●●'];

/** Small money habits with a daily tick: one featured challenge, the rest in progress, and new ones to pick. */
export function ChallengesScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { p } = useLapis();
  const snapshot = useFinanceStore(s => s.snapshot);
  const challenges = useMemo(() => snapshot.challenges ?? [], [snapshot.challenges]);
  const [cat, setCat] = useState<ChallengeCategory | 'all'>('all');
  const [browse, setBrowse] = useState(false);
  useEffect(() => {
    useFinanceStore.getState().settleChallenges();
  }, []);
  const now = useMemo(() => new Date(), []);
  const active = challenges.filter(c => c.status === 'active').sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const featured = active[0];
  const others = active.slice(1);
  const home = useMemo(() => buildDashboardModel(snapshot, now), [snapshot, now]);
  const logDays = useMemo(() => loggingStreak(snapshot.transactions, now), [snapshot.transactions, now]);
  const depositMonths = useMemo(() => goalDepositMonths(snapshot.goals, now), [snapshot.goals, now]);
  const badges = useMemo(() => challengeBadges({ challenges, goals: snapshot.goals, loggingDays: logDays, now }), [challenges, snapshot.goals, logDays, now]);
  const store = () => useFinanceStore.getState();

  const toneColor = (t: ChallengeTemplate['tone']) => (t === 'expense' ? p.expense : t === 'warn' ? p.warn : t === 'positive' ? p.positive : p.lapis);
  const toneSoft = (t: ChallengeTemplate['tone']) => (t === 'expense' ? p.expenseSoft : t === 'warn' ? p.warnSoft : t === 'positive' ? p.positiveSoft : p.lapisSoft);

  const start = (t: ChallengeTemplate) => {
    const running = active.find(c => c.templateId === t.id);
    if (running) {
      appAlert('این چالش رو الان داری', 'می‌خوای کنارش بذاری؟', [
        { text: 'نه', style: 'cancel' },
        { text: 'کنار بذار', style: 'destructive', onPress: () => store().endChallenge(running.id, 'quit') },
      ]);
      return;
    }
    store().startChallenge(t.id);
    hapticSuccess();
  };

  if (challenges.length === 0 && !browse) {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg }}>
        <ScrollView contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 28 }}>
          <LHeader title="چالش‌ها" onBack={() => navigation.goBack()} />
          <ChallengesIntro
            transactions={snapshot.transactions}
            hidden={snapshot.settings.hideBalances}
            now={now}
            onStart={id => {
              store().startChallenge(id);
              hapticSuccess();
            }}
            onBrowse={() => setBrowse(true)}
          />
        </ScrollView>
        <LStatusScrim />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 28 }}>
        <LHeader title="چالش‌ها" onBack={() => navigation.goBack()} />
        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          {featured ? <Featured challenge={featured} now={now} /> : (
            <LHero style={{ padding: 18, gap: 8 }}>
              <Trophy size={26} color={LAPIS_ON_HERO.gold} />
              <AppText style={[LAPIS_TYPE.heading, { color: '#FFFFFF', textAlign: 'right' }]}>یه چالش کوچیک بردار</AppText>
              <AppText style={[LAPIS_TYPE.caption, { color: LAPIS_ON_HERO.soft, textAlign: 'right' }]}>
                هر روز یه علامت؛ پولت از روی خرج‌هات پیشنهاد می‌ده موفق بودی یا نه، تو فقط تأیید می‌کنی.
              </AppText>
            </LHero>
          )}

          <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink, textAlign: 'right', marginTop: 6 }]}>زنجیره‌هات</AppText>
          <View style={{ flexDirection: 'row-reverse', gap: 10 }}>
            <ChainStat icon={CalendarCheck} value={logDays} label="روز ثبت پیاپی" fg={p.lapisText} bg={p.lapisSoft} />
            <ChainStat icon={PiggyBank} value={depositMonths} label="ماه واریز به هدف" fg={p.positive} bg={p.positiveSoft} />
            <ChainStat icon={Flame} value={home.streak} label="روز زیر سهم" fg={p.warn} bg={p.warnSoft} />
          </View>

          {others.length ? (
            <>
              <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink, textAlign: 'right', marginTop: 6 }]}>چالش‌های در جریان</AppText>
              <LCard style={{ paddingVertical: 4 }}>
                {others.map((c, i) => {
                  const pr = challengeProgress(c, now);
                  const share = pr.template.length ? (pr.today + 1) / pr.template.length : 0;
                  const unit = pr.template.cadence === 'weekly' ? 'هفته' : 'روز';
                  return (
                    <View key={c.id} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, minHeight: 64, borderTopWidth: i ? 1 : 0, borderColor: p.line }}>
                      <Ring share={share} color={toneColor(pr.template.tone)} track={p.tile} label={`${toPersianDigits(Math.round(share * 100))}٪`} />
                      <View style={{ flex: 1 }}>
                        <AppText style={[LAPIS_TYPE.label, { alignSelf: 'stretch', textAlign: 'right', color: p.ink, fontFamily: LAPIS_FONT.semibold }]}>{pr.template.title}</AppText>
                        <AppText style={[LAPIS_TYPE.micro, { alignSelf: 'stretch', textAlign: 'right', color: p.muted }]}>
                          {`${unit} ${toPersianDigits(pr.today + 1)} از ${toPersianDigits(pr.template.length)} — ${toPersianDigits(pr.ok)} موفق`}
                        </AppText>
                      </View>
                      <QuickMark challenge={c} slotKey={pr.slots[pr.today]?.key} mark={pr.slots[pr.today]?.mark} />
                    </View>
                  );
                })}
              </LCard>
            </>
          ) : null}

          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', marginTop: 6 }}>
            <AppText style={[LAPIS_TYPE.cardTitle, { flex: 1, color: p.ink, textAlign: 'right' }]}>چالش تازه بردار</AppText>
            <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>{`${toPersianDigits(CHALLENGE_TEMPLATES.length)} چالش`}</AppText>
          </View>
          <View style={{ flexDirection: 'row-reverse', gap: 8, flexWrap: 'wrap' }}>
            {CATS.map(x => {
              const on = cat === x.id;
              return (
                <PressScale
                  key={x.id}
                  onPress={() => setCat(x.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, justifyContent: 'center', backgroundColor: on ? p.ink : p.surface, borderWidth: 1, borderColor: on ? p.ink : p.line }}>
                  <AppText style={[LAPIS_TYPE.caption, { color: on ? p.bg : p.ink, fontFamily: LAPIS_FONT.semibold }]}>{x.label}</AppText>
                </PressScale>
              );
            })}
          </View>
          {CHALLENGE_TEMPLATES.filter(t => cat === 'all' || t.category === cat).map(t => {
            const running = active.some(c => c.templateId === t.id);
            const total = Array.from({ length: t.length }, (_, i) => slotSaveRial(t, i)).reduce((a, b) => a + b, 0);
            return (
              <View key={t.id} style={{ borderRadius: LAPIS_RADIUS.card, backgroundColor: p.surface, borderWidth: 1, borderColor: p.line, overflow: 'hidden' }}>
                <View style={{ height: 5, backgroundColor: toneColor(t.tone) }} />
                <View style={{ padding: 14, gap: 8 }}>
                  <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}>
                    <View style={{ width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: toneSoft(t.tone) }}>
                      <Trophy size={18} color={toneColor(t.tone)} />
                    </View>
                    <AppText style={[LAPIS_TYPE.label, { flex: 1, textAlign: 'right', color: p.ink, fontFamily: LAPIS_FONT.bold }]}>{t.title}</AppText>
                  </View>
                  <AppText style={[LAPIS_TYPE.caption, { textAlign: 'right', color: p.text2 }]}>{t.description}</AppText>
                  <View style={{ flexDirection: 'row-reverse', gap: 6, flexWrap: 'wrap' }}>
                    <Pill text={`${toPersianDigits(t.length)} ${t.cadence === 'weekly' ? 'هفته' : 'روز'}`} />
                    <Pill text={LEVEL[t.level]} />
                    {total > 0 ? <Pill text={`~${formatCompactToman(total)}`} tone /> : null}
                  </View>
                  <LButton
                    label={running ? 'در جریانه ✓' : 'شروع کن'}
                    kind={running ? 'soft' : 'primary'}
                    size="md"
                    onPress={() => start(t)}
                    testID={`challenge-start-${t.id}`}
                  />
                </View>
              </View>
            );
          })}

          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', marginTop: 6 }}>
            <AppText style={[LAPIS_TYPE.cardTitle, { flex: 1, color: p.ink, textAlign: 'right' }]}>قفسهٔ نشان‌ها</AppText>
            <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>{`${toPersianDigits(badges.filter(b => b.earned).length)} از ${toPersianDigits(badges.length)}`}</AppText>
          </View>
          <LCard style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', rowGap: 14, paddingVertical: 16 }}>
            {badges.map(b => (
              <View key={b.id} style={{ width: '25%', alignItems: 'center', gap: 6 }} accessibilityLabel={`${b.title}${b.earned ? '' : ` — ${b.hint}`}`}>
                <View style={{ width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: b.earned ? p.warnSoft : p.tile }}>
                  {b.earned ? <Award size={24} color={p.warn} /> : <Lock size={18} color={p.faint} />}
                </View>
                <AppText style={[LAPIS_TYPE.micro, { color: b.earned ? p.ink : p.faint, textAlign: 'center', fontFamily: LAPIS_FONT.semibold }]} numberOfLines={2}>
                  {b.title}
                </AppText>
              </View>
            ))}
          </LCard>
        </View>
      </ScrollView>
      <LStatusScrim />
    </View>
  );
}

/** The newest active challenge: day grid, numbers, and today's check-in. */
function Featured({ challenge, now }: { challenge: Challenge; now: Date }) {
  const { p } = useLapis();
  const snapshot = useFinanceStore(s => s.snapshot);
  const pr = challengeProgress(challenge, now);
  const t = pr.template;
  const unit = t.cadence === 'weekly' ? 'هفته' : 'روز';
  const todaySlot = pr.slots[pr.today];
  const hint = useMemo(() => suggestCheckIn(challenge, snapshot.transactions, snapshot.accounts, now), [challenge, snapshot.transactions, snapshot.accounts, now]);
  const mark = (m: ChallengeMark | null) => {
    if (!todaySlot) {
      return;
    }
    useFinanceStore.getState().markChallenge(challenge.id, todaySlot.key, m);
    if (m === 'ok') {
      hapticSuccess();
    }
  };
  const columns = t.length > 30 ? 13 : t.length > 14 ? 10 : 7;

  return (
    <>
      <LHero style={{ padding: 18, gap: 12 }}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' }}>
          <AppText style={[LAPIS_TYPE.micro, { color: LAPIS_ON_HERO.soft }]}>{`چالش فعال — ${unit} ${toPersianDigits(pr.today + 1)} از ${toPersianDigits(t.length)}`}</AppText>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: 'rgba(255,196,107,0.18)' }}>
            <Flame size={13} color={LAPIS_ON_HERO.gold} />
            <AppText style={[LAPIS_TYPE.micro, { color: LAPIS_ON_HERO.gold, fontFamily: LAPIS_FONT.bold }]}>{`${toPersianDigits(pr.streak)} ${unit} پیاپی`}</AppText>
          </View>
        </View>
        <View>
          <AppText style={[LAPIS_TYPE.heading, { color: '#FFFFFF', textAlign: 'right' }]}>{t.title}</AppText>
          <AppText style={[LAPIS_TYPE.caption, { color: LAPIS_ON_HERO.soft, textAlign: 'right' }]}>{t.description}</AppText>
        </View>
        <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 }}>
          {pr.slots.map((s, i) => {
            const bg = s.mark === 'ok' ? '#7FE0B4' : s.mark === 'slip' ? '#E08A90' : s.isToday ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.08)';
            const fg = s.mark === 'ok' ? '#0B3B2A' : s.mark === 'slip' ? '#4A1519' : s.isToday ? '#FFFFFF' : 'rgba(255,255,255,0.45)';
            return (
              <View
                key={s.key}
                style={{
                  width: `${100 / columns - 1.6}%`,
                  aspectRatio: 1,
                  borderRadius: 8,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: bg,
                  borderWidth: 1.5,
                  borderColor: s.isToday ? '#FFFFFF' : 'transparent',
                }}
                accessibilityLabel={`${unit} ${toPersianDigits(i + 1)}${s.mark === 'ok' ? ' موفق' : s.mark === 'slip' ? ' لغزش' : ''}`}>
                <AppText style={{ fontSize: 10, lineHeight: 15, color: fg, fontFamily: LAPIS_FONT.semibold }}>{toPersianDigits(i + 1)}</AppText>
              </View>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row-reverse', gap: 12 }}>
          <HeroLegend color="#7FE0B4" label="موفق" />
          <HeroLegend color="#E08A90" label="لغزش" />
          <HeroLegend color="#FFFFFF" label="امروز" ring />
        </View>
        <View style={{ flexDirection: 'row-reverse', borderTopWidth: 1, borderColor: LAPIS_ON_HERO.line, paddingTop: 12 }}>
          <HeroStat label="پس‌انداز تا الان" value={t.savePerCheckInRial ? formatCompactToman(pr.savedRial) : '—'} />
          <HeroStat label="موفقیت" value={`${toPersianDigits(Math.round(pr.successRate * 100))}٪`} />
          <HeroStat label="تا پایان" value={`${toPersianDigits(pr.left)} ${unit}`} />
        </View>
      </LHero>

      {challenge.status === 'active' && todaySlot && !pr.finished ? (
        <LCard style={{ gap: 10 }}>
          {todaySlot.mark ? (
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: todaySlot.mark === 'ok' ? p.positiveSoft : p.expenseSoft }}>
                <AppText style={[LAPIS_TYPE.heading, { color: todaySlot.mark === 'ok' ? p.positive : p.expense }]}>{todaySlot.mark === 'ok' ? '✓' : '×'}</AppText>
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={[LAPIS_TYPE.label, { alignSelf: 'stretch', textAlign: 'right', color: p.ink, fontFamily: LAPIS_FONT.semibold }]}>
                  {todaySlot.mark === 'ok' ? `آفرین! ${toPersianDigits(pr.streak)} ${unit} پیاپی` : 'اشکال نداره، فردا دوباره'}
                </AppText>
                <AppText style={[LAPIS_TYPE.caption, { alignSelf: 'stretch', textAlign: 'right', color: p.muted }]}>
                  {todaySlot.mark === 'ok' ? 'امروز ثبت شد.' : 'زنجیره از نو شروع می‌شه؛ مهم ادامه دادنه.'}
                </AppText>
              </View>
              <LButton label="برگردون" kind="ghost" size="sm" onPress={() => mark(null)} />
            </View>
          ) : (
            <>
              <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink, textAlign: 'right' }]}>{t.cadence === 'weekly' ? 'این هفته چطور بود؟' : 'امروز چطور بود؟'}</AppText>
              {hint ? <AppText style={[LAPIS_TYPE.caption, { color: hint.mark === 'ok' ? p.text2 : p.expense, textAlign: 'right' }]}>{hint.reason}</AppText> : null}
              <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
                <LButton label="موفق بودم" onPress={() => mark('ok')} style={{ flex: 1.3 }} testID="challenge-ok" />
                <LButton label="لغزیدم" kind="soft" onPress={() => mark('slip')} style={{ flex: 1 }} testID="challenge-slip" />
              </View>
            </>
          )}
        </LCard>
      ) : null}
    </>
  );
}

function QuickMark({ challenge, slotKey, mark }: { challenge: Challenge; slotKey?: string; mark?: ChallengeMark }) {
  const { p } = useLapis();
  if (!slotKey) {
    return null;
  }
  if (mark) {
    return (
      <AppText style={[LAPIS_TYPE.caption, { color: mark === 'ok' ? p.positive : p.expense, fontFamily: LAPIS_FONT.bold }]}>{mark === 'ok' ? '✓ امروز' : '× امروز'}</AppText>
    );
  }
  return (
    <PressScale
      onPress={() => {
        useFinanceStore.getState().markChallenge(challenge.id, slotKey, 'ok');
        hapticSuccess();
      }}
      accessibilityRole="button"
      accessibilityLabel="امروز موفق بودم"
      style={{ height: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: 'center', backgroundColor: p.positiveSoft }}>
      <AppText style={[LAPIS_TYPE.micro, { color: p.positive, fontFamily: LAPIS_FONT.bold }]}>موفق بودم</AppText>
    </PressScale>
  );
}

function Ring({ share, color, track, label }: { share: number; color: string; track: string; label: string }) {
  const { p } = useLapis();
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: 46, height: 46, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={46} height={46} style={{ position: 'absolute' }}>
        <Circle cx={23} cy={23} r={r} stroke={track} strokeWidth={5} fill="none" />
        <Circle cx={23} cy={23} r={r} stroke={color} strokeWidth={5} fill="none" strokeLinecap="round" strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - Math.min(1, share))} transform="rotate(-90 23 23)" />
      </Svg>
      <AppText style={{ fontSize: 10, lineHeight: 15, color: p.ink, fontFamily: LAPIS_FONT.bold }}>{label}</AppText>
    </View>
  );
}

/** First visit: how it works, then three picks from the user's own spending. */
function ChallengesIntro({
  transactions,
  hidden,
  now,
  onStart,
  onBrowse,
}: {
  transactions: Transaction[];
  hidden: boolean;
  now: Date;
  onStart: (id: ChallengeTemplateId) => void;
  onBrowse: () => void;
}) {
  const { p } = useLapis();
  const picks = useMemo(
    () => personalChallengePicks(transactions, now, rial => (hidden ? '••••' : formatCompactToman(rial)), n => toPersianDigits(n)),
    [transactions, now, hidden],
  );
  const [pick, setPick] = useState(picks[0]?.templateId);
  const chosen = picks.find(x => x.templateId === pick) ?? picks[0];
  const tone = (t: ChallengeTemplate['tone']) => (t === 'expense' ? [p.expense, p.expenseSoft] : t === 'warn' ? [p.warn, p.warnSoft] : t === 'positive' ? [p.positive, p.positiveSoft] : [p.lapisText, p.lapisSoft]);
  return (
    <View style={{ paddingHorizontal: 16, gap: 12 }}>
      <LHero style={{ padding: 18, gap: 10 }}>
        <Trophy size={28} color={LAPIS_ON_HERO.gold} />
        <AppText style={[LAPIS_TYPE.heading, { color: '#FFFFFF', textAlign: 'right' }]}>یه چالش کوچیک، یه عادت بزرگ</AppText>
        <AppText style={[LAPIS_TYPE.caption, { color: LAPIS_ON_HERO.soft, textAlign: 'right', alignSelf: 'stretch' }]}>
          هر روز یه تیک بزن، زنجیره بساز، نشان بگیر؛ و ببین چقدر پس‌انداز شد.
        </AppText>
        <View style={{ flexDirection: 'row-reverse', gap: 8, marginTop: 4 }}>
          {['هر روز ثبت', 'زنجیره', 'نشان'].map((label, i) => (
            <View key={label} style={{ flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: 6, borderRadius: 12, padding: 8, backgroundColor: LAPIS_ON_HERO.line }}>
              <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: LAPIS_ON_HERO.track }}>
                <AppText style={{ fontSize: 11, lineHeight: 17, color: '#FFFFFF', fontFamily: LAPIS_FONT.bold }}>{toPersianDigits(i + 1)}</AppText>
              </View>
              <AppText style={{ fontSize: 12, lineHeight: 19, color: '#FFFFFF', fontFamily: LAPIS_FONT.medium }} numberOfLines={1}>{label}</AppText>
            </View>
          ))}
        </View>
      </LHero>

      <View style={{ marginTop: 6 }}>
        <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink, textAlign: 'right' }]}>
          {picks.some(x => x.fromData) ? 'مخصوص تو، از روی خرج‌هات' : 'برای شروع'}
        </AppText>
        <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>یکی رو انتخاب کن</AppText>
      </View>
      {picks.map(x => {
        const t = challengeTemplate(x.templateId);
        const on = x.templateId === chosen?.templateId;
        const [fg, bg] = tone(t.tone);
        return (
          <PressScale
            key={x.templateId}
            onPress={() => setPick(x.templateId)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            testID={`challenge-pick-${x.templateId}`}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, padding: 14, borderRadius: LAPIS_RADIUS.card, backgroundColor: p.surface, borderWidth: 1.5, borderColor: on ? p.ink : p.line }}>
              <View style={{ width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: bg }}>
                <Trophy size={19} color={fg} />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <AppText style={[LAPIS_TYPE.label, { alignSelf: 'stretch', textAlign: 'right', color: p.ink, fontFamily: LAPIS_FONT.bold }]}>{t.title}</AppText>
                <AppText style={[LAPIS_TYPE.caption, { alignSelf: 'stretch', textAlign: 'right', color: p.text2 }]}>{x.why}</AppText>
                <View style={{ flexDirection: 'row-reverse', gap: 6, marginTop: 4 }}>
                  <Pill text={`${toPersianDigits(t.length)} ${t.cadence === 'weekly' ? 'هفته' : 'روز'}`} />
                  {x.saveRial ? <Pill text={`حدود ${hidden ? '••••' : formatCompactToman(x.saveRial)}`} tone /> : null}
                </View>
              </View>
              <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? p.ink : p.line2, alignItems: 'center', justifyContent: 'center' }}>
                {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.ink }} /> : null}
              </View>
            </View>
          </PressScale>
        );
      })}
      {chosen ? (
        <LButton label={`شروع «${challengeTemplate(chosen.templateId).title}»`} onPress={() => onStart(chosen.templateId)} testID="challenge-intro-start" style={{ marginTop: 4 }} />
      ) : null}
      <LButton label="همهٔ چالش‌ها رو ببین" kind="ghost" onPress={onBrowse} testID="challenge-intro-browse" />
    </View>
  );
}

function ChainStat({ icon: Icon, value, label, fg, bg }: { icon: LucideIcon; value: number; label: string; fg: string; bg: string }) {
  const { p } = useLapis();
  return (
    <LCard style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 14 }}>
      <View style={{ width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: bg }}>
        <Icon size={17} color={fg} />
      </View>
      <AppText style={[LAPIS_TYPE.heading, { color: p.ink }]}>{toPersianDigits(value)}</AppText>
      <AppText style={[LAPIS_TYPE.micro, { color: p.muted, textAlign: 'center' }]} numberOfLines={2}>{label}</AppText>
    </LCard>
  );
}

function Pill({ text, tone }: { text: string; tone?: boolean }) {
  const { p } = useLapis();
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: tone ? p.positiveSoft : p.tile }}>
      <AppText style={[LAPIS_TYPE.micro, { color: tone ? p.positive : p.text2, fontFamily: LAPIS_FONT.semibold }]}>{text}</AppText>
    </View>
  );
}

function HeroLegend({ color, label, ring }: { color: string; label: string; ring?: boolean }) {
  return (
    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 4 }}>
      <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: ring ? 'transparent' : color, borderWidth: ring ? 1.5 : 0, borderColor: color }} />
      <AppText style={[LAPIS_TYPE.micro, { color: LAPIS_ON_HERO.soft }]}>{label}</AppText>
    </View>
  );
}

function HeroStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <AppText style={[LAPIS_TYPE.micro, { color: LAPIS_ON_HERO.soft }]}>{label}</AppText>
      <AppText style={[LAPIS_TYPE.label, { color: '#FFFFFF', fontFamily: LAPIS_FONT.bold }]}>{value}</AppText>
    </View>
  );
}
