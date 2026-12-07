import React from 'react';
import { View } from 'react-native';
import { Banknote, Landmark } from 'lucide-react-native';
import { LCardHeader } from '../../../components/lapis/Lapis';
import { AppText } from '../../../components/ui/AppText';
import { MoneyText } from '../../../components/ui/MoneyText';
import { useAppTheme } from '../../../theme/ThemeBridge';
import { useThemedStyles } from '../../../theme/useThemedStyles';
import { LAPIS_RADIUS, lapisPalette, lapisShadow } from '../../../theme/lapis';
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
    card: {
      marginHorizontal: 16,
      marginTop: 12,
      paddingHorizontal: 16,
      paddingTop: 16,
      paddingBottom: 4,
      borderRadius: LAPIS_RADIUS.card,
      backgroundColor: p.surface,
      ...lapisShadow(mode),
    },
    row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10 },
    line: { borderBottomWidth: 1, borderBottomColor: p.line },
    icon: { width: 36, height: 36, borderRadius: LAPIS_RADIUS.icon, backgroundColor: p.tile, alignItems: 'center', justifyContent: 'center' },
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
      <View style={styles.card}>
        <LCardHeader title={dict.daily.v2.accounts} style={{ marginBottom: 4 }} />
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
