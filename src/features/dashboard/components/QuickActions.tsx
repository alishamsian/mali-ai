import React from 'react';
import { View } from 'react-native';
import { BarChart3, MessageSquareText, PieChart, Plus, type LucideIcon } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { PressScale } from '../../../components/ui/PressScale';
import { useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_TYPE, lapisShadow } from '../../../theme/lapis';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { hapticTap } from '../../../utils/haptics';

type Action = { key: string; label: string; Icon: LucideIcon; badge?: number; onPress: () => void };

/** Four shortcuts under the balance: add, SMS review (with count), budget, report. */
export function QuickActions({
  onAdd,
  onSms,
  onBudget,
  onReport,
  smsCount,
}: {
  onAdd: () => void;
  onSms: () => void;
  onBudget: () => void;
  onReport: () => void;
  smsCount: number;
}) {
  const { p, mode } = useLapis();
  const actions: Action[] = [
    { key: 'add', label: 'ثبت', Icon: Plus, onPress: onAdd },
    { key: 'sms', label: 'پیامک‌ها', Icon: MessageSquareText, badge: smsCount, onPress: onSms },
    { key: 'budget', label: 'بودجه', Icon: PieChart, onPress: onBudget },
    { key: 'report', label: 'گزارش', Icon: BarChart3, onPress: onReport },
  ];
  return (
    <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', marginHorizontal: 16, marginTop: 16 }}>
      {actions.map(a => (
        <PressScale
          key={a.key}
          testID={`quick-${a.key}`}
          accessibilityRole="button"
          accessibilityLabel={a.badge ? `${a.label}، ${toPersianDigits(a.badge)} مورد` : a.label}
          onPress={() => {
            hapticTap();
            a.onPress();
          }}
          style={{ alignItems: 'center', gap: 6, width: 72 }}>
          <View
            style={[
              { width: 56, height: 56, borderRadius: 18, backgroundColor: p.surface, alignItems: 'center', justifyContent: 'center' },
              lapisShadow(mode),
            ]}>
            <a.Icon size={22} color={p.lapis} strokeWidth={1.9} />
            {a.badge ? (
              <View
                style={{
                  position: 'absolute',
                  top: -4,
                  left: -4,
                  minWidth: 20,
                  height: 20,
                  borderRadius: 10,
                  paddingHorizontal: 5,
                  backgroundColor: p.warn,
                  borderWidth: 2,
                  borderColor: p.bg,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <AppText style={[LAPIS_TYPE.micro, { color: '#FFFFFF', lineHeight: 14 }]}>{toPersianDigits(Math.min(a.badge, 99))}</AppText>
              </View>
            ) : null}
          </View>
          <AppText style={[LAPIS_TYPE.label, { color: p.text2 }]}>{a.label}</AppText>
        </PressScale>
      ))}
    </View>
  );
}
