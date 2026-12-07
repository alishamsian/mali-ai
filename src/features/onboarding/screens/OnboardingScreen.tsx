import React, { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { AppText } from '../../../components/ui/AppText';
import { NightCanvas } from '../../../components/ui/NightCanvas';
import { PressScale } from '../../../components/ui/PressScale';
import { LButton, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_RADIUS, LAPIS_TYPE } from '../../../theme/lapis';
import { t } from '../../../i18n';
import { hapticTap } from '../../../utils/haptics';
import type { RootStackParamList } from '../../../app/navigation/types';
import { AutoVignette, OverviewVignette, PrivacyVignette } from '../components/IntroVignettes';

const PAGES = [
  { Vignette: OverviewVignette, title: 'introTitle1', body: 'introBody1' },
  { Vignette: AutoVignette, title: 'introTitle2', body: 'introBody2' },
  { Vignette: PrivacyVignette, title: 'introTitle3', body: 'introBody3' },
] as const;

/**
 * Three short pages, each a live slice of the app, then the quick setup. Swipe or tap
 * through; «رد شدن» goes straight to setup. Nothing is saved here.
 */
export function OnboardingScreen({
  navigation,
}: {
  navigation: NativeStackNavigationProp<RootStackParamList>;
}) {
  const insets = useSafeAreaInsets();
  const { p } = useLapis();
  const dict = t().onboarding;
  const [index, setIndex] = useState(0);
  const last = index === PAGES.length - 1;
  const page = PAGES[index];

  const go = (next: number) => {
    if (next < 0) {
      return;
    }
    if (next >= PAGES.length) {
      navigation.replace('QuickSetup');
      return;
    }
    hapticTap();
    setIndex(next);
  };
  // RTL: the next page comes from the left, so a swipe to the right moves forward.
  const swipe = Gesture.Pan()
    .activeOffsetX([-20, 20])
    .onEnd(e => {
      if (e.translationX > 60) {
        runOnJS(go)(index + 1);
      } else if (e.translationX < -60) {
        runOnJS(go)(index - 1);
      }
    });

  return (
    <NightCanvas>
      <GestureDetector gesture={swipe}>
        <View style={{ flex: 1, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20, paddingHorizontal: 24 }}>
          <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 }}>
            <View style={{ width: 40, height: 40, borderRadius: LAPIS_RADIUS.tile, alignItems: 'center', justifyContent: 'center', backgroundColor: p.lapis }}>
              <AppText style={{ color: '#FFFFFF', fontSize: 22, lineHeight: 32, fontFamily: LAPIS_FONT.bold }}>پ</AppText>
            </View>
            {index > 0 ? (
              <PressScale onPress={() => go(index - 1)} accessibilityRole="button" hitSlop={10}>
                <AppText style={[LAPIS_TYPE.label, { color: p.text2, padding: 8 }]}>قبلی</AppText>
              </PressScale>
            ) : (
              <PressScale onPress={() => navigation.replace('QuickSetup')} accessibilityRole="button" hitSlop={10}>
                <AppText style={[LAPIS_TYPE.label, { color: p.muted, padding: 8 }]}>{dict.skipIntro}</AppText>
              </PressScale>
            )}
          </View>

          <View style={{ flex: 1, justifyContent: 'center' }} key={`stage-${index}`}>
            <page.Vignette />
          </View>

          <Animated.View key={`text-${index}`} entering={FadeInDown.duration(380)} style={{ gap: 10, marginBottom: 24 }}>
            <AppText style={{ textAlign: 'right', color: p.ink, fontSize: 27, lineHeight: 42, fontFamily: LAPIS_FONT.bold }} accessibilityRole="header">
              {dict[page.title]}
            </AppText>
            <AppText style={[LAPIS_TYPE.body, { textAlign: 'right', color: p.text2, lineHeight: 26 }]}>{dict[page.body]}</AppText>
          </Animated.View>

          <View style={{ flexDirection: 'row-reverse', gap: 6, marginBottom: 20 }} accessibilityLabel={`${index + 1} / ${PAGES.length}`}>
            {PAGES.map((_, i) => (
              <Animated.View
                key={i}
                entering={FadeIn}
                style={{ height: 6, borderRadius: 3, width: i === index ? 22 : 6, backgroundColor: i <= index ? p.lapis : p.line2 }}
              />
            ))}
          </View>

          <LButton label={last ? dict.getStarted : dict.continue} onPress={() => go(index + 1)} />
          {index === 0 ? (
            <PressScale onPress={() => navigation.navigate('SettingsBackup')} style={{ alignItems: 'center', paddingTop: 14 }} accessibilityRole="button">
              <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>{dict.haveBackup}</AppText>
            </PressScale>
          ) : null}
        </View>
      </GestureDetector>
    </NightCanvas>
  );
}
