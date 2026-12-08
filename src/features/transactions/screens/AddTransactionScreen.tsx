import { appAlert } from '../../../components/ui/AppAlert';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Mic,
  X,
} from 'lucide-react-native';
import { NightCanvas } from '../../../components/ui/NightCanvas';
import { AppText } from '../../../components/ui/AppText';
import { GlassPanel } from '../../../components/ui/GlassPanel';
import { PressScale } from '../../../components/ui/PressScale';
import { AlertBanner } from '../../../components/ui/AlertBanner';
import { Badge } from '../../../components/ui/Badge';
import { useAppTheme } from '../../../theme/ThemeBridge';
import { theme } from '../../../theme';
import { AmountKeypad } from '../components/AmountKeypad';
import { AmountInput } from '../../../components/ui/AmountInput';
import { LSwitch } from '../../../components/lapis/Lapis';
import { interpolate, t } from '../../../i18n';
import { findSmsDuplicateOf, useFinanceStore } from '../../../store/finance/store';
import { formatTomanFromRial, formatTomanLabel, tomanToRial } from '../../../utils/currency/money';
import { parseIntegerAmount, toPersianDigits } from '../../../utils/numbers/digits';
import { tomanToPersianWords } from '../../../utils/numbers/persianWords';
import {
  isoForJalaliDayKey,
  jalaliDayKey,
  jalaliDayLabel,
  shiftJalaliDayKey,
  todayJalaliKey,
  toJalaliLabel,
} from '../../../utils/dates/jalali';
import { categorize } from '../../../engine/category/engine';
import { buildFingerprint } from '../../../engine/duplicate/fingerprint';
import { findTransferSmsMatch, isTransferAccount } from '../../../engine/transfer/manual';
import { hapticSuccess, hapticWarn } from '../../../utils/haptics';
import { AccountPickerField } from '../../accounts/components/AccountPickerField';
import { CategoryPickerField } from '../components/CategoryPickerField';
import { orderedExpenseCategories } from '../../categories/categoryLook';
import { INCOME_SOURCE_IDS, type IncomeSourceId } from '../../../constants/incomeSources';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import type { CategoryId, Transaction, TransactionType } from '../../../types/finance';
import type { RootStackParamList } from '../../../app/navigation/types';

type Mode = 'expense' | 'income' | 'transfer' | 'receipt';

/** Keypad (4 rows) + save button + paddings; the scroll area keeps clear of it. */
const FOOTER_HEIGHT = 330;
/** A typical Shetab card-to-card fee; the user can change it per transfer. */
const DEFAULT_TRANSFER_FEE_TOMAN = 12_000;
/** Shown as one-tap chips; the full list stays in «جزئیات بیشتر». */
const QUICK_CATEGORIES: CategoryId[] = ['food', 'shopping', 'transport', 'bills'];

function recentMerchants(transactions: Transaction[], limit = 6): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const sorted = [...transactions].sort((a, b) =>
    b.transactionDate.localeCompare(a.transactionDate),
  );
  for (const tx of sorted) {
    const name = tx.merchant?.trim();
    if (!name || seen.has(name)) {
      continue;
    }
    seen.add(name);
    result.push(name);
    if (result.length >= limit) {
      break;
    }
  }
  return result;
}

