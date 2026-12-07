import {
  Baby,
  Bus,
  Car,
  Clapperboard,
  Coffee,
  Dumbbell,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  PawPrint,
  Percent,
  Plane,
  Receipt,
  Repeat,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Utensils,
  Wallet,
  Zap,
} from 'lucide-react-native';
import { categoryIcons } from '../../components/lists/TransactionRow';
import { CATEGORY_HUES } from '../../theme/lapis';
import { EXPENSE_CATEGORIES } from '../../constants/categories';
import { useFinanceStore } from '../../store/finance/store';
import type { CategoryId, UserSettings } from '../../types/finance';

/** Colours a category can take: [light-mode hue, dark-mode hue]. */
export const CATEGORY_PALETTE: readonly (readonly [string, string])[] = [
  ['#3341D6', '#AEB5FF'],
  ['#2563C9', '#6FA3FF'],
  ['#0F7A55', '#3FC28E'],
  ['#C2621B', '#F0A060'],
  ['#0E8577', '#4FD1C0'],
  ['#7A4FD0', '#B79BFF'],
  ['#B03A6B', '#F08CB5'],
  ['#6B7185', '#A3A9BD'],
];

type Icon = (typeof categoryIcons)[CategoryId];

export const CATEGORY_ICON_CHOICES: Record<string, Icon> = {
  utensils: Utensils,
  coffee: Coffee,
  cart: ShoppingCart,
  bag: ShoppingBag,
  bus: Bus,
  car: Car,
  home: Home,
  receipt: Receipt,
  zap: Zap,
  heart: HeartPulse,
  dumbbell: Dumbbell,
  film: Clapperboard,
  school: GraduationCap,
  plane: Plane,
  shirt: Shirt,
  phone: Smartphone,
  repeat: Repeat,
  gift: Gift,
  baby: Baby,
  paw: PawPrint,
  sparkles: Sparkles,
  percent: Percent,
  wallet: Wallet,
};

const DEFAULT_ICONS = { ...categoryIcons };
const DEFAULT_HUES = { ...CATEGORY_HUES };

/** Expense categories in the user's order (unknown or missing ones keep the default order). */
export function orderedExpenseCategories(settings: Pick<UserSettings, 'categoryOrder'>): CategoryId[] {
  const order = (settings.categoryOrder ?? []).filter(id => EXPENSE_CATEGORIES.includes(id));
  return [...new Set([...order, ...EXPENSE_CATEGORIES])];
}

/**
 * Puts the user's colours and icons into the shared category maps, so every screen that
 * draws a category (rows, budgets, reports) picks them up on its next render.
 */
export function applyCategoryLook(styles: UserSettings['categoryStyles']) {
  Object.assign(categoryIcons, DEFAULT_ICONS);
  Object.assign(CATEGORY_HUES, DEFAULT_HUES);
  for (const [id, style] of Object.entries(styles ?? {}) as [CategoryId, { hue?: number; icon?: string }][]) {
    const icon = style.icon ? CATEGORY_ICON_CHOICES[style.icon] : undefined;
    if (icon) {
      categoryIcons[id] = icon;
    }
    const hue = style.hue != null ? CATEGORY_PALETTE[style.hue] : undefined;
    if (hue) {
      CATEGORY_HUES[id] = hue;
    }
  }
}

let started = false;
/** Keep the shared maps in step with settings for the life of the app. */
export function startCategoryLookSync() {
  if (started) {
    return;
  }
  started = true;
  applyCategoryLook(useFinanceStore.getState().snapshot.settings.categoryStyles);
  useFinanceStore.subscribe((state, prev) => {
    const next = state.snapshot.settings.categoryStyles;
    if (next !== prev.snapshot.settings.categoryStyles) {
      applyCategoryLook(next);
    }
  });
}
