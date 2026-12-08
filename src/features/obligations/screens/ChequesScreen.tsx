import React, { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, BellRing, CalendarRange, FileText, Plus, ShieldCheck, type LucideIcon } from 'lucide-react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppText } from '../../../components/ui/AppText';
import { PressScale } from '../../../components/ui/PressScale';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { JalaliDateField } from '../../../components/ui/JalaliDateField';
import { appAlert } from '../../../components/ui/AppAlert';
import { BankEmblem } from '../../../components/banks/BankEmblem';
import { LButton, LCard, LHeader, LIconButton, LStatusScrim, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_RADIUS, LAPIS_TYPE } from '../../../theme/lapis';
import { useFinanceStore } from '../../../store/finance/store';
import { liquidBalanceRial } from '../../../engine/obligations/dues';
import { chequeDaysLeft, chequeSummary } from '../../../engine/obligations/cheques';
import { IRANIAN_BANK_CATALOG } from '../../banks/catalog';
import { chequeStatusLabel } from '../format';
import { formatCompactToman, formatTomanFromRial, rialToToman } from '../../../utils/currency/money';
import { tomanToPersianWords } from '../../../utils/numbers/persianWords';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { addJalaliMonths, isoForJalaliDayKey, jalaliDayKey, startOfJalaliMonth, toJalaliMonthYear } from '../../../utils/dates/jalali';
import { hapticSuccess } from '../../../utils/haptics';
import type { Cheque, ChequeStatus } from '../../../types/obligations';
import type { RootStackParamList } from '../../../app/navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Cheques'>;
type Tab = 'all' | 'issued' | 'received';

const TABS: { id: Tab; label: string }[] = [
  { id: 'all', label: 'همه' },
  { id: 'issued', label: 'صادره' },
  { id: 'received', label: 'دریافتی' },
];
const HORIZON = 30;

/** Free-text bank name on a cheque → catalog id, so the right logo shows. */
function bankIdFor(name?: string): string | undefined {
  if (!name) {
    return undefined;
  }
  const n = name.replace(/ي/g, 'ی').replace(/ك/g, 'ک');
  return IRANIAN_BANK_CATALOG.find(b => n.includes(b.nameFa.replace(/^بانک /, '')) || b.strongKeywords?.some(k => n.includes(k)))?.id;
}

const shortDate = (iso: string) => {
  const label = toJalaliMonthYear(iso);
  const day = toPersianDigits(jalaliDayKey(iso).slice(8, 10).replace(/^0/, ''));
  return `${day} ${label.split(' ')[0]}`;
};

