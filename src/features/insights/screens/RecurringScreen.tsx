import React, { useMemo } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Pin, Plus, Repeat } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { PressScale } from '../../../components/ui/PressScale';
import { appAlert } from '../../../components/ui/AppAlert';
import { LButton, LCard, LHeader, LIconButton, LStatusScrim, useLapis } from '../../../components/lapis/Lapis';
import { LEmptyState } from '../../../components/lapis/LEmptyState';
import { LAPIS_FONT, LAPIS_TYPE, lapisCategoryHue } from '../../../theme/lapis';
import { useFinanceStore } from '../../../store/finance/store';
import { detectRecurring } from '../../../engine/recurring/detect';
import { planStatus } from '../../../engine/obligations/schedule';
import { financialMonthTransactions } from '../../../engine/insights/monthPeriod';
import { isIncomeLike } from '../../../engine/insights/analytics';
import { formatCompactToman } from '../../../utils/currency/money';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { toJalaliLabel } from '../../../utils/dates/jalali';
import { t } from '../../../i18n';
import type { RootStackParamList } from '../../../app/navigation/types';
import type { CategoryId, RecurringTransaction } from '../../../types/finance';

type Item = {
  key: string;
  name: string;
  sub: string;
  monthlyRial: number;
  amountRial: number;
  next?: string;
  categoryId: CategoryId;
  flag?: string;
  onPress: () => void;
};

const MONTHLY: Record<RecurringTransaction['frequency'], number> = { weekly: 52 / 12, monthly: 1, yearly: 1 / 12 };
const FIXED_CATEGORIES: CategoryId[] = ['housing', 'bills'];

