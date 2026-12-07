import React, { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, Lock } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { NightCanvas } from '../../../components/ui/NightCanvas';
import { PressScale } from '../../../components/ui/PressScale';
import { LButton, LCard, LChip, LHeader, LStatusScrim, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_RADIUS, LAPIS_TYPE } from '../../../theme/lapis';
import { useFinanceStore } from '../../../store/finance/store';
import { financialMonthTransactions } from '../../../engine/insights/monthPeriod';
import { exportTransactionCsv } from '../../../services/exports/exportTransactionCsv';
import { isGuestFingerprint } from '../../../database/seed/guestPreview';
import { addJalaliMonths, jalaliDayKey, toJalaliMonthYear } from '../../../utils/dates/jalali';
import { toPersianDigits } from '../../../utils/numbers/digits';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../app/navigation/types';

type Range = 'month' | 'last' | 'quarter' | 'year' | 'all';

const monthName = (iso: string) => toJalaliMonthYear(iso).split(' ')[0];

/** Pick a period and what goes in, then save a CSV that Excel and Google Sheets open. */
export function ExportScreen({ navigation }: { navigation: NativeStackNavigationProp<RootStackParamList> }) {
  const insets = useSafeAreaInsets();
  const { p } = useLapis();
  const snapshot = useFinanceStore(s => s.snapshot);
  const [range, setRange] = useState<Range>('month');
  const [notes, setNotes] = useState(true);
  const [busy, setBusy] = useState(false);
  const now = useMemo(() => new Date(), []);

  const ranges: { id: Range; label: string }[] = [
    { id: 'month', label: 'این ماه' },
    { id: 'last', label: monthName(addJalaliMonths(now.toISOString(), -1)) },
    { id: 'quarter', label: '۳ ماه اخیر' },
    { id: 'year', label: 'امسال' },
    { id: 'all', label: 'همه' },
  ];

  const rows = useMemo(() => {
    const own = snapshot.transactions.filter(tx => !isGuestFingerprint(tx.fingerprint, tx.id));
    const input = { transactions: own, settings: snapshot.settings };
    switch (range) {
      case 'month':
        return financialMonthTransactions(input, 0, now);
      case 'last':
        return financialMonthTransactions(input, -1, now);
      case 'quarter':
        return [0, -1, -2].flatMap(offset => financialMonthTransactions(input, offset, now));
      case 'year': {
        const year = jalaliDayKey(now).slice(0, 4);
        return own.filter(tx => jalaliDayKey(tx.transactionDate).startsWith(year));
      }
      default:
        return own;
    }
  }, [range, snapshot.transactions, snapshot.settings, now]);

  const kb = Math.max(1, Math.round((rows.length * (notes ? 190 : 170)) / 1024));
  const include = [
    { label: 'تاریخ، مبلغ و نوع', locked: true },
    { label: 'فروشنده و دسته', locked: true },
    { label: 'اسم حساب', locked: true },
    { label: 'یادداشت‌ها', locked: false },
  ];

  const save = async () => {
    setBusy(true);
    try {
      await exportTransactionCsv(rows, snapshot.accounts, { notes });
    } finally {
      setBusy(false);
    }
  };

  return (
    <NightCanvas>
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <LHeader title="خروجی گرفتن" onBack={() => navigation.goBack()} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 32 }}>
          <AppText style={[LAPIS_TYPE.kicker, { color: p.muted, textAlign: 'right', marginTop: 4, marginBottom: 8, paddingHorizontal: 6 }]}>بازه</AppText>
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
            {ranges.map(r => (
              <LChip key={r.id} label={r.label} selected={range === r.id} onPress={() => setRange(r.id)} />
            ))}
          </View>

          <AppText style={[LAPIS_TYPE.kicker, { color: p.muted, textAlign: 'right', marginBottom: 8, paddingHorizontal: 6 }]}>قالب</AppText>
          <LCard style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, borderWidth: 2, borderColor: p.lapis, marginBottom: 18 }}>
            <View style={{ width: 44, height: 44, borderRadius: LAPIS_RADIUS.tile, backgroundColor: p.positiveSoft, alignItems: 'center', justifyContent: 'center' }}>
              <AppText style={{ fontSize: 12, lineHeight: 18, color: p.positive, fontFamily: LAPIS_FONT.bold }}>CSV</AppText>
            </View>
            <View style={{ flex: 1 }}>
              <AppText style={[LAPIS_TYPE.label, { color: p.ink, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>جدول CSV</AppText>
              <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>اکسل و Google Sheets مستقیم بازش می‌کنن</AppText>
            </View>
            <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 6, borderColor: p.lapis }} />
          </LCard>

          <AppText style={[LAPIS_TYPE.kicker, { color: p.muted, textAlign: 'right', marginBottom: 8, paddingHorizontal: 6 }]}>چی توش باشه</AppText>
          <LCard style={{ paddingVertical: 2, paddingHorizontal: 14, marginBottom: 12 }}>
            {include.map((x, i) => {
              const on = x.locked || notes;
              return (
                <PressScale
                  key={x.label}
                  disabled={x.locked}
                  onPress={() => setNotes(v => !v)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on, disabled: x.locked }}
                  accessibilityLabel={x.label}
                  style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, minHeight: 52, borderTopWidth: i ? 1 : 0, borderColor: p.line }}>
                  <View
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 7,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: on ? (x.locked ? p.tile : p.lapis) : 'transparent',
                      borderWidth: on ? 0 : 2,
                      borderColor: p.line2,
                    }}>
                    {on ? <Check size={14} color={x.locked ? p.muted : '#FFFFFF'} strokeWidth={3} /> : null}
                  </View>
                  <AppText style={[LAPIS_TYPE.label, { flex: 1, color: x.locked ? p.text2 : p.ink, textAlign: 'right' }]}>{x.label}</AppText>
                </PressScale>
              );
            })}
          </LCard>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6, paddingHorizontal: 6, marginBottom: 20 }}>
            <Lock size={12} color={p.muted} />
            <AppText style={[LAPIS_TYPE.caption, { flex: 1, color: p.muted, textAlign: 'right' }]}>متن پیامک‌های بانک هیچ‌وقت توی خروجی نمی‌ره.</AppText>
          </View>

          <AppText style={[LAPIS_TYPE.label, { color: p.text2, textAlign: 'center', marginBottom: 10 }]}>
            {rows.length ? `${toPersianDigits(rows.length.toLocaleString('en-US')).replace(/,/g, '٬')} تراکنش — حدود ${toPersianDigits(kb)} کیلوبایت` : 'تو این بازه تراکنشی نیست'}
          </AppText>
          <LButton label={busy ? 'در حال ساخت…' : 'بساز و ذخیره کن'} disabled={busy || !rows.length} onPress={() => void save()} testID="export-save" />
        </ScrollView>
      </View>
      <LStatusScrim />
    </NightCanvas>
  );
}
