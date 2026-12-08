import { appAlert } from '../../../components/ui/AppAlert';
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Lock, MessageSquare, Plus, Trash2 } from 'lucide-react-native';
import { LButton, LCard, LHeader, LIconButton, LStatusScrim, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_TYPE } from '../../../theme/lapis';
import { BankEmblem } from '../../../components/banks/BankEmblem';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import { AppText } from '../../../components/ui/AppText';
import { t } from '../../../i18n';
import type { RootStackParamList } from '../../../app/navigation/types';
import { useFinanceStore } from '../../../store/finance/store';
import { connectionForBank } from '../senders/verified';
import { withSettingsDefaults } from '../../settings/lib/settingsDefaults';
import { resolveBankName } from '../../banks/names';

export function BankSendersManageScreen({
  navigation,
  route,
}: {
  navigation: NativeStackNavigationProp<RootStackParamList, 'BankSendersManage'>;
  route: RouteProp<RootStackParamList, 'BankSendersManage'>;
}) {
  const { bankId } = route.params;
  const insets = useSafeAreaInsets();
  const dict = t();
  const bankName = resolveBankName(bankId);
  const snapshot = useFinanceStore(s => s.snapshot);
  const remove = useFinanceStore(s => s.removeBankSender);
  const settings = withSettingsDefaults(snapshot.settings);
  const conn = connectionForBank(settings, bankId);
  const [tick, setTick] = useState(0);

  const { p } = useLapis();

  const onRemove = (sender: string) => {
    const isLast = (conn?.verifiedSenders.length ?? 0) <= 1;
    appAlert(
      dict.sms.removeSenderTitle,
      isLast ? dict.sms.removeLastSenderBody : dict.sms.removeSenderBody,
      [
        { text: dict.common.cancel, style: 'cancel' },
        {
          text: dict.common.delete,
          style: 'destructive',
          onPress: () => {
            remove(bankId, sender);
            setTick(x => x + 1);
          },
        },
      ],
    );
  };

  void tick;

  const senders = conn?.verifiedSenders ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 24 }}>
        <LHeader title={bankName} onBack={() => navigation.goBack()} />
        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          <LCard style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12 }}>
            <BankEmblem bankId={bankId} size={44} />
            <View style={{ flex: 1 }}>
              <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink, textAlign: 'right' }]}>{bankName}</AppText>
              <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>
                {senders.length ? `${toPersianDigits(senders.length)} فرستندهٔ تأییدشده` : dict.sms.noVerifiedSenders}
              </AppText>
            </View>
          </LCard>

          <AppText style={[LAPIS_TYPE.kicker, { color: p.muted, textAlign: 'right', paddingHorizontal: 6 }]}>{dict.sms.verifiedSendersSection}</AppText>
          <LCard style={{ paddingVertical: 2 }}>
            {senders.length === 0 ? (
              <AppText style={[LAPIS_TYPE.body, { color: p.text2, textAlign: 'center', paddingVertical: 16 }]}>{dict.sms.noVerifiedSenders}</AppText>
            ) : (
              senders.map((vs, i) => (
                <View key={vs.sender} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, minHeight: 60, borderTopWidth: i ? 1 : 0, borderColor: p.line }}>
                  <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: p.tile, alignItems: 'center', justifyContent: 'center' }}>
                    <MessageSquare size={17} color={p.text2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={[LAPIS_TYPE.label, { color: p.ink, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>{toPersianDigits(vs.sender)}</AppText>
                    <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>
                      {vs.method === 'legacy_system' ? dict.sms.legacySenderBadge : dict.sms.userVerifiedBadge}
                    </AppText>
                  </View>
                  <LIconButton icon={Trash2} onPress={() => onRemove(vs.sender)} accessibilityLabel={`${dict.common.delete} ${vs.sender}`} />
                </View>
              ))
            )}
          </LCard>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6, paddingHorizontal: 6 }}>
            <Lock size={12} color={p.muted} />
            <AppText style={[LAPIS_TYPE.caption, { flex: 1, color: p.muted, textAlign: 'right' }]}>متن پیامک‌ها هیچ‌وقت از گوشیت بیرون نمی‌ره.</AppText>
          </View>
          <LButton label="افزودن فرستندهٔ دستی" kind="soft" icon={Plus} onPress={() => navigation.navigate('SmsSenderPicker', { bankId })} />
        </View>
      </ScrollView>
      <LStatusScrim />
    </View>
  );
}
