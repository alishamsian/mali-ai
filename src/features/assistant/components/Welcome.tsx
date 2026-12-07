import React from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { ShieldCheck } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { PressScale } from '../../../components/ui/PressScale';
import { LHero, LKicker, useLapis } from '../../../components/lapis/Lapis';
import { useFinanceStore } from '../../../store/finance/store';
import { LAPIS_FONT, LAPIS_ON_HERO, LAPIS_RADIUS, LAPIS_TYPE, lapisShadow } from '../../../theme/lapis';
import { hapticTap } from '../../../utils/haptics';
import { COPY, STARTER_SUGGESTIONS, type Suggestion } from '../copy';
import { AssistantOrb } from './AssistantOrb';

const STAGGER_MS = 60;

/** The empty conversation: who the assistant is, the privacy promise, and six ways to start. */
export function Welcome({ name, onAsk }: { name: string; onAsk: (question: string) => void }) {
  const { p } = useLapis();
  const reduced = useFinanceStore(s => s.snapshot.settings.reducedMotion);
  return (
    <View>
      <LHero style={{ marginHorizontal: 16, marginTop: 4 }}>
        <View style={{ alignItems: 'center', paddingVertical: 14, gap: 12 }}>
          <AssistantOrb size={72} breathing />
          <AppText style={[LAPIS_TYPE.heading, { color: LAPIS_ON_HERO.text, textAlign: 'center' }]}>{COPY.greeting(name)}</AppText>
          <AppText style={[LAPIS_TYPE.caption, { color: LAPIS_ON_HERO.soft, textAlign: 'center', paddingHorizontal: 8 }]}>{COPY.intro}</AppText>
          <View
            style={{
              flexDirection: 'row-reverse',
              alignItems: 'center',
              gap: 6,
              backgroundColor: LAPIS_ON_HERO.track,
              borderRadius: LAPIS_RADIUS.pill,
              paddingHorizontal: 12,
              paddingVertical: 4,
            }}>
            <ShieldCheck size={14} color={LAPIS_ON_HERO.mint} strokeWidth={2} />
            <AppText style={[LAPIS_TYPE.micro, { color: LAPIS_ON_HERO.text }]}>{COPY.privacy}</AppText>
          </View>
        </View>
      </LHero>

      <LKicker title={COPY.suggestionsTitle} />
      <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16 }}>
        {STARTER_SUGGESTIONS.map((suggestion, index) => (
          <Animated.View
            key={suggestion.question}
            entering={reduced ? undefined : FadeInDown.delay(120 + index * STAGGER_MS).duration(320)}
            style={{ width: '48.5%' }}>
            <SuggestionTile suggestion={suggestion} onPress={() => onAsk(suggestion.question)} p={p} />
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

function SuggestionTile({
  suggestion,
  onPress,
  p,
}: {
  suggestion: Suggestion;
  onPress: () => void;
  p: ReturnType<typeof useLapis>['p'];
}) {
  const { mode } = useLapis();
  const Icon = suggestion.icon;
  return (
    <PressScale
      onPress={() => {
        hapticTap();
        onPress();
      }}
      accessibilityRole="button"
      style={[
        { backgroundColor: p.surface, borderRadius: LAPIS_RADIUS.card, padding: 14, gap: 10, minHeight: 112 },
        lapisShadow(mode),
      ]}>
      <View style={{ width: 36, height: 36, borderRadius: LAPIS_RADIUS.icon, backgroundColor: p.lapisSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={18} color={p.lapisText} strokeWidth={1.9} />
      </View>
      <AppText style={[LAPIS_TYPE.label, { fontFamily: LAPIS_FONT.semibold, color: p.ink, textAlign: 'right' }]}>
        {suggestion.question}
      </AppText>
    </PressScale>
  );
}
