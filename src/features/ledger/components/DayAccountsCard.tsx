import React from 'react';
import { View } from 'react-native';
import { Banknote, Landmark } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { MoneyText } from '../../../components/ui/MoneyText';
import { useAppTheme } from '../../../theme/ThemeBridge';
import { useThemedStyles } from '../../../theme/useThemedStyles';
import { lapisPalette } from '../../../theme/lapis';
import { t } from '../../../i18n';

export type DayAccountRow = {
  id: string;
  name: string;
  cash: boolean;
  startRial: number;
  endRial: number;
  inRial: number;
  outRial: number;
};

/** Each account touched on the day: balance before → after, money in and out kept apart. */
export function DayAccountsCard({
  rows,
  money,
  compact,
}: {
  rows: DayAccountRow[];
  money: (rial: number) => string;
  compact: (rial: number) => string;
}) {
  const { mode } = useAppTheme();
  const p = lapisPalette(mode);
  const dict = t();
  const styles = useThemedStyles((_c, th) => ({
    kicker: { color: p.muted, fontSize: 12, fontFamily: th.typography.fontFamily.semibold, textAlign: 'right', marginHorizontal: 20, marginTop: 16, marginBottom: 6 },
    card: {
      marginHorizontal: 16,
      paddingHorizontal: 14,
      borderRadius: 20,
      backgroundColor: p.surface,
      shadowColor: '#101840',
      shadowOpacity: mode === 'light' ? 0.06 : 0,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 4 },
      elevation: mode === 'light' ? 2 : 0,
    },
    row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, paddingVertical: 10 },
    line: { borderBottomWidth: 1, borderBottomColor: p.line },
    icon: { width: 34, height: 34, borderRadius: 11, backgroundColor: p.tile, alignItems: 'center', justifyContent: 'center' },
    text: { flex: 1, alignItems: 'flex-end' },
    name: { color: p.ink, fontSize: 13.5, fontFamily: th.typography.fontFamily.semibold, textAlign: 'right' },
    sub: { color: p.muted, fontSize: 11.5, textAlign: 'right' },
    flows: { alignItems: 'flex-start' },
    flow: { fontSize: 12, fontFamily: th.typography.fontFamily.bold },
  }));
  if (!rows.length) {
    return null;
  }
  return (
    <>
      <AppText style={styles.kicker}>{dict.daily.v2.accounts}</AppText>
      <View style={styles.card}>
        {rows.map((row, i) => {
          const Icon = row.cash ? Banknote : Landmark;
          return (
            <View key={row.id} style={[styles.row, i < rows.length - 1 && styles.line]}>
              <View style={styles.icon}>
                <Icon size={17} color={p.ink} />
              </View>
              <View style={styles.text}>
                <AppText style={styles.name} numberOfLines={1}>
                  {row.name}
                </AppText>
                <AppText style={styles.sub}>
                  {row.inRial || row.outRial
                    ? `${compact(row.startRial)} ← ${compact(row.endRial)}`
                    : dict.daily.v2.noChange}
                </AppText>
              </View>
              <View style={styles.flows}>
                {row.inRial ? (
                  <MoneyText style={[styles.flow, { color: p.positive }]}>{`+${money(row.inRial)}`}</MoneyText>
                ) : null}
                {row.outRial ? (
                  <MoneyText style={[styles.flow, { color: p.expense }]}>{`−${money(row.outRial)}`}</MoneyText>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </>
  );
}