/** Every paper cheque in one place: what must clear, what should come in, and whether the balance covers it. */
export function ChequesScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { p } = useLapis();
  const cheques = useFinanceStore(s => s.snapshot.cheques);
  const accounts = useFinanceStore(s => s.snapshot.accounts);
  const hidden = useFinanceStore(s => Boolean(s.snapshot.settings.hideBalances));
  const [tab, setTab] = useState<Tab>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [redate, setRedate] = useState<{ id: string; key: string } | null>(null);
  const now = useMemo(() => new Date(), []);
  const monthEnd = useMemo(() => new Date(new Date(addJalaliMonths(startOfJalaliMonth().toISOString(), 1)).getTime() - 1), []);
  const monthName = toJalaliMonthYear(now.toISOString()).split(' ')[0];
  const liquid = liquidBalanceRial(accounts);
  const summary = useMemo(() => chequeSummary(cheques, now, monthEnd, liquid, HORIZON), [cheques, now, monthEnd, liquid]);

  const list = useMemo(
    () =>
      cheques
        .filter(c => tab === 'all' || c.direction === tab)
        .sort((a, b) => {
          // Pending first by date, then the settled ones newest first.
          const pa = a.status === 'pending' ? 0 : 1;
          const pb = b.status === 'pending' ? 0 : 1;
          return pa - pb || (pa ? b.dueDate.localeCompare(a.dueDate) : a.dueDate.localeCompare(b.dueDate));
        }),
    [cheques, tab],
  );
  const marks = cheques
    .filter(c => c.status === 'pending')
    .map(c => ({ c, d: chequeDaysLeft(c, now) }))
    .filter(x => x.d >= 0 && x.d <= HORIZON);

  const store = () => useFinanceStore.getState();
  const setStatus = (id: string, status: ChequeStatus) => {
    store().setChequeStatus(id, status);
    setOpen(null);
    if (status === 'cleared') {
      hapticSuccess();
    }
  };
  const money = (rial: number) => (hidden ? '••••' : formatCompactToman(rial));

  const coverage = summary.coverage;
  const banner =
    coverage.kind === 'bounced'
      ? { tone: 'bad' as const, text: `چک ${coverage.cheque.counterparty} برگشتی ثبت شده — زودتر رفعش کن تا اعتبار چکی‌ت زرد نشه.` }
      : coverage.kind === 'short'
      ? { tone: 'warn' as const, text: `برای چک ${shortDate(coverage.cheque.dueDate)} (${coverage.cheque.counterparty}) حدود ${money(coverage.shortRial)} کم داری.` }
      : coverage.kind === 'covered'
      ? { tone: 'ok' as const, text: `با موجودی فعلی (${money(liquid)}) و به شرط وصول به‌موقع چک‌های دریافتی، چک‌های ${toPersianDigits(HORIZON)} روز آینده پوشش داده می‌شن.` }
      : null;

  const actionsFor = (c: Cheque): { label: string; kind: 'primary' | 'soft' | 'danger' | 'outline'; onPress: () => void }[] => {
    const remove = {
      label: 'حذف',
      kind: 'outline' as const,
      onPress: () =>
        appAlert('این چک حذف بشه؟', undefined, [
          { text: 'نه', style: 'cancel' },
          { text: 'حذف', style: 'destructive', onPress: () => store().deleteCheque(c.id) },
        ]),
    };
    if (c.status !== 'pending') {
      return [{ label: 'برگردون به انتظار', kind: 'soft', onPress: () => setStatus(c.id, 'pending') }, remove];
    }
    const redateAction = { label: 'تغییر تاریخ', kind: 'soft' as const, onPress: () => setRedate({ id: c.id, key: jalaliDayKey(c.dueDate) }) };
    return c.direction === 'issued'
      ? [
          { label: 'پاس شد', kind: 'primary', onPress: () => setStatus(c.id, 'cleared') },
          { label: 'برگشت خورد', kind: 'danger', onPress: () => setStatus(c.id, 'bounced') },
          redateAction,
          remove,
        ]
      : [
          { label: 'وصول شد', kind: 'primary', onPress: () => setStatus(c.id, 'cleared') },
          { label: 'برگشت خورد', kind: 'danger', onPress: () => setStatus(c.id, 'bounced') },
          { label: 'واگذار کردم', kind: 'soft', onPress: () => setStatus(c.id, 'endorsed') },
          redateAction,
          remove,
        ];
  };

  const statusLook = (c: Cheque) => {
    if (c.status === 'pending') {
      return { label: 'در انتظار', bg: p.warnSoft, fg: p.warn };
    }
    if (c.status === 'cleared') {
      return { label: c.direction === 'issued' ? 'پاس شد' : 'وصول شد', bg: p.positiveSoft, fg: p.positive };
    }
    if (c.status === 'bounced') {
      return { label: chequeStatusLabel(c.status), bg: p.expenseSoft, fg: p.expense };
    }
    return { label: chequeStatusLabel(c.status), bg: p.lapisSoft, fg: p.lapisText };
  };

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 28 }}>
        <LHeader
          title="چک‌ها"
          onBack={() => navigation.goBack()}
          end={<LIconButton icon={Plus} kind="primary" onPress={() => navigation.navigate('AddObligation', { type: 'chqOut' })} accessibilityLabel="چک تازه" testID="cheque-add" />}
        />
        {cheques.length === 0 ? (
          <ChequesIntro
            onOut={() => navigation.navigate('AddObligation', { type: 'chqOut' })}
            onIn={() => navigation.navigate('AddObligation', { type: 'chqIn' })}
          />
        ) : (
          <View style={{ paddingHorizontal: 16, gap: 12 }}>
            <View style={{ flexDirection: 'row-reverse', gap: 10 }}>
              <LCard style={{ flex: 1, gap: 2 }}>
                <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>{`باید پاس کنی — ${monthName}`}</AppText>
                <AppText style={[LAPIS_TYPE.heading, { color: p.expense, textAlign: 'right' }]}>{summary.toPayRial ? `−${money(summary.toPayRial)}` : '۰'}</AppText>
                <AppText style={[LAPIS_TYPE.micro, { color: p.faint, textAlign: 'right' }]}>{`${toPersianDigits(summary.toPay.length)} چک`}</AppText>
              </LCard>
              <LCard style={{ flex: 1, gap: 2 }}>
                <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>باید وصول بشه</AppText>
                <AppText style={[LAPIS_TYPE.heading, { color: p.positive, textAlign: 'right' }]}>{summary.toCollectRial ? `+${money(summary.toCollectRial)}` : '۰'}</AppText>
                <AppText style={[LAPIS_TYPE.micro, { color: p.faint, textAlign: 'right' }]}>{`${toPersianDigits(summary.toCollect.length)} چک`}</AppText>
              </LCard>
            </View>

            {banner ? (
              <View
                style={{
                  flexDirection: 'row-reverse',
                  alignItems: 'center',
                  gap: 10,
                  borderRadius: 16,
                  padding: 14,
                  backgroundColor: banner.tone === 'ok' ? p.positiveSoft : banner.tone === 'warn' ? p.warnSoft : p.expenseSoft,
                }}
                testID="cheque-coverage">
                {banner.tone === 'ok' ? <ShieldCheck size={19} color={p.positive} /> : <AlertTriangle size={19} color={banner.tone === 'warn' ? p.warn : p.expense} />}
                <AppText style={[LAPIS_TYPE.caption, { flex: 1, textAlign: 'right', color: banner.tone === 'ok' ? p.positive : banner.tone === 'warn' ? p.warn : p.expense, fontFamily: LAPIS_FONT.semibold }]}>
                  {banner.text}
                </AppText>
              </View>
            ) : null}

            <LCard style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}>
                <AppText style={[LAPIS_TYPE.label, { flex: 1, color: p.ink, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>{`${toPersianDigits(HORIZON)} روز آینده`}</AppText>
                <Legend color={p.expense} label="صادره" />
                <Legend color={p.positive} label="دریافتی" />
              </View>
              <View style={{ height: 44, justifyContent: 'center' }}>
                <View style={{ height: 4, borderRadius: 2, backgroundColor: p.tile }} />
                {marks.map(({ c, d }) => (
                  <View
                    key={c.id}
                    style={{
                      position: 'absolute',
                      right: `${(d / HORIZON) * 92 + 2}%`,
                      width: 12,
                      height: 12,
                      borderRadius: 6,
                      borderWidth: 2,
                      borderColor: p.surface,
                      backgroundColor: c.direction === 'issued' ? p.expense : p.positive,
                    }}
                  />
                ))}
              </View>
              <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between' }}>
                <AppText style={[LAPIS_TYPE.micro, { color: p.lapisText, fontFamily: LAPIS_FONT.semibold }]}>امروز</AppText>
                <AppText style={[LAPIS_TYPE.micro, { color: p.faint }]}>{shortDate(new Date(now.getTime() + HORIZON * 86_400_000).toISOString())}</AppText>
              </View>
            </LCard>

            <View style={{ flexDirection: 'row-reverse', borderRadius: 14, backgroundColor: p.tile, padding: 4 }}>
              {TABS.map(x => {
                const on = tab === x.id;
                return (
                  <PressScale
                    key={x.id}
                    onPress={() => setTab(x.id)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    style={{ flex: 1, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? p.surface : 'transparent' }}>
                    <AppText style={[LAPIS_TYPE.caption, { color: on ? p.ink : p.muted, fontFamily: LAPIS_FONT.semibold }]}>{x.label}</AppText>
                  </PressScale>
                );
              })}
            </View>

            {list.map(c => {
              const look = statusLook(c);
              const days = chequeDaysLeft(c, now);
              const pending = c.status === 'pending';
              const words = tomanToPersianWords(Math.round(rialToToman(c.amountRial)));
              const isOpen = open === c.id;
              return (
                <PressScale
                  key={c.id}
                  onPress={() => setOpen(isOpen ? null : c.id)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: isOpen }}
                  testID={`cheque-${c.id}`}
                  style={{
                    borderRadius: LAPIS_RADIUS.card,
                    backgroundColor: p.surface,
                    borderWidth: 1,
                    borderColor: isOpen ? p.line2 : p.line,
                    borderStyle: pending ? 'solid' : 'dashed',
                    padding: 14,
                    gap: 8,
                    opacity: pending ? 1 : 0.85,
                  }}>
                  <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}>
                    <BankEmblem bankId={bankIdFor(c.bankName)} size={34} />
                    <View style={{ flex: 1 }}>
                      <AppText style={[LAPIS_TYPE.caption, { alignSelf: 'stretch', textAlign: 'right', color: p.text2, fontFamily: LAPIS_FONT.semibold }]} numberOfLines={1}>
                        {c.bankName || 'بانک نامشخص'}
                      </AppText>
                      {c.sayadId ? (
                        <AppText style={[LAPIS_TYPE.micro, { alignSelf: 'stretch', textAlign: 'right', color: p.faint }]}>{`صیادی …${toPersianDigits(c.sayadId.slice(-4))}`}</AppText>
                      ) : null}
                    </View>
                    <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: look.bg }}>
                      <AppText style={[LAPIS_TYPE.micro, { color: look.fg, fontFamily: LAPIS_FONT.bold }]}>{look.label}</AppText>
                    </View>
                  </View>
                  <View style={{ height: 1, backgroundColor: p.line }} />
                  <AppText style={[LAPIS_TYPE.label, { alignSelf: 'stretch', textAlign: 'right', color: p.ink }]} numberOfLines={1}>
                    <AppText style={[LAPIS_TYPE.label, { color: p.muted }]}>{c.direction === 'issued' ? 'در وجه ' : 'از طرف '}</AppText>
                    {c.counterparty}
                  </AppText>
                  <View style={{ flexDirection: 'row-reverse', alignItems: 'baseline', gap: 6 }}>
                    <AppText style={[LAPIS_TYPE.heading, { color: c.direction === 'issued' ? p.expense : p.positive }]}>
                      {hidden ? '••••' : `${c.direction === 'issued' ? '−' : '+'}${formatTomanFromRial(c.amountRial)}`}
                    </AppText>
                    <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>تومان</AppText>
                  </View>
                  {words && !hidden ? <AppText style={[LAPIS_TYPE.micro, { alignSelf: 'stretch', textAlign: 'right', color: p.faint }]}>{words}</AppText> : null}
                  <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between' }}>
                    <AppText style={[LAPIS_TYPE.caption, { color: p.text2 }]}>{`سررسید ${shortDate(c.dueDate)}`}</AppText>
                    {pending ? (
                      <AppText style={[LAPIS_TYPE.caption, { color: days < 0 ? p.expense : days <= 10 ? p.warn : p.muted, fontFamily: LAPIS_FONT.semibold }]}>
                        {days < 0 ? `${toPersianDigits(-days)} روز گذشته` : days === 0 ? 'امروز' : `${toPersianDigits(days)} روز مونده`}
                      </AppText>
                    ) : null}
                  </View>
                  {isOpen ? (
                    <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                      {actionsFor(c).map(a => (
                        <LButton key={a.label} label={a.label} kind={a.kind} size="sm" onPress={a.onPress} />
                      ))}
                    </View>
                  ) : null}
                </PressScale>
              );
            })}

            <LCard style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: summary.bouncedCount ? p.warnSoft : p.positiveSoft }}>
                <ShieldCheck size={20} color={summary.bouncedCount ? p.warn : p.positive} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={[LAPIS_TYPE.label, { alignSelf: 'stretch', textAlign: 'right', color: p.ink, fontFamily: LAPIS_FONT.semibold }]}>
                  {`وضعیت اعتبار چکی: ${summary.bouncedCount ? 'نیاز به رفع' : 'سفید'}`}
                </AppText>
                <AppText style={[LAPIS_TYPE.caption, { alignSelf: 'stretch', textAlign: 'right', color: p.muted }]}>
                  {summary.bouncedCount
                    ? `${toPersianDigits(summary.bouncedCount)} چک برگشتی ثبت کردی — با رفعش اعتبارت سفید می‌مونه.`
                    : 'هیچ چک برگشتی ثبت نکردی — همین‌طور نگهش دار.'}
                </AppText>
                <AppText style={[LAPIS_TYPE.micro, { alignSelf: 'stretch', textAlign: 'right', color: p.faint, marginTop: 2 }]}>
                  بر اساس چیزهایی که این‌جا ثبت کردی؛ استعلام رسمی از سامانهٔ صیاد بانک مرکزیه.
                </AppText>
              </View>
            </LCard>
          </View>
        )}
      </ScrollView>

      <BottomSheet
        visible={!!redate}
        title="تاریخ تازهٔ سررسید"
        onClose={() => setRedate(null)}
        footer={
          <LButton
            label="ذخیره"
            onPress={() => {
              const c = cheques.find(x => x.id === redate?.id);
              if (c && redate) {
                store().upsertCheque({ ...c, dueDate: isoForJalaliDayKey(redate.key), updatedAt: new Date().toISOString() });
              }
              setRedate(null);
              setOpen(null);
            }}
          />
        }>
        {redate ? <JalaliDateField label="سررسید" value={redate.key} onChange={key => setRedate({ ...redate, key })} /> : null}
      </BottomSheet>
      <LStatusScrim />
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  const { p } = useLapis();
  return (
    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 4 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <AppText style={[LAPIS_TYPE.micro, { color: p.muted }]}>{label}</AppText>
    </View>
  );
}