/** Everything that leaves every month on its own: fixed costs, installments and subscriptions. */
export function RecurringScreen() {
  const insets = useSafeAreaInsets();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { p, mode } = useLapis();
  const dict = t();
  const snapshot = useFinanceStore(s => s.snapshot);
  const upsertRecurring = useFinanceStore(s => s.upsertRecurring);
  const deleteRecurring = useFinanceStore(s => s.deleteRecurring);
  const hidden = snapshot.settings.hideBalances;
  const money = (rial: number) => (hidden ? '••••' : formatCompactToman(rial));
  const now = useMemo(() => new Date(), []);

  const { fixed, subs, suggestions, income } = useMemo(() => {
    const plans: Item[] = (snapshot.installmentPlans ?? [])
      .map(plan => ({ plan, status: planStatus(plan, now) }))
      .filter(({ status }) => !status.done)
      .map(({ plan, status }) => ({
        key: `plan:${plan.id}`,
        name: plan.title,
        sub: plan.openEnded
          ? `هر ماه${plan.lender ? ` — ${plan.lender}` : ''}`
          : `قسط ${toPersianDigits(status.paidCount + 1)} از ${toPersianDigits(plan.totalCount)}${plan.lender ? ` — ${plan.lender}` : ''}`,
        monthlyRial: plan.installmentRial,
        amountRial: plan.installmentRial,
        next: status.next?.dueDate,
        categoryId: plan.kind === 'loan' ? 'fee' : 'housing',
        flag: status.overdue.length ? 'عقب افتاده' : undefined,
        onPress: () => nav.navigate('Obligations', { tab: 'plans' }),
      }));
    const pinned: Item[] = snapshot.recurring.map(r => ({
      key: `rec:${r.id}`,
      name: r.merchant,
      sub: `${dict.bills[r.frequency]} — ${dict.categories[r.categoryId]}`,
      monthlyRial: Math.round(r.amountRial * MONTHLY[r.frequency]),
      amountRial: r.amountRial,
      next: r.nextExpectedDate,
      categoryId: r.categoryId,
      onPress: () =>
        appAlert(r.merchant, 'دیگه بین تکراری‌ها نشونش ندم؟ تراکنش‌های قبلی سر جاشون می‌مونن.', [
          { text: dict.common.cancel, style: 'cancel' },
          { text: 'حذف از تکراری‌ها', style: 'destructive', onPress: () => deleteRecurring(r.id) },
        ]),
    }));
    const pinnedIds = new Set(snapshot.recurring.map(r => r.id));
    const found = detectRecurring(snapshot.transactions, snapshot.profile.id).filter(r => !pinnedIds.has(r.id)).slice(0, 4);
    const lastMonth = financialMonthTransactions({ transactions: snapshot.transactions, settings: snapshot.settings }, -1, now);
    return {
      fixed: [...plans, ...pinned.filter(x => FIXED_CATEGORIES.includes(x.categoryId))],
      subs: pinned.filter(x => !FIXED_CATEGORIES.includes(x.categoryId)),
      suggestions: found,
      income: lastMonth.filter(isIncomeLike).reduce((sum, tx) => sum + tx.amountRial, 0),
    };
  }, [snapshot, now, nav, dict, deleteRecurring]);

  const sum = (items: Item[]) => items.reduce((s, x) => s + x.monthlyRial, 0);
  const total = sum(fixed) + sum(subs);
  const bar = [
    { label: 'قسط و اجاره', v: sum(fixed.filter(x => x.key.startsWith('plan:'))), c: p.expense },
    { label: 'قبض و مسکن', v: sum(fixed.filter(x => x.key.startsWith('rec:'))), c: p.text2 },
    { label: 'اشتراک‌ها', v: sum(subs), c: p.lapis },
  ].filter(b => b.v > 0);

  const row = (x: Item, i: number) => {
    const hue = lapisCategoryHue(x.categoryId, mode);
    return (
      <PressScale
        key={x.key}
        onPress={x.onPress}
        accessibilityRole="button"
        accessibilityLabel={x.name}
        style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, minHeight: 64, borderTopWidth: i ? 1 : 0, borderColor: p.line }}>
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: hue.bg, alignItems: 'center', justifyContent: 'center' }}>
          <AppText style={{ fontSize: 16, lineHeight: 24, color: hue.fg, fontFamily: LAPIS_FONT.bold }}>{x.name.charAt(0)}</AppText>
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
            <AppText style={[LAPIS_TYPE.label, { color: p.ink, fontFamily: LAPIS_FONT.semibold, textAlign: 'right', flexShrink: 1 }]} numberOfLines={1}>
              {x.name}
            </AppText>
            {x.flag ? (
              <View style={{ borderRadius: 99, backgroundColor: p.warnSoft, paddingHorizontal: 7, paddingVertical: 1 }}>
                <AppText style={[LAPIS_TYPE.micro, { color: p.warn, fontFamily: LAPIS_FONT.semibold }]}>{x.flag}</AppText>
              </View>
            ) : null}
          </View>
          <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]} numberOfLines={1}>
            {x.sub}
          </AppText>
        </View>
        <View style={{ alignItems: 'flex-start' }}>
          <AppText style={[LAPIS_TYPE.label, { color: p.expense, fontFamily: LAPIS_FONT.bold }]}>{`−${money(x.amountRial)}`}</AppText>
          {x.next ? <AppText style={[LAPIS_TYPE.micro, { color: p.muted }]}>{toJalaliLabel(x.next).replace(/\s[۰-۹]{4}$/, '')}</AppText> : null}
        </View>
      </PressScale>
    );
  };

  const group = (title: string, items: Item[]) =>
    items.length ? (
      <View key={title} style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', paddingHorizontal: 6 }}>
          <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink }]}>{title}</AppText>
          <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>{`${money(sum(items))} در ماه`}</AppText>
        </View>
        <LCard style={{ paddingVertical: 2 }}>{items.map(row)}</LCard>
      </View>
    ) : null;

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 32 }}>
        <LHeader
          title="تکراری‌ها"
          onBack={() => nav.goBack()}
          end={<LIconButton icon={Plus} kind="primary" onPress={() => nav.navigate('AddObligation')} accessibilityLabel="افزودن" />}
        />
        <View style={{ paddingHorizontal: 16, gap: 14 }}>
          {total > 0 ? (
            <LCard style={{ gap: 4 }} testID="recurring-total">
              <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>هر ماه خودبه‌خود می‌ره</AppText>
              <AppText style={[LAPIS_TYPE.display, { color: p.ink, textAlign: 'right' }]}>{money(total)}</AppText>
              {income > 0 && !hidden ? (
                <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>{`${toPersianDigits(Math.round((total / income) * 100))}٪ درآمد ماه قبلت`}</AppText>
              ) : null}
              <View style={{ flexDirection: 'row-reverse', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2, marginTop: 10 }}>
                {bar.map(b => (
                  <View key={b.label} style={{ flex: b.v, backgroundColor: b.c }} />
                ))}
              </View>
              <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 12, marginTop: 8 }}>
                {bar.map(b => (
                  <View key={b.label} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: b.c }} />
                    <AppText style={[LAPIS_TYPE.micro, { color: p.text2 }]}>{`${b.label} ${money(b.v)}`}</AppText>
                  </View>
                ))}
              </View>
            </LCard>
          ) : (
            <LEmptyState
              icon={Repeat}
              title="هنوز چیز تکراری‌ای ثبت نشده"
              body="اجاره، قسط، قبض یا اشتراکت رو اضافه کن تا ببینی هر ماه چقدرش خودبه‌خود می‌ره."
              primary={{ label: 'اضافه کن', onPress: () => nav.navigate('AddObligation') }}
            />
          )}

          {group('ثابت‌ها', fixed)}
          {group('اشتراک‌ها و تکراری‌ها', subs)}

          {suggestions.length ? (
            <LCard style={{ gap: 4 }}>
              <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink, textAlign: 'right' }]}>از تراکنش‌هات پیدا کردم</AppText>
              <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right', marginBottom: 4 }]}>این‌ها چند بار با یه مبلغ تکرار شدن</AppText>
              {suggestions.map((r, i) => (
                <View key={r.id} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10, minHeight: 56, borderTopWidth: i ? 1 : 0, borderColor: p.line }}>
                  <View style={{ flex: 1 }}>
                    <AppText style={[LAPIS_TYPE.label, { color: p.ink, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]} numberOfLines={1}>
                      {r.merchant}
                    </AppText>
                    <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>{`${dict.bills[r.frequency]} — ${money(r.amountRial)}`}</AppText>
                  </View>
                  <LButton label={dict.bills.pinSuggestion} kind="soft" size="sm" icon={Pin} onPress={() => upsertRecurring(r)} />
                </View>
              ))}
            </LCard>
          ) : null}
        </View>
      </ScrollView>
      <LStatusScrim />
    </View>
  );
}
