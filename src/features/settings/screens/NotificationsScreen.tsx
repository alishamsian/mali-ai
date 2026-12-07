import React, { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BellOff, CalendarClock, ChevronLeft, MessageSquare, PieChart, Sparkles, Target } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { NightCanvas } from '../../../components/ui/NightCanvas';
import { PressScale } from '../../../components/ui/PressScale';
import { LCard, LChip, LHeader, LIconTile, LLink, LStatusScrim, useLapis, type LIcon } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_GRADIENT, LAPIS_ON_HERO, LAPIS_RADIUS, LAPIS_TYPE, type LapisTone } from '../../../theme/lapis';
import { interpolate, t } from '../../../i18n';
import { formatCompactToman } from '../../../utils/currency/money';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { selectReviewItems, useFinanceStore } from '../../../store/finance/store';
import { budgetAlerts } from '../../../engine/budget/alerts';
import { useHomeDues } from '../../obligations/components/DuesSummaryCard';
import { withSettingsDefaults } from '../lib/settingsDefaults';
import LinearGradient from 'react-native-linear-gradient';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../app/navigation/types';

type Kind = 'pay' | 'sms' | 'budget' | 'goal';
type Tab = 'all' | 'pay' | 'sms' | 'goal';
type Item = {
  key: string;
  kind: Kind;
  title: string;
  body: string;
  /** Needs attention today (shown first, with a dot). */
  urgent: boolean;
  cta?: string;
  onPress: () => void;
};

const TABS: { id: Tab; label: string }[] = [
  { id: 'all', label: 'همه' },
  { id: 'pay', label: 'پرداخت‌ها' },
  { id: 'sms', label: 'پیامک' },
  { id: 'goal', label: 'هدف‌ها' },
];
const LOOK: Record<Kind, { icon: LIcon; tone: LapisTone }> = {
  pay: { icon: CalendarClock, tone: 'warn' },
  sms: { icon: MessageSquare, tone: 'brand' },
  budget: { icon: PieChart, tone: 'expense' },
  goal: { icon: Target, tone: 'positive' },
};
const DUE_TAB = { installment: 'plans', cheque: 'cheques', debt: 'debts' } as const;

function whenLabel(daysLeft: number) {
  if (daysLeft < 0) {
    return `${toPersianDigits(-daysLeft)} روز گذشته`;
  }
  if (daysLeft === 0) {
    return 'امروز';
  }
  return daysLeft === 1 ? 'فردا' : `${toPersianDigits(daysLeft)} روز دیگه`;
}

/**
 * What needs you now, built from the data on this phone (nothing is fetched): payments
 * coming up, SMS waiting for review, budgets running hot and goals passing milestones.
 */
