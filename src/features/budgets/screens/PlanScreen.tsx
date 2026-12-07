import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Plus } from 'lucide-react-native';
import { LHeader, LIconButton, LStatusScrim, LTabs, useLapis } from '../../../components/lapis/Lapis';
import { BudgetsPanel } from '../components/BudgetsPanel';
import { GoalsPanel } from '../../goals/components/GoalsPanel';
import { PaymentsPanel } from '../../obligations/components/PaymentsPanel';
import { useHomeDues } from '../../obligations/components/DuesSummaryCard';
import { useFinanceStore } from '../../../store/finance/store';
import type { BudgetHubSection, MainTabParamList, RootStackParamList } from '../../../app/navigation/types';
import { jalaliMonthMeta, toJalaliMonthYear } from '../../../utils/dates/jalali';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { tokens } from '../../../theme/tokens';
import { t } from '../../../i18n';

const SECTIONS = ['budgets', 'goals', 'bills'] as const satisfies readonly BudgetHubSection[];

/** «برنامه»: the month's plan in one tab — budget, goals and upcoming payments. */
export function PlanScreen() {
  const { p } = useLapis();
  const insets = useSafeAreaInsets();
  const dict = t();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<MainTabParamList, 'Plan'>>();
  const [section, setSection] = useState<BudgetHubSection>(route.params?.section ?? 'budgets');
  const [goalForm, setGoalForm] = useState(false);
  const applyGoalAutoDeposits = useFinanceStore(s => s.applyGoalAutoDeposits);
  useEffect(() => {
    applyGoalAutoDeposits();
  }, [applyGoalAutoDeposits]);
  const dues = useHomeDues();
  // Badge on «پرداخت‌ها»: overdue dues and those in the next 10 days.
  const dueCount = useMemo(() => dues.filter(d => d.daysLeft <= 10).length, [dues]);

  useEffect(() => {
    if (route.params?.section) {
      setSection(route.params.section);
    }
  }, [route.params?.section]);

  const meta = jalaliMonthMeta();
  const left = meta.daysInMonth - meta.day + 1;
  const subtitle = `${toJalaliMonthYear(new Date().toISOString())} — ${toPersianDigits(left)} روز مانده`;

  const add =
    section === 'budgets'
      ? () => navigation.navigate('SettingsBudgets')
      : section === 'bills'
      ? () => navigation.navigate('AddObligation')
      : () => setGoalForm(true);
  const addLabel = section === 'budgets' ? dict.budgets.title : section === 'bills' ? dict.obligations.addTitle : dict.goals.add;

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 10) + tokens.layout.tabBarClearance }}
        showsVerticalScrollIndicator={false}>
        <LHeader
          title={dict.nav.plan}
          subtitle={subtitle}
          end={<LIconButton icon={Plus} kind="primary" onPress={add} accessibilityLabel={addLabel} testID="plan-add" />}
        />
        <LTabs
          options={SECTIONS}
          value={section}
          onChange={setSection}
          labelFor={s => (s === 'budgets' ? 'بودجه' : s === 'goals' ? 'هدف‌ها' : 'پرداخت‌ها')}
          badgeFor={s => (s === 'bills' && dueCount > 0 ? toPersianDigits(dueCount) : undefined)}
          style={{ marginHorizontal: 16, marginTop: 4, marginBottom: 12 }}
        />
        <View style={{ paddingHorizontal: 16 }}>
          {section === 'budgets' ? <BudgetsPanel onGoals={() => setSection('goals')} /> : null}
          {section === 'goals' ? <GoalsPanel formOpen={goalForm} onFormOpenChange={setGoalForm} /> : null}
          {section === 'bills' ? <PaymentsPanel /> : null}
        </View>
      </ScrollView>
      <LStatusScrim />
    </View>
  );
}
