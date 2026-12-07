import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, CheckCheck, Landmark, Lock, MessageSquareWarning, Sparkles, Square, SquareCheck } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { NightCanvas } from '../../../components/ui/NightCanvas';
import { PressScale } from '../../../components/ui/PressScale';
import { TransactionRow } from '../../../components/lists/TransactionRow';
import {
  LAmount,
  LButton,
  LCard,
  LCardHeader,
  LChip,
  LHeader,
  LLink,
  LPill,
  LRow,
  LStatusScrim,
  LSwitch,
  useLapis,
} from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_ON_HERO, LAPIS_RADIUS, LAPIS_TYPE } from '../../../theme/lapis';
import { interpolate, t } from '../../../i18n';
import { formatTomanFromRial } from '../../../utils/currency/money';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { jalaliDayKey, jalaliDayLabel, toTimeLabel } from '../../../utils/dates/jalali';
import { hapticSuccess, hapticTap } from '../../../utils/haptics';
import { selectReviewItems, useFinanceStore } from '../../../store/finance/store';
import { appToast } from '../../../components/ui/AppAlert';
import { findCrossSourceCandidates } from '../../../engine/duplicate/crossSource';
import { isTransferLike } from '../../../engine/insights/analytics';
import { canConfirmReviewInBatch, reviewNeedsAccountCheck } from '../review/reviewAccounts';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../app/navigation/types';
import type { CategoryId, Transaction } from '../../../types/finance';

/** The suggestion first, then these; the full list is behind «بیشتر» (details screen). */
const QUICK_CATEGORIES: CategoryId[] = ['food', 'shopping', 'transport', 'bills'];
const UNDO_MS = 5000;

type Undo = { label: string; restore: () => void };

function reasonLabel(code: string, dict: ReturnType<typeof t>): string {
  if (code === 'bank_not_detected') {
    return dict.sms.reasonBankNotDetected;
  }
  if (code === 'PARSER_CONFLICT') {
    return dict.sms.reasonConflict;
  }
  if (code === 'NOT_IMPLEMENTED' || code === 'NEEDS_FIXTURES') {
    return dict.sms.reasonNotImplemented;
  }
  return dict.sms.reasonOther;
}

const shortBank = (name: string) => name.replace(/^بانک\s*/, '').trim();

/**
 * Bank SMS review, one message at a time: what the bank said, what we understood, a
 * category to file it under, then «تأیید و بعدی». Below it, what was filed on its own today.
 */
