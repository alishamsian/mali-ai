import React from 'react';
import { Pressable, View } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CalendarDays, Home, Plus, Target, Wallet } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { AppText } from '../../components/ui/AppText';
import { PressScale } from '../../components/ui/PressScale';
import { useLapis } from '../../components/lapis/Lapis';
import { LAPIS_FONT, lapisRaised } from '../../theme/lapis';
import { hapticTap } from '../../utils/haptics';
import { t } from '../../i18n';

type TabId = 'Home' | 'Daily' | 'Plan' | 'Vault';

const TAB_META: Record<TabId, { label: () => string; Icon: LucideIcon }> = {
  Home: { label: () => t().nav.home, Icon: Home },
  Daily: { label: () => t().nav.daily, Icon: CalendarDays },
  Plan: { label: () => t().nav.plan, Icon: Target },
  Vault: { label: () => t().nav.vault, Icon: Wallet },
};

/**
 * Floating tab bar: four tabs around the brand «+». The active tab is drawn in lapis
 * (icon and label); long-pressing «+» opens voice entry.
 */
export function MainTabBar({
  state,
  navigation,
  onAdd,
  onVoice,
}: BottomTabBarProps & {
  onAdd: () => void;
  /** Long-press on the add button opens voice entry. */
  onVoice?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const dict = t();
  const { p, mode } = useLapis();
  const activeRoute = state.routes[state.index]?.name;

  const jump = (name: TabId) => {
    const index = state.routes.findIndex(r => r.name === name);
    if (index < 0) {
      return;
    }
    const event = navigation.emit({ type: 'tabPress', target: state.routes[index].key, canPreventDefault: true });
    if (!event.defaultPrevented && state.index !== index) {
      hapticTap();
      navigation.navigate(name);
    }
  };

  const renderTab = (name: TabId) => {
    const focused = activeRoute === name;
    const meta = TAB_META[name];
    const color = focused ? p.lapis : p.muted;
    return (
      <Pressable
        key={name}
        onPress={() => jump(name)}
        testID={`tab-${name}`}
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 52 }}
        accessibilityRole="tab"
        accessibilityLabel={meta.label()}
        accessibilityState={{ selected: focused }}>
        <meta.Icon color={color} size={22} strokeWidth={focused ? 2.2 : 1.8} />
        <AppText style={{ fontSize: 11, lineHeight: 16, fontFamily: focused ? LAPIS_FONT.semibold : LAPIS_FONT.medium, color }} numberOfLines={1}>
          {meta.label()}
        </AppText>
      </Pressable>
    );
  };

  return (
    <View style={{ position: 'absolute', left: 16, right: 16, bottom: Math.max(insets.bottom, 10) }} pointerEvents="box-none">
      <View
        style={{
          flexDirection: 'row-reverse',
          alignItems: 'center',
          minHeight: 64,
          borderRadius: 24,
          backgroundColor: p.surface,
          borderWidth: mode === 'dark' ? 1 : 0,
          borderColor: p.line,
          paddingHorizontal: 6,
          shadowColor: '#101840',
          shadowOpacity: mode === 'light' ? 0.1 : 0,
          shadowRadius: 20,
          shadowOffset: { width: 0, height: 8 },
          elevation: mode === 'light' ? 10 : 0,
        }}>
        {renderTab('Home')}
        {renderTab('Daily')}
        <View style={{ width: 64, alignItems: 'center', justifyContent: 'center' }}>
          <PressScale
            testID="tab-add"
            accessibilityRole="button"
            accessibilityLabel={dict.a11y.addTransaction}
            accessibilityHint={onVoice ? dict.voiceEntry.a11yMic : undefined}
            onPress={() => {
              hapticTap();
              onAdd();
            }}
            onLongPress={onVoice}
            style={[{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: p.lapis }, lapisRaised(mode)]}>
            <Plus color="#FFFFFF" size={26} strokeWidth={2.6} />
          </PressScale>
        </View>
        {renderTab('Plan')}
        {renderTab('Vault')}
      </View>
    </View>
  );
}
