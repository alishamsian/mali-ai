import React, { useState } from 'react';
import { TextInput, View } from 'react-native';
import { TrendingDown } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { LCard, LChip, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_TYPE } from '../../../theme/lapis';
import { t, interpolate } from '../../../i18n';
import { useFinanceStore } from '../../../store/finance/store';
import { formatTomanFromRial, displayUnitLabel } from '../../../utils/currency/money';
import { toEnglishDigits, toPersianDigits } from '../../../utils/numbers/digits';
import { liquidBalanceRial } from '../../../engine/obligations/dues';
import { purchasingPowerAfter } from '../../../engine/insights/inflation';

/** The user picks the assumed rate; the app does not claim an official figure. */
const RATES = [25, 35, 45];
const DEFAULT_RATE = 35;

/** Vault: what today's cash will buy in a year at the assumed inflation rate. */
export function InflationCard({ hidden }: { hidden: boolean }) {
  const { p } = useLapis();
  const dict = t().inflation;
  const accounts = useFinanceStore(s => s.snapshot.accounts);
  const pct = useFinanceStore(s => s.snapshot.settings.annualInflationPct) ?? DEFAULT_RATE;
  const [editing, setEditing] = useState(false);
  const [custom, setCustom] = useState('');
  const saveCustom = () => {
    const value = Number(custom);
    if (value >= 1 && value <= 200) {
      useFinanceStore.getState().updateSettings({ annualInflationPct: value });
    }
    setEditing(false);
  };
  const liquid = liquidBalanceRial(accounts);
  if (liquid <= 0) {
    return null;
  }
  const after = purchasingPowerAfter(liquid, 12, pct);
  const money = (rial: number) =>
    hidden ? '••••' : `${formatTomanFromRial(rial)} ${displayUnitLabel()}`;
  return (
    <LCard style={{ marginHorizontal: 16, marginTop: 12, gap: 8 }}>
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: p.warnSoft, alignItems: 'center', justifyContent: 'center' }}>
          <TrendingDown size={17} color={p.warn} />
        </View>
        <AppText style={[LAPIS_TYPE.cardTitle, { flex: 1, color: p.ink, textAlign: 'right' }]}>{dict.title}</AppText>
      </View>
      <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>{interpolate(dict.body, { pct: toPersianDigits(pct) })}</AppText>
      <AppText style={[LAPIS_TYPE.display, { color: p.ink, textAlign: 'right' }]} numberOfLines={1} adjustsFontSizeToFit>
        {money(after)}
      </AppText>
      {hidden ? null : (
        <AppText style={[LAPIS_TYPE.caption, { color: p.warn, textAlign: 'right' }]}>
          {interpolate(dict.loss, { amount: formatTomanFromRial(liquid - after) })}
        </AppText>
      )}
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
        <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>{dict.change}</AppText>
        {RATES.map(rate => (
          <LChip
            key={rate}
            label={`${toPersianDigits(rate)}٪`}
            selected={rate === pct}
            onPress={() => useFinanceStore.getState().updateSettings({ annualInflationPct: rate })}
          />
        ))}
        {/* Any other rate the user believes in, 1–200%. */}
        {editing ? (
          <TextInput
            autoFocus
            value={custom}
            onChangeText={v => setCustom(toEnglishDigits(v).replace(/\D/g, '').slice(0, 3))}
            onSubmitEditing={saveCustom}
            onBlur={saveCustom}
            keyboardType="number-pad"
            placeholder="٪"
            placeholderTextColor={p.faint}
            textAlign="center"
            style={{ minWidth: 64, height: 36, borderRadius: 18, borderWidth: 1, borderColor: p.lapis, color: p.ink, paddingHorizontal: 10, fontFamily: LAPIS_FONT.semibold }}
          />
        ) : (
          <LChip
            label={RATES.includes(pct) ? dict.other : `${toPersianDigits(pct)}٪`}
            selected={!RATES.includes(pct)}
            onPress={() => {
              setCustom('');
              setEditing(true);
            }}
          />
        )}
      </View>
    </LCard>
  );
}
