import React, { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowUp, Check, RotateCcw } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { NightCanvas } from '../../../components/ui/NightCanvas';
import { PressScale } from '../../../components/ui/PressScale';
import { categoryIcons } from '../../../components/lists/TransactionRow';
import { LCard, LCardHeader, LHeader, LIconButton, LStatusScrim, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_RADIUS, LAPIS_TYPE, lapisCategoryHue } from '../../../theme/lapis';
import { useFinanceStore } from '../../../store/finance/store';
import { financialMonthTransactions } from '../../../engine/insights/monthPeriod';
import { isExpenseLike } from '../../../engine/insights/analytics';
import { formatCompactToman } from '../../../utils/currency/money';
import { toPersianDigits } from '../../../utils/numbers/digits';
import { hapticTap } from '../../../utils/haptics';
import { t } from '../../../i18n';
import { CATEGORY_ICON_CHOICES, CATEGORY_PALETTE, orderedExpenseCategories } from '../categoryLook';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../../app/navigation/types';
import type { CategoryId } from '../../../types/finance';

/** Expense categories: pick a colour and an icon for each, and the order pickers show them in. */
export function CategoriesScreen({ navigation }: { navigation: NativeStackNavigationProp<RootStackParamList> }) {
  const insets = useSafeAreaInsets();
  const { p, mode } = useLapis();
  const snapshot = useFinanceStore(s => s.snapshot);
  const updateSettings = useFinanceStore(s => s.updateSettings);
  const dict = t();
  const settings = snapshot.settings;
  const order = orderedExpenseCategories(settings);
  const [sel, setSel] = useState<CategoryId>(order[0] ?? 'food');
  const styles = settings.categoryStyles ?? {};
  const style = styles[sel] ?? {};

  const month = useMemo(() => {
    const out = new Map<CategoryId, { n: number; rial: number }>();
    for (const tx of financialMonthTransactions({ transactions: snapshot.transactions, settings }, 0, new Date())) {
      if (!isExpenseLike(tx)) continue;
      const cur = out.get(tx.categoryId) ?? { n: 0, rial: 0 };
      out.set(tx.categoryId, { n: cur.n + 1, rial: cur.rial + tx.amountRial });
    }
    return out;
  }, [snapshot.transactions, settings]);

  const setStyle = (patch: { hue?: number; icon?: string }) => {
    hapticTap();
    updateSettings({ categoryStyles: { ...styles, [sel]: { ...style, ...patch } } });
  };
  const moveUp = (id: CategoryId) => {
    const k = order.indexOf(id);
    if (k <= 0) return;
    hapticTap();
    const next = order.slice();
    [next[k - 1], next[k]] = [next[k], next[k - 1]];
    updateSettings({ categoryOrder: next });
  };
  const reset = () => updateSettings({ categoryStyles: {}, categoryOrder: undefined });
  const customized = Object.keys(styles).length > 0 || (settings.categoryOrder?.length ?? 0) > 0;

  const hue = lapisCategoryHue(sel, mode);
  const SelIcon = categoryIcons[sel];
  const iconKeyNow = style.icon ?? Object.entries(CATEGORY_ICON_CHOICES).find(([, I]) => I === SelIcon)?.[0];

  return (
    <NightCanvas>
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <LHeader
          title="دسته‌ها"
          onBack={() => navigation.goBack()}
          end={customized ? <LIconButton icon={RotateCcw} onPress={reset} accessibilityLabel="برگرداندن به پیش‌فرض" /> : null}
        />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 40 }}>
          <LCard style={{ gap: 14, marginTop: 4 }} testID="category-editor">
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 52, height: 52, borderRadius: LAPIS_RADIUS.tile, backgroundColor: hue.bg, alignItems: 'center', justifyContent: 'center' }}>
                <SelIcon size={24} color={hue.fg} strokeWidth={2} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={[LAPIS_TYPE.heading, { color: p.ink, textAlign: 'right' }]}>{dict.categories[sel]}</AppText>
                <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>
                  {month.get(sel) ? `${toPersianDigits(month.get(sel)!.n)} تراکنش این ماه` : 'این ماه تراکنشی نداره'}
                </AppText>
              </View>
            </View>

            <AppText style={[LAPIS_TYPE.kicker, { color: p.muted, textAlign: 'right' }]}>رنگ</AppText>
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
              {CATEGORY_PALETTE.map((pair, k) => {
                const c = pair[mode === 'dark' ? 1 : 0];
                const on = c === hue.fg;
                return (
                  <PressScale
                    key={pair[0]}
                    onPress={() => setStyle({ hue: k })}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`رنگ ${toPersianDigits(k + 1)}`}
                    style={{ width: 32, height: 32, borderRadius: 16, borderWidth: on ? 2 : 0, borderColor: c, alignItems: 'center', justifyContent: 'center' }}>
                    <View style={{ width: on ? 22 : 28, height: on ? 22 : 28, borderRadius: 14, backgroundColor: c, alignItems: 'center', justifyContent: 'center' }}>
                      {on ? <Check size={14} color="#FFFFFF" strokeWidth={3} /> : null}
                    </View>
                  </PressScale>
                );
              })}
            </View>

            <AppText style={[LAPIS_TYPE.kicker, { color: p.muted, textAlign: 'right' }]}>آیکون</AppText>
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
              {Object.entries(CATEGORY_ICON_CHOICES).map(([key, Icon]) => {
                const on = key === iconKeyNow;
                return (
                  <PressScale
                    key={key}
                    onPress={() => setStyle({ icon: key })}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={key}
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 12,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: on ? hue.bg : p.tile,
                      borderWidth: on ? 2 : 0,
                      borderColor: hue.fg,
                    }}>
                    <Icon size={19} color={on ? hue.fg : p.text2} strokeWidth={2} />
                  </PressScale>
                );
              })}
            </View>
          </LCard>

          <LCard style={{ marginTop: 12, paddingBottom: 4 }}>
            <LCardHeader title="خرج‌ها" end={<AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>با فلش جابه‌جا کن</AppText>} />
            {order.map((id, k) => {
              const h = lapisCategoryHue(id, mode);
              const Icon = categoryIcons[id];
              const m = month.get(id);
              const selected = id === sel;
              return (
                <PressScale
                  key={id}
                  onPress={() => setSel(id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={dict.categories[id]}
                  testID={`category-row-${id}`}
                  style={{
                    flexDirection: 'row-reverse',
                    alignItems: 'center',
                    gap: 12,
                    minHeight: 56,
                    paddingHorizontal: 8,
                    marginHorizontal: -8,
                    borderRadius: 12,
                    backgroundColor: selected ? p.lapisSoft : 'transparent',
                    borderTopWidth: k && !selected ? 1 : 0,
                    borderColor: p.line,
                  }}>
                  <View style={{ width: 36, height: 36, borderRadius: LAPIS_RADIUS.icon, backgroundColor: h.bg, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon size={17} color={h.fg} strokeWidth={2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={[LAPIS_TYPE.label, { color: p.ink, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>{dict.categories[id]}</AppText>
                    <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>
                      {m ? `${toPersianDigits(m.n)} تراکنش این ماه — ${settings.hideBalances ? '••••' : formatCompactToman(m.rial)}` : 'این ماه خرجی نداشته'}
                    </AppText>
                  </View>
                  <PressScale
                    onPress={() => moveUp(id)}
                    disabled={k === 0}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`${dict.categories[id]} یکی بالاتر`}
                    style={{ width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: k ? p.tile : 'transparent' }}>
                    <ArrowUp size={16} color={k ? p.ink : p.faint} />
                  </PressScale>
                </PressScale>
              );
            })}
          </LCard>
          <AppText style={[LAPIS_TYPE.caption, { color: p.faint, textAlign: 'center', marginTop: 12 }]}>
            ترتیب، توی انتخاب دسته موقع ثبت تراکنش هم رعایت می‌شه.
          </AppText>
        </ScrollView>
      </View>
      <LStatusScrim />
    </NightCanvas>
  );
}
