import { useCallback, useEffect, useRef, useState } from 'react';
import { askAssistant, type AssistantAnswer, type FormatMoney } from '../../../engine/ai';
import { t } from '../../../i18n';
import { useFinanceStore } from '../../../store/finance/store';
import { formatTomanLabel } from '../../../utils/currency/money';

export type ChatMessage =
  | { id: string; role: 'user'; text: string }
  | { id: string; role: 'assistant'; answer: AssistantAnswer };

/** A short beat before the answer lands, so it reads as a reply rather than a flash. */
const THINKING_MS = 520;
const MASK = '••••';

let nextId = 0;
const newId = () => `m${(nextId += 1)}`;

/**
 * The conversation of one visit. Answers are computed from the snapshot at the moment the
 * question is asked, so a later edit never rewrites an earlier answer.
 */
export function useAssistantChat() {
  const snapshot = useFinanceStore(s => s.snapshot);
  const reducedMotion = snapshot.settings.reducedMotion;
  const hidden = snapshot.settings.hideBalances;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [thinking, setThinking] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    },
    [],
  );

  const ask = useCallback(
    (question: string) => {
      const text = question.trim();
      if (!text || thinking) {
        return;
      }
      const formatMoney: FormatMoney = hidden ? () => MASK : rial => formatTomanLabel(rial);
      const answer = askAssistant(text, { snapshot, now: new Date(), labels: t().categories }, formatMoney);
      const reply: ChatMessage = { id: newId(), role: 'assistant', answer };
      setMessages(list => [...list, { id: newId(), role: 'user', text }]);
      if (reducedMotion) {
        setMessages(list => [...list, reply]);
        return;
      }
      setThinking(true);
      timer.current = setTimeout(() => {
        setThinking(false);
        setMessages(list => [...list, reply]);
      }, THINKING_MS);
    },
    [hidden, reducedMotion, snapshot, thinking],
  );

  const reset = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
    }
    setThinking(false);
    setMessages([]);
  }, []);

  return { messages, thinking, hidden, ask, reset };
}