export function AddTransactionScreen({
  navigation,
  route,
}: {
  navigation: NativeStackNavigationProp<RootStackParamList>;
  route: RouteProp<RootStackParamList, 'AddTransaction'>;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();

  const snapshot = useFinanceStore(s => s.snapshot);
  const add = useFinanceStore(s => s.addTransaction);
  const saveTransfer = useFinanceStore(s => s.saveManualTransfer);
  const remove = useFinanceStore(s => s.deleteTransaction);
  const upsertAccount = useFinanceStore(s => s.upsertAccount);
  const dict = t();

  const editingId = route.params?.editTransferId;
  const editing = editingId ? snapshot.transfers.find(transfer => transfer.id === editingId) : undefined;
  const original = editing
    ? snapshot.transactions.find(tx => tx.id === editing.outboundTransactionId)
    : undefined;
  const originalAmount = original ? String(Math.trunc(original.amountRial / 10)) : undefined;
  const isReceipt = route.params?.mode === 'receipt';
  const initialMode = editingId ? 'transfer' : route.params?.mode ?? 'expense';
  const [mode, setMode] = useState<Mode>(initialMode === 'receipt' ? 'expense' : initialMode);
  const [merchant, setMerchant] = useState(original?.merchant ?? route.params?.merchant ?? '');
  const [amount, setAmount] = useState(
    originalAmount ?? (route.params?.amountToman ? String(route.params.amountToman) : ''),
  );
  const [notes, setNotes] = useState(original?.notes ?? route.params?.notes ?? '');
  const [dayKey, setDayKey] = useState(original ? jalaliDayKey(original.transactionDate) : route.params?.dayKey ?? todayJalaliKey());
  const [formError, setFormError] = useState<string | null>(null);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [autoSuggested, setAutoSuggested] = useState(false);
  const [incomeSource, setIncomeSource] = useState<IncomeSourceId>('salary');
  const [showDetails, setShowDetails] = useState(isReceipt);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [feeOn, setFeeOn] = useState(false);
  const [feeDigits, setFeeDigits] = useState(String(DEFAULT_TRANSFER_FEE_TOMAN));
  const feeId = useRef<string | null>(null);
  const submitted = useRef(false);

  // Sample accounts must never own a real transaction.
  const realAccounts = useMemo(() => snapshot.accounts.filter(a => !a.id.startsWith('guest_')), [snapshot.accounts]);
  const liquidAccounts = useMemo(() => realAccounts.filter(isTransferAccount), [realAccounts]);

  const [accountId, setAccountId] = useState(() => {
    if (editing) return editing.sourceAccountId;
    const def = snapshot.settings.defaultAccountId;
    if (def && realAccounts.some(a => a.id === def)) {
      return def;
    }
    return realAccounts[0]?.id ?? 'acc_cash';
  });
  const [toAccountId, setToAccountId] = useState(() => {
    if (editing) return editing.destinationAccountId;
    return liquidAccounts.find(a => a.id !== accountId)?.id ?? accountId;
  });
  const [categoryId, setCategoryId] = useState<CategoryId>(
    initialMode === 'income' ? 'income' : 'food',
  );

  const regularAccounts = liquidAccounts.length > 0 ? liquidAccounts : realAccounts;
  const usableAccounts = mode === 'transfer' ? liquidAccounts : regularAccounts;

  const amountToman = parseIntegerAmount(amount);
  const amountWords = tomanToPersianWords(amountToman);
  const todayKey = todayJalaliKey();
  const yesterdayKey = shiftJalaliDayKey(todayKey, -1);
  const isCustomDay = dayKey !== todayKey;

  const tone = mode === 'income' ? colors.income : colors.text;

  const saveLabel =
    editingId ? dict.add.saveTransferEdit : mode === 'income'
      ? dict.add.saveIncome
      : mode === 'transfer'
      ? dict.add.saveTransfer
      : dict.add.saveExpense;

  const merchantSuggestions = useMemo(
    () => recentMerchants(snapshot.transactions),
    [snapshot.transactions],
  );

  const modes = useMemo(
    () =>
      [
        { id: 'expense' as const, label: dict.add.expense },
        { id: 'income' as const, label: dict.add.income },
        { id: 'transfer' as const, label: dict.add.transfer },
      ] as const,
    [dict],
  );

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, e => {
      setKeyboardInset(e.endCoordinates.height);
    });
    const hide = Keyboard.addListener(hideEvent, () => {
      setKeyboardInset(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    if (mode === 'income') {
      setCategoryId('income');
      setAutoSuggested(false);
      return;
    }
    if (mode === 'transfer') {
      setAutoSuggested(false);
      return;
    }
    // Coming back from income/transfer must not leave an expense filed as «درآمد».
    if (categoryId === 'income' || categoryId === 'transfer') {
      setCategoryId('food');
    }
    if (categoryTouched) {
      return;
    }
    const suggested = categorize({
      merchant,
      description: notes,
      type: 'purchase',
      userRules: snapshot.rules,
    });
    if (suggested !== 'other' && suggested !== 'income' && suggested !== 'transfer') {
      setCategoryId(suggested);
      setAutoSuggested(true);
    } else {
      setAutoSuggested(false);
    }
  }, [merchant, mode, notes, snapshot.rules, categoryTouched, categoryId]);

  useEffect(() => {
    if (mode === 'transfer' && !editingId && !usableAccounts.some(a => a.id === accountId) && usableAccounts[0]) {
      setAccountId(usableAccounts[0].id);
      return;
    }
    if (mode === 'transfer' && !editingId && (
      toAccountId === accountId || !usableAccounts.some(a => a.id === toAccountId)
    )) {
      const alt = usableAccounts.find(a => a.id !== accountId);
      if (alt) {
        setToAccountId(alt.id);
      }
    }
  }, [accountId, editingId, mode, toAccountId, usableAccounts]);

  /** The bank's card-to-card fee is a real expense on the source account, not part of the transfer. */
  const recordTransferFee = (sourceAccountId: string, transactionDate: string): string | null => {
    const feeRial = feeOn ? tomanToRial(parseIntegerAmount(feeDigits) ?? 0) : 0;
    if (feeRial <= 0) {
      return null;
    }
    const at = new Date().toISOString();
    const id = `fee_${Date.now()}_${sourceAccountId}`;
    const ok = useFinanceStore.getState().addTransaction(
      {
        id,
        userId: snapshot.profile.id,
        accountId: sourceAccountId,
        type: 'fee',
        direction: 'out',
        categoryId: 'fee',
        amountRial: feeRial,
        currency: 'IRR',
        merchant: 'کارمزد کارت به کارت',
        transactionDate,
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
    return ok ? id : null;
  };

  const clearError = () => {
    if (formError) {
      setFormError(null);
    }
  };

  const onAmountChange = (next: string) => {
    clearError();
    setAmount(next);
  };

  const account = usableAccounts.find(a => a.id === accountId);
  const destination = mode === 'transfer' ? usableAccounts.find(a => a.id === toAccountId) : undefined;
  const amountRialPreview = original && amount === originalAmount ? original.amountRial : tomanToRial(amountToman ?? 0);
  const displayCurrency = amountRialPreview % 10 === 0 ? 'IRT' : 'IRR';
  const hasAmount = amountRialPreview > 0;
  const balanceAfterRial = account
    ? account.balanceRial + (mode === 'income' ? amountRialPreview : -amountRialPreview)
    : null;

  const resetForm = () => {
    submitted.current = false;
    setSavedId(null);
    setAmount('');
    setMerchant('');
    setNotes('');
    setCategoryTouched(false);
  };

  const undoSave = () => {
    try {
      if (savedId && !remove(savedId).length &&
        useFinanceStore.getState().snapshot.transactions.some(tx => tx.id === savedId)) {
        appAlert(dict.swipe.undoFailed);
        return;
      }
      if (feeId.current) {
        remove(feeId.current);
        feeId.current = null;
      }
      submitted.current = false;
      setSavedId(null);
    } catch {
      appAlert(dict.add.saveFailed);
    }
  };

  const save = () => {
    if (submitted.current) return;
    const toman = parseIntegerAmount(amount) || 0;
    if (!toman && !(original && amount === originalAmount && original.amountRial > 0)) {
      hapticWarn();
      setFormError(dict.add.needAmount);
      return;
    }
    const savedAt = new Date();
    const txDate = original && dayKey === jalaliDayKey(original.transactionDate)
      ? original.transactionDate
      : dayKey === jalaliDayKey(savedAt) ? savedAt.toISOString() : isoForJalaliDayKey(dayKey);
    const warnDuplicate = (duplicate: Transaction, commit: () => void) => {
      hapticWarn();
      appAlert(dict.add.duplicateTitle, interpolate(dict.add.duplicateBody, {
        amount: formatTomanFromRial(duplicate.amountRial),
        date: toJalaliLabel(duplicate.transactionDate),
      }), [
        { text: dict.common.cancel, style: 'cancel' },
        { text: dict.add.saveAnyway, onPress: commit },
      ]);
    };
    const finishSave = (id: string) => {
      hapticSuccess();
      Keyboard.dismiss();
      if (editingId) navigation.goBack();
      else setSavedId(id);
    };
    if (mode === 'transfer') {
      const draft = {
        sourceAccountId: accountId,
        destinationAccountId: toAccountId,
        amountRial: amountRialPreview,
        transactionDate: txDate,
        notes,
        merchant,
      };
      const commit = () => {
        if (submitted.current) return;
        submitted.current = true;
        try {
          const result = saveTransfer(draft, editingId);
          if (result.ok) {
            feeId.current = editingId ? null : recordTransferFee(draft.sourceAccountId, draft.transactionDate);
            finishSave(result.transactionId);
            return;
          }
          const errors = {
            account: dict.add.transferNeedsAccounts,
            'same-account': dict.add.sameAccount,
            date: dict.add.transferFutureDate,
            amount: dict.add.invalidAmount,
            missing: dict.add.transferUnavailable,
          };
          setFormError(errors[result.error]);
        } catch {
          setFormError(dict.add.saveFailed);
        }
        hapticWarn();
        submitted.current = false;
      };
      const duplicate = editingId ? undefined : findTransferSmsMatch(snapshot.transactions, draft);
      if (duplicate) warnDuplicate(duplicate, commit);
      else commit();
      return;
    }
    if (snapshot.settings.guestPreviewActive) {
      useFinanceStore.getState().dismissGuestPreview();
    }
    // No account yet (fresh install, SMS not connected): create a real cash wallet rather
    // than filing the entry under a demo id that startup cleanup would delete.
    let targetAccountId = accountId;
    if (!usableAccounts.some(a => a.id === accountId)) {
      const now = new Date().toISOString();
      targetAccountId = `acc_wallet_${Date.now()}`;
      upsertAccount({
        id: targetAccountId,
        userId: snapshot.profile.id,
        kind: 'cash',
        bankId: 'cash',
        name: dict.add.walletName,
        balanceRial: 0,
        transactionCount: 0,
        createdAt: now,
        updatedAt: now,
        assetClass: 'cash',
        liquidity: 'high',
      });
      setAccountId(targetAccountId);
    }
    if (!targetAccountId) {
      hapticWarn();
      setFormError(dict.add.needAccount);
      return;
    }
    const amountRial = tomanToRial(toman);
    const isIncome = mode === 'income';
    const type: TransactionType = isIncome ? 'deposit' : 'purchase';
    const direction = isIncome ? 'in' : 'out';
    const resolvedCategory: CategoryId = isIncome ? 'income' : categoryId;

    const resolvedMerchant = isIncome
      ? dict.add.incomeSources[incomeSource]
      : merchant.trim() || undefined;

    const tx: Transaction = {
      id: `tx_${Date.now()}`,
      userId: snapshot.profile.id,
      accountId: targetAccountId,
      type,
      direction,
      amountRial,
      currency: 'IRR' as const,
      merchant: resolvedMerchant,
      notes: notes.trim() || undefined,
      categoryId: resolvedCategory,
      transactionDate: txDate,
      source: 'manual' as const,
      fingerprint: buildFingerprint({
        userId: snapshot.profile.id,
        type,
        amountRial,
        date: txDate,
        source: 'manual',
        normalizedText: `${resolvedMerchant ?? ''}:${targetAccountId}:${direction}`,
      }),
      confidence: 1,
      isConfirmed: true,
      needsReview: false,
      createdAt: savedAt.toISOString(),
      updatedAt: savedAt.toISOString(),
    };
    const commit = () => {
      if (submitted.current) return;
      submitted.current = true;
      try {
        if (add(tx, { allowDuplicate: true })) {
          finishSave(tx.id);
          return;
        }
      } catch {
        // A failed write can be retried with the same form values.
      }
      submitted.current = false;
      setFormError(dict.add.saveFailed);
    };
    const duplicate = findSmsDuplicateOf(snapshot.transactions, tx);
    if (duplicate) warnDuplicate(duplicate, commit);
    else commit();
  };

  const chip = (label: string, on: boolean, onPress: () => void, key?: string) => (
    <PressScale key={key ?? label} onPress={onPress} accessibilityState={{ selected: on }}>
      <GlassPanel
        strong
        radius={999}
        style={[
          styles.chip,
          on && { backgroundColor: colors.primary, borderColor: colors.primary },
        ]}>
        <AppText
          style={[styles.chipText, { color: on ? colors.onPrimary : colors.text }]}
          numberOfLines={1}>
          {label}
        </AppText>
      </GlassPanel>
    </PressScale>
  );

  const saveText = hasAmount
    ? `${saveLabel} · ${formatTomanLabel(amountRialPreview, { displayCurrency })}`
    : dict.add.enterAmountFirst;
  // Details hold text fields; the keypad steps aside so nothing slides under the glass.
  const keypadVisible = keyboardInset === 0 && !showDetails;

  return (
    <NightCanvas>
      <View style={styles.flex}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          style={styles.flex}
          contentContainerStyle={{
            paddingTop: insets.top + 8,
            paddingHorizontal: 16,
            paddingBottom: (keypadVisible ? FOOTER_HEIGHT : 90) + insets.bottom + 16,
            gap: 12,
          }}>
          <View style={styles.header}>
            <PressScale onPress={() => navigation.goBack()} accessibilityLabel={dict.add.close}>
              <GlassPanel strong radius={16} style={styles.iconBtn}>
                <X color={colors.text} size={20} strokeWidth={2} />
              </GlassPanel>
            </PressScale>
            <AppText style={[styles.title, { color: colors.text }]}>{editingId ? dict.add.editTransfer : dict.add.screenTitle}</AppText>
            {editingId ? <View style={styles.iconBtn} /> : <PressScale
              onPress={() => navigation.replace('VoiceEntry')}
              accessibilityRole="button"
              accessibilityLabel={dict.voiceEntry.a11yMic}>
              <View style={[styles.brandTile, { backgroundColor: colors.primary }]}>
                <Mic color={colors.onPrimary} size={20} strokeWidth={2} />
              </View>
            </PressScale>}
          </View>

          {isReceipt ? <AlertBanner tone="info" message={dict.add.receiptHint} /> : null}
          {editingId && !original ? <AlertBanner tone="warn" message={dict.add.transferUnavailable} /> : null}

          {!editingId ? <GlassPanel radius={999} style={styles.segment} accessibilityRole="tablist">
            {modes.map(item => {
              const on = mode === item.id;
              return (
                <PressScale
                  key={item.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    clearError();
                    setMode(item.id);
                  }}
                  style={[styles.segmentItem, on && { backgroundColor: colors.primary }]}>
                  <AppText
                    style={[styles.segmentLabel, { color: on ? colors.onPrimary : colors.text }]}>
                    {item.label}
                  </AppText>
                </PressScale>
              );
            })}
          </GlassPanel> : null}

          <PressScale
            onPress={() => setShowDetails(false)}
            accessibilityLabel={dict.transactions.amount}>
            <GlassPanel radius={30} style={styles.amountCard} accessibilityLiveRegion="polite">
              <View style={styles.amountRow}>
                <AppText style={[styles.unit, { color: colors.textSecondary }]}>
                  {displayCurrency === 'IRT' ? dict.common.toman : dict.common.rial}
                </AppText>
                <View style={[styles.caret, { backgroundColor: colors.text }]} />
                <AppText
                  style={[styles.amount, { color: hasAmount ? tone : colors.textMuted }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  accessibilityLabel={dict.transactions.amount}>
                  {hasAmount
                    ? formatTomanFromRial(amountRialPreview, { displayCurrency })
                    : toPersianDigits('0')}
                </AppText>
              </View>
              <AppText style={[styles.words, { color: colors.textSecondary }]}>
                {hasAmount ? (displayCurrency === 'IRT' ? amountWords : null) : dict.add.amountHint}
              </AppText>
            </GlassPanel>
          </PressScale>

          {mode === 'expense' ? (
            <View style={styles.chipWrap}>
              {QUICK_CATEGORIES.map(id =>
                chip(
                  dict.categories[id],
                  categoryId === id,
                  () => {
                    clearError();
                    setCategoryTouched(true);
                    setAutoSuggested(false);
                    setCategoryId(id);
                  },
                  id,
                ),
              )}
              {QUICK_CATEGORIES.includes(categoryId)
                ? null
                : chip(dict.categories[categoryId], true, () => setShowDetails(true), categoryId)}
            </View>
          ) : null}
          {mode === 'income' ? (
            <View style={styles.chipWrap}>
              {INCOME_SOURCE_IDS.map(id =>
                chip(
                  dict.add.incomeSources[id],
                  incomeSource === id,
                  () => setIncomeSource(id),
                  id,
                ),
              )}
            </View>
          ) : null}

          <View style={styles.metaRow}>
            <PressScale style={styles.flex} onPress={() => setShowDetails(true)}>
              <GlassPanel strong radius={16} style={styles.metaPill}>
                <AppText style={[styles.metaText, { color: colors.text }]} numberOfLines={1}>
                  <AppText style={styles.metaStrong}>
                    {mode === 'transfer' ? interpolate(dict.add.transferAccounts, {
                      from: account?.name ?? dict.add.fromAccount,
                      to: destination?.name ?? dict.add.toAccount,
                    }) : account?.name ?? dict.add.pickAccount}
                  </AppText>
                  {mode !== 'transfer' && balanceAfterRial != null ? (
                    <AppText style={{ color: colors.textMuted }}>
                      {' · '}
                      {dict.add.balanceAfter}{' '}
                      <AppText style={[styles.metaStrong, { color: colors.text }]}>
                        {snapshot.settings.hideBalances ? '••••' : formatTomanLabel(balanceAfterRial, { sign: balanceAfterRial < 0 })}
                      </AppText>
                    </AppText>
                  ) : null}
                </AppText>
              </GlassPanel>
            </PressScale>
            {chip(
              dayKey === todayKey
                ? dict.add.today
                : dayKey === yesterdayKey
                ? dict.add.yesterday
                : jalaliDayLabel(dayKey),
              true,
              () => setDayKey(dayKey === todayKey ? yesterdayKey : todayKey),
            )}
          </View>

          <PressScale onPress={() => setShowDetails(v => !v)} style={styles.detailsToggle}>
            <AppText style={[styles.detailsToggleText, { color: colors.textSecondary }]}>
              {showDetails ? dict.add.lessDetails : dict.add.moreDetails}
            </AppText>
            {showDetails ? (
              <ChevronUp color={colors.textSecondary} size={16} />
            ) : (
              <ChevronDown color={colors.textSecondary} size={16} />
            )}
          </PressScale>

          {showDetails ? (
            <GlassPanel radius={26} style={styles.details}>
              {mode !== 'income' && mode !== 'transfer' ? (
                <>
                  <TextInput
                    value={merchant}
                    onChangeText={v => {
                      clearError();
                      setMerchant(v);
                    }}
                    placeholder={dict.add.merchantHint}
                    placeholderTextColor={colors.textMuted}
                    textAlign="right"
                    style={[
                      styles.field,
                      {
                        color: colors.text,
                        backgroundColor: colors.glassStrong,
                        borderColor: colors.glassBorder,
                      },
                    ]}
                  />
                  {merchantSuggestions.length > 0 ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.chipRow}>
                      {merchantSuggestions.map(name =>
                        chip(name, merchant === name, () => setMerchant(name)),
                      )}
                    </ScrollView>
                  ) : null}
                </>
              ) : null}
              <AccountPickerField
                label={mode === 'transfer' ? dict.add.fromAccount : dict.add.pickAccount}
                accounts={usableAccounts}
                selectedId={accountId}
                onSelect={id => {
                  clearError();
                  if (mode === 'transfer' && id === toAccountId) setToAccountId(accountId);
                  setAccountId(id);
                }}
              />
              {mode === 'transfer' ? (
                <AccountPickerField
                  label={dict.add.toAccount}
                  accounts={usableAccounts}
                  selectedId={toAccountId}
                  onSelect={id => {
                    clearError();
                    setToAccountId(id);
                  }}
                  excludeId={accountId}
                />
              ) : null}
              {mode === 'transfer' && !editingId ? (
                <View style={{ gap: 8 }}>
                  <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12 }}>
                    <View style={{ flex: 1 }}>
                      <AppText style={[styles.fieldLabel, { color: colors.text, alignSelf: 'stretch', textAlign: 'right' }]}>کارمزد کارت به کارت</AppText>
                      <AppText style={{ color: colors.textMuted, fontSize: 12, lineHeight: 19, alignSelf: 'stretch', textAlign: 'right' }}>
                        {feeOn ? 'جزو خرج «کارمزد بانکی» ثبت می‌شه' : 'بدون کارمزد (پایا، داخلی یا نقد)'}
                      </AppText>
                    </View>
                    <LSwitch value={feeOn} onChange={setFeeOn} />
                  </View>
                  {feeOn ? (
                    <AmountInput value={feeDigits} onChangeValue={setFeeDigits} showWords={false} accessibilityLabel="مبلغ کارمزد" />
                  ) : null}
                  <AppText style={{ color: colors.textMuted, fontSize: 12, lineHeight: 19, textAlign: 'right' }}>
                    انتقال جزو خرج و درآمد حساب نمی‌شه — فقط پول از یه جیب به جیب دیگه می‌ره.
                  </AppText>
                </View>
              ) : null}
              {mode === 'expense' ? (
                <View style={styles.gap8}>
                  <View style={styles.labelRow}>
                    <AppText style={[styles.fieldLabel, { color: colors.textMuted }]}>
                      {dict.add.pickCategory}
                    </AppText>
                    {autoSuggested && !categoryTouched ? (
                      <Badge label={dict.add.autoCategory} tone="brand" />
                    ) : null}
                  </View>
                  <CategoryPickerField
                    categories={orderedExpenseCategories(snapshot.settings)}
                    selectedId={categoryId}
                    onSelect={id => {
                      if (id !== 'all') {
                        clearError();
                        setCategoryTouched(true);
                        setAutoSuggested(false);
                        setCategoryId(id);
                      }
                    }}
                  />
                </View>
              ) : null}
              <View style={styles.dateRow}>
                <PressScale
                  onPress={() => setDayKey(shiftJalaliDayKey(dayKey, -1))}
                  accessibilityLabel={dict.add.prevDay}>
                  <GlassPanel strong radius={14} style={styles.dayBtn}>
                    <ChevronRight color={colors.text} size={18} />
                  </GlassPanel>
                </PressScale>
                <AppText style={[styles.dateLabel, { color: colors.text }]}>
                  {isCustomDay
                    ? interpolate(dict.add.forDay, { day: jalaliDayLabel(dayKey) })
                    : jalaliDayLabel(dayKey)}
                </AppText>
                <PressScale
                  onPress={() => setDayKey(shiftJalaliDayKey(dayKey, 1))}
                  accessibilityLabel={dict.add.nextDay}>
                  <GlassPanel strong radius={14} style={styles.dayBtn}>
                    <ChevronLeft color={colors.text} size={18} />
                  </GlassPanel>
                </PressScale>
              </View>
              <TextInput
                value={notes}
                onChangeText={v => {
                  clearError();
                  setNotes(v);
                }}
                placeholder={dict.add.notesHint}
                placeholderTextColor={colors.textMuted}
                textAlign="right"
                multiline
                style={[
                  styles.field,
                  styles.notes,
                  {
                    color: colors.text,
                    backgroundColor: colors.glassStrong,
                    borderColor: colors.glassBorder,
                  },
                ]}
              />
            </GlassPanel>
          ) : null}
        </ScrollView>

        <View
          style={[
            styles.footer,
            { bottom: keyboardInset, paddingBottom: keyboardInset > 0 ? 10 : insets.bottom + 10 },
          ]}>
          {keypadVisible ? <AmountKeypad value={amount} onChange={onAmountChange} /> : null}
          {formError ? (
            <AppText style={[styles.error, { color: colors.warning }]}>{formError}</AppText>
          ) : null}
          <PressScale
            onPress={save}
            accessibilityRole="button"
            accessibilityState={{ disabled: !hasAmount }}
            style={[
              styles.saveBtn,
              { backgroundColor: colors.primary, opacity: hasAmount ? 1 : 0.4 },
            ]}>
            <Check color={colors.onPrimary} size={20} strokeWidth={2.6} />
            <AppText style={[styles.saveText, { color: colors.onPrimary }]} numberOfLines={1}>
              {saveText}
            </AppText>
          </PressScale>
        </View>

        {savedId ? (
          <View style={styles.sheetBackdrop}>
            <GlassPanel
              radius={32}
              style={[
                styles.sheet,
                { backgroundColor: colors.glassStrong, marginBottom: insets.bottom + 12 },
              ]}>
              <View style={[styles.sheetIcon, { backgroundColor: colors.primary }]}>
                <Check color={colors.onPrimary} size={26} strokeWidth={2.6} />
              </View>
              <AppText style={[styles.sheetTitle, { color: colors.text }]}>
                {dict.add.saved}
              </AppText>
              <AppText style={[styles.sheetLine, { color: colors.textSecondary }]}>
                {formatTomanLabel(tomanToRial(amountToman ?? 0), { displayCurrency: 'IRT' })} ·{' '}
                {mode === 'expense' ? dict.categories[categoryId] : saveLabel} ·{' '}
                {mode === 'transfer' ? interpolate(dict.add.transferAccounts, {
                  from: account?.name ?? dict.add.fromAccount,
                  to: destination?.name ?? dict.add.toAccount,
                }) : account?.name ?? ''}
              </AppText>
              <View style={styles.sheetActions}>
                <PressScale style={styles.flex} onPress={undoSave}>
                  <GlassPanel strong radius={16} style={styles.sheetBtn}>
                    <AppText style={[styles.sheetBtnText, { color: colors.text }]}>
                      {dict.add.undo}
                    </AppText>
                  </GlassPanel>
                </PressScale>
                <PressScale style={styles.flex} onPress={resetForm}>
                  <GlassPanel strong radius={16} style={styles.sheetBtn}>
                    <AppText style={[styles.sheetBtnText, { color: colors.text }]}>
                      {dict.add.another}
                    </AppText>
                  </GlassPanel>
                </PressScale>
                <PressScale
                  style={[
                    styles.flex,
                    styles.sheetBtn,
                    { backgroundColor: colors.primary, borderRadius: 16 },
                  ]}
                  onPress={() => navigation.goBack()}>
                  <AppText style={[styles.sheetBtnText, { color: colors.onPrimary }]}>
                    {dict.add.done}
                  </AppText>
                </PressScale>
              </View>
            </GlassPanel>
          </View>
        ) : null}
      </View>
    </NightCanvas>
  );
}

