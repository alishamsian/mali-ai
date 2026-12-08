import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MessageSquare, SearchX } from 'lucide-react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppText } from '../../../components/ui/AppText';
import { PressScale } from '../../../components/ui/PressScale';
import { AmountInput } from '../../../components/ui/AmountInput';
import { LButton, LCard, LHeader, LStatusScrim, useLapis } from '../../../components/lapis/Lapis';
import { LEmptyState } from '../../../components/lapis/LEmptyState';
import { LAPIS_FONT, LAPIS_TYPE } from '../../../theme/lapis';
import { useFinanceStore } from '../../../store/finance/store';
import { formatTomanFromRial, rialToToman, tomanToRial } from '../../../utils/currency/money';
import { toTimeLabel, toJalaliLabel, isSameDay, nowIso } from '../../../utils/dates/jalali';
import type { RootStackParamList } from '../../../app/navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'BalanceAdjust'>;
type Mode = 'tx' | 'silent';

const STEP_TOMAN = 10_000;

/**
 * The bank says one number, Polt says another: type the real balance and choose whether
 * the gap becomes an «unknown» transaction (shows in reports) or a silent correction.
 */
export function BalanceAdjustScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { p } = useLapis();
  const snapshot = useFinanceStore(s => s.snapshot);
  const addTransaction = useFinanceStore(s => s.addTransaction);
  const upsertAccount = useFinanceStore(s => s.upsertAccount);
  const account = snapshot.accounts.find(a => a.id === route.params.accountId);
  const smsBalance = useMemo(
    () =>
      snapshot.transactions
        .filter(tx => tx.accountId === route.params.accountId && tx.source === 'android_sms' && typeof tx.balanceAfterRial === 'number')
        .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate))[0],
    [snapshot.transactions, route.params.accountId],
  );
  const [digits, setDigits] = useState(() => (account ? String(Math.round(rialToToman(account.balanceRial))) : ''));
  const [mode, setMode] = useState<Mode>('tx');

  if (!account) {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg, paddingTop: insets.top }}>
        <LHeader title="تنظیم موجودی" onBack={() => navigation.goBack()} />
        <LEmptyState icon={SearchX} title="این حساب پیدا نشد" style={{ margin: 16 }} />
      </View>
    );
  }

  const realRial = tomanToRial(Number(digits || '0'));
  const gapRial = realRial - account.balanceRial;
  const gapLabel = `${formatTomanFromRial(Math.abs(gapRial))} تومان`;
  const shift = (deltaToman: number) => setDigits(String(Math.max(0, Number(digits || '0') + deltaToman)));
  const smsWhen = smsBalance
    ? isSameDay(smsBalance.transactionDate, nowIso())
      ? toTimeLabel(smsBalance.transactionDate)
      : toJalaliLabel(smsBalance.transactionDate)
    : '';

  const modes: { id: Mode; title: string; sub: string }[] = [
    {
      id: 'tx',
      title: 'ثبت به‌عنوان تراکنش',
      sub: gapRial > 0 ? `یه درآمد «نامشخص» ${gapLabel} ثبت می‌شه` : `یه خرج «نامشخص» ${gapLabel} ثبت می‌شه و تو گزارش‌ها میاد`,
    },
    { id: 'silent', title: 'فقط موجودی رو درست کن', sub: 'تو گزارش و بودجه حساب نمی‌شه' },
  ];

  const save = () => {
    if (gapRial === 0) {
      navigation.goBack();
      return;
    }
    if (mode === 'silent') {
      upsertAccount({ ...account, balanceRial: realRial });
      navigation.goBack();
      return;
    }
    const at = new Date().toISOString();
    const id = `adjust_${Date.now()}_${account.id}`;
    const income = gapRial > 0;
    const ok = addTransaction(
      {
        id,
        userId: snapshot.profile.id,
        accountId: account.id,
        type: income ? 'deposit' : 'purchase',
        direction: income ? 'in' : 'out',
        categoryId: income ? 'income' : 'other',
        amountRial: Math.abs(gapRial),
        currency: 'IRR',
        merchant: 'نامشخص',
        description: 'تنظیم موجودی',
        transactionDate: at,
        source: 'manual',
        fingerprint: id,
        confidence: 1,
        isConfirmed: true,
        needsReview: false,
        createdAt: at,
        updatedAt: at,
      },
      { allowDuplicate: true },
    );
    if (ok) {
      navigation.goBack();
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: p.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <LHeader title="تنظیم موجودی" subtitle={account.name} onBack={() => navigation.goBack()} />
        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          {smsBalance ? (
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderRadius: 14, backgroundColor: p.lapisSoft, paddingHorizontal: 12, paddingVertical: 10 }}>
              <MessageSquare size={15} color={p.lapisText} />
              <AppText style={[LAPIS_TYPE.caption, { flex: 1, color: p.lapisText, textAlign: 'right' }]}>
                {`آخرین پیامک بانک: ${formatTomanFromRial(smsBalance.balanceAfterRial ?? 0)} — ${smsWhen}`}
              </AppText>
            </View>
          ) : null}

          <LCard style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between' }}>
              <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>تو پولت</AppText>
              <AppText style={[LAPIS_TYPE.label, { color: p.text2, fontFamily: LAPIS_FONT.semibold }]}>{`${formatTomanFromRial(account.balanceRial)} تومان`}</AppText>
            </View>
            <AppText style={[LAPIS_TYPE.caption, { color: p.text2, textAlign: 'right', marginTop: 8, fontFamily: LAPIS_FONT.semibold }]}>موجودی واقعی</AppText>
            <AmountInput value={digits} onChangeValue={setDigits} accessibilityLabel="موجودی واقعی" />
            <View style={{ flexDirection: 'row-reverse', gap: 8, marginTop: 4 }}>
              {smsBalance ? (
                <AdjustPill label="مثل پیامک بانک" tone="lapis" onPress={() => setDigits(String(Math.round(rialToToman(smsBalance.balanceAfterRial ?? 0))))} />
              ) : null}
              <AdjustPill label="−۱۰ هزار" onPress={() => shift(-STEP_TOMAN)} />
              <AdjustPill label="+۱۰ هزار" onPress={() => shift(STEP_TOMAN)} />
            </View>
            <View
              style={{
                flexDirection: 'row-reverse',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginTop: 10,
                borderRadius: 12,
                paddingHorizontal: 12,
                paddingVertical: 10,
                backgroundColor: gapRial < 0 ? p.expenseSoft : p.positiveSoft,
              }}>
              <AppText style={[LAPIS_TYPE.caption, { color: p.text2 }]}>اختلاف</AppText>
              <AppText style={[LAPIS_TYPE.label, { color: gapRial < 0 ? p.expense : p.positive, fontFamily: LAPIS_FONT.bold }]} testID="adjust-gap">
                {gapRial === 0 ? 'برابره' : `${gapRial > 0 ? '+' : '−'}${gapLabel}`}
              </AppText>
            </View>
          </LCard>

          {gapRial !== 0 ? (
            <>
              <AppText style={[LAPIS_TYPE.cardTitle, { color: p.ink, textAlign: 'right', marginTop: 6 }]}>اختلاف رو چی کار کنم؟</AppText>
              {modes.map(m => {
                const on = mode === m.id;
                return (
                  <PressScale
                    key={m.id}
                    onPress={() => setMode(m.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    testID={`adjust-mode-${m.id}`}
                    style={{
                      flexDirection: 'row-reverse',
                      alignItems: 'center',
                      gap: 12,
                      borderRadius: 16,
                      padding: 14,
                      backgroundColor: on ? p.lapisSoft : p.surface,
                      borderWidth: on ? 2 : 1,
                      borderColor: on ? p.lapis : p.line,
                    }}>
                    <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: on ? 6 : 2, borderColor: on ? p.lapis : p.line2 }} />
                    <View style={{ flex: 1 }}>
                      <AppText style={[LAPIS_TYPE.label, { alignSelf: 'stretch', color: p.ink, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>{m.title}</AppText>
                      <AppText style={[LAPIS_TYPE.caption, { alignSelf: 'stretch', color: p.muted, textAlign: 'right' }]}>{m.sub}</AppText>
                    </View>
                  </PressScale>
                );
              })}
            </>
          ) : null}

          <LButton label="ذخیره" onPress={save} style={{ marginTop: 8 }} testID="adjust-save" />
        </View>
      </ScrollView>
      <LStatusScrim />
    </KeyboardAvoidingView>
  );
}

function AdjustPill({ label, onPress, tone }: { label: string; onPress: () => void; tone?: 'lapis' }) {
  const { p } = useLapis();
  return (
    <PressScale
      onPress={onPress}
      accessibilityRole="button"
      style={{ height: 34, paddingHorizontal: 12, borderRadius: 17, justifyContent: 'center', backgroundColor: tone ? p.lapisSoft : p.tile }}>
      <AppText style={[LAPIS_TYPE.caption, { color: tone ? p.lapisText : p.ink, fontFamily: LAPIS_FONT.semibold }]}>{label}</AppText>
    </PressScale>
  );
}
