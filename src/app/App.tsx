import { AppAlertHost } from '../components/ui/AppAlert';
import React, { useEffect } from 'react';
import { ActivityIndicator, Appearance, DevSettings, I18nManager, Pressable, StyleSheet, Text, View } from 'react-native';
import { LAPIS_FONT, lapisPalette } from '../theme/lapis';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RootNavigator } from './navigation/RootNavigator';
import { useCloudAuthLinks } from './navigation/useCloudAuthLinks';
import { LockGate } from '../components/security/LockGate';
import { ErrorBoundary } from '../components/errors/ErrorBoundary';
import { AppMotionBridge } from '../components/motion/AppMotionBridge';
import { useFinanceStore } from '../store/finance/store';
import { ThemeBridge, useAppTheme } from '../theme/ThemeBridge';
import { t } from '../i18n';
import { startCategoryLookSync } from '../features/categories/categoryLook';

const queryClient = new QueryClient();

/**
 * لایه‌اوت اپ با textAlign:'right' و alignItems:'flex-end' نوشته شده
 * (راست‌چین دستی برای فارسی). forceRTL باعث می‌شود right/end برعکس شوند
 * و متن‌ها بروند سمت چپ — پس RTL سیستمی را خاموش نگه می‌داریم
 * و فقط راست‌چین فیزیکی را اعمال می‌کنیم.
 *
 * مهم: forceRTL را فقط یک‌بار در عمر پروسس صدا بزن — تکرار آن روی اندروید
 * می‌تواند Activity را ری‌استارت کند و کاربر را از صفحه پرت کند بیرون.
 */
let layoutConfigured = false;
function configurePersianLayout() {
  if (layoutConfigured) {
    return;
  }
  layoutConfigured = true;
  try {
    I18nManager.allowRTL(true);
    I18nManager.swapLeftAndRightInRTL(false);
    if (I18nManager.isRTL) {
      I18nManager.forceRTL(false);
    }
  } catch {
    // ignore
  }
}

configurePersianLayout();
startCategoryLookSync();

/** پس‌زمینه تم‌آگاه — بدون ریمونت children */
function ThemeRoot({ children }: { children: React.ReactNode }) {
  const { colors } = useAppTheme();
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      {children}
    </GestureHandlerRootView>
  );
}

function AppShell() {
  useCloudAuthLinks();
  // Outer net only: each screen also has its own boundary (navigator screenLayout).
  return (
    <ErrorBoundary scope="app">
      <ThemeRoot>
        <SafeAreaProvider>
          <QueryClientProvider client={queryClient}>
            <AppMotionBridge>
              <LockGate>
                <RootNavigator />
              </LockGate>
              <AppAlertHost />
            </AppMotionBridge>
          </QueryClientProvider>
        </SafeAreaProvider>
      </ThemeRoot>
    </ErrorBoundary>
  );
}

function bootPalette() {
  return lapisPalette(Appearance.getColorScheme() === 'dark' ? 'dark' : 'light');
}

/** While the encrypted store opens: the brand tile and a quiet line, never a blank screen. */
function BootSplash() {
  // بدون subscribe به تم — تا App ریشه با هر تغییر تم دوباره درخت را نسازد
  const p = bootPalette();
  return (
    <View style={[bootStyles.root, { backgroundColor: p.bg }]}>
      <View style={[bootStyles.tile, { backgroundColor: p.lapis }]}>
        <Text style={bootStyles.tileText}>پ</Text>
      </View>
      <ActivityIndicator color={p.lapis} style={{ marginTop: 28 }} />
      <Text style={[bootStyles.caption, { color: p.muted }]}>{t().common.readingData}</Text>
    </View>
  );
}

/** Shown when the encrypted store cannot be opened. Saves nothing, so retry is safe. */
function StorageErrorScreen({
  code,
  detail,
  onRetry,
}: {
  code: string;
  detail?: string;
  onRetry: () => void;
}) {
  const copy = t().storageError;
  const p = bootPalette();
  return (
    <View style={[bootStyles.root, { backgroundColor: p.bg, alignItems: 'stretch', padding: 24 }]}>
      <View style={[bootStyles.tile, { backgroundColor: p.warnSoft, alignSelf: 'center' }]}>
        <Text style={[bootStyles.tileText, { color: p.warn }]}>!</Text>
      </View>
      <Text style={[bootStyles.title, { color: p.ink }]}>{copy.title}</Text>
      <Text style={[bootStyles.body, { color: p.text2 }]}>{code === 'key-mismatch' ? copy.mismatch : copy.body}</Text>
      <Text style={[bootStyles.caption, { color: p.faint }]}>{__DEV__ && detail ? `${code} · ${detail}` : code}</Text>
      <Pressable accessibilityRole="button" onPress={onRetry} style={[bootStyles.button, { backgroundColor: p.lapis }]}>
        <Text style={bootStyles.buttonLabel}>{copy.retry}</Text>
      </Pressable>
    </View>
  );
}

const bootStyles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tile: { width: 72, height: 72, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  tileText: { color: '#FFFFFF', fontSize: 36, lineHeight: 52, fontFamily: LAPIS_FONT.bold },
  caption: { fontSize: 13, lineHeight: 22, marginTop: 10, textAlign: 'center', fontFamily: LAPIS_FONT.medium },
  title: { fontSize: 22, lineHeight: 34, marginTop: 20, textAlign: 'center', fontFamily: LAPIS_FONT.bold },
  body: { fontSize: 15, lineHeight: 26, marginTop: 6, textAlign: 'center', fontFamily: LAPIS_FONT.regular },
  button: { borderRadius: 16, height: 56, marginTop: 24, alignItems: 'center', justifyContent: 'center' },
  buttonLabel: { color: '#fff', fontSize: 16, fontFamily: LAPIS_FONT.semibold },
});

if (__DEV__) {
  // Dev menu → a full sample data set for checking every card; undo it from backup settings.
  DevSettings.addMenuItem('Polt: showcase data', () => {
    const { buildShowcase } = require('../database/seed/devShowcase');
    const { buildSanitizedBackup } = require('../services/security/backup');
    const store = useFinanceStore.getState();
    store.restorePreparedBackup(buildSanitizedBackup(buildShowcase(store.snapshot)));
  });
  DevSettings.addMenuItem('Polt: light/dark', () => {
    const store = useFinanceStore.getState();
    store.updateSettings({ theme: store.snapshot.settings.theme === 'dark' ? 'light' : 'dark' });
  });
}

export default function App() {
  const hydrate = useFinanceStore(s => s.hydrate);
  const hydrated = useFinanceStore(s => s.hydrated);
  const storageError = useFinanceStore(s => s.storageError);
  // Keyed on the store's own state, not a component ref: Fast Refresh can rebuild the
  // store module (fresh, un-hydrated) while this component keeps its refs.
  useEffect(() => {
    if (!hydrated) {
      void hydrate();
    }
  }, [hydrate, hydrated]);

  /**
   * ThemeBridge همیشه بالای AppShell می‌ماند.
   * قبل از hydrate فقط اسپلش نشان بده — نه اینکه کل درخت را عوض کنی بعد از تم.
   */
  return (
    <ThemeBridge>
      {hydrated ? (
        <AppShell />
      ) : storageError ? (
        <StorageErrorScreen
          code={storageError.code}
          detail={storageError.detail}
          onRetry={() => void hydrate()}
        />
      ) : (
        <BootSplash />
      )}
    </ThemeBridge>
  );
}
