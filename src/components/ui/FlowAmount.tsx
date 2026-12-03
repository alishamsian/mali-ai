import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight } from 'lucide-react-native';
import { AppText } from './AppText';
import { MoneyText } from './MoneyText';
import { useAppTheme } from '../../theme/ThemeBridge';
import { formatTomanFromRial } from '../../utils/currency/money';
import { theme } from '../../theme';
import { t } from '../../i18n';
import type { Transaction } from '../../types/finance';

export type FlowKind = 'income' | 'expense' | 'neutral';

const SURFACE: Record<FlowKind, { dark: [string, string]; light: [string, string] }> = {
  income: {
    dark: ['rgba(110,231,183,0.18)', 'rgba(59,232,197,0.07)'],
    light: ['#E7F5EF', '#E7F5EF'],
  },
  expense: {
    dark: ['#2A1C1F', '#2A1C1F'],
    light: ['#F4ECEC', '#F4ECEC'],
  },
  neutral: {
    dark: ['#1C2030', '#1C2030'],
    light: ['#F1F2F7', '#F1F2F7'],
  },
};

export function flowKindForTransaction(
  tx: Pick<Transaction, 'direction' | 'type' | 'transferId'>,
): FlowKind {
  if (tx.transferId || tx.direction === 'internal') {
    return 'neutral';
  }
  return tx.direction === 'in' ? 'income' : 'expense';
}

export function flowTint(
  kind: FlowKind,
  colors: { income: string; expense: string; textMuted: string },
): string {
  if (kind === 'income') {
    return colors.income;
  }
  if (kind === 'expense') {
    return colors.expense;
  }
  // Moves between your own accounts are neither income nor spending: quiet gray.
  return colors.textMuted;
}

export function flowIconSurface(
  kind: FlowKind,
  mode: 'dark' | 'light',
): { backgroundColor: string; borderColor: string } {
  const [bg] = SURFACE[kind][mode];
  const border =
    kind === 'income'
      ? mode === 'dark'
        ? 'rgba(125,255,200,0.35)'
        : '#E7F5EF'
      : kind === 'expense'
      ? mode === 'dark'
        ? '#3A2529'
        : '#F4ECEC'
      : mode === 'dark'
      ? '#232737'
      : '#F1F2F7';
  return { backgroundColor: bg, borderColor: border };
}

export function FlowAmount({
  rial,
  kind,
  hidden,
  size = 'md',
  showLabel,
  style,
}: {
  rial: number;
  kind: FlowKind;
  hidden?: boolean;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, mode } = useAppTheme();
  const dict = t();
  const tint = flowTint(kind, colors);
  const [bg] = SURFACE[kind][mode];
  const sign = kind === 'income' ? '+' : kind === 'expense' ? '−' : '';
  const Icon =
    kind === 'income' ? ArrowDownLeft : kind === 'expense' ? ArrowUpRight : ArrowLeftRight;
  const iconSize = size === 'lg' ? 20 : size === 'md' ? 14 : 12;
  const fontSize = size === 'lg' ? 26 : size === 'md' ? 15 : 13;
  const label =
    kind === 'income'
      ? dict.flow.income
      : kind === 'expense'
      ? dict.flow.expense
      : dict.flow.transfer;

  return (
    <View style={[styles.wrap, style]}>
      {showLabel ? (
        <AppText variant="caption" style={[styles.label, { color: tint }]}>
          {label}
        </AppText>
      ) : null}
      <View style={[styles.pill, { backgroundColor: bg, borderColor: `${tint}55` }]}>
        <Icon color={tint} size={iconSize} strokeWidth={2.4} />
        <MoneyText
          align="left"
          minFontScale={0.55}
          style={[
            styles.pillText,
            {
              color: tint,
              fontSize,
              letterSpacing: size === 'lg' ? 0.3 : 0,
            },
          ]}>
          {hidden ? '••••' : `${sign}${formatTomanFromRial(rial)}`}
        </MoneyText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'flex-start', gap: 4 },
  label: {
    fontFamily: theme.typography.fontFamily.semibold,
    fontSize: 11,
    textAlign: 'left',
    writingDirection: 'rtl',
  },
  pill: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    maxWidth: '100%',
  },
  pillText: {
    flexShrink: 1,
    maxWidth: '100%',
  },
});