/** First visit: a blank cheque, what the screen does for you, and the two ways in. */
function ChequesIntro({ onOut, onIn }: { onOut: () => void; onIn: () => void }) {
  const { p } = useLapis();
  const perks: { icon: LucideIcon; title: string; body: string; fg: string; bg: string }[] = [
    { icon: BellRing, title: 'یادآور سررسید', body: 'یه روز قبل و خود روز سررسید، ساعت ۹ صبح', fg: p.warn, bg: p.warnSoft },
    { icon: ShieldCheck, title: 'موجودی کافیه؟', body: 'با موجودی حساب‌هات مقایسه می‌کنیم و زود خبر می‌دیم', fg: p.positive, bg: p.positiveSoft },
    { icon: CalendarRange, title: 'تقویم چک‌ها', body: 'همهٔ سررسیدهای ۳۰ روز آینده روی یه خط', fg: p.lapisText, bg: p.lapisSoft },
  ];
  return (
    <View style={{ paddingHorizontal: 16, gap: 14, marginTop: 4 }}>
      <View style={{ alignItems: 'center', paddingVertical: 10 }}>
        <View
          style={{
            width: '86%',
            borderRadius: 18,
            borderWidth: 1.5,
            borderStyle: 'dashed',
            borderColor: p.line2,
            backgroundColor: p.surface,
            padding: 16,
            gap: 14,
            transform: [{ rotate: '-3deg' }],
          }}>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: p.lapisSoft, alignItems: 'center', justifyContent: 'center' }}>
              <FileText size={15} color={p.lapisText} />
            </View>
            <AppText style={[LAPIS_TYPE.label, { flex: 1, textAlign: 'right', color: p.muted, fontFamily: LAPIS_FONT.semibold }]}>بانک شما</AppText>
            <AppText style={[LAPIS_TYPE.micro, { color: p.faint }]}>صیادی ۱۴۰۵…۰۰۰۰</AppText>
          </View>
          <View style={{ height: 1, backgroundColor: p.line }} />
          <AppText style={[LAPIS_TYPE.heading, { textAlign: 'left', color: p.faint }]}>−۰٬۰۰۰٬۰۰۰</AppText>
        </View>
      </View>
      <View style={{ gap: 6 }}>
        <AppText style={[LAPIS_TYPE.title, { textAlign: 'center', color: p.ink }]}>چک‌هات رو یه جا داشته باش</AppText>
        <AppText style={[LAPIS_TYPE.body, { textAlign: 'center', color: p.text2, alignSelf: 'stretch' }]}>
          چه چکی که دادی، چه چکی که گرفتی؛ قبل از سررسید یادت می‌ندازیم و می‌گیم موجودیت کافیه یا نه.
        </AppText>
      </View>
      <LCard style={{ paddingVertical: 4 }}>
        {perks.map((x, i) => (
          <View key={x.title} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: p.line }}>
            <View style={{ width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: x.bg }}>
              <x.icon size={18} color={x.fg} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText style={[LAPIS_TYPE.label, { alignSelf: 'stretch', textAlign: 'right', color: p.ink, fontFamily: LAPIS_FONT.semibold }]}>{x.title}</AppText>
              <AppText style={[LAPIS_TYPE.caption, { alignSelf: 'stretch', textAlign: 'right', color: p.muted }]}>{x.body}</AppText>
            </View>
          </View>
        ))}
      </LCard>
      <View style={{ flexDirection: 'row-reverse', gap: 10 }}>
        <IntroChoice icon={ArrowUpRight} title="چکی که دادم" sub="صادره، با −" fg={p.expense} bg={p.expenseSoft} onPress={onOut} testID="cheques-empty-out" />
        <IntroChoice icon={ArrowDownLeft} title="چکی که گرفتم" sub="دریافتی، با +" fg={p.positive} bg={p.positiveSoft} onPress={onIn} testID="cheques-empty-in" />
      </View>
      <AppText style={[LAPIS_TYPE.micro, { textAlign: 'center', color: p.faint, alignSelf: 'stretch' }]}>
        چک‌ها روی گوشی خودت نگه داشته می‌شن؛ اگه وارد حساب شده باشی، نسخهٔ پشتیبانش تو فضای ابری پولت هم هست.
      </AppText>
    </View>
  );
}

function IntroChoice({ icon: Icon, title, sub, fg, bg, onPress, testID }: { icon: LucideIcon; title: string; sub: string; fg: string; bg: string; onPress: () => void; testID: string }) {
  const { p } = useLapis();
  return (
    <PressScale onPress={onPress} accessibilityRole="button" testID={testID} style={{ flex: 1 }}>
      <View style={{ borderRadius: LAPIS_RADIUS.card, backgroundColor: p.surface, borderWidth: 1, borderColor: p.line, padding: 14, gap: 8, alignItems: 'flex-end' }}>
        <View style={{ width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: bg }}>
          <Icon size={19} color={fg} />
        </View>
        <AppText style={[LAPIS_TYPE.label, { alignSelf: 'stretch', textAlign: 'right', color: p.ink, fontFamily: LAPIS_FONT.bold }]}>{title}</AppText>
        <AppText style={[LAPIS_TYPE.micro, { alignSelf: 'stretch', textAlign: 'right', color: p.muted }]}>{sub}</AppText>
      </View>
    </PressScale>
  );
}
