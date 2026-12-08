import React, { useMemo, useState } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeftRight, Coins, Landmark, LineChart, Pencil, Plus, SlidersHorizontal, Star, type LucideIcon } from 'lucide-react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppText } from '../../../components/ui/AppText';
import { PressScale } from '../../../components/ui/PressScale';
import { LCard, LChip, LHeader, LIconButton, LRow, LStatusScrim, useLapis } from '../../../components/lapis/Lapis';
import { LEmptyState } from '../../../components/lapis/LEmptyState';
import { BankPlasticCard } from '../../../components/banks/BankPlasticCard';
import { TransactionRow } from '../../../components/lists/TransactionRow';
import { LAPIS_FONT, LAPIS_TYPE } from '../../../theme/lapis';
import { useFinanceStore } from '../../../store/finance/store';
import { formatCompactToman, formatTomanFromRial } from '../../../utils/currency/money';
import { startOfJalaliMonth, toJalaliMonthYear, toJalaliLabel, nowIso } from '../../../utils/dates/jalali';
import { toPersianDigits } from '../../../utils/numbers/digits';
import type { RootStackParamList } from '../../../app/navigation/types';
import type { FinancialAccount } from '../../../types/finance';

type Props = NativeStackScreenProps<RootStackParamList, 'SettingsAccounts'>;

const isMoneyAccount = (a: FinancialAccount) => a.kind === 'bank' || a.kind === 'cash' || a.kind === 'card';

