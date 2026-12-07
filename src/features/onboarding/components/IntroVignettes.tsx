import React from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { ArrowDown, Lock, MessageSquareText, Power, ShieldCheck, type LucideIcon } from 'lucide-react-native';
import { AppText } from '../../../components/ui/AppText';
import { LCard, LProgress, useLapis } from '../../../components/lapis/Lapis';
import { LAPIS_FONT, LAPIS_RADIUS, LAPIS_TYPE, lapisCategoryHue } from '../../../theme/lapis';
import { categoryIcons } from '../../../components/lists/TransactionRow';
import { t } from '../../../i18n';

/**
 * Small, live pieces of the real app for the intro pages, so the first thing a new user
 * sees is what Polt actually looks like. They animate in each time their page appears
 * (parents key them by page).
 */

const enter = (i: number) =>
  FadeInDown.delay(120 + i * 140)
    .springify()
    .damping(16);

const stage = { width: '100%', maxWidth: 340, alignSelf: 'center', gap: 12 } as const;

function TxRow({ letter, title, sub, amount, hue }: { letter: React.ReactNode; title: string; sub: string; amount: string; hue: { fg: string; bg: string } }) {
  const { p } = useLapis();
  return (
    <LCard style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, paddingVertical: 14 }}>
      <View style={{ width: 40, height: 40, borderRadius: LAPIS_RADIUS.icon, backgroundColor: hue.bg, alignItems: 'center', justifyContent: 'center' }}>{letter}</View>
      <View style={{ flex: 1 }}>
        <AppText style={[LAPIS_TYPE.label, { color: p.ink, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>{title}</AppText>
        <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>{sub}</AppText>
      </View>
      <AppText style={[LAPIS_TYPE.label, { color: p.expense, fontFamily: LAPIS_FONT.bold }]}>{amount}</AppText>
    </LCard>
  );
}

/** Page 1: what a day with Polt looks like — today's allowance, an automatic entry, a goal. */
export function OverviewVignette() {
  const { p, mode } = useLapis();
  const food = lapisCategoryHue('food', mode);
  return (
    <View style={stage}>
      <Animated.View entering={enter(0)}>
        <LCard style={{ gap: 6 }}>
          <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>امروز می‌تونی خرج کنی</AppText>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'baseline', gap: 6 }}>
            <AppText style={{ fontSize: 32, lineHeight: 44, color: p.ink, fontFamily: LAPIS_FONT.bold }}>۶۰۷ هزار</AppText>
            <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>تومان</AppText>
          </View>
          <LProgress value={0.42} color={p.positive} />
        </LCard>
      </Animated.View>
      <Animated.View entering={enter(1)}>
        <TxRow
          letter={<AppText style={{ fontSize: 17, lineHeight: 26, color: food.fg, fontFamily: LAPIS_FONT.bold }}>ه</AppText>}
          title="هایپراستار"
          sub="از پیامک ملت — خودکار"
          amount="−۱٫۳ م"
          hue={food}
        />
      </Animated.View>
      <Animated.View entering={enter(2)}>
        <LCard style={{ gap: 8, paddingVertical: 14 }}>
          <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between' }}>
            <AppText style={[LAPIS_TYPE.label, { color: p.ink, fontFamily: LAPIS_FONT.semibold }]}>سفر نوروز</AppText>
            <AppText style={[LAPIS_TYPE.label, { color: p.lapisText, fontFamily: LAPIS_FONT.bold }]}>۳۵٪</AppText>
          </View>
          <LProgress value={0.35} />
        </LCard>
      </Animated.View>
    </View>
  );
}

/** Page 2: a bank SMS becomes a transaction on its own. */
export function AutoVignette() {
  const { p, mode } = useLapis();
  const dict = t().onboarding;
  const food = lapisCategoryHue('food', mode);
  const Coffee = categoryIcons.food;
  return (
    <View style={stage}>
      <Animated.View entering={enter(0)}>
        <View style={{ backgroundColor: p.tile, borderRadius: LAPIS_RADIUS.card, borderTopRightRadius: 6, padding: 14, gap: 4 }}>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
            <MessageSquareText size={14} color={p.muted} />
            <AppText style={[LAPIS_TYPE.caption, { color: p.muted }]}>{dict.demoSmsFrom}</AppText>
          </View>
          <AppText style={[LAPIS_TYPE.caption, { color: p.text2, textAlign: 'right', lineHeight: 22 }]}>{dict.demoSms}</AppText>
        </View>
      </Animated.View>
      <Animated.View entering={FadeIn.delay(420)} style={{ alignSelf: 'center' }}>
        <ArrowDown size={22} color={p.lapis} />
      </Animated.View>
      <Animated.View entering={enter(3)}>
        <TxRow letter={<Coffee size={19} color={food.fg} />} title={dict.demoMerchant} sub={dict.demoAuto} amount={dict.demoAmount} hue={food} />
      </Animated.View>
    </View>
  );
}

/** Page 3: what we promise about SMS. */
export function PrivacyVignette() {
  const { p } = useLapis();
  const dict = t().onboarding;
  const points: [LucideIcon, string, string][] = [
    [ShieldCheck, dict.trust1, 'پیامک‌های شخصی و کد تأیید خونده نمی‌شن'],
    [Lock, dict.trust2, 'فقط مبلغ، فروشنده و دسته ثبت می‌شه'],
    [Power, dict.trust3, 'از تنظیمات، با یه لمس'],
  ];
  return (
    <View style={stage}>
      <Animated.View
        entering={FadeIn.duration(420)}
        style={{ width: 80, height: 80, borderRadius: 26, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', backgroundColor: p.lapis }}>
        <MessageSquareText size={38} color="#FFFFFF" strokeWidth={1.7} />
      </Animated.View>
      <LCard style={{ marginTop: 8, paddingVertical: 4 }}>
        {points.map(([Icon, title, sub], i) => (
          <Animated.View
            key={title}
            entering={FadeInDown.delay(260 + i * 140)}
            style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: p.line }}>
            <View style={{ width: 36, height: 36, borderRadius: LAPIS_RADIUS.icon, backgroundColor: p.positiveSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon size={18} color={p.positive} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText style={[LAPIS_TYPE.label, { color: p.ink, textAlign: 'right', fontFamily: LAPIS_FONT.semibold }]}>{title}</AppText>
              <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'right' }]}>{sub}</AppText>
            </View>
          </Animated.View>
        ))}
      </LCard>
    </View>
  );
}
