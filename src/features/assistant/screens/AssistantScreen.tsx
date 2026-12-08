import React, { useCallback, useEffect, useRef } from 'react';
import type { RouteProp } from '@react-navigation/native';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RotateCcw } from 'lucide-react-native';
import { NightCanvas } from '../../../components/ui/NightCanvas';
import { LHeader, LIconButton, LStatusScrim } from '../../../components/lapis/Lapis';
import type { RootStackParamList } from '../../../app/navigation/types';
import type { AssistantAnswer } from '../../../engine/ai';
import { useFinanceStore } from '../../../store/finance/store';
import { COPY } from '../copy';
import { Composer } from '../components/Composer';
import { AssistantReply, ThinkingBubble, UserBubble, type FactRoute } from '../components/Messages';
import { Welcome } from '../components/Welcome';
import { useAssistantChat } from '../hooks/useAssistantChat';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** Where «see more» under an answer leads: the screen that shows the whole picture. */
function routeFor(answer: AssistantAnswer, navigation: Nav): FactRoute | null {
  if (answer.status !== 'answered') {
    return null;
  }
  switch (answer.fact.kind) {
    case 'monthSummary':
      return { label: 'گزارش ماه', open: () => navigation.navigate('Analytics', { section: 'recap' }) };
    case 'topCategories':
    case 'monthChange':
    case 'forecast':
    case 'topMerchants':
      return { label: 'تحلیل کامل', open: () => navigation.navigate('Analytics', { section: 'overview' }) };
    case 'safeToSpend':
      return { label: 'بودجه', open: () => navigation.navigate('Budgets', { section: 'budgets' }) };
    case 'balance':
      return { label: 'دارایی‌ها', open: () => navigation.navigate('Main', { screen: 'Vault' }) };
    case 'reviewQueue':
      return answer.fact.reviewCount + answer.fact.unknownSmsCount > 0
        ? { label: 'صف بررسی', open: () => navigation.navigate('ReviewInbox') }
        : null;
    case 'categorySpend':
    case 'transfers':
    case 'lastTransaction':
      return { label: 'تراکنش‌ها', open: () => navigation.navigate('Transactions') };
    case 'noData':
      return { label: 'ثبت تراکنش', open: () => navigation.navigate('AddTransaction', { mode: 'expense' }) };
  }
}

/** Ask about your money in plain Persian; every answer is computed on this phone. */
export function AssistantScreen({ navigation, route }: { navigation: Nav; route?: RouteProp<RootStackParamList, 'Assistant'> }) {
  const insets = useSafeAreaInsets();
  const name = useFinanceStore(s => s.snapshot.profile.displayName);
  const { messages, thinking, hidden, ask, reset } = useAssistantChat();
  const scroll = useRef<ScrollView>(null);
  const asked = useRef(false);
  const question = route?.params?.question;
  // A question picked on Home is asked once, as if typed here.
  useEffect(() => {
    if (question && !asked.current) {
      asked.current = true;
      ask(question);
    }
  }, [question, ask]);
  const lastAssistantId = [...messages].reverse().find(m => m.role === 'assistant')?.id;
  const empty = messages.length === 0 && !thinking;

  const scrollToEnd = useCallback(() => {
    if (!empty) {
      scroll.current?.scrollToEnd({ animated: true });
    }
  }, [empty]);

  return (
    <NightCanvas>
      <KeyboardAvoidingView style={{ flex: 1, paddingTop: insets.top }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <LHeader
          title={COPY.title}
          subtitle={COPY.subtitle}
          onBack={() => navigation.goBack()}
          end={empty ? null : <LIconButton icon={RotateCcw} accessibilityLabel={COPY.clear} onPress={reset} testID="assistant-reset" />}
        />
        <ScrollView
          ref={scroll}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: 20, paddingTop: empty ? 0 : 8 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          onContentSizeChange={scrollToEnd}>
          {empty ? (
            <Welcome name={name.trim()} onAsk={ask} />
          ) : (
            <View style={{ paddingHorizontal: 16, gap: 14 }}>
              {messages.map(message =>
                message.role === 'user' ? (
                  <UserBubble key={message.id} text={message.text} />
                ) : (
                  <AssistantReply
                    key={message.id}
                    answer={message.answer}
                    hidden={hidden}
                    route={routeFor(message.answer, navigation)}
                    latest={message.id === lastAssistantId && !thinking}
                    onAsk={ask}
                  />
                ),
              )}
              {thinking ? <ThinkingBubble /> : null}
            </View>
          )}
        </ScrollView>
        <Composer onSend={ask} busy={thinking} bottomInset={insets.bottom} autoFocus={route?.params?.focus && !question} />
      </KeyboardAvoidingView>
      <LStatusScrim />
    </NightCanvas>
  );
}
