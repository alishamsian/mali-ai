import React from 'react';
import { View } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { PressScale } from '../../../components/ui/PressScale';
import { useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_RADIUS, LAPIS_TYPE, lapisShadow } from '../../../theme/lapis';
import { hapticTap } from '../../../utils/haptics';
import { COPY } from '../copy';
import { AssistantOrb } from './AssistantOrb';

/** Home's doorway to the assistant: one compact row carrying today's read of the month; opens the conversation. */
export function AskCard({ insight, onPress }: { insight?: string | null; onPress: () => void }) {
  const { p, mode } = useLapis();
  return (
    <PressScale
      onPress={() => {
        hapticTap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={COPY.askCardTitle}
      testID="home-ask-assistant"
      style={[
        {
          flexDirection: 'row-reverse',
          alignItems: 'center',
          gap: 12,
          marginHorizontal: 16,
          marginTop: 16,
          marginBottom: 12,
          paddingHorizontal: 12,
          paddingVertical: 10,
          borderRadius: LAPIS_RADIUS.card,
          backgroundColor: p.surface,
          borderWidth: 1,
          borderColor: p.lapisSoft,
        },
        lapisShadow(mode),
      ]}>
      <AssistantOrb size={40} breathing />
      <View style={{ flex: 1 }}>
        <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink, textAlign: 'right' }]}>{COPY.askCardTitle}</AppText>
        <AppText numberOfLines={2} style={[LAPIS_TYPE.caption, { color: insight ? p.text2 : p.muted, textAlign: 'right' }]}>
          {insight || COPY.askCardHint}
        </AppText>
      </View>
      <ChevronLeft size={18} color={p.faint} />
    </PressScale>
  );
}
