import type { AssetClass } from '../../types/wealth';

export type AnalyticsHubSection = 'overview' | 'calendar' | 'recap' | 'intel';
export type BudgetHubSection = 'budgets' | 'goals' | 'bills';

export type MainTabParamList = {
  Home: undefined;
  Daily: undefined;
  AddTab: undefined;
  Transactions: undefined;
  Vault: undefined;
  Plan: { section?: BudgetHubSection } | undefined;
  Analytics: { section?: AnalyticsHubSection; calendarDayKey?: string } | undefined;
};

export type AddTransactionParams = {
  mode?: 'expense' | 'income' | 'transfer' | 'receipt';
  /** Jalali day key YYYY-MM-DD — ثبت برای همان روز */
  dayKey?: string;
  /** Prefill from a voice draft. */
  amountToman?: number;
  merchant?: string;
  notes?: string;
  /** Edit both sides of an own-account transfer. */
  editTransferId?: string;
};

export type RootStackParamList = {
  Onboarding: undefined;
  QuickSetup: undefined;
  SmsOnboarding: undefined;
  SmsSetup: undefined;
  SmsSenderPicker: { bankId: string };
  SmsSenderConfirm: {
    bankId: string;
    sender: string;
    previewBody: string;
    body: string;
    receivedAt?: string;
    sourceSmsId?: string;
    startScanAfter?: boolean;
  };
  BankSendersManage: { bankId: string };
  SmsTest: undefined;
  Auth: undefined;
  Main: { screen?: keyof MainTabParamList } | undefined;
  Transactions: { accountId?: string } | undefined;
  TransactionDetails: { id: string };
  AddTransaction: AddTransactionParams | undefined;
  VoiceEntry: undefined;
  Search: undefined;
  DataHealth: undefined;
  Export: undefined;
  Categories: undefined;
  Budgets: { section?: BudgetHubSection } | undefined;
  Insights: undefined;
  Analytics: { section?: AnalyticsHubSection; calendarDayKey?: string } | undefined;
  Tools: undefined;
  Recap: { period?: 'week' | 'month' | 'year' } | undefined;
  Calendar: undefined;
  DailyLedger: undefined;
  /** `question` is asked as soon as the screen opens; `focus` opens the keyboard. */
  Assistant: { question?: string; focus?: boolean } | undefined;
  /** Account edit screen (stack) — not the Settings tab. */
  AccountProfile: undefined;
  Settings: undefined;
  SettingsFinancial: undefined;
  SettingsBanksSms: undefined;
  SettingsAccounts: { accountId?: string } | undefined;
  BalanceAdjust: { accountId: string };
  SettingsBudgets: undefined;
  SettingsReports: undefined;
  SettingsAssets: undefined;
  SettingsPrices: undefined;
  SettingsInsights: undefined;
  SettingsNotifications: undefined;
  SettingsSecurity: undefined;
  SettingsBackup: undefined;
  SettingsCloud: undefined;
  SettingsData: undefined;
  SettingsAppearance: undefined;
  SettingsLanguage: undefined;
  SettingsDeveloper: undefined;
  SettingsSupport: undefined;
  SettingsAbout: undefined;
  ReviewInbox: undefined;
  SmsParserLab: undefined;
  Recurring: undefined;
  Goals: undefined;
  Obligations: { tab?: 'dues' | 'plans' | 'cheques' | 'debts' | 'balance' } | undefined;
  AddObligation: { type?: 'loan' | 'chqOut' | 'chqIn' | 'lent' | 'borrow' | 'sub' } | undefined;
  Cheques: undefined;
  Analyzer: undefined;
  Challenges: undefined;
  CinematicBalance: undefined;
  Privacy: undefined;
  Notifications: undefined;
  AssetDetail: { id: string };
  AddWealthAsset: { id?: string; assetClass?: AssetClass } | undefined;
};
