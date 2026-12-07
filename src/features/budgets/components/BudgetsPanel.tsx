import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText } from '../../../components/ui/AppText';
import { GlassPanel } from '../../../components/ui/GlassPanel';
import { PrimaryButton } from '../../../components/ui/PrimaryButton';
import { AmountInput } from '../../../components/ui/AmountInput';
import { interpolate, t } from '../../../i18n';
import { formatCompactToman, tomanToRial } from '../../../utils/currency/money';
import { parseIntegerAmount, sanitizeAmountDigits } from '../../../utils/numbers/digits';
import { useFinanceStore } from '../../../store/finance/store';
import { categoryTotals } from '../../../engine/insights/analytics';
import { forecastMonthlySpending } from '../../../engine/insights/forecast';
import { currentMonthWindow, transactionsInPeriod } from '../../../engine/insights/monthPeriod';
import { averageRemainingBudgetRial, currentMonthlyBudget, currentMonthlyLimitRial } from '../../../engine/insights/safeToSpend';
import { useReportingDate } from '../../../hooks/useReportingDate';
import { BUDGET_SETUP_CATEGORIES } from '../../../constants/categories';
import { hapticSuccess } from '../../../utils/haptics';
import { LButton, LCard, LHero, LProgress, useLapis } from '../../../components/lapis/Lapis';
import { PressScale } from '../../../components/ui/PressScale';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../app/navigation/types';
import { buildDashboardModel } from '../../dashboard/lib/dashboardModel';
import { jalaliDayKey, jalaliWeekdayShort } from '../../../utils/dates/jalali';
import { MoneyText } from '../../../components/ui/MoneyText';
import { LAPIS_FONT, LAPIS_GRADIENT, LAPIS_ON_HERO, LAPIS_RADIUS, LAPIS_TYPE, lapisCategoryHue, lapisShadow } from '../../../theme/lapis';
import { Check, ChevronLeft, Lightbulb, PiggyBank, Plus, Tag } from 'lucide-react-native';
import { LEmptyState } from '../../../components/lapis/LEmptyState';
import { categoryIcons } from '../../../components/lists/TransactionRow';
import { toPersianDigits } from '../../../utils/numbers/digits';
import type { Budget, BudgetCategory, CategoryId } from '../../../types/finance';
import { useAppTheme } from '../../../theme/ThemeBridge';
import { useThemedStyles } from '../../../theme/useThemedStyles';

type Pace = 'ok' | 'tight' | 'over';