export function ReviewInboxScreen({
  navigation,
}: {
  navigation: NativeStackNavigationProp<RootStackParamList>;
}) {
  const insets = useSafeAreaInsets();
  const { p } = useLapis();
  const snapshot = useFinanceStore(s => s.snapshot);
  const confirm = useFinanceStore(s => s.confirmTransaction);
  const recategorize = useFinanceStore(s => s.recategorizeTransaction);
  const update = useFinanceStore(s => s.updateTransaction);
  const remove = useFinanceStore(s => s.deleteTransaction);
  const restoreDeleted = useFinanceStore(s => s.restoreDeletedTransactions);
  const dismiss = useFinanceStore(s => s.dismissUnknown);
  const restoreUnknown = useFinanceStore(s => s.restoreUnknown);
  const confirmBatch = useFinanceStore(s => s.confirmReviewBatch);
  const dict = t();
  const hidden = snapshot.settings.hideBalances;
  const { transactions, unknown } = useMemo(() => selectReviewItems(snapshot), [snapshot]);
  const manualTransactions = useMemo(
    () => snapshot.transactions.filter(tx => tx.source === 'manual'),
    [snapshot.transactions],
  );
  const accountName = useCallback(
    (id: string) => {
      const account = snapshot.accounts.find(a => a.id === id);
      if (!account) return dict.banks.generic;
      return account.cardLast4 ? `${account.name} •••• ${toPersianDigits(account.cardLast4)}` : account.name;
    },
    [snapshot.accounts, dict.banks.generic],
  );

  const [undo, setUndo] = useState<Undo | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const eligibleIds = useMemo(() => new Set(transactions
    .filter(tx => canConfirmReviewInBatch(snapshot.accounts, tx))
    .map(tx => tx.id)), [snapshot.accounts, transactions]);
  const selectedCount = selectedIds.filter(id => eligibleIds.has(id)).length;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const offerUndo = useCallback((next: Undo) => {
    if (timer.current) {
      clearTimeout(timer.current);
    }
    setUndo(next);
    timer.current = setTimeout(() => setUndo(null), UNDO_MS);
  }, []);
  useEffect(() => () => timer.current ? clearTimeout(timer.current) : undefined, []);

  /** Snapshot of the review fields so «برگرداندن» puts the item back exactly as it was. */
  const restoreRule = useFinanceStore(s => s.restoreMerchantRule);
  const restoreReview = useCallback(
    (txs: Transaction[]) => () => {
      for (const tx of txs) {
        update(tx.id, {
          categoryId: tx.categoryId,
          isConfirmed: tx.isConfirmed,
          needsReview: tx.needsReview,
          confidence: tx.confidence,
        });
      }
    },
    [update],
  );

  const onConfirm = useCallback(
    (tx: Transaction, categoryId?: CategoryId, remember = true) => {
      hapticSuccess();
      if (categoryId && categoryId !== tx.categoryId && remember) {
        // Also teaches a merchant rule, so the next SMS from here is filed automatically.
        const merchant = tx.merchant?.trim();
        const previousRule = merchant
          ? snapshot.rules.find(r => r.matcher === merchant)
          : undefined;
        recategorize(tx.id, categoryId);
        offerUndo({
          label: interpolate(dict.sms.recategorizedToast, { cat: dict.categories[categoryId] }),
          restore: () => {
            restoreReview([tx])();
            if (merchant) {
              restoreRule(merchant, previousRule);
            }
          },
        });
      } else {
        if (categoryId && categoryId !== tx.categoryId) {
          update(tx.id, { categoryId });
        }
        confirm(tx.id);
        offerUndo({ label: dict.sms.confirmedToast, restore: restoreReview([tx]) });
      }
    },
    [confirm, dict, offerUndo, recategorize, restoreReview, restoreRule, snapshot.rules, update],
  );

  const onDelete = useCallback(
    (tx: Transaction) => {
      hapticTap();
      const deleted = remove(tx.id);
      if (deleted.length) {
        offerUndo({
          label: dict.sms.deletedToast,
          restore: () => { if (!restoreDeleted(deleted)) appToast(dict.swipe.undoFailed); },
        });
      }
    },
    [dict.sms.deletedToast, dict.swipe.undoFailed, offerUndo, remove, restoreDeleted],
  );

  const onConfirmSelected = () => {
    const batch = confirmBatch(selectedIds);
    setSelectedIds([]);
    setSelecting(false);
    if (!batch.count) return;
    hapticSuccess();
    offerUndo({
      label: interpolate(dict.sms.allConfirmedToast, { n: toPersianDigits(batch.count) }),
      restore: () => { if (!batch.undo()) appToast(dict.swipe.undoFailed); },
    });
  };

  const seedForDev = useCallback(() => {
    const recent = [...snapshot.transactions]
      .filter(tx => tx.direction === 'out')
      .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate))
      .slice(0, 2);
    recent.forEach((tx, i) =>
      update(tx.id, { needsReview: true, isConfirmed: false, confidence: i === 0 ? 0.74 : 0.66 }),
    );
    // No fake SMS here: ingesting one clears the guest-preview sample data by design.
  }, [snapshot.transactions, update]);

  const money = useCallback((rial: number) => (hidden ? '••••' : formatTomanFromRial(rial)), [hidden]);

  const current = transactions[0];
  const [pick, setPick] = useState<{ id: string; cat: CategoryId } | null>(null);
  const [remember, setRemember] = useState(true);
  const chosen = current && pick?.id === current.id ? pick.cat : current?.categoryId;

  const todayKey = jalaliDayKey(new Date());
  const autoToday = useMemo(
    () =>
      snapshot.transactions
        .filter(tx => (tx.source === 'android_sms' || tx.source === 'ios_message_filter') && !tx.needsReview && jalaliDayKey(tx.transactionDate) === todayKey)
        .sort((x, y) => y.transactionDate.localeCompare(x.transactionDate))
        .slice(0, 5),
    [snapshot.transactions, todayKey],
  );
  const smsStats = useMemo(() => {
    const sms = snapshot.transactions.filter(tx => (tx.source === 'android_sms' || tx.source === 'ios_message_filter'));
    const sure = sms.filter(tx => tx.confidence >= 0.8).length;
    const banks = [...new Set(sms.map(tx => snapshot.accounts.find(a => a.id === tx.accountId)?.name).filter(Boolean) as string[])]
      .map(shortBank)
      .slice(0, 3);
    return { pct: sms.length ? Math.round((sure / sms.length) * 100) : 0, banks, total: sms.length };
  }, [snapshot.transactions, snapshot.accounts]);

  const focusCard = (tx: Transaction) => {
    const kind = isTransferLike(tx) ? 'transfer' : tx.direction === 'in' ? 'in' : 'out';
    const account = snapshot.accounts.find(a => a.id === tx.accountId);
    const bankName = account ? accountName(account.id) : dict.banks.generic;
    const letter = shortBank(account?.name ?? dict.banks.generic).charAt(0) || '؟';
    const conf = Math.round(Math.max(0, Math.min(1, tx.confidence)) * 100);
    const needsAccountCheck = reviewNeedsAccountCheck(snapshot.accounts, tx);
    const reason = needsAccountCheck
      ? dict.sms.reviewAccount
      : tx.type === 'unknown' || tx.confidence < 0.6
        ? dict.sms.reviewDetails
        : dict.sms.reviewFormat;
    const similar = findCrossSourceCandidates(manualTransactions, tx)[0];
    const chips = kind === 'out' ? [tx.categoryId, ...QUICK_CATEGORIES.filter(c => c !== tx.categoryId)].slice(0, 4) : [];
    const name = tx.merchant ?? dict.categories[tx.categoryId];
    const cat = chosen ?? tx.categoryId;
    const changing = cat !== tx.categoryId;
    return (
      <LCard style={{ marginHorizontal: 16, gap: 14 }} testID="review-focus">
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 40, height: 40, borderRadius: LAPIS_RADIUS.icon, backgroundColor: p.lapisSoft, alignItems: 'center', justifyContent: 'center' }}>
            <AppText style={{ fontSize: 17, lineHeight: 26, fontFamily: LAPIS_FONT.bold, color: p.lapis }}>{letter}</AppText>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText numberOfLines={1} style={[LAPIS_TYPE.label, { alignSelf: 'stretch', textAlign: 'right', color: p.ink, fontFamily: LAPIS_FONT.semibold }]}>{bankName}</AppText>
            <AppText numberOfLines={1} style={[LAPIS_TYPE.caption, { alignSelf: 'stretch', textAlign: 'right', color: p.muted }]}>
              {`${jalaliDayLabel(jalaliDayKey(tx.transactionDate))}، ساعت ${toTimeLabel(tx.transactionDate)}`}
            </AppText>
          </View>
          <LPill label={`مطمئن ${toPersianDigits(conf)}٪`} tone={conf >= 80 ? 'positive' : 'warn'} />
        </View>

        {tx.sourceSmsPreview ? (
          <View style={{ backgroundColor: p.tile, borderRadius: LAPIS_RADIUS.tile, padding: 12, gap: 8 }}>
            <AppText style={[LAPIS_TYPE.caption, { color: p.text2, textAlign: 'right', lineHeight: 22 }]}>{tx.sourceSmsPreview}</AppText>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
              <Lock size={12} color={p.muted} />
              <AppText style={[LAPIS_TYPE.micro, { color: p.muted }]}>متن پیامک از گوشیت بیرون نمی‌ره</AppText>
            </View>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row-reverse', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText numberOfLines={1} style={[LAPIS_TYPE.heading, { alignSelf: 'stretch', textAlign: 'right', color: p.ink }]}>{name}</AppText>
            <AppText style={[LAPIS_TYPE.caption, { color: needsAccountCheck ? p.warn : p.muted, textAlign: 'right' }]}>{reason}</AppText>
          </View>
          <LAmount text={money(tx.amountRial)} flow={kind} size="figure" />
        </View>

        {chips.length ? (
          <View style={{ gap: 8 }}>
            <AppText style={[LAPIS_TYPE.kicker, { color: p.muted, textAlign: 'right' }]}>دسته</AppText>
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
              {chips.map((c, i) => (
                <LChip
                  key={c}
                  label={i === 0 ? `${dict.categories[c]} · ${dict.sms.suggested}` : dict.categories[c]}
                  icon={i === 0 ? Sparkles : undefined}
                  selected={cat === c}
                  onPress={() => setPick({ id: tx.id, cat: c })}
                />
              ))}
              <LChip label={dict.sms.moreCategories} onPress={() => navigation.navigate('TransactionDetails', { id: tx.id })} />
            </View>
          </View>
        ) : null}

        {changing && tx.merchant ? (
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}>
            <AppText style={[LAPIS_TYPE.caption, { flex: 1, color: p.text2, textAlign: 'right' }]}>
              {`از این به بعد «${tx.merchant}» رو ${dict.categories[cat]} بدون`}
            </AppText>
            <LSwitch value={remember} onChange={setRemember} accessibilityLabel="به خاطر بسپار" />
          </View>
        ) : null}

        {similar ? (
          <PressScale accessibilityRole="button" onPress={() => navigation.navigate('TransactionDetails', { id: similar.id })}>
            <AppText style={[LAPIS_TYPE.caption, { color: p.warn, textAlign: 'right' }]}>
              {interpolate(dict.sms.similarEntry, { date: jalaliDayLabel(jalaliDayKey(similar.transactionDate)) })}
            </AppText>
          </PressScale>
        ) : null}

        <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
          <LButton
            label="تأیید و بعدی"
            icon={Check}
            size="md"
            style={{ flex: 1 }}
            onPress={() => {
              onConfirm(tx, changing ? cat : undefined, remember);
              setPick(null);
            }}
            accessibilityLabel={`${dict.sms.confirm}: ${tx.merchant ?? ''} ${dict.categories[cat]}`}
          />
          <LButton label="مالی نیست" kind="outline" size="md" onPress={() => onDelete(tx)} accessibilityLabel={dict.transactions.delete} />
        </View>
        <View style={{ alignItems: 'center' }}>
          <LLink label={dict.sms.inspectReview} onPress={() => navigation.navigate('TransactionDetails', { id: tx.id })} />
        </View>
      </LCard>
    );
  };

  const selectList = (
    <LCard style={{ marginHorizontal: 16, paddingVertical: 4 }}>
      {transactions
        .filter(tx => eligibleIds.has(tx.id))
        .map((tx, i) => {
          const checked = selectedIds.includes(tx.id);
          const name = tx.merchant ?? dict.categories[tx.categoryId];
          const Box = checked ? SquareCheck : Square;
          return (
            <PressScale
              key={tx.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
              accessibilityLabel={interpolate(dict.sms.selectItem, { name })}
              onPress={() =>
                setSelectedIds(previous => (previous.includes(tx.id) ? previous.filter(id => id !== tx.id) : [...previous, tx.id]))
              }
              style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, minHeight: 56, borderTopWidth: i ? 1 : 0, borderColor: p.line }}>
              <Box size={22} color={checked ? p.lapis : p.faint} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText numberOfLines={1} style={[LAPIS_TYPE.label, { alignSelf: 'stretch', textAlign: 'right', color: p.ink, fontFamily: LAPIS_FONT.semibold }]}>{name}</AppText>
                <AppText numberOfLines={1} style={[LAPIS_TYPE.caption, { alignSelf: 'stretch', textAlign: 'right', color: p.muted }]}>
                  {`${dict.categories[tx.categoryId]} — ${accountName(tx.accountId)}`}
                </AppText>
              </View>
              <LAmount text={money(tx.amountRial)} flow={tx.direction === 'in' ? 'in' : 'out'} />
            </PressScale>
          );
        })}
    </LCard>
  );

  const queueBar =
    transactions.length > 0 && (eligibleIds.size > 1 || selecting) ? (
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 16, marginBottom: 10 }}>
        <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>
          {selecting ? dict.sms.selectForBatch : interpolate(dict.sms.reviewCount, { n: toPersianDigits(transactions.length) })}
        </AppText>
        <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
          {selecting ? (
            <LButton label={dict.common.cancel} kind="ghost" size="sm" onPress={() => { setSelecting(false); setSelectedIds([]); }} />
          ) : null}
          <LButton
            label={selecting ? interpolate(dict.sms.confirmSelected, { n: toPersianDigits(selectedCount) }) : dict.sms.chooseReviewItems}
            kind={selecting ? 'primary' : 'soft'}
            size="sm"
            icon={selecting ? CheckCheck : undefined}
            disabled={selecting && selectedCount === 0}
            onPress={selecting ? onConfirmSelected : () => setSelecting(true)}
          />
        </View>
      </View>
    ) : null;

  const doneCard = (
    <LCard style={{ marginHorizontal: 16, alignItems: 'center', paddingVertical: 24, gap: 6 }} testID="review-done">
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: p.positiveSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 6 }}>
        <Check size={26} color={p.positive} strokeWidth={2.6} />
      </View>
      <AppText style={[LAPIS_TYPE.heading, { color: p.ink }]}>همه رو بررسی کردی</AppText>
      <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'center', paddingHorizontal: 12 }]}>
        {autoToday.length
          ? `امروز ${toPersianDigits(autoToday.length)} تراکنش خودکار از پیامک ثبت شد.`
          : dict.sms.allDoneBody}
      </AppText>
      {__DEV__ ? <LLink label={dict.sms.devSeed} onPress={seedForDev} /> : null}
    </LCard>
  );

  return (
    <NightCanvas>
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <LHeader
          title="پیامک‌های بانکی"
          onBack={() => navigation.goBack()}
          end={transactions.length ? <LPill label={`${toPersianDigits(transactions.length)} مانده`} tone="warn" style={{ alignSelf: 'center' }} /> : null}
        />
        <ScrollView contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + 96 }}>
          {queueBar}
          {selecting ? selectList : current ? focusCard(current) : doneCard}

          {unknown.length ? (
            <LCard style={{ marginHorizontal: 16, marginTop: 12 }}>
              <LCardHeader title={dict.sms.unknownTitle} />
              {unknown.map((u, i) => (
                <View key={u.id} style={{ paddingVertical: 10, gap: 8, borderTopWidth: i ? 1 : 0, borderColor: p.line }}>
                  <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}>
                    <MessageSquareWarning size={18} color={p.warn} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <AppText numberOfLines={1} style={[LAPIS_TYPE.label, { alignSelf: 'stretch', textAlign: 'right', color: p.ink, fontFamily: LAPIS_FONT.semibold }]}>{u.sender}</AppText>
                      <AppText numberOfLines={1} style={[LAPIS_TYPE.caption, { alignSelf: 'stretch', textAlign: 'right', color: p.muted }]}>
                        {`${reasonLabel(u.failureReason, dict)} — ${jalaliDayLabel(jalaliDayKey(u.receivedAt))}`}
                      </AppText>
                    </View>
                  </View>
                  {__DEV__ && u.sanitizedMessage ? (
                    <AppText numberOfLines={2} style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>{u.sanitizedMessage}</AppText>
                  ) : null}
                  <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
                    <LButton
                      label={dict.sms.recordUnknownManually}
                      kind="soft"
                      size="sm"
                      onPress={() => navigation.navigate('AddTransaction', { mode: 'expense', dayKey: jalaliDayKey(u.receivedAt) })}
                    />
                    <LButton
                      label={dict.sms.ignore}
                      kind="ghost"
                      size="sm"
                      onPress={() => {
                        hapticTap();
                        dismiss(u.id);
                        offerUndo({ label: dict.sms.ignoredToast, restore: () => restoreUnknown(u) });
                      }}
                    />
                  </View>
                </View>
              ))}
            </LCard>
          ) : null}

          {autoToday.length ? (
            <LCard style={{ marginHorizontal: 16, marginTop: 12, paddingBottom: 4 }}>
              <LCardHeader title="خودکار ثبت شد" end={<AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>امروز</AppText>} />
              {autoToday.map((tx, i) => (
                <TransactionRow
                  key={tx.id}
                  tx={tx}
                  compact
                  grouped
                  showDate={false}
                  isLast={i === autoToday.length - 1}
                  onPress={() => navigation.navigate('TransactionDetails', { id: tx.id })}
                />
              ))}
            </LCard>
          ) : null}

          <LCard style={{ marginHorizontal: 16, marginTop: 12, paddingVertical: 4 }}>
            <LRow
              icon={Landmark}
              tone="brand"
              title="بانک‌ها و فرستنده‌ها"
              subtitle={
                smsStats.total
                  ? `${smsStats.banks.join('، ')} — ${toPersianDigits(smsStats.pct)}٪ خودکار تشخیص`
                  : 'سرشماره‌های بانکی که پیامک‌هاشون خونده می‌شه'
              }
              chevron
              onPress={() => navigation.navigate('SmsSetup')}
            />
          </LCard>
        </ScrollView>

        {undo ? (
          <View style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 16 }} pointerEvents="box-none">
            <View
              accessibilityLiveRegion="polite"
              style={{ minHeight: 52, borderRadius: LAPIS_RADIUS.control, paddingHorizontal: 16, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 12, backgroundColor: p.ink }}>
              <AppText numberOfLines={1} style={[LAPIS_TYPE.label, { flex: 1, textAlign: 'right', color: p.onInk, fontFamily: LAPIS_FONT.semibold }]}>{undo.label}</AppText>
              <PressScale
                onPress={() => {
                  undo.restore();
                  setUndo(null);
                }}
                hitSlop={10}>
                <AppText style={[LAPIS_TYPE.label, { color: LAPIS_ON_HERO.periwinkle, fontFamily: LAPIS_FONT.bold }]}>{dict.sms.undo}</AppText>
              </PressScale>
            </View>
          </View>
        ) : null}
      </View>
      <LStatusScrim />
    </NightCanvas>
  );
}
