import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { PressScale } from '../../../components/ui/PressScale';
import { useReportingDate } from '../../../hooks/useReportingDate';
import { financialMonthStart } from '../../../engine/insights/monthPeriod';
import { MonthSummary } from '../components/MonthSummary';
import { MonthReport } from '../components/MonthReport';
import { RecapStoryBanner } from '../components/RecapStoryBanner';
import { useRoute, type RouteProp } from '@react-navigation/native';
import { Screen } from '../../../components/ui/Screen';
import { AppText } from '../../../components/ui/AppText';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { Skeleton } from '../../../components/ui/Skeleton';
import type { CompositeNavigationProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { MainTabParamList, RootStackParamList } from '../../../app/navigation/types';
import { t } from '../../../i18n';
import { toJalaliMonthYear } from '../../../utils/dates/jalali';
import { useThemedStyles } from '../../../theme/useThemedStyles';
import { LAPIS_TYPE } from '../../../theme/lapis';
import { useAppTheme } from '../../../theme/ThemeBridge';
import { useFinanceStore } from '../../../store/finance/store';
import { CalendarScreen } from '../../insights/screens/CalendarScreen';

const SECTIONS = ['overview', 'calendar', 'recap'] as const;
type Section = (typeof SECTIONS)[number];
/** «بینش» folded into the summary; old links to it land there. */
const toSection = (s?: string): Section => (s === 'calendar' || s === 'recap' ? s : 'overview');

type Nav = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'Analytics'>,
  NativeStackNavigationProp<RootStackParamList>
>;

export function AnalyticsHubScreen({ navigation: _navigation }: { navigation: Nav }) {
  const route = useRoute<RouteProp<MainTabParamList, 'Analytics'>>();
  const dict = t();
  const { colors } = useAppTheme();
  const hydrated = useFinanceStore(s => s.hydrated);
  const runSmsSync = useFinanceStore(s => s.runIncrementalSmsSync);
  const smsOn = useFinanceStore(s => s.snapshot.settings.smsProcessingEnabled);
  const [section, setSection] = useState<Section>(toSection(route.params?.section));
  const [refreshing, setRefreshing] = useState(false);
  const snapshot = useFinanceStore(s => s.snapshot);
  const now = useReportingDate(snapshot.transactions);
  const [offset, setOffset] = useState(0);
  const asOf = useMemo(
    () => (offset === 0 ? now : new Date(financialMonthStart(snapshot, now, offset + 1).getTime() - 1)),
    [offset, now, snapshot],
  );

  useEffect(() => {
    if (route.params?.section) {
      setSection(toSection(route.params.section));
    }
  }, [route.params?.section, route.params?.calendarDayKey]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (smsOn) {
        await runSmsSync();
      } else {
        await new Promise<void>(resolve => {
          setTimeout(resolve, 350);
        });
      }
    } finally {
      setRefreshing(false);
    }
  }, [runSmsSync, smsOn]);

  const refreshControl = (
    <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />
  );

  const styles = useThemedStyles((c, th) => ({
    header: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: th.spacing.lg,
      marginBottom: th.spacing.md,
      gap: th.spacing.sm,
    },
    titleBlock: { flex: 1, alignItems: 'flex-end', gap: 2 },
    title: { ...LAPIS_TYPE.title, textAlign: 'right' },
    subtitle: { color: c.textMuted, textAlign: 'right' },
    body: { paddingHorizontal: 16, flex: 1, paddingBottom: 8 },
    skeletonWrap: { paddingHorizontal: th.spacing.lg, gap: 12, paddingTop: 4 },
    tabPane: { flex: 1 },
    tabHidden: { display: 'none' as const },
    monthBtn: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface },
  }));

  if (!hydrated) {
    return (
      <Screen withTabBarInset>
        <View style={styles.header}>
          <View style={styles.titleBlock}>
            <AppText variant="title" style={styles.title}>
              {dict.nav.analytics}
            </AppText>
            <AppText variant="caption" style={styles.subtitle}>
              {dict.analyticsHub.subtitle}
            </AppText>
          </View>
        </View>
        <View style={styles.skeletonWrap}>
          <Skeleton height={40} radius={12} />
          <Skeleton height={220} radius={20} />
          <Skeleton height={160} radius={20} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen withTabBarInset>
      <View style={styles.header}>
        <View style={styles.titleBlock}>
          <AppText variant="title" style={styles.title}>
            {dict.nav.analytics}
          </AppText>
          <AppText variant="caption" style={styles.subtitle}>
            {dict.analyticsHub.subtitle}
          </AppText>
        </View>
        {section !== 'calendar' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <PressScale onPress={() => setOffset(o => o - 1)} accessibilityRole="button" accessibilityLabel={dict.analyticsHub.v2.lastMonth} hitSlop={4} style={styles.monthBtn}>
              <ChevronLeft size={16} color={colors.textMuted} />
            </PressScale>
            <AppText style={{ fontSize: 13, color: colors.textMuted }}>{toJalaliMonthYear(asOf.toISOString())}</AppText>
            <PressScale onPress={() => setOffset(o => Math.min(0, o + 1))} disabled={offset === 0} accessibilityRole="button" hitSlop={4} style={[styles.monthBtn, offset === 0 && { opacity: 0.35 }]}>
              <ChevronRight size={16} color={colors.textMuted} />
            </PressScale>
          </View>
        ) : null}
      </View>

      <View style={{ paddingHorizontal: 16, marginBottom: 14 }}>
        <SegmentedControl
          options={[...SECTIONS]}
          value={section}
          onChange={setSection}
          labelFor={s => dict.analyticsHub[s]}
        />
      </View>

      <View style={[styles.body, { flex: 1 }]}>
        {section === 'overview' ? (
          <ScrollView refreshControl={refreshControl} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 120 }}>
            <MonthSummary snapshot={snapshot} asOf={asOf} isCurrent={offset === 0} hidden={snapshot.settings.hideBalances} />
          </ScrollView>
        ) : null}
        <View style={[styles.tabPane, section !== 'calendar' && styles.tabHidden]}>
          <CalendarScreen
            embedded
            initialDayKey={route.params?.calendarDayKey}
            refreshControl={refreshControl}
          />
        </View>
        {section === 'recap' ? (
          <ScrollView refreshControl={refreshControl} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 120 }}>
            <RecapStoryBanner onOpen={period => _navigation.navigate('Recap', { period })} />
            <MonthReport snapshot={snapshot} asOf={asOf} hidden={snapshot.settings.hideBalances} />
          </ScrollView>
        ) : null}
      </View>
    </Screen>
  );
}
