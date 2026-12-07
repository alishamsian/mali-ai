import {
  ArrowLeftRight,
  Gauge,
  PieChart,
  Store,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from 'lucide-react-native';
import type { FactKind } from '../../engine/ai';

export type Suggestion = { question: string; icon: LucideIcon };

/** First-visit prompts: one per thing the assistant is best at. */
export const STARTER_SUGGESTIONS: Suggestion[] = [
  { question: 'این ماه چقدر خرج کردم؟', icon: Wallet },
  { question: 'امروز چقدر می‌تونم خرج کنم؟', icon: Gauge },
  { question: 'تا آخر ماه چقدر خرج می‌کنم؟', icon: TrendingUp },
  { question: 'بیشترین خرجم کجاست؟', icon: PieChart },
  { question: 'نسبت به ماه قبل چطورم؟', icon: ArrowLeftRight },
  { question: 'از کدوم فروشگاه بیشتر خرید کردم؟', icon: Store },
];

/** The natural next question after each kind of answer. */
export const FOLLOW_UPS: Record<FactKind, string[]> = {
  monthSummary: ['بیشترین خرجم کجاست؟', 'تا آخر ماه چقدر خرج می‌کنم؟'],
  categorySpend: ['بیشترین خرجم کجاست؟', 'نسبت به ماه قبل چطورم؟'],
  topCategories: ['نسبت به ماه قبل چطورم؟', 'از کدوم فروشگاه بیشتر خرید کردم؟'],
  forecast: ['امروز چقدر می‌تونم خرج کنم؟', 'نسبت به ماه قبل چطورم؟'],
  safeToSpend: ['تا آخر ماه چقدر خرج می‌کنم؟', 'این ماه چقدر خرج کردم؟'],
  monthChange: ['بیشترین خرجم کجاست؟', 'تا آخر ماه چقدر خرج می‌کنم؟'],
  topMerchants: ['بیشترین خرجم کجاست؟', 'این ماه چقدر خرج کردم؟'],
  balance: ['این ماه چقدر خرج کردم؟', 'پس‌انداز این ماه چقدره؟'],
  reviewQueue: ['آخرین تراکنشم چی بود؟', 'این ماه چقدر خرج کردم؟'],
  transfers: ['موجودی حساب‌هام چقدره؟', 'این ماه چقدر خرج کردم؟'],
  lastTransaction: ['این ماه چقدر خرج کردم؟', 'از کدوم فروشگاه بیشتر خرید کردم؟'],
  noData: ['این ماه چقدر خرج کردم؟', 'موجودی حساب‌هام چقدره؟'],
};

export const COPY = {
  title: 'دستیار',
  subtitle: 'آفلاین، از دادهٔ همین گوشی',
  greeting: (name: string) => (name ? `سلام ${name}، چی می‌خوای بدونی؟` : 'سلام، چی می‌خوای بدونی؟'),
  intro: 'دربارهٔ خرج، درآمد، بودجه و حساب‌هات بپرس. جواب‌ها از همین داده حساب می‌شن و هیچ عددی حدسی نیست.',
  privacy: 'هیچ اطلاعاتی از گوشیت خارج نمی‌شه',
  suggestionsTitle: 'می‌تونی بپرسی',
  placeholder: 'سؤالت رو بنویس…',
  send: 'فرستادن',
  clear: 'گفتگوی تازه',
  thinking: 'دارم حساب می‌کنم',
  askCardTitle: 'از دستیار بپرس',
  askCardHint: 'مثلاً «امروز چقدر می‌تونم خرج کنم؟»',
} as const;