export function NotificationsScreen({ navigation }: { navigation: NativeStackNavigationProp<RootStackParamList> }) {
  const insets = useSafeAreaInsets();
  const { p } = useLapis();
  const snapshot = useFinanceStore(s => s.snapshot);
  const dues = useHomeDues();
  const dict = t();
  const [tab, setTab] = useState<Tab>('all');
  const settings = withSettingsDefaults(snapshot.settings);
  const prefs = settings.notificationPrefs!;
  const master = settings.notificationsEnabled;
  const hidden = settings.hideBalances;
  const money = (rial: number) => (hidden ? '••••' : formatCompactToman(rial));

  const items = useMemo((): Item[] => {
    if (!master) {
      return [];
    }
    const out: Item[] = [];
    if (prefs.system) {
      for (const due of dues.filter(d => d.daysLeft <= 10).slice(0, 5)) {
        out.push({
          key: due.key,
          kind: 'pay',
          title: `${due.title} — ${whenLabel(due.daysLeft)}`,
          body: `${money(due.amountRial)} ${due.flow === 'in' ? 'به حسابت میاد' : 'باید پرداخت بشه'}${due.party ? ` — ${due.party}` : ''}`,
          urgent: due.daysLeft <= 1,
          cta: 'دیدن',
          onPress: () => navigation.navigate('Obligations', { tab: DUE_TAB[due.kind] }),
        });
      }
    }
    const { transactions, unknown } = selectReviewItems(snapshot);
    if (prefs.transactions && transactions.length) {
      out.push({
        key: 'sms-review',
        kind: 'sms',
        title: `${toPersianDigits(transactions.length)} پیامک منتظر تأیید`,
        body: 'از پیامک‌های بانکی — دسته یا حسابشون رو مطمئن نیستیم.',
        urgent: true,
        cta: 'بررسی',
        onPress: () => navigation.navigate('ReviewInbox'),
      });
    }
    if ((prefs.transactions || prefs.system) && unknown.length) {
      out.push({
        key: 'sms-unknown',
        kind: 'sms',
        title: `${toPersianDigits(unknown.length)} پیامک ناشناخته`,
        body: 'پیامک بانکی که قالبش رو نشناختیم؛ می‌تونی دستی ثبتش کنی.',
        urgent: false,
        cta: 'دیدن',
        onPress: () => navigation.navigate('ReviewInbox'),
      });
    }
    if (prefs.budgets && settings.budgetAlertsEnabled) {
      for (const alert of budgetAlerts(snapshot)) {
        out.push({
          key: `budget-${alert.categoryId}`,
          kind: 'budget',
          title: interpolate(alert.ratio >= 1 ? dict.budgets.over : dict.budgets.warn, {
            name: dict.categories[alert.categoryId],
            pct: toPersianDigits(Math.round(alert.ratio * 100)),
          }),
          body: alert.ratio >= 1 ? 'از بودجهٔ این ماه رد شدی؛ می‌تونی از دسته‌ای که جا داره جابه‌جا کنی.' : 'به سقف بودجهٔ این ماه نزدیک شدی.',
          urgent: alert.ratio >= 1,
          cta: 'بودجه',
          onPress: () => navigation.navigate('Budgets', { section: 'budgets' }),
        });
      }
    }
    if (prefs.goals) {
      for (const goal of snapshot.goals) {
        const ratio = goal.targetRial > 0 ? goal.savedRial / goal.targetRial : 0;
        if (ratio >= 0.25 && ratio < 1) {
          const milestone = ratio >= 0.75 ? 75 : ratio >= 0.5 ? 50 : 25;
          out.push({
            key: `goal-${goal.id}`,
            kind: 'goal',
            title: `${goal.title} از ${toPersianDigits(milestone)}٪ گذشت`,
            body: `${money(Math.max(0, goal.targetRial - goal.savedRial))} دیگه تا هدف مونده.`,
            urgent: false,
            cta: 'واریز',
            onPress: () => navigation.navigate('Budgets', { section: 'goals' }),
          });
        } else if (ratio >= 1) {
          out.push({
            key: `goal-${goal.id}`,
            kind: 'goal',
            title: `${goal.title} کامل شد`,
            body: 'به هدفت رسیدی. وقتشه هدف تازه بذاری؟',
            urgent: false,
            onPress: () => navigation.navigate('Budgets', { section: 'goals' }),
          });
        }
      }
    }
    return out;
    // money depends only on `hidden`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [master, prefs, dues, snapshot, settings.budgetAlertsEnabled, hidden, navigation, dict]);

  const shown = items.filter(i => tab === 'all' || i.kind === tab || (tab === 'pay' && i.kind === 'budget'));
  const groups = [
    { title: 'الان', items: shown.filter(i => i.urgent) },
    { title: 'این هفته', items: shown.filter(i => !i.urgent) },
  ].filter(g => g.items.length);

  return (
    <NightCanvas>
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <LHeader title={dict.profile.notifications} onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 48 }}>
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 4, marginBottom: 14 }}>
            {TABS.map(x => (
              <LChip key={x.id} label={x.label} selected={tab === x.id} onPress={() => setTab(x.id)} />
            ))}
          </View>

          {master && tab === 'all' ? (
            <PressScale onPress={() => navigation.navigate('Recap')} accessibilityRole="button" accessibilityLabel="مرور این هفته">
              <LinearGradient
                colors={[...LAPIS_GRADIENT.night]}
                start={{ x: 1, y: 0 }}
                end={{ x: 0, y: 1 }}
                style={{ borderRadius: LAPIS_RADIUS.card, padding: 16, flexDirection: 'row-reverse', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                <View style={{ width: 44, height: 44, borderRadius: LAPIS_RADIUS.tile, backgroundColor: LAPIS_ON_HERO.track, alignItems: 'center', justifyContent: 'center' }}>
                  <Sparkles size={20} color={LAPIS_ON_HERO.gold} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={[LAPIS_TYPE.micro, { color: LAPIS_ON_HERO.soft, textAlign: 'right' }]}>سنجاق‌شده</AppText>
                  <AppText style={[LAPIS_TYPE.label, { color: '#FFFFFF', fontFamily: LAPIS_FONT.bold, textAlign: 'right' }]}>مرور این هفته‌ت آماده‌ست</AppText>
                  <AppText style={[LAPIS_TYPE.caption, { color: LAPIS_ON_HERO.soft, textAlign: 'right' }]}>خرج، درآمد و بهترین روزهای هفته در یک نگاه</AppText>
                </View>
                <ChevronLeft size={18} color="#FFFFFF" />
              </LinearGradient>
            </PressScale>
          ) : null}

          {!master || groups.length === 0 ? (
            <View style={{ alignItems: 'center', paddingVertical: 40, gap: 6 }}>
              <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: p.tile, alignItems: 'center', justifyContent: 'center', marginBottom: 6 }}>
                <BellOff size={24} color={p.muted} />
              </View>
              <AppText style={[LAPIS_TYPE.heading, { color: p.ink }]}>{master ? 'چیز تازه‌ای نیست' : 'اعلان‌ها خاموشه'}</AppText>
              <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'center' }]}>
                {master ? dict.profile.alertsEmpty : dict.settings.notifMasterOff}
              </AppText>
            </View>
          ) : (
            groups.map(g => (
              <View key={g.title} style={{ marginBottom: 14 }}>
                <AppText style={[LAPIS_TYPE.kicker, { color: p.muted, textAlign: 'right', marginBottom: 8, paddingHorizontal: 6 }]}>{g.title}</AppText>
                <LCard style={{ paddingVertical: 2, paddingHorizontal: 14 }}>
                  {g.items.map((item, i) => {
                    const look = LOOK[item.kind];
                    return (
                      <PressScale
                        key={item.key}
                        onPress={item.onPress}
                        accessibilityRole="button"
                        accessibilityLabel={item.title}
                        style={{ flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 12, paddingVertical: 14, borderTopWidth: i ? 1 : 0, borderColor: p.line }}>
                        <View>
                          <LIconTile icon={look.icon} tone={look.tone} size={40} />
                          {item.urgent ? (
                            <View style={{ position: 'absolute', top: -2, right: -2, width: 10, height: 10, borderRadius: 5, backgroundColor: p.lapis, borderWidth: 2, borderColor: p.surface }} />
                          ) : null}
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <AppText style={[LAPIS_TYPE.label, { alignSelf: 'stretch', textAlign: 'right', color: p.ink, fontFamily: LAPIS_FONT.semibold }]}>{item.title}</AppText>
                          <AppText style={[LAPIS_TYPE.caption, { alignSelf: 'stretch', textAlign: 'right', color: p.text2 }]}>{item.body}</AppText>
                          {item.cta ? (
                            <AppText style={[LAPIS_TYPE.caption, { color: p.lapisText, fontFamily: LAPIS_FONT.semibold, textAlign: 'right', marginTop: 4 }]}>{`${item.cta} ←`}</AppText>
                          ) : null}
                        </View>
                      </PressScale>
                    );
                  })}
                </LCard>
              </View>
            ))
          )}

          <View style={{ alignItems: 'center', marginTop: 6 }}>
            <LLink label="تنظیم اعلان‌ها" onPress={() => navigation.navigate('SettingsNotifications')} />
          </View>
        </ScrollView>
      </View>
      <LStatusScrim />
    </NightCanvas>
  );
}
