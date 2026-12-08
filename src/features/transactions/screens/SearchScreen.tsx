import React, { useDeferredValue, useMemo, useState } from 'react';
import { parseSearchQuery } from '../../../engine/search/parseQuery';
import { FlatList, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Search, X } from 'lucide-react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppText } from '../../../components/ui/AppText';
import { PressScale } from '../../../components/ui/PressScale';
import { LChip, LHeader, LStatusScrim, useLapis } from '../../../components/lapis/Lapis';
import { LEmptyState } from '../../../components/lapis/LEmptyState';
import { LAPIS_FONT, LAPIS_RADIUS, LAPIS_TYPE } from '../../../theme/lapis';
import { TransactionRow } from '../../../components/lists/TransactionRow';
import { SwipeTxRow } from '../../../components/lists/SwipeTxRow';
import { t, interpolate } from '../../../i18n';
import { useFinanceStore } from '../../../store/finance/store';
import { formatTomanFromRial, displayUnitLabel } from '../../../utils/currency/money';
import { toEnglishDigits, toPersianDigits } from '../../../utils/numbers/digits';
import { isExpenseLike, isIncomeLike } from '../../../engine/insights/analytics';
import type { Transaction } from '../../../types/finance';
import type { RootStackParamList } from '../../../app/navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Search'>;
type Kind = 'all' | 'expense' | 'income';
const LIMIT = 200;
const EXAMPLES = ['کافه ماه قبل', 'بیشتر از ۵۰۰ هزار', 'اسنپ این ماه'];

const fold = (text: string) =>
  toEnglishDigits(text)
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[,٬\s]/g, '')
    .toLowerCase();

/** Every transaction, searched by merchant, notes, category name and amount (toman or rial). */
export function SearchScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { p } = useLapis();
  const dict = t();
  const transactions = useFinanceStore(s => s.snapshot.transactions);
  const hidden = useFinanceStore(s => s.snapshot.settings.hideBalances);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<Kind>('all');
  const deferred = useDeferredValue(query);

  const { rows, total, count, chips } = useMemo(() => {
    // «کافه ماه قبل بیشتر از ۲۰۰ هزار»: amount and date words become filters.
    const parsed = parseSearchQuery(deferred);
    const q = fold(parsed.text);
    const matchKind = (tx: Transaction) =>
      kind === 'all' ? true : kind === 'expense' ? isExpenseLike(tx) : isIncomeLike(tx);
    const matches = transactions
      .filter(tx => {
        if (!matchKind(tx)) {
          return false;
        }
        const at = Date.parse(tx.transactionDate);
        if (
          (parsed.minRial != null && tx.amountRial < parsed.minRial) ||
          (parsed.maxRial != null && tx.amountRial > parsed.maxRial) ||
          (parsed.fromMs != null && at < parsed.fromMs) ||
          (parsed.toMs != null && at >= parsed.toMs)
        ) {
          return false;
        }
        if (!q) {
          return true;
        }
        const hay = fold(
          [
            tx.merchant,
            tx.receiptCode,
            tx.notes,
            tx.description,
            dict.categories[tx.categoryId],
            String(tx.amountRial / 10),
            String(tx.amountRial),
          ]
            .filter(Boolean)
            .join('|'),
        );
        return hay.includes(q);
      })
      .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));
    return {
      rows: matches.slice(0, LIMIT),
      total: matches.reduce((sum, tx) => sum + tx.amountRial, 0),
      count: matches.length,
      chips: parsed.chips,
    };
  }, [deferred, kind, transactions, dict.categories]);

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <View style={{ paddingTop: insets.top, paddingBottom: 8 }}>
        <LHeader title={dict.search.title} onBack={() => navigation.goBack()} />
        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          <View
            style={{
              flexDirection: 'row-reverse',
              alignItems: 'center',
              gap: 10,
              paddingHorizontal: 14,
              height: 52,
              borderRadius: LAPIS_RADIUS.control,
              backgroundColor: p.surface,
              borderWidth: 1,
              borderColor: query ? p.lapis : p.line2,
            }}>
            <Search size={18} color={query ? p.lapis : p.muted} />
            <TextInput
              autoFocus
              value={query}
              onChangeText={setQuery}
              placeholder={dict.search.placeholder}
              placeholderTextColor={p.faint}
              textAlign="right"
              returnKeyType="search"
              accessibilityLabel={dict.search.a11y}
              style={{ flex: 1, color: p.ink, fontSize: 15, fontFamily: LAPIS_FONT.regular }}
            />
            {query ? (
              <PressScale onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="پاک کردن" hitSlop={8}>
                <X size={18} color={p.muted} />
              </PressScale>
            ) : null}
          </View>
          <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
            {(['all', 'expense', 'income'] as Kind[]).map(k => (
              <LChip key={k} label={dict.search[k]} selected={kind === k} onPress={() => setKind(k)} />
            ))}
          </View>
          {chips.length ? (
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>فهمیدم:</AppText>
              {chips.map(chip => (
                <View key={chip} style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: p.lapisSoft }}>
                  <AppText style={[LAPIS_TYPE.caption, { color: p.lapisText, fontFamily: LAPIS_FONT.semibold }]}>{toPersianDigits(chip)}</AppText>
                </View>
              ))}
            </View>
          ) : null}
          {!query ? (
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>مثلاً:</AppText>
              {EXAMPLES.map(e => (
                <PressScale
                  key={e}
                  onPress={() => setQuery(e)}
                  accessibilityRole="button"
                  style={{ height: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: 'center', backgroundColor: p.surface, borderWidth: 1, borderColor: p.line }}>
                  <AppText style={[LAPIS_TYPE.caption, { color: p.ink }]}>{e}</AppText>
                </PressScale>
              ))}
            </View>
          ) : null}
          {count > 0 ? (
            <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between' }}>
              <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>{interpolate(dict.search.results, { n: toPersianDigits(count) })}</AppText>
              <AppText style={[LAPIS_TYPE.caption, { color: p.text2, fontFamily: LAPIS_FONT.semibold }]}>
                {`${dict.search.total} ${hidden ? '••••' : formatTomanFromRial(total)} ${displayUnitLabel()}`}
              </AppText>
            </View>
          ) : null}
        </View>
      </View>
      <FlatList
        data={rows}
        keyExtractor={tx => tx.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }}
        initialNumToRender={14}
        windowSize={7}
        ListEmptyComponent={<LEmptyState icon={Search} title={dict.search.empty} body={dict.search.emptyHint} style={{ marginTop: 8 }} />}
        renderItem={({ item, index }) => (
          <View
            style={{
              backgroundColor: p.surface,
              borderTopLeftRadius: index === 0 ? LAPIS_RADIUS.card : 0,
              borderTopRightRadius: index === 0 ? LAPIS_RADIUS.card : 0,
              borderBottomLeftRadius: index === rows.length - 1 ? LAPIS_RADIUS.card : 0,
              borderBottomRightRadius: index === rows.length - 1 ? LAPIS_RADIUS.card : 0,
              overflow: 'hidden',
              paddingHorizontal: 4,
            }}>
            <SwipeTxRow tx={item}>
              <TransactionRow
                tx={item}
                compact
                grouped
                hidden={hidden}
                isLast={index === rows.length - 1}
                onPress={() => navigation.navigate('TransactionDetails', { id: item.id })}
              />
            </SwipeTxRow>
          </View>
        )}
      />
      <LStatusScrim />
    </View>
  );
}
