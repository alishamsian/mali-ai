import React, { useState } from 'react';
import { TextInput, View } from 'react-native';
import { ArrowUp } from 'lucide-react-native';
import { PressScale } from '../../../components/ui/PressScale';
import { useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_RADIUS, lapisRaised } from '../../../theme/lapis';
import { hapticTap } from '../../../utils/haptics';
import { COPY } from '../copy';

const MAX_LENGTH = 200;

/** Question field pinned above the keyboard; the send button lights up once there is text. */
export function Composer({
  onSend,
  busy,
  bottomInset,
  autoFocus,
}: {
  onSend: (text: string) => void;
  busy: boolean;
  bottomInset: number;
  autoFocus?: boolean;
}) {
  const { p, mode } = useLapis();
  const [text, setText] = useState('');
  const ready = text.trim().length > 0 && !busy;

  const send = () => {
    if (!ready) {
      return;
    }
    hapticTap();
    onSend(text);
    setText('');
  };

  return (
    <View
      style={{
        flexDirection: 'row-reverse',
        alignItems: 'flex-end',
        gap: 8,
        paddingHorizontal: 16,
        paddingTop: 10,
        paddingBottom: Math.max(bottomInset, 12),
        backgroundColor: p.bg,
        borderTopWidth: 1,
        borderTopColor: p.line,
      }}>
      <TextInput
        value={text}
        onChangeText={setText}
        onSubmitEditing={send}
        placeholder={COPY.placeholder}
        placeholderTextColor={p.faint}
        returnKeyType="send"
        submitBehavior="submit"
        multiline
        autoFocus={autoFocus}
        maxLength={MAX_LENGTH}
        accessibilityLabel={COPY.placeholder}
        testID="assistant-input"
        style={{
          flex: 1,
          minHeight: 48,
          maxHeight: 120,
          backgroundColor: p.surface,
          borderRadius: LAPIS_RADIUS.control,
          borderWidth: 1,
          borderColor: p.line2,
          paddingHorizontal: 16,
          paddingTop: 13,
          paddingBottom: 13,
          color: p.ink,
          fontFamily: LAPIS_FONT.regular,
          fontSize: 14,
          lineHeight: 22,
          textAlign: 'right',
          writingDirection: 'rtl',
        }}
      />
      <PressScale
        onPress={send}
        disabled={!ready}
        accessibilityRole="button"
        accessibilityLabel={COPY.send}
        accessibilityState={{ disabled: !ready }}
        testID="assistant-send"
        style={[
          {
            width: 48,
            height: 48,
            borderRadius: LAPIS_RADIUS.control,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: ready ? p.lapis : p.tile,
          },
          ready && lapisRaised(mode),
        ]}>
        <ArrowUp size={22} color={ready ? '#FFFFFF' : p.faint} strokeWidth={2.4} />
      </PressScale>
    </View>
  );
}
