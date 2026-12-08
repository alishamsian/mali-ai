import React, { useMemo } from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Calculator, FileText, HandCoins, Landmark, Repeat } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { MoneyText } from '../../../components/ui/MoneyText';
import { PressScale } from '../../../components/ui/PressScale';
import { LAmount, LButton, LCard, LIconTile, LRow, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_RADIUS, LAPIS_TYPE } from '../../../theme/lapis';
import { interpolate, t } from '../../../i18n';
import { formatCompactToman, formatTomanLabel } from '../../../utils/currency/money';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { toJalaliLabel } from '../../../utils/dates/jalali';
import { upcomingDues } from '../../../engine/obligations/dues';
import { daysUntil } from '../../../engine/obligations/schedule';
import { detectRecurring } from '../../../engine/recurring/detect';
import { useFinanceStore } from '../../../store/finance/store';
import { hapticSuccess } from '../../../utils/haptics';
import type { RootStackParamList } from '../../../app/navigation/types';
import { daysLeftLabel } from '../format';

const HORIZON_DAYS = 30;
/** Within this many days a payment is drawn in amber (a due soon). */
const SOON_DAYS = 3;

type Payment = {
  key: string;
  title: string;
  sub: string;
  amountRial: number;
  flow: 'in' | 'out';
  dueDate: string;
  daysLeft: number;
  /** Where tapping it leads: the obligations tab that holds it. */
  tab?: 'plans' | 'cheques' | 'debts';
};

type Group = { key: 'overdue' | 'week' | 'month'; title: string; items: Payment[] };