const rtl = { textAlign: 'right' as const, writingDirection: 'rtl' as const };

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap8: { gap: 8 },
  header: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  iconBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontFamily: theme.typography.fontFamily.semibold, textAlign: 'center' },
  brandTile: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segment: { alignSelf: 'center', flexDirection: 'row-reverse', padding: 4, gap: 4 },
  segmentItem: {
    height: 40,
    paddingHorizontal: 20,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentLabel: { fontSize: 14, fontFamily: theme.typography.fontFamily.semibold },
  amountCard: { alignItems: 'center', paddingVertical: 16, paddingHorizontal: 16, gap: 4 },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '100%' },
  amount: {
    fontSize: 46,
    lineHeight: 60,
    letterSpacing: -1,
    fontFamily: theme.typography.fontFamily.semibold,
    writingDirection: 'ltr',
    flexShrink: 1,
  },
  caret: { width: 2, height: 40, borderRadius: 1 },
  unit: { fontSize: 15 },
  words: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    writingDirection: 'rtl',
    minHeight: 20,
  },
  chipRow: { flexDirection: 'row-reverse', gap: 6, paddingHorizontal: 2 },
  chipWrap: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 },
  chip: { height: 40, paddingHorizontal: 14, justifyContent: 'center' },
  chipText: { fontSize: 13, fontFamily: theme.typography.fontFamily.semibold },
  metaRow: { flexDirection: 'row-reverse', gap: 8, alignItems: 'center' },
  metaPill: { height: 44, paddingHorizontal: 14, justifyContent: 'center' },
  metaText: { ...rtl, fontSize: 13 },
  metaStrong: { fontFamily: theme.typography.fontFamily.bold },
  detailsToggle: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 44,
  },
  detailsToggleText: { fontSize: 13, fontFamily: theme.typography.fontFamily.medium },
  details: { padding: 12, gap: 12 },
  field: {
    minHeight: 48,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontFamily: theme.typography.fontFamily.regular,
    fontSize: 15,
  },
  notes: { minHeight: 72, paddingTop: 12, textAlignVertical: 'top' },
  labelRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  fieldLabel: { ...rtl, flex: 1, fontSize: 12 },
  dateRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  dayBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dateLabel: {
    flex: 1,
    fontSize: 14,
    textAlign: 'center',
    fontFamily: theme.typography.fontFamily.semibold,
  },
  footer: { position: 'absolute', left: 0, right: 0, paddingHorizontal: 16, paddingTop: 8, gap: 8 },
  error: { textAlign: 'center', fontSize: 13, fontFamily: theme.typography.fontFamily.semibold },
  saveBtn: {
    height: 58,
    borderRadius: 20,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  saveText: { fontSize: 16, fontFamily: theme.typography.fontFamily.bold, flexShrink: 1 },
  sheetBackdrop: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
    backgroundColor: 'rgba(221,227,229,0.6)',
  },
  sheet: {
    alignItems: 'center',
    gap: 10,
    paddingTop: 24,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  sheetIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetTitle: { fontSize: 18, fontFamily: theme.typography.fontFamily.bold },
  sheetLine: { fontSize: 14, textAlign: 'center', writingDirection: 'rtl' },
  sheetActions: { flexDirection: 'row-reverse', gap: 8, alignSelf: 'stretch', marginTop: 6 },
  sheetBtn: { height: 48, alignItems: 'center', justifyContent: 'center' },
  sheetBtnText: { fontSize: 14, fontFamily: theme.typography.fontFamily.semibold },
});
