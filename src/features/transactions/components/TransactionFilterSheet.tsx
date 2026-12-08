import React from 'react';
import { View } from 'react-native';
import { AmountInput } from '../../../components/ui/AmountInput';
import { sanitizeAmountDigits, toPersianDigits } from '../../../utils/numbers/digits';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { AppText } from '../../../components/ui/AppText';
import { LButton, LChip, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_RADIUS, LAPIS_TYPE } from '../../../theme/lapis';
import { t } from '../../../i18n';
import { EXPENSE_CATEGORIES } from '../../../constants/categories';
import type { CategoryId, FinancialAccount } from '../../../types/finance';

const PERIODS = ['allTime', 'thisMonth', 'lastMonth'] as const;

export type TransactionPeriod = (typeof PERIODS)[number];

export type TransactionFilterState = {
  period: TransactionPeriod;
  accountId: string;
  categoryId: CategoryId | 'all';
  minToman: string;
  maxToman: string;
};

export const DEFAULT_TX_FILTERS: TransactionFilterState = {
  period: 'allTime',
  accountId: 'all',
  categoryId: 'all',
  minToman: '',
  maxToman: '',
};

export function countActiveFilters(f: TransactionFilterState): number {
  let n = 0;
  if (f.period !== 'allTime') {
    n++;
  }
  if (f.accountId !== 'all') {
    n++;
  }
  if (f.categoryId !== 'all') {
    n++;
  }
  if (f.minToman.trim()) {
    n++;
  }
  if (f.maxToman.trim()) {
    n++;
  }
  return n;
}

export function TransactionFilterSheet({
  visible,
  onClose,
  value,
  onChange,
  accounts,
}: {
  visible: boolean;
  onClose: () => void;
  value: TransactionFilterState;
  onChange: (next: TransactionFilterState) => void;
  accounts: FinancialAccount[];
}) {
  const dict = t();
  const { p } = useLapis();
  const patch = (partial: Partial<TransactionFilterState>) => {
    onChange({ ...value, ...partial });
  };
  const active = countActiveFilters(value);
  const label = (text: string) => (
    <AppText style={[LAPIS_TYPE.caption, { color: p.text2, fontFamily: LAPIS_FONT.semibold, textAlign: 'right', marginTop: 14, marginBottom: 8 }]}>{text}</AppText>
  );
  const chipRow = { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 } as const;
  const amountBox = {
    minHeight: 48,
    borderRadius: LAPIS_RADIUS.control,
    borderWidth: 1,
    borderColor: p.line2,
    color: p.ink,
    paddingHorizontal: 12,
    fontFamily: LAPIS_FONT.regular,
    backgroundColor: p.surface,
  };

  return (
    <BottomSheet
      visible={visible}
      title={dict.transactions.filtersTitle}
      onClose={onClose}
      footer={
        <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
          <LButton label={dict.transactions.applyFilters} onPress={onClose} style={{ flex: 1.4 }} testID="filters-apply" />
          <LButton
            label={active ? `${dict.transactions.resetFilters} (${toPersianDigits(active)})` : dict.transactions.resetFilters}
            kind="soft"
            disabled={!active}
            onPress={() => onChange(DEFAULT_TX_FILTERS)}
            style={{ flex: 1 }}
          />
        </View>
      }>
      {label(dict.transactions.period)}
      <View style={chipRow}>
        {PERIODS.map(period => (
          <LChip key={period} label={dict.transactions[period]} selected={value.period === period} onPress={() => patch({ period })} />
        ))}
      </View>
      {accounts.length ? (
        <>
          {label(dict.transactions.bank)}
          <View style={chipRow}>
            <LChip label="همه" selected={value.accountId === 'all'} onPress={() => patch({ accountId: 'all' })} />
            {accounts.map(a => (
              <LChip key={a.id} label={a.name} selected={value.accountId === a.id} onPress={() => patch({ accountId: a.id })} />
            ))}
          </View>
        </>
      ) : null}
      {label(dict.transactions.category)}
      <View style={chipRow}>
        <LChip label="همه" selected={value.categoryId === 'all'} onPress={() => patch({ categoryId: 'all' })} />
        {EXPENSE_CATEGORIES.map(id => (
          <LChip key={id} label={dict.categories[id]} selected={value.categoryId === id} onPress={() => patch({ categoryId: id })} />
        ))}
      </View>
      {label('مبلغ (تومان)')}
      <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
        <AmountInput
          value={value.minToman}
          onChangeValue={v => patch({ minToman: sanitizeAmountDigits(v) })}
          placeholder={dict.transactions.minAmount}
          style={{ flex: 1 }}
          inputStyle={amountBox}
        />
        <AmountInput
          value={value.maxToman}
          onChangeValue={v => patch({ maxToman: sanitizeAmountDigits(v) })}
          placeholder={dict.transactions.maxAmount}
          style={{ flex: 1 }}
          inputStyle={amountBox}
        />
      </View>
    </BottomSheet>
  );
}
