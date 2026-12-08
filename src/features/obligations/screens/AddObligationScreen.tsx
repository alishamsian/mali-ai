import { appAlert } from '../../../components/ui/AppAlert';
import React, { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  ArrowDownRight,
  ArrowUpLeft,
  Banknote,
  Car,
  Minus,
  Plus,
  Repeat,
  GraduationCap,
  HeartHandshake,
  Home,
  Landmark,
  ShieldCheck,
  ShoppingBag,
  Wifi,
} from 'lucide-react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { AppText } from '../../../components/ui/AppText';
import { PressScale } from '../../../components/ui/PressScale';
import { JalaliDateField } from '../../../components/ui/JalaliDateField';
import { AmountField } from '../../../components/ui/AmountInput';
import { t } from '../../../i18n';
import { useFinanceStore } from '../../../store/finance/store';
import { formatCompactToman, tomanToRial } from '../../../utils/currency/money';
import { LButton, LCard, LChip, LHeader, LStatusScrim, LSwitch, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_TYPE } from '../../../theme/lapis';
import { toEnglishDigits, toPersianDigits } from '../../../utils/numbers/digits';
import { isoForJalaliDayKey, jalaliDayKey, toJalaliLabel } from '../../../utils/dates/jalali';
import { installmentDueDate } from '../../../engine/obligations/schedule';
import { newObligationId } from '../format';
import type { RootStackParamList } from '../../../app/navigation/types';

type Kind = 'installment' | 'cheque' | 'debt';
type PayType = 'loan' | 'chqOut' | 'chqIn' | 'lent' | 'borrow' | 'sub';

/** The six things people add here, each mapped onto one stored kind and direction. */
const PAY_TYPES: { id: PayType; label: string; Icon: typeof Home; flow: 'in' | 'out'; who: string; whoHint: string }[] = [
  { id: 'loan', label: 'قسط وام', Icon: Landmark, flow: 'out', who: 'بانک یا فروشنده', whoHint: 'مثلاً بانک ملت' },
  { id: 'chqOut', label: 'چک صادره', Icon: Banknote, flow: 'out', who: 'در وجه', whoHint: 'مثلاً صاحب‌خانه' },
  { id: 'chqIn', label: 'چک دریافتی', Icon: Banknote, flow: 'in', who: 'از طرف', whoHint: 'مثلاً شرکت آرین' },
  { id: 'lent', label: 'قرض دادم', Icon: ArrowUpLeft, flow: 'in', who: 'به', whoHint: 'اسم شخص' },
  { id: 'borrow', label: 'قرض گرفتم', Icon: ArrowDownRight, flow: 'out', who: 'از', whoHint: 'اسم شخص' },
  { id: 'sub', label: 'اشتراک', Icon: Repeat, flow: 'out', who: 'سرویس', whoHint: 'مثلاً فیلیمو' },
];