/** Every bank card and cash pocket in one place: pick one, see its month and last moves. */
export function AccountsOverviewScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { p } = useLapis();
  const snapshot = useFinanceStore(s => s.snapshot);
  const updateSettings = useFinanceStore(s => s.updateSettings);
  const hidden = Boolean(snapshot.settings.hideBalances);
  const defaultId = snapshot.settings.defaultAccountId;
  const accounts = useMemo(() => snapshot.accounts.filter(isMoneyAccount), [snapshot.accounts]);
  const [picked, setPicked] = useState<string | undefined>(route.params?.accountId ?? defaultId);
  const account = accounts.find(a => a.id === picked) ?? accounts[0];
  const total = accounts.reduce((sum, a) => sum + a.balanceRial, 0);
  const monthName = toJalaliMonthYear(nowIso()).split(' ')[0];

  const { inRial, outRial, recent, count, lastSmsAt } = useMemo(() => {
    if (!account) {
      return { inRial: 0, outRial: 0, recent: [], count: 0, lastSmsAt: undefined };
    }
    const since = startOfJalaliMonth().getTime();
    const mine = snapshot.transactions
      .filter(tx => tx.accountId === account.id)
      .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));
    let inSum = 0;
    let outSum = 0;
    for (const tx of mine) {
      if (new Date(tx.transactionDate).getTime() < since) {
        break;
      }
      if (tx.direction === 'in') {
        inSum += tx.amountRial;
      } else if (tx.direction === 'out') {
        outSum += tx.amountRial;
      }
    }
    const lastSms = mine.find(tx => tx.source === 'android_sms');
    return { inRial: inSum, outRial: outSum, recent: mine.slice(0, 4), count: mine.length, lastSmsAt: lastSms?.transactionDate ?? account.lastSyncAt };
  }, [account, snapshot.transactions]);

  const money = (rial: number) => (hidden ? '••••' : formatCompactToman(rial));
  const actions: { label: string; icon: LucideIcon; onPress: () => void; testID: string }[] = account
    ? [
        { label: 'انتقال', icon: ArrowLeftRight, onPress: () => navigation.navigate('AddTransaction', { mode: 'transfer' }), testID: 'account-transfer' },
        { label: 'تنظیم موجودی', icon: SlidersHorizontal, onPress: () => navigation.navigate('BalanceAdjust', { accountId: account.id }), testID: 'account-adjust' },
        { label: 'ویرایش', icon: Pencil, onPress: () => navigation.navigate('AddWealthAsset', { id: account.id }), testID: 'account-edit' },
      ]
    : [];

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 28 }}>
        <LHeader
          title="حساب‌ها"
          onBack={() => navigation.goBack()}
          end={<LIconButton icon={Plus} kind="primary" onPress={() => navigation.navigate('AddWealthAsset', { assetClass: 'bank' })} accessibilityLabel="حساب تازه" testID="account-add" />}
        />

        {!account ? (
          <View style={{ paddingHorizontal: 16, marginTop: 8 }}>
            <LEmptyState
              icon={Landmark}
              title="هنوز حسابی نساختی"
              body="کارت بانکی یا کیف پول نقدت رو اضافه کن تا پیامک‌ها و خرج‌ها به همون حساب بخورن."
              primary={{ label: 'افزودن حساب', onPress: () => navigation.navigate('AddWealthAsset', { assetClass: 'bank' }), testID: 'accounts-empty-add' }}
            />
          </View>
        ) : (
          <>
            <AppText style={[LAPIS_TYPE.body, { color: p.text2, textAlign: 'right', paddingHorizontal: 20 }]}>
              {'جمع موجودی '}
              <AppText style={[LAPIS_TYPE.body, { color: p.ink, fontFamily: LAPIS_FONT.bold }]}>{hidden ? '••••' : formatCompactToman(total)}</AppText>
              {` در ${toPersianDigits(accounts.length)} حساب`}
            </AppText>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12, transform: [{ scaleX: -1 }] }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
              {accounts.map(a => (
                <View key={a.id} style={{ transform: [{ scaleX: -1 }] }}>
                  <LChip label={a.name} selected={a.id === account.id} onPress={() => setPicked(a.id)} />
                </View>
              ))}
            </ScrollView>

            <View style={{ paddingHorizontal: 16, marginTop: 14 }}>
              <BankPlasticCard account={{ ...account, transactionCount: count }} hidden={hidden} width={width - 32} />
              <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, paddingHorizontal: 4 }}>
                <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>
                  {lastSmsAt ? `همگام با پیامک · ${toJalaliLabel(lastSmsAt)}` : 'موجودی دستی'}
                </AppText>
                {account.id === defaultId ? (
                  <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 4 }}>
                    <Star size={13} color={p.lapisText} fill={p.lapisText} />
                    <AppText style={[LAPIS_TYPE.caption, { color: p.lapisText, fontFamily: LAPIS_FONT.semibold }]}>حساب پیش‌فرض</AppText>
                  </View>
                ) : (
                  <PressScale onPress={() => updateSettings({ defaultAccountId: account.id })} accessibilityRole="button" hitSlop={8} testID="account-make-default">
                    <AppText style={[LAPIS_TYPE.caption, { color: p.lapisText, fontFamily: LAPIS_FONT.semibold }]}>پیش‌فرض ثبت کن</AppText>
                  </PressScale>
                )}
              </View>

              <View style={{ flexDirection: 'row-reverse', gap: 10, marginTop: 14 }}>
                <LCard style={{ flex: 1, paddingVertical: 12 }}>
                  <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>{`ورودی ${monthName}`}</AppText>
                  <AppText style={[LAPIS_TYPE.heading, { color: p.positive, textAlign: 'right' }]}>{inRial ? `+${money(inRial)}` : money(0)}</AppText>
                </LCard>
                <LCard style={{ flex: 1, paddingVertical: 12 }}>
                  <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>{`خروجی ${monthName}`}</AppText>
                  <AppText style={[LAPIS_TYPE.heading, { color: p.expense, textAlign: 'right' }]}>{outRial ? `−${money(outRial)}` : money(0)}</AppText>
                </LCard>
              </View>

              <View style={{ flexDirection: 'row-reverse', gap: 10, marginTop: 10 }}>
                {actions.map(x => (
                  <PressScale
                    key={x.label}
                    onPress={x.onPress}
                    accessibilityRole="button"
                    accessibilityLabel={x.label}
                    testID={x.testID}
                    style={{ flex: 1, height: 64, borderRadius: 18, backgroundColor: p.surface, borderWidth: 1, borderColor: p.line, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                    <x.icon size={18} color={p.lapis} strokeWidth={1.8} />
                    <AppText style={[LAPIS_TYPE.caption, { color: p.ink, fontFamily: LAPIS_FONT.semibold }]}>{x.label}</AppText>
                  </PressScale>
                ))}
              </View>

              <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 8, paddingHorizontal: 4 }}>
                <AppText style={[LAPIS_TYPE.cardTitle, { flex: 1, color: p.ink, textAlign: 'right' }]}>آخرین تراکنش‌ها</AppText>
                {recent.length ? (
                  <PressScale onPress={() => navigation.navigate('Transactions', { accountId: account.id })} accessibilityRole="link" hitSlop={8}>
                    <AppText style={[LAPIS_TYPE.label, { color: p.lapisText, fontFamily: LAPIS_FONT.semibold }]}>همه</AppText>
                  </PressScale>
                ) : null}
              </View>
              {recent.length ? (
                <LCard style={{ paddingVertical: 4 }}>
                  {recent.map((tx, i) => (
                    <TransactionRow key={tx.id} tx={tx} grouped isLast={i === recent.length - 1} onPress={() => navigation.navigate('TransactionDetails', { id: tx.id })} />
                  ))}
                </LCard>
              ) : (
                <LCard>
                  <AppText style={[LAPIS_TYPE.body, { color: p.muted, textAlign: 'center' }]}>هنوز تراکنشی روی این حساب نیست.</AppText>
                </LCard>
              )}
              <AppText style={[LAPIS_TYPE.micro, { color: p.faint, textAlign: 'right', marginTop: 8, paddingHorizontal: 4 }]}>
                {`موجودی دقیق: ${hidden ? '••••' : formatTomanFromRial(account.balanceRial)} تومان`}
              </AppText>
            </View>
          </>
        )}

        <View style={{ paddingHorizontal: 16, marginTop: 22 }}>
          <LCard style={{ paddingVertical: 4 }}>
            <LRow icon={Coins} title="دارایی‌ها و ارزش‌گذاری" subtitle="طلا، ارز و سرمایه‌گذاری‌ها" chevron onPress={() => navigation.navigate('SettingsAssets')} divider />
            <LRow icon={LineChart} title="ارزها و قیمت‌ها" subtitle="منبع قیمت و هشدارها" chevron onPress={() => navigation.navigate('SettingsPrices')} />
          </LCard>
        </View>
      </ScrollView>
      <LStatusScrim />
    </View>
  );
}
