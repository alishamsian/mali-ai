import React from 'react';
import { View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { Sparkles } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { PressScale } from '../../../components/ui/PressScale';
import { LAPIS_FONT, LAPIS_GRADIENT, LAPIS_ON_HERO, LAPIS_RADIUS } from '../../../theme/lapis';
import type { RecapPeriod } from '../../../engine/insights/recapStory';

const PERIODS: { id: RecapPeriod; label: string }[] = [
  { id: 'week', label: 'هفتگی' },
  { id: 'month', label: 'ماهانه' },
  { id: 'year', label: 'سالانه' },
];

/** Opens the story recap: one tap per period. */
export function RecapStoryBanner({ onOpen }: { onOpen: (period: RecapPeriod) => void }) {
  return (
    <PressScale onPress={() => onOpen('month')} accessibilityRole="button" accessibilityLabel="مرور داستانی" testID="recap-story-open">
      <LinearGradient
        colors={[...LAPIS_GRADIENT.hero]}
        start={{ x: 1, y: 0 }}
        end={{ x: 0.1, y: 1 }}
        style={{ marginHorizontal: 16, marginBottom: 14, borderRadius: LAPIS_RADIUS.card, padding: 16, gap: 12 }}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: LAPIS_ON_HERO.track, alignItems: 'center', justifyContent: 'center' }}>
            <Sparkles size={19} color={LAPIS_ON_HERO.gold} />
          </View>
          <View style={{ flex: 1 }}>
            <AppText style={{ color: LAPIS_ON_HERO.text, fontFamily: LAPIS_FONT.bold, fontSize: 15, lineHeight: 24, textAlign: 'right' }}>مرور داستانی</AppText>
            <AppText style={{ color: LAPIS_ON_HERO.soft, fontSize: 12, lineHeight: 19, textAlign: 'right' }}>امتیاز، خرج، نشان‌ها و قدم بعدی در شش کارت</AppText>
          </View>
        </View>
        <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
          {PERIODS.map(x => (
            <PressScale key={x.id} onPress={() => onOpen(x.id)} accessibilityRole="button" style={{ flex: 1 }}>
              <View style={{ height: 34, borderRadius: 11, backgroundColor: LAPIS_ON_HERO.line, alignItems: 'center', justifyContent: 'center' }}>
                <AppText style={{ color: LAPIS_ON_HERO.text, fontFamily: LAPIS_FONT.bold, fontSize: 13, lineHeight: 21 }}>{x.label}</AppText>
              </View>
            </PressScale>
          ))}
        </View>
      </LinearGradient>
    </PressScale>
  );
}