function TextField({
  label,
  value,
  onChange,
  placeholder,
  numeric = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  numeric?: boolean;
}) {
  const { p } = useLapis();
  return (
    <View style={{ gap: 6 }}>
      <AppText style={[LAPIS_TYPE.caption, { color: p.text2, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>{label}</AppText>
      <TextInput
        value={numeric ? toPersianDigits(value) : value}
        onChangeText={v => onChange(numeric ? toEnglishDigits(v).replace(/\D/g, '') : v)}
        placeholder={placeholder}
        placeholderTextColor={p.faint}
        keyboardType={numeric ? 'number-pad' : 'default'}
        textAlign="right"
        accessibilityLabel={label}
        style={{ minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: p.line2, color: p.ink, paddingHorizontal: 14, backgroundColor: p.surface, fontFamily: LAPIS_FONT.medium, fontSize: 15 }}
      />
    </View>
  );
}

type Template = {
  key: string;
  Icon: typeof Home;
  kind: 'loan' | 'purchase';
  /** Repeats every month with no end. */
  recurring: boolean;
};

/** Common monthly obligations; picking one fills the form and leaves only the amount. */
const TEMPLATES: Template[] = [
  { key: 'rent', Icon: Home, kind: 'purchase', recurring: true },
  { key: 'loan', Icon: Landmark, kind: 'loan', recurring: false },
  { key: 'car', Icon: Car, kind: 'loan', recurring: false },
  { key: 'tuition', Icon: GraduationCap, kind: 'purchase', recurring: true },
  { key: 'insurance', Icon: ShieldCheck, kind: 'purchase', recurring: true },
  { key: 'internet', Icon: Wifi, kind: 'purchase', recurring: true },
  { key: 'charity', Icon: HeartHandshake, kind: 'purchase', recurring: true },
  { key: 'purchase', Icon: ShoppingBag, kind: 'purchase', recurring: false },
];


export function AddObligationScreen() {
  const insets = useSafeAreaInsets();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { p } = useLapis();
  const dict = t().obligations;
  const initialType = (useRoute().params as { type?: PayType } | undefined)?.type;
  const [type, setType] = useState<PayType>(initialType ?? 'loan');
  const [planKind, setPlanKind] = useState<'loan' | 'purchase'>('loan');
  const [title, setTitle] = useState('');
  const [party, setParty] = useState('');
  const [amount, setAmount] = useState('');
  const [count, setCount] = useState(12);
  const [bank, setBank] = useState('');
  const [sayad, setSayad] = useState('');
  const [hasDue, setHasDue] = useState(false);
  const [dueKey, setDueKey] = useState(() => jalaliDayKey(new Date()));
  const [template, setTemplate] = useState<string | null>(null);

  const meta = PAY_TYPES.find(x => x.id === type)!;
  const kind: Kind = type === 'loan' || type === 'sub' ? 'installment' : type === 'chqOut' || type === 'chqIn' ? 'cheque' : 'debt';
  const recurring = type === 'sub' || (type === 'loan' && template != null && TEMPLATES.find(x => x.key === template)?.recurring === true);
  const tone = meta.flow === 'in' ? p.positive : p.expense;

  const pickType = (id: PayType) => {
    setType(id);
    setTemplate(null);
    setPlanKind(id === 'sub' ? 'purchase' : 'loan');
  };

  const pickTemplate = (tpl: Template) => {
    setTemplate(tpl.key);
    setPlanKind(tpl.kind);
    setTitle(dict.templates[tpl.key as keyof typeof dict.templates]);
  };

  // What the schedule will look like, so a typo in the day or count shows before saving.
  const amountRial = tomanToRial(Number(amount) || 0);
  const first = isoForJalaliDayKey(dueKey);
  const scheduleText =
    kind !== 'installment'
      ? null
      : recurring
      ? 'هر ماه، تا وقتی لغوش کنی'
      : `جمع: ${amountRial ? formatCompactToman(amountRial * count) : '—'} — آخرین قسط ${toJalaliLabel(installmentDueDate({ firstDueDate: first }, count - 1))}`;
  const name = (kind === 'installment' ? title || party : party).trim();
  const preview =
    amountRial > 0
      ? `${meta.label}${name ? ` «${name}»` : ''} ${toJalaliLabel(first)} توی برنامه‌ت می‌شینه${kind === 'installment' && !recurring ? ` و ${toPersianDigits(count)} ماه ادامه داره` : ''}.`
      : 'مبلغ رو بنویس تا ببینی کِی توی برنامه می‌شینه.';

  const save = () => {
    const total = count;
    if (amountRial <= 0 || !name || (kind === 'installment' && !recurring && total <= 0)) {
      appAlert(dict.invalid);
      return;
    }
    const now = new Date().toISOString();
    const dueDate = first;
    const store = useFinanceStore.getState();
    if (kind === 'installment') {
      store.upsertInstallmentPlan({
        id: newObligationId('plan'),
        kind: planKind,
        title: name,
        lender: title.trim() && party.trim() ? party.trim() : undefined,
        installmentRial: amountRial,
        totalCount: recurring ? 1 : total,
        openEnded: recurring || undefined,
        firstDueDate: dueDate,
        payments: [],
        createdAt: now,
        updatedAt: now,
      });
    } else if (kind === 'cheque') {
      store.upsertCheque({
        id: newObligationId('chq'),
        direction: type === 'chqIn' ? 'received' : 'issued',
        amountRial,
        dueDate,
        counterparty: name,
        bankName: bank.trim() || undefined,
        sayadId: sayad || undefined,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      });
    } else {
      store.upsertDebt({
        id: newObligationId('debt'),
        person: name,
        direction: type === 'lent' ? 'lent' : 'borrowed',
        amountRial,
        date: now,
        dueDate: hasDue ? dueDate : undefined,
        note: title.trim() || undefined,
        settlements: [],
        createdAt: now,
        updatedAt: now,
      });
    }
    nav.goBack();
  };

  const kicker = (text: string) => (
    <AppText style={[LAPIS_TYPE.caption, { color: p.text2, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>{text}</AppText>
  );

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 32 }}>
        <LHeader title="پرداخت تازه" onBack={() => nav.goBack()} />
        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
            {PAY_TYPES.map(x => {
              const on = x.id === type;
              const hue = x.flow === 'in' ? p.positive : x.id === 'sub' ? p.lapisText : p.expense;
              const soft = x.flow === 'in' ? p.positiveSoft : x.id === 'sub' ? p.lapisSoft : p.expenseSoft;
              return (
                <PressScale
                  key={x.id}
                  onPress={() => pickType(x.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={x.label}
                  style={{ width: '31.6%', height: 80, borderRadius: 18, backgroundColor: p.surface, borderWidth: on ? 2 : 1, borderColor: on ? p.ink : p.line, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                  <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: soft, alignItems: 'center', justifyContent: 'center' }}>
                    <x.Icon size={17} color={hue} />
                  </View>
                  <AppText style={[LAPIS_TYPE.caption, { color: p.ink, fontFamily: LAPIS_FONT.semibold }]}>{x.label}</AppText>
                </PressScale>
              );
            })}
          </View>

          <LCard style={{ gap: 14 }}>
            {type === 'loan' ? (
              <>
                {kicker(dict.templatesTitle)}
                <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: -6 }}>
                  {TEMPLATES.filter(tpl => tpl.key !== 'internet').map(tpl => (
                    <LChip key={tpl.key} label={dict.templates[tpl.key as keyof typeof dict.templates]} selected={template === tpl.key} onPress={() => pickTemplate(tpl)} />
                  ))}
                </View>
              </>
            ) : null}
            {kind === 'installment' ? (
              <TextField label={dict.titleLabel} value={title} onChange={setTitle} placeholder={type === 'sub' ? 'مثلاً اینترنت یا فیلیمو' : dict.titlePlaceholder} />
            ) : null}
            <View style={{ gap: 6 }}>
              <AmountField label={type === 'loan' ? 'مبلغ هر قسط' : dict.amount} value={amount} onChangeValue={setAmount} />
              {amountRial > 0 ? (
                <AppText style={[LAPIS_TYPE.caption, { color: tone, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>
                  {meta.flow === 'in' ? 'پولی که میاد' : 'پولی که می‌ره'}
                </AppText>
              ) : null}
            </View>
            <TextField label={kind === 'installment' ? `${meta.who} (اختیاری)` : meta.who} value={party} onChange={setParty} placeholder={meta.whoHint} />
            {kind === 'cheque' ? (
              <>
                <TextField label={dict.bank} value={bank} onChange={setBank} />
                <TextField label={dict.sayad} value={sayad} onChange={v => setSayad(v.slice(0, 16))} numeric />
              </>
            ) : null}
          </LCard>

          <LCard style={{ gap: 14 }}>
            {kind === 'debt' ? (
              <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' }}>
                <AppText style={[LAPIS_TYPE.label, { color: p.ink, fontFamily: LAPIS_FONT.semibold }]}>{dict.hasDue}</AppText>
                <LSwitch value={hasDue} onChange={setHasDue} />
              </View>
            ) : null}
            {kind !== 'debt' || hasDue ? (
              <JalaliDateField label={kind === 'installment' ? dict.firstDue : dict.dueDate} value={dueKey} onChange={setDueKey} />
            ) : null}
            {kind === 'installment' ? (
              <View style={{ gap: 8 }}>
                {kicker('تکرار')}
                <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12 }}>
                  {!recurring ? (
                    <PressScale onPress={() => setCount(c => c + 1)} accessibilityRole="button" accessibilityLabel="بیشتر" style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: p.tile, alignItems: 'center', justifyContent: 'center' }}>
                      <Plus size={20} color={p.ink} />
                    </PressScale>
                  ) : null}
                  <View style={{ flex: 1, alignItems: 'center' }}>
                    <AppText style={[LAPIS_TYPE.heading, { color: p.ink }]}>{recurring ? 'هر ماه' : `${toPersianDigits(count)} قسط ماهانه`}</AppText>
                    {scheduleText ? <AppText style={[LAPIS_TYPE.micro, { color: p.muted, textAlign: 'center' }]}>{scheduleText}</AppText> : null}
                  </View>
                  {!recurring ? (
                    <PressScale onPress={() => setCount(c => Math.max(1, c - 1))} accessibilityRole="button" accessibilityLabel="کمتر" style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: p.tile, alignItems: 'center', justifyContent: 'center' }}>
                      <Minus size={20} color={p.ink} />
                    </PressScale>
                  ) : null}
                </View>
              </View>
            ) : null}
          </LCard>

          <View style={{ borderRadius: 18, backgroundColor: p.lapisSoft, padding: 12, flexDirection: 'row-reverse', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 44, height: 48, borderRadius: 12, backgroundColor: p.surface, alignItems: 'center', justifyContent: 'center' }}>
              <AppText style={[LAPIS_TYPE.micro, { color: p.expense, fontFamily: LAPIS_FONT.semibold }]}>{toJalaliLabel(first).split(' ')[1] ?? ''}</AppText>
              <AppText style={[LAPIS_TYPE.heading, { color: p.ink, lineHeight: 26 }]}>{toPersianDigits(dueKey.slice(8, 10).replace(/^0/, ''))}</AppText>
            </View>
            <AppText style={[LAPIS_TYPE.caption, { flex: 1, color: p.lapisText, textAlign: 'right' }]}>{preview}</AppText>
          </View>

          <LButton label={dict.save} onPress={save} testID="obligation-save" />
        </View>
      </ScrollView>
      <LStatusScrim />
    </View>
  );
}