/** This month against the limits first; the limits form opens only when asked for. */
export function BudgetsPanel({ onGoals }: { onGoals?: () => void } = {}) {
  const { colors } = useAppTheme();
  const { p, mode } = useLapis();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [open, setOpen] = useState<CategoryId | null>(null);
  const [moved, setMoved] = useState(false);
  const dict = t();
  const snapshot = useFinanceStore(s => s.snapshot);
  const upsertBudget = useFinanceStore(s => s.upsertBudget);
  const { budgets, budgetCategories, transactions, settings, installmentPlans, cheques, debts } = snapshot;
  const budget = useMemo(() => currentMonthlyBudget({ budgets }), [budgets]);
  const cats = useMemo(() => budgetCategories.filter(c => c.budgetId === budget?.id && c.limitRial > 0), [budgetCategories, budget]);
  const limit = currentMonthlyLimitRial({ budgets, budgetCategories });
  const now = useReportingDate(transactions);
  const [editing, setEditing] = useState(false);

  const { rows, used, projected, daysLeft, monthPace, prevSpent, avg3, topMerchant, ideas } = useMemo(() => {
    const meta = currentMonthWindow(settings, now);
    const spent = categoryTotals(transactionsInPeriod(transactions, meta.start, meta.end, now));
    const pace = (usedRial: number, limitRial: number): Pace => {
      if (usedRial >= limitRial) {
        return 'over';
      }
      const projectedRial = (usedRial / Math.max(1, meta.day)) * meta.daysInMonth;
      return projectedRial > limitRial ? 'tight' : 'ok';
    };
    const list = cats
      .map(c => {
        const usedRial = spent[c.categoryId] ?? 0;
        return {
          id: c.categoryId as CategoryId,
          used: usedRial,
          limit: c.limitRial,
          pct: usedRial / Math.max(1, c.limitRial),
          pace: pace(usedRial, c.limitRial),
        };
      })
      .sort((a, b) => b.pct - a.pct);
    const prevSpent = categoryTotals(transactionsInPeriod(transactions, meta.previousStart, meta.start));
    // Three whole months before this one, for the per-category average and new-budget ideas.
    let start3 = meta.previousStart;
    for (let k = 0; k < 2; k++) {
      start3 = currentMonthWindow(settings, new Date(start3.getTime() - 86_400_000)).start;
    }
    const totals3 = categoryTotals(transactionsInPeriod(transactions, start3, meta.start));
    const avg3: Record<string, number> = {};
    for (const [id, rial] of Object.entries(totals3)) {
      avg3[id] = Math.max(0, rial) / 3;
    }
    const byMerchant = new Map<string, Map<string, number>>();
    for (const tx of transactionsInPeriod(transactions, meta.start, meta.end, now)) {
      if (tx.direction !== 'out' || !tx.merchant || !tx.categoryId) {
        continue;
      }
      const m = byMerchant.get(tx.categoryId) ?? new Map<string, number>();
      m.set(tx.merchant, (m.get(tx.merchant) ?? 0) + tx.amountRial);
      byMerchant.set(tx.categoryId, m);
    }
    const topMerchant: Record<string, string> = {};
    for (const [id, m] of byMerchant) {
      topMerchant[id] = [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
    }
    const budgeted = new Set(cats.map(c => c.categoryId));
    const ideas = Object.entries(avg3)
      .filter(([id, rial]) => rial >= 500_000 && !budgeted.has(id as CategoryId) && !['income', 'transfer'].includes(id))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([id, rial]) => ({ id: id as CategoryId, rial: niceRial(rial) }));
    const forecast = forecastMonthlySpending({ transactions, settings, installmentPlans, cheques, debts }, now);
    return {
      rows: list,
      used: forecast.spentRial,
      projected: forecast.projectedRial,
      avg3,
      topMerchant,
      ideas,
      daysLeft: meta.daysInMonth - meta.day + 1,
      monthPace: meta.day / Math.max(1, meta.daysInMonth),
      prevSpent,
    };
  }, [cats, transactions, settings, installmentPlans, cheques, debts, now]);

  // Streak of days under the even daily share and this month's income, the same figures Home shows.
  const home = useMemo(() => buildDashboardModel(snapshot, now), [snapshot, now]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const openEditor = () => {
    const next: Record<string, string> = {};
    for (const c of cats) {
      next[c.categoryId] = String(Math.round(c.limitRial / 10));
    }
    setDraft(next);
    setEditing(true);
  };

  const save = () => {
    const now = new Date();
    const id = budget?.id ?? `bud_${now.getFullYear()}_${now.getMonth() + 1}`;
    const categories: BudgetCategory[] = BUDGET_SETUP_CATEGORIES.map(categoryId => ({
      id: `${id}_${categoryId}`,
      budgetId: id,
      categoryId,
      limitRial: tomanToRial(parseIntegerAmount(draft[categoryId] ?? '') ?? 0),
    })).filter(c => c.limitRial > 0);
    const next: Budget = {
      id,
      userId: snapshot.profile.id,
      period: 'monthly',
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      totalLimitRial: categories.reduce((s, c) => s + c.limitRial, 0),
      createdAt: budget?.createdAt ?? now.toISOString(),
    };
    upsertBudget(next, categories);
    hapticSuccess();
    setEditing(false);
  };

  const styles = useThemedStyles((c, th) => ({
    panel: { padding: 18, gap: 12, marginTop: 12 },
    head: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' },
    kicker: { textAlign: 'right', color: c.textMuted, fontSize: 12 },
    link: { color: c.text, fontSize: 13, fontFamily: th.typography.fontFamily.semibold },
    big: {
      textAlign: 'right',
      color: c.text,
      fontSize: 26,
      fontFamily: th.typography.fontFamily.bold,
    },
    sub: { textAlign: 'right', color: c.textSecondary, fontSize: 13 },
    track: {
      height: 8,
      borderRadius: 4,
      backgroundColor: c.glassBorder,
      flexDirection: 'row-reverse',
      overflow: 'hidden',
    },
    row: { gap: 6 },
    rowHead: { flexDirection: 'row-reverse', justifyContent: 'space-between' },
    name: { color: c.text, fontSize: 14 },
    amount: { color: c.textMuted, fontSize: 12 },
    limitRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
    cancel: { padding: 12, alignItems: 'center' },
    editHead: { padding: 18, gap: 4 },
    suggestAll: { alignSelf: 'flex-end', paddingVertical: 6 },
    editRow: { padding: 6, paddingBottom: 12, gap: 4 },
    hintChip: {
      paddingHorizontal: 10,
      minHeight: 32,
      borderRadius: 999,
      justifyContent: 'center',
      backgroundColor: c.glassStrong,
      borderWidth: 1,
      borderColor: c.glassBorder,
    },
    hintText: { color: c.text, fontSize: 12 },
    hero: { padding: 18, gap: 16, marginTop: 12 },
    heroRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 18 },
    heroText: { flex: 1, gap: 4 },
    ringPct: {
      fontSize: 22,
      lineHeight: 30,
      color: c.text,
      fontFamily: th.typography.fontFamily.bold,
    },
    ringCaption: { fontSize: 11, color: c.textMuted },
    left: {
      textAlign: 'right',
      fontSize: 26,
      lineHeight: 38,
      color: c.text,
      fontFamily: th.typography.fontFamily.bold,
    },
    stats: { flexDirection: 'row-reverse', gap: 10 },
    stat: { flex: 1, padding: 12, borderRadius: 16, gap: 2, backgroundColor: c.glass },
    statValue: {
      textAlign: 'right',
      color: c.text,
      fontSize: 14,
      fontFamily: th.typography.fontFamily.semibold,
    },
    list: { padding: 6, marginTop: 12 },
    cat: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, padding: 12 },
    catIcon: {
      width: 40,
      height: 40,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.glassStrong,
    },
    catBody: { flex: 1, gap: 6 },
    catHead: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    catName: { color: c.text, fontSize: 14, fontFamily: th.typography.fontFamily.semibold },
    editBtn: {
      marginTop: 12,
      minHeight: 46,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: c.glassBorder,
    },
  }));


  if (editing) {
    // Last month's spend, rounded up to a tidy figure, as a starting point for each limit.
    const suggest = (id: CategoryId) => {
      const toman = Math.round((prevSpent[id] ?? 0) / 10);
      return toman > 0 ? String(Math.ceil(toman / 100_000) * 100_000) : '';
    };
    const draftTotal = BUDGET_SETUP_CATEGORIES.reduce(
      (sum, id) => sum + (parseIntegerAmount(draft[id] ?? '') ?? 0),
      0,
    );
    const hasSuggestions = BUDGET_SETUP_CATEGORIES.some(id => suggest(id));
    return (
      <View style={{ gap: 10, marginTop: 12 }}>
        <GlassPanel strong radius={24} style={styles.editHead}>
          <AppText style={styles.kicker}>{dict.budgets.monthTotal}</AppText>
          <AppText style={styles.left}>{formatCompactToman(draftTotal * 10)}</AppText>
          {hasSuggestions ? (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                setDraft(d => {
                  const next = { ...d };
                  for (const id of BUDGET_SETUP_CATEGORIES) {
                    next[id] = next[id] || suggest(id);
                  }
                  return next;
                })
              }
              style={styles.suggestAll}>
              <AppText style={styles.link}>{dict.budgets.fillFromLastMonth}</AppText>
            </Pressable>
          ) : null}
        </GlassPanel>
        {BUDGET_SETUP_CATEGORIES.map(id => {
          const Icon = categoryIcons[id];
          const hint = suggest(id);
          return (
            <GlassPanel key={id} radius={20} style={styles.editRow}>
              <View style={styles.cat}>
                <View style={styles.catIcon}>
                  {Icon ? <Icon size={20} color={colors.text} /> : null}
                </View>
                <View style={styles.catBody}>
                  <AppText style={styles.catName}>{dict.categories[id]}</AppText>
                  {prevSpent[id] ? (
                    <AppText style={styles.amount}>
                      {interpolate(dict.budgets.lastMonthSpent, {
                        amount: formatCompactToman(prevSpent[id] ?? 0),
                      })}
                    </AppText>
                  ) : null}
                </View>
                {hint && draft[id] !== hint ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setDraft(s => ({ ...s, [id]: hint }))}
                    style={styles.hintChip}>
                    <AppText style={styles.hintText}>
                      {formatCompactToman(Number(hint) * 10)}
                    </AppText>
                  </Pressable>
                ) : null}
              </View>
              <AmountInput
                value={draft[id] ?? ''}
                onChangeValue={v => setDraft(s => ({ ...s, [id]: sanitizeAmountDigits(v) }))}
                placeholder={dict.budgets.noLimit}
                showWords={Boolean(draft[id])}
              />
            </GlassPanel>
          );
        })}
        <PrimaryButton label={dict.budgets.saveMonth} onPress={save} />
        <Pressable
          onPress={() => setEditing(false)}
          style={styles.cancel}
          accessibilityRole="button">
          <AppText style={styles.amount}>{dict.common.cancel}</AppText>
        </Pressable>
      </View>
    );
  }

  if (limit == null) {
    return (
      <LEmptyState
        icon={PiggyBank}
        title="بودجه بساز، با خیال راحت خرج کن"
        body="یه سقف ماهانه بذار؛ پولت هر روز می‌گه چقدر می‌تونی خرج کنی و کجا داری تند می‌ری."
        primary={{ label: dict.budgets.setUp, onPress: openEditor, testID: 'budget-setup' }}
        secondary={onGoals ? { label: 'یه هدف بساز', onPress: onGoals } : undefined}
        note="هر وقت خواستی سقف‌ها رو عوض کن؛ چیزی قفل نمی‌شه."
        noteIcon={Lightbulb}
        style={{ marginTop: 4 }}
      />
    );
  }

  const overallPace: Pace = used >= limit ? 'over' : projected > limit ? 'tight' : 'ok';
  const share = used / Math.max(1, limit);
  const remaining = limit - used;
  const perDay = remaining > 0 ? averageRemainingBudgetRial(remaining, daysLeft) : 0;
  const paceLabel =
    overallPace === 'over' ? dict.budgets.chipOver : overallPace === 'tight' ? dict.budgets.chipTight : dict.budgets.chipOk;
  const barColor = (r: (typeof rows)[number]) => (r.pace === 'ok' ? lapisCategoryHue(r.id, mode).fg : p.warn);

  const streakNote =
    home.streak === 0
      ? 'امروز رو زیر سهمت بمون تا زنجیره شروع بشه'
      : home.streak >= home.bestStreak
      ? 'امروز هم برسونی، رکورد ماهت می‌شه'
      : `رکورد این ماه ${toPersianDigits(home.bestStreak)} روز`;

  // Move room from the calmest category to the one running hot.
  const hot = rows.find(r => r.pace !== 'ok');
  const projectedOf = (r: (typeof rows)[number]) => (r.used / Math.max(0.01, monthPace));
  const calm = rows
    .filter(r => r.pace === 'ok' && r.id !== hot?.id)
    .map(r => ({ r, slack: r.limit - projectedOf(r) }))
    .sort((a, b) => b.slack - a.slack)[0];
  const need = hot ? Math.max(projectedOf(hot) - hot.limit, hot.used - hot.limit) : 0;
  const moveRial = hot && calm && calm.slack > 0 ? niceRial(Math.min(need, calm.slack)) : 0;
  const applyMove = () => {
    if (!budget || !hot || !calm || moveRial <= 0) {
      return;
    }
    const next = budgetCategories
      .filter(c => c.budgetId === budget.id)
      .map(c =>
        c.categoryId === calm.r.id
          ? { ...c, limitRial: c.limitRial - moveRial }
          : c.categoryId === hot.id
          ? { ...c, limitRial: c.limitRial + moveRial }
          : c,
      );
    upsertBudget(budget, next);
    hapticSuccess();
    setMoved(true);
  };
  const addIdea = (id: CategoryId, rial: number) => {
    if (!budget) {
      return;
    }
    const list = [
      ...budgetCategories.filter(c => c.budgetId === budget.id),
      { id: `${budget.id}_${id}`, budgetId: budget.id, categoryId: id, limitRial: rial },
    ];
    upsertBudget({ ...budget, totalLimitRial: budget.totalLimitRial > 0 ? budget.totalLimitRial + rial : 0 }, list);
    hapticSuccess();
  };
  const tip =
    moved || moveRial <= 0 || !hot || !calm
      ? {
          tone: 'positive' as const,
          text: `${moved ? 'جابه‌جا شد. ' : ''}با همین روند آخر ماه حدود ${formatCompactToman(projected)} خرج می‌کنی${
            projected <= limit ? ' — سر بودجه.' : ` — ${formatCompactToman(projected - limit)} بالاتر از سقف.`
          }`,
        }
      : {
          tone: 'brand' as const,
          text: `${dict.categories[hot.id]} ${
            hot.pace === 'over' ? `${formatCompactToman(hot.used - hot.limit)} رد شده` : 'تند پیش می‌ره'
          }، ولی ${dict.categories[calm.r.id]} ${formatCompactToman(calm.slack)} جا داره. ${formatCompactToman(moveRial)} ازش بیارم روی ${dict.categories[hot.id]}؟`,
        };
  const forGoals = home.month.incomeRial - limit;
  const topGoal = snapshot.goals.find(g => g.savedRial < g.targetRial);

  return (
    <View style={{ gap: 12 }}>
      <LHero>
        <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}>
          <AppText style={[LAPIS_TYPE.caption, { color: LAPIS_ON_HERO.soft }]}>
            {remaining > 0 ? 'امروز با خیال راحت خرج کن تا' : dict.budgets.overBy}
          </AppText>
          <View style={{ backgroundColor: LAPIS_ON_HERO.track, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 2 }}>
            <AppText style={[LAPIS_TYPE.micro, { color: overallPace === 'ok' ? LAPIS_ON_HERO.mint : LAPIS_ON_HERO.gold }]}>{paceLabel}</AppText>
          </View>
        </View>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'flex-end', gap: 6, marginTop: 2 }}>
          <MoneyText style={[LAPIS_TYPE.display, { color: LAPIS_ON_HERO.text }]}>
            {formatCompactToman(remaining > 0 ? perDay : Math.abs(remaining))}
          </MoneyText>
        </View>
        <LProgress value={share} marker={monthPace} color={LAPIS_ON_HERO.text} track={LAPIS_ON_HERO.track} height={10} style={{ marginTop: 12 }} />
        <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', marginTop: 8 }}>
          <AppText style={[LAPIS_TYPE.caption, { color: LAPIS_ON_HERO.soft }]}>
            {`${formatCompactToman(used)} خرج — ${formatCompactToman(Math.max(0, remaining))} مانده از ${formatCompactToman(limit)}`}
          </AppText>
          <AppText style={[LAPIS_TYPE.caption, { color: LAPIS_ON_HERO.soft }]}>{`${toPersianDigits(daysLeft)} روز مانده`}</AppText>
        </View>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: LAPIS_ON_HERO.line }}>
          <View style={{ flex: 1 }}>
            <AppText style={[LAPIS_TYPE.label, { color: LAPIS_ON_HERO.text, fontFamily: LAPIS_FONT.semibold, textAlign: 'right' }]}>
              {interpolate(dict.home.v2.streak, { n: toPersianDigits(home.streak) }).replace('زیر بودجه', 'زیر سهمت')}
            </AppText>
            <AppText style={[LAPIS_TYPE.micro, { color: LAPIS_ON_HERO.soft, textAlign: 'right' }]}>{streakNote}</AppText>
          </View>
          <View style={{ flexDirection: 'row-reverse', gap: 4 }}>
            {home.weekStatus.map((st, i) => {
              const day = home.week[i];
              return (
                <View key={day?.key ?? i} style={{ alignItems: 'center', gap: 2 }}>
                  <View
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 11,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: st === 'under' ? LAPIS_ON_HERO.periwinkle : st === 'over' ? LAPIS_ON_HERO.gold : 'transparent',
                      borderWidth: st === 'today' || st === 'none' ? 2 : 0,
                      borderColor: st === 'today' ? LAPIS_ON_HERO.text : LAPIS_ON_HERO.track,
                    }}>
                    {st === 'under' ? <Check size={12} color="#FFFFFF" strokeWidth={3} /> : null}
                  </View>
                  <AppText style={{ fontSize: 10, lineHeight: 14, color: LAPIS_ON_HERO.soft }}>
                    {day ? jalaliWeekdayShort(jalaliDayKey(day.date)) : ''}
                  </AppText>
                </View>
              );
            })}
          </View>
        </View>
      </LHero>

      {rows.length > 0 ? (
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, padding: 14, borderRadius: 22, backgroundColor: tip.tone === 'positive' ? p.positiveSoft : p.lapisSoft }}>
          <View style={{ width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: p.surface }}>
            {tip.tone === 'positive' ? <Check size={18} color={p.positive} /> : <Lightbulb size={18} color={p.lapisText} />}
          </View>
          <AppText style={[LAPIS_TYPE.caption, { flex: 1, color: tip.tone === 'positive' ? p.positive : p.lapisText, textAlign: 'right' }]}>{tip.text}</AppText>
          {tip.tone === 'brand' ? <LButton label="جابه‌جا کن" size="sm" onPress={applyMove} testID="budget-move" /> : null}
        </View>
      ) : null}

      {rows.length > 0 ? (
        <LCard
          title="دسته‌ها"
          end={
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 2, height: 12, borderRadius: 1, backgroundColor: p.ink }} />
              <AppText style={[LAPIS_TYPE.micro, { color: p.muted }]}>جایی که امروز باید باشی</AppText>
            </View>
          }
          style={{ paddingBottom: 4 }}>
          {rows.map((r, i) => {
            const color = barColor(r);
            const hue = lapisCategoryHue(r.id, mode);
            const Icon = categoryIcons[r.id] ?? Tag;
            const isOpen = open === r.id;
            const left = r.limit - r.used;
            return (
              <View key={r.id} style={{ borderTopWidth: i ? 1 : 0, borderTopColor: p.line }}>
                <PressScale
                  onPress={() => setOpen(isOpen ? null : r.id)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: isOpen }}
                  testID={`budget-row-${r.id}`}
                  style={{ flexDirection: 'row-reverse', gap: 12, paddingVertical: 12 }}>
                  <View style={{ width: 36, height: 36, borderRadius: LAPIS_RADIUS.icon, alignItems: 'center', justifyContent: 'center', backgroundColor: hue.bg }}>
                    <Icon size={18} color={hue.fg} />
                  </View>
                  <View style={{ flex: 1, gap: 6 }}>
                    <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}>
                      <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink }]}>{dict.categories[r.id]}</AppText>
                      <AppText style={[LAPIS_TYPE.label, { color: r.pace === 'over' ? p.warn : p.ink, fontFamily: LAPIS_FONT.semibold }]}>
                        {r.pace === 'over' ? `${formatCompactToman(-left)} بیشتر` : `${formatCompactToman(left)} مانده`}
                      </AppText>
                    </View>
                    <LProgress value={r.pct} marker={monthPace} color={color} />
                    <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between' }}>
                      <AppText style={[LAPIS_TYPE.caption, { color: r.pace === 'ok' ? p.positive : p.warn, fontFamily: LAPIS_FONT.medium }]}>
                        {r.pace === 'over' ? 'از بودجه رد شده' : r.pace === 'tight' ? 'تند می‌ری' : 'روی برنامه'}
                      </AppText>
                      <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>
                        {`${formatCompactToman(r.used)} از ${formatCompactToman(r.limit)}`}
                      </AppText>
                    </View>
                  </View>
                </PressScale>
                {isOpen ? (
                  <View style={{ marginBottom: 12, padding: 12, borderRadius: LAPIS_RADIUS.tile, backgroundColor: p.tile, gap: 12 }}>
                    <View style={{ flexDirection: 'row-reverse' }}>
                      {[
                        ['روزی تا آخر ماه', left > 0 ? formatCompactToman(averageRemainingBudgetRial(left, daysLeft)) : '—'],
                        ['میانگین ۳ ماه', avg3[r.id] ? formatCompactToman(avg3[r.id]) : '—'],
                        ['بیشترین خرج', topMerchant[r.id] || '—'],
                      ].map(([k, v], j) => (
                        <View key={k} style={{ flex: 1, alignItems: 'center', borderRightWidth: j === 1 ? 1 : 0, borderLeftWidth: j === 1 ? 1 : 0, borderColor: p.line2 }}>
                          <AppText numberOfLines={1} style={[LAPIS_TYPE.micro, { alignSelf: 'stretch', textAlign: 'center', color: p.muted }]}>{k}</AppText>
                          <AppText numberOfLines={1} style={[LAPIS_TYPE.label, { alignSelf: 'stretch', textAlign: 'center', color: p.ink, fontFamily: LAPIS_FONT.semibold }]}>{v}</AppText>
                        </View>
                      ))}
                    </View>
                    <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
                      <LButton label="تراکنش‌ها" kind="outline" size="sm" style={{ flex: 1 }} onPress={() => navigation.navigate('Transactions')} />
                      <LButton label="تغییر بودجه" kind="soft" size="sm" style={{ flex: 1 }} onPress={openEditor} testID="budget-edit" />
                    </View>
                  </View>
                ) : null}
              </View>
            );
          })}
        </LCard>
      ) : null}
      <LButton kind="soft" label="تغییر بودجه" onPress={openEditor} />

      {forGoals > 0 ? (
        <LHero colors={LAPIS_GRADIENT.night} style={{ paddingVertical: 14 }}>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12 }}>
            <View style={{ flexDirection: 'row-reverse' }}>
              {[LAPIS_ON_HERO.mint, LAPIS_ON_HERO.periwinkle, LAPIS_ON_HERO.gold].map((c, i) => (
                <View key={c} style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: c, marginRight: i ? -4 : 0, borderWidth: 2, borderColor: '#1B2150' }} />
              ))}
            </View>
            <View style={{ flex: 1 }}>
              <AppText style={[LAPIS_TYPE.label, { color: LAPIS_ON_HERO.text, fontFamily: LAPIS_FONT.semibold, textAlign: 'right' }]}>
                {`سر بودجه بمونی، ${formatCompactToman(forGoals)} برای هدف‌هات می‌مونه`}
              </AppText>
              <AppText style={[LAPIS_TYPE.micro, { color: LAPIS_ON_HERO.soft, textAlign: 'right' }]}>
                {topGoal
                  ? `${topGoal.title} — ${formatCompactToman(topGoal.targetRial - topGoal.savedRial)} مانده`
                  : 'یه هدف بساز تا این پول جایی بره'}
              </AppText>
            </View>
            {onGoals ? (
              <PressScale
                onPress={onGoals}
                accessibilityRole="button"
                accessibilityLabel="رفتن به هدف‌ها"
                style={{ width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: LAPIS_ON_HERO.line }}>
                <ChevronLeft size={18} color="#FFFFFF" />
              </PressScale>
            ) : null}
          </View>
        </LHero>
      ) : null}

      {ideas.length > 0 ? (
        <View style={{ gap: 8 }}>
          <View style={{ marginHorizontal: 4, marginTop: 8 }}>
            <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink, textAlign: 'right' }]}>بودجهٔ تازه</AppText>
            <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>از خرج‌های ۳ ماه اخیرت پیشنهاد شده</AppText>
          </View>
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
            {ideas.map(idea => {
              const hue = lapisCategoryHue(idea.id, mode);
              const Icon = categoryIcons[idea.id] ?? Tag;
              return (
                <PressScale
                  key={idea.id}
                  onPress={() => addIdea(idea.id, idea.rial)}
                  accessibilityRole="button"
                  accessibilityLabel={`افزودن بودجهٔ ${dict.categories[idea.id]}`}
                  style={[{ width: '48.5%', borderRadius: 22, padding: 14, backgroundColor: p.surface }, lapisShadow(mode)]}>
                  <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View style={{ width: 36, height: 36, borderRadius: LAPIS_RADIUS.icon, alignItems: 'center', justifyContent: 'center', backgroundColor: hue.bg }}>
                      <Icon size={18} color={hue.fg} />
                    </View>
                    <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: p.lapisSoft }}>
                      <Plus size={16} color={p.lapisText} />
                    </View>
                  </View>
                  <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink, textAlign: 'right', marginTop: 8 }]}>{dict.categories[idea.id]}</AppText>
                  <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>{`پیشنهاد: ماهی ${formatCompactToman(idea.rial)}`}</AppText>
                </PressScale>
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Rounds to a friendly amount: 100 هزار تومان steps under 10 میلیون, then 500 هزار. */
function niceRial(rial: number): number {
  const step = rial < 100_000_000 ? 1_000_000 : 5_000_000;
  return Math.max(step, Math.round(rial / step) * step);
}
