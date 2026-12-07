import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DashboardScreen } from '../../features/dashboard/screens/DashboardScreen';
import { DailyLedgerScreen } from '../../features/ledger/screens/DailyLedgerScreen';
import { VaultScreen } from '../../features/vault/screens/VaultScreen';
import { AnalyticsHubScreen } from '../../features/analytics/screens/AnalyticsHubScreen';
import { TransactionsScreen } from '../../features/transactions/screens/TransactionsScreen';
import { AddPlaceholderScreen } from '../../features/transactions/screens/AddPlaceholderScreen';
import { PlanScreen } from '../../features/budgets/screens/PlanScreen';
import { MainTabBar } from './MainTabBar';
import type { MainTabParamList } from './types';
import { screenErrorLayout } from '../../components/errors/ErrorBoundary';

const Tab = createBottomTabNavigator<MainTabParamList>();

const hiddenTab = { tabBarButton: () => null };

export function TabNavigator({ onAdd, onVoice }: { onAdd: () => void; onVoice?: () => void }) {
  return (
    <Tab.Navigator
      initialRouteName="Home"
      // Hidden tabs stay mounted; freezing them stops every store change from re-rendering
      // all five tab screens. They catch up when focused again.
      screenOptions={{ headerShown: false, freezeOnBlur: true }}
      screenLayout={screenErrorLayout}
      tabBar={props => <MainTabBar {...props} onAdd={onAdd} onVoice={onVoice} />}>
      <Tab.Screen name="Home" component={DashboardScreen} />
      <Tab.Screen name="Daily" component={DailyLedgerScreen} />
      <Tab.Screen name="AddTab" component={AddPlaceholderScreen} />
      <Tab.Screen name="Plan" component={PlanScreen} />
      <Tab.Screen name="Vault" component={VaultScreen} />
      {/* The analysis hub opens from Home («گزارش») and from links; it has no tab of its own. */}
      <Tab.Screen name="Analytics" component={AnalyticsHubScreen} options={hiddenTab} />
      <Tab.Screen name="Transactions" options={hiddenTab}>
        {props => <TransactionsScreen {...props} embedded />}
      </Tab.Screen>
    </Tab.Navigator>
  );
}