/** «پرداخت‌ها» in the Plan tab: what you owe and are owed in the next 30 days, in one list. */
export function PaymentsPanel() {
  const { p } = useLapis();
  const dict = t();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const plans = useFinanceStore(s => s.snapshot.installmentPlans);
  const cheques = useFinanceStore(s => s.snapshot.cheques);
  const debts = useFinanceStore(s => s.snapshot.debts);
  const recurring = useFinanceStore(s => s.snapshot.recurring);
  const transactions = useFinanceStore(s => s.snapshot.transactions);
  const userId = useFinanceStore(s => s.snapshot.profile.id);
  const hidden = useFinanceStore(s => s.snapshot.settings.hideBalances);
  const calendar = useFinanceStore(s => s.snapshot.settings.calendar) ?? 'jalali';
  const upsertRecurring = useFinanceStore(s => s.upsertRecurring);
  const money = (rial: number) => (hidden ? '••••' : formatCompactToman(rial));

  const payments = useMemo<Payment[]>(() => {
    const now = new Date();
    const dues: Payment[] = upcomingDues({ plans, cheques, debts }, now, HORIZON_DAYS, calendar).map(d => ({
      key: d.key,
      title: d.title,
      sub: [
        d.kind === 'installment' ? dict.obligations.kindInstallment : d.kind === 'cheque' ? dict.obligations.kindCheque : d.flow === 'in' ? 'طلب' : 'بدهی',
        d.party,
        daysLeftLabel(d.daysLeft),
      ]
        .filter(Boolean)
        .join(' · '),
      amountRial: d.amountRial,
      flow: d.flow,
      dueDate: d.dueDate,
      daysLeft: d.daysLeft,
      tab: d.kind === 'installment' ? 'plans' : d.kind === 'cheque' ? 'cheques' : 'debts',
    }));
    const bills: Payment[] = recurring
      .map(r => ({ r, daysLeft: daysUntil(r.nextExpectedDate, now) }))
      .filter(({ daysLeft }) => daysLeft >= 0 && daysLeft <= HORIZON_DAYS)
      .map(({ r, daysLeft }) => ({
        key: `recurring:${r.id}`,
        title: r.merchant,
        sub: `${dict.bills[r.frequency]} · ${daysLeftLabel(daysLeft)}`,
        amountRial: r.amountRial,
        flow: 'out' as const,
        dueDate: r.nextExpectedDate,
        daysLeft,
      }));
    return [...dues, ...bills].sort((a, b) => a.daysLeft - b.daysLeft);
  }, [plans, cheques, debts, recurring, calendar, dict]);

  const groups = useMemo<Group[]>(
    () =>
      (
        [
          { key: 'overdue', title: dict.obligations.groups.overdue, items: payments.filter(x => x.daysLeft < 0) },
          { key: 'week', title: dict.obligations.groups.week, items: payments.filter(x => x.daysLeft >= 0 && x.daysLeft <= 7) },
          { key: 'month', title: 'تا یک ماه آینده', items: payments.filter(x => x.daysLeft > 7) },
        ] as Group[]
      ).filter(g => g.items.length > 0),
    [payments, dict],
  );

  const suggestions = useMemo(() => {
    const pinned = new Set(recurring.map(r => r.id));
    return detectRecurring(transactions, userId).filter(r => !pinned.has(r.id)).slice(0, 3);
  }, [transactions, userId, recurring]);

  const outs = payments.filter(x => x.flow === 'out');
  const ins = payments.filter(x => x.flow === 'in');
  const sum = (xs: Payment[]) => xs.reduce((s, x) => s + x.amountRial, 0);
  const pendingCheques = cheques.filter(c => c.status === 'pending');
  const nextCheque = pendingCheques.map(c => daysUntil(c.dueDate, new Date())).filter(d => d >= 0).sort((a, b) => a - b)[0];
  const activePlans = plans.length;
  const openDebts = debts.filter(d => d.amountRial > d.settlements.reduce((s, x) => s + x.amountRial, 0)).length;

  const summary = (label: string, xs: Payment[], tone: 'out' | 'in') => {
    const color = tone === 'out' ? p.expense : p.positive;
    return (
      <LCard style={{ flex: 1, gap: 6, padding: 14 }}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
          <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>{label}</AppText>
        </View>
        <MoneyText style={[LAPIS_TYPE.figure, { color, textAlign: 'right' }]} align="right">
          {money(sum(xs))}
        </MoneyText>
        <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>
          {xs.length ? `${toPersianDigits(xs.length)} مورد تا ${toPersianDigits(HORIZON_DAYS)} روز آینده` : 'چیزی در راه نیست'}
        </AppText>
      </LCard>
    );
  };

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row-reverse', gap: 12 }}>
        {summary('باید بدی', outs, 'out')}
        {summary('باید بگیری', ins, 'in')}
      </View>

      {groups.length === 0 ? (
        <LCard style={{ alignItems: 'center', gap: 8, paddingVertical: 24 }}>
          <LIconTile icon={Repeat} tone="brand" size={48} />
          <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink, textAlign: 'center' }]}>{dict.obligations.emptyDues.replace('۴۵', '۳۰')}</AppText>
          <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'center' }]}>{dict.obligations.emptyHint}</AppText>
          <LButton label={dict.obligations.add} kind="soft" size="sm" onPress={() => nav.navigate('AddObligation')} style={{ marginTop: 4 }} />
        </LCard>
      ) : (
        groups.map(group => (
          <LCard key={group.key} nested title={group.title}>
            {group.items.map((item, i) => {
              const soon = item.daysLeft <= SOON_DAYS;
              const [day = '', month = ''] = toJalaliLabel(item.dueDate).split(' ');
              const inflow = item.flow === 'in';
              return (
                <PressScale
                  key={item.key}
                  disabled={!item.tab}
                  onPress={() => item.tab && nav.navigate('Obligations', { tab: item.tab })}
                  accessibilityRole={item.tab ? 'button' : undefined}
                  style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: p.line }}>
                  <View style={{ width: 44, height: 48, borderRadius: LAPIS_RADIUS.tile, backgroundColor: soon ? p.warnSoft : p.tile, alignItems: 'center', justifyContent: 'center' }}>
                    <AppText style={{ fontFamily: LAPIS_FONT.bold, fontSize: 16, lineHeight: 22, color: soon ? p.warn : p.ink }}>{day}</AppText>
                    <AppText style={[LAPIS_TYPE.micro, { color: soon ? p.warn : p.muted, lineHeight: 14 }]}>{month}</AppText>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink, textAlign: 'right' }]} numberOfLines={1}>{item.title}</AppText>
                    <AppText style={[LAPIS_TYPE.caption, { color: item.daysLeft < 0 ? p.warn : p.muted, textAlign: 'right' }]} numberOfLines={1}>{item.sub}</AppText>
                  </View>
                  <LAmount text={money(item.amountRial)} flow={inflow ? 'in' : 'out'} />
                </PressScale>
              );
            })}
          </LCard>
        ))
      )}

      {suggestions.length > 0 ? (
        <LCard nested title={dict.insights.recurring}>
          {suggestions.map((s, i) => (
            <LRow
              key={s.id}
              icon={Repeat}
              tone="neutral"
              title={s.merchant}
              subtitle={`${hidden ? '••••' : formatTomanLabel(s.amountRial)} · ${interpolate(dict.insights.dueIn, { n: toPersianDigits(Math.max(0, daysUntil(s.nextExpectedDate, new Date()))) })}`}
              divider={i > 0}
              end={
                <LButton
                  label={dict.bills.pinSuggestion}
                  kind="soft"
                  size="sm"
                  onPress={() => {
                    upsertRecurring(s);
                    hapticSuccess();
                  }}
                />
              }
            />
          ))}
        </LCard>
      ) : null}

      <LCard nested>
        <LRow
          icon={FileText}
          tone="brand"
          title={dict.obligations.kindCheque + '‌ها'}
          subtitle={
            nextCheque != null
              ? `${toPersianDigits(pendingCheques.length)} چک باز — نزدیک‌ترین ${nextCheque === 0 ? 'امروز' : `${toPersianDigits(nextCheque)} روز دیگه`}`
              : 'چک‌های صادره و دریافتی'
          }
          chevron
          onPress={() => nav.navigate('Cheques')}
          testID="plan-cheques"
        />
        <LRow
          icon={Landmark}
          tone="brand"
          title="قسط‌ها و وام‌ها"
          subtitle={activePlans ? `${toPersianDigits(activePlans)} برنامهٔ قسطی` : 'وام، خرید قسطی، اجاره و اشتراک'}
          chevron
          divider
          onPress={() => nav.navigate('Obligations', { tab: 'plans' })}
        />
        <LRow
          icon={HandCoins}
          tone="brand"
          title="طلب و بدهی"
          subtitle={openDebts ? `${toPersianDigits(openDebts)} مورد باز` : 'قرض دادی یا گرفتی'}
          chevron
          divider
          onPress={() => nav.navigate('Obligations', { tab: 'debts' })}
        />
        <LRow
          icon={Calculator}
          tone="brand"
          title="ماشین‌حساب مالی"
          subtitle="وام، قسطی، سپرده و ارزش واقعی پول"
          chevron
          divider
          onPress={() => nav.navigate('Analyzer')}
          testID="plan-analyzer"
        />
      </LCard>
    </View>
  );
}
