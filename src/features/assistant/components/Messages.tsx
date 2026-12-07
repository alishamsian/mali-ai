import React, { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  cancelAnimation,
  FadeInDown,
  FadeInUp,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { AppText } from '../../../components/ui/AppText';
import { LChip, useLapis } from '../../../components/lapis/Lapis';
import type { AssistantAnswer } from '../../../engine/ai';
import { useFinanceStore } from '../../../store/finance/store';
import { LAPIS_MOTION, LAPIS_RADIUS, LAPIS_TYPE, lapisShadow } from '../../../theme/lapis';
import { COPY, FOLLOW_UPS, STARTER_SUGGESTIONS } from '../copy';
import { AssistantOrb } from './AssistantOrb';
import { FactLink, FactVisual } from './FactVisual';

export type FactRoute = { label: string; open: () => void };

function useEntering(from: 'user' | 'assistant') {
  const reduced = useFinanceStore(s => s.snapshot.settings.reducedMotion);
  if (reduced) {
    return undefined;
  }
  return (from === 'user' ? FadeInUp : FadeInDown).duration(LAPIS_MOTION.base).springify().damping(18);
}

/** The user's question: a lapis bubble on the far side, like any messenger in Persian. */
export function UserBubble({ text }: { text: string }) {
  const { p } = useLapis();
  const entering = useEntering('user');
  return (
    <Animated.View entering={entering} style={{ alignSelf: 'flex-start', maxWidth: '82%' }}>
      <View
        style={{
          backgroundColor: p.lapis,
          borderRadius: LAPIS_RADIUS.card,
          borderBottomLeftRadius: LAPIS_RADIUS.marker,
          paddingHorizontal: 16,
          paddingVertical: 10,
        }}>
        <AppText style={[LAPIS_TYPE.body, { color: '#FFFFFF', textAlign: 'right' }]}>{text}</AppText>
      </View>
    </Animated.View>
  );
}

function AssistantFrame({ children }: { children: React.ReactNode }) {
  const { p, mode } = useLapis();
  const entering = useEntering('assistant');
  return (
    <Animated.View entering={entering} style={{ flexDirection: 'row-reverse', alignItems: 'flex-end', gap: 8, maxWidth: '94%' }}>
      <AssistantOrb size={28} />
      <View
        style={[
          {
            flexShrink: 1,
            backgroundColor: p.surface,
            borderRadius: LAPIS_RADIUS.card,
            borderBottomRightRadius: LAPIS_RADIUS.marker,
            padding: 14,
            gap: 12,
          },
          lapisShadow(mode),
        ]}>
        {children}
      </View>
    </Animated.View>
  );
}

/** One reply: the sentence first, then its picture, a link to the full screen, and what to ask next. */
export function AssistantReply({
  answer,
  hidden,
  route,
  latest,
  onAsk,
}: {
  answer: AssistantAnswer;
  hidden: boolean;
  route: FactRoute | null;
  latest: boolean;
  onAsk: (question: string) => void;
}) {
  const { p } = useLapis();
  const followUps =
    answer.status === 'answered'
      ? FOLLOW_UPS[answer.fact.kind]
      : STARTER_SUGGESTIONS.slice(0, 3).map(s => s.question);
  return (
    <View style={{ gap: 10 }}>
      <AssistantFrame>
        <AppText style={[LAPIS_TYPE.body, { color: p.ink, textAlign: 'right' }]}>{answer.text}</AppText>
        {answer.status === 'answered' ? <FactVisual fact={answer.fact} hidden={hidden} /> : null}
        {route ? <FactLink label={route.label} onPress={route.open} /> : null}
      </AssistantFrame>
      {latest ? (
        <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, paddingRight: 36 }}>
          {followUps.map(question => (
            <LChip key={question} label={question} onPress={() => onAsk(question)} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Dot({ phase, delay }: { phase: SharedValue<number>; delay: number }) {
  const { p } = useLapis();
  const style = useAnimatedStyle(() => ({ opacity: 0.3 + phase.value * 0.7, transform: [{ translateY: -phase.value * 3 }] }));
  useEffect(() => {
    phase.value = withDelay(
      delay,
      withRepeat(withSequence(withTiming(1, { duration: 280 }), withTiming(0, { duration: 280 })), -1),
    );
    return () => cancelAnimation(phase);
  }, [delay, phase]);
  return <Animated.View style={[{ width: 7, height: 7, borderRadius: 4, backgroundColor: p.lapis }, style]} />;
}

/** Three bouncing dots while the answer is being put together. */
export function ThinkingBubble() {
  const a = useSharedValue(0);
  const b = useSharedValue(0);
  const c = useSharedValue(0);
  return (
    <AssistantFrame>
      <View
        accessible
        accessibilityLabel={COPY.thinking}
        style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 5, height: 20, paddingHorizontal: 4 }}>
        <Dot phase={a} delay={0} />
        <Dot phase={b} delay={140} />
        <Dot phase={c} delay={280} />
      </View>
    </AssistantFrame>
  );
}
