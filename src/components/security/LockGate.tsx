import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Delete, Fingerprint, LockKeyhole } from 'lucide-react-native';
import { AppText } from '../ui/AppText';
import { PressScale } from '../ui/PressScale';
import { LButton, useLapis } from '../lapis/Lapis';
import { LAPIS_FONT, LAPIS_TYPE } from '../../theme/lapis';
import { toPersianDigits } from '../../utils/numbers/digits';
import { useAuthStore } from '../../store/auth/store';
import { useFinanceStore } from '../../store/finance/store';
import {
  clearPinHash,
  hasStoredPin,
  pinLockRemainingMs,
  pinMatches,
  recordPinFailure,
  recordPinSuccess,
} from '../../services/security/pin';
import {
  confirmDeviceOwner,
  isSensitiveAuthActive,
  promptVaultBiometric,
} from '../../services/security/vault';
import { appAlert } from '../ui/AppAlert';
import { hapticSuccess, hapticWarn } from '../../utils/haptics';
import { t } from '../../i18n';

const PIN_LENGTH = 6;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'] as const;
const STYLES = StyleSheet.create({
  root: { flex: 1 },
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 1000, elevation: 1000 },
});

export function LockGate({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const { p, mode } = useLapis();
  const styles = STYLES;
  const enabled = useFinanceStore(s => s.snapshot.settings.appLockEnabled);
  const biometricUnlock = useFinanceStore(s => s.snapshot.settings.biometricUnlock);
  const unlocked = useAuthStore(s => s.vaultUnlocked);
  const lock = useAuthStore(s => s.lockVault);
  const unlock = useAuthStore(s => s.unlockVault);
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [hasPin, setHasPin] = useState<boolean | null>(null);
  const [lockMs, setLockMs] = useState(0);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const bioTried = useRef(false);
  const dict = t();

  const refreshPinState = useCallback(async () => {
    try {
      const ok = await hasStoredPin();
      const remaining = await pinLockRemainingMs();
      setHasPin(ok);
      setLockMs(remaining);
      if (!enabled && !useFinanceStore.getState().snapshot.settings.appLockEnabled) {
        unlock();
      }
    } catch {
      setHasPin(false);
    }
  }, [enabled, unlock]);

  useEffect(() => {
    void refreshPinState();
  }, [refreshPinState]);

  useEffect(() => {
    if (lockMs <= 0) {
      return;
    }
    const timer = setTimeout(() => setLockMs(ms => Math.max(0, ms - 1000)), 1000);
    return () => clearTimeout(timer);
  }, [lockMs]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (isSensitiveAuthActive()) {
        return;
      }
      if (state === 'background' && enabled) {
        lock();
        setPin('');
        setError(false);
        bioTried.current = false;
      }
    });
    return () => sub.remove();
  }, [enabled, lock]);

  const showLock = enabled && !unlocked;

  const locked = lockMs > 0;

  // The saved PIN is unreadable (Keystore wiped, device restored): let the phone's owner,
  // proven by the OS screen lock, turn the app lock off instead of being locked out for good.
  const resetLock = useCallback(async () => {
    const finish = async () => {
      await clearPinHash().catch(() => undefined);
      useFinanceStore.getState().updateSettings({ appLockEnabled: false, biometricUnlock: false });
      unlock();
      appAlert(dict.profile.resetLockDone, dict.profile.resetLockDoneBody);
    };
    const check = await confirmDeviceOwner();
    if (check === 'ok') {
      await finish();
    } else if (check === 'no-device-lock') {
      appAlert(dict.profile.resetLockNoDeviceLock, dict.profile.resetLockNoDeviceLockBody, [
        { text: dict.common.cancel, style: 'cancel' },
        { text: dict.profile.resetLock, style: 'destructive', onPress: () => void finish() },
      ]);
    }
  }, [dict.common.cancel, dict.profile, unlock]);

  const tryBiometric = useCallback(async () => {
    if (busy || locked || hasPin !== true || !biometricUnlock) {
      return;
    }
    setBusy(true);
    try {
      const ok = await promptVaultBiometric();
      if (ok) {
        hapticSuccess();
        unlock();
        setPin('');
        setError(false);
      }
    } catch {
      // cancel / hardware — stay on PIN pad
    } finally {
      setBusy(false);
    }
  }, [biometricUnlock, busy, locked, hasPin, unlock]);

  useEffect(() => {
    if (!showLock || hasPin !== true || !biometricUnlock || bioTried.current || locked) {
      return;
    }
    bioTried.current = true;
    const tmr = setTimeout(() => {
      void tryBiometric();
    }, 350);
    return () => clearTimeout(tmr);
  }, [showLock, hasPin, biometricUnlock, locked, tryBiometric]);

  const push = async (key: string) => {
    if (locked || busy || hasPin !== true || submitting.current) {
      return;
    }
    if (key === '⌫') {
      setPin(p => p.slice(0, -1));
      setError(false);
      return;
    }
    if (!key || pin.length >= PIN_LENGTH) {
      return;
    }
    const next = pin + key;
    setPin(next);
    if (next.length !== PIN_LENGTH) {
      return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      const ok = await pinMatches(next);
      if (ok) {
        await recordPinSuccess();
        hapticSuccess();
        unlock();
        setPin('');
        setError(false);
      } else {
        const wait = await recordPinFailure();
        hapticWarn();
        setError(true);
        setPin('');
        setLockMs(wait);
      }
    } catch {
      hapticWarn();
      setError(true);
      setPin('');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  if (showLock) {
    const keyStyle = {
      width: 84,
      height: 64,
      margin: 5,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: p.surface,
      shadowColor: '#101840',
      shadowOpacity: mode === 'light' ? 0.05 : 0,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 3 },
      elevation: mode === 'light' ? 1 : 0,
    } as const;
    return (
      <View style={styles.root}>
        <View style={[styles.overlay, { backgroundColor: p.bg }]} pointerEvents="auto">
          <View style={{ flex: 1, alignItems: 'center', paddingHorizontal: 28, paddingTop: insets.top + 56, paddingBottom: insets.bottom + 24 }}>
            <View style={{ width: 64, height: 64, borderRadius: 20, backgroundColor: p.lapis, alignItems: 'center', justifyContent: 'center' }}>
              {hasPin === false ? (
                <LockKeyhole size={28} color="#FFFFFF" />
              ) : (
                <AppText style={{ color: '#FFFFFF', fontSize: 32, lineHeight: 46, fontFamily: LAPIS_FONT.bold }}>پ</AppText>
              )}
            </View>
            <AppText style={[LAPIS_TYPE.title, { color: p.ink, textAlign: 'center', marginTop: 18 }]} accessibilityRole="header">
              {hasPin === null ? dict.common.loading : dict.profile.unlock}
            </AppText>
            {hasPin === false ? (
              <View style={{ alignItems: 'center', gap: 10, marginTop: 8, alignSelf: 'stretch' }}>
                <AppText style={[LAPIS_TYPE.body, { color: p.text2, textAlign: 'center' }]}>{dict.profile.pinUnavailable}</AppText>
                <LButton label={dict.storageError.retry} kind="soft" size="md" onPress={() => void refreshPinState()} style={{ alignSelf: 'stretch' }} />
                <LButton label={dict.profile.resetLock} kind="ghost" size="md" onPress={() => void resetLock()} style={{ alignSelf: 'stretch' }} />
              </View>
            ) : (
              <AppText style={[LAPIS_TYPE.caption, { color: p.muted, textAlign: 'center', marginTop: 2 }]}>
                {`رمز ${toPersianDigits(PIN_LENGTH)} رقمی که خودت گذاشتی`}
              </AppText>
            )}
            <View style={{ flexDirection: 'row-reverse', gap: 14, marginTop: 28, marginBottom: 14 }}>
              {Array.from({ length: PIN_LENGTH }, (_, i) => {
                const on = pin.length > i;
                return (
                  <View
                    key={i}
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 7,
                      backgroundColor: error ? p.expense : on ? p.lapis : 'transparent',
                      borderWidth: on || error ? 0 : 2,
                      borderColor: p.line2,
                    }}
                  />
                );
              })}
            </View>
            <View style={{ minHeight: 22 }}>
              {locked ? (
                <AppText style={[LAPIS_TYPE.caption, { color: p.warn, textAlign: 'center' }]}>{dict.profile.pinLocked}</AppText>
              ) : error ? (
                <AppText style={[LAPIS_TYPE.caption, { color: p.expense, textAlign: 'center' }]}>{dict.profile.pinWrong}</AppText>
              ) : null}
            </View>
            <View style={{ flex: 1, minHeight: 16 }} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', width: 282, justifyContent: 'center' }}>
              {KEYS.map((k, index) => {
                const disabled = locked || busy || hasPin !== true;
                if (k === '⌫') {
                  return (
                    <PressScale
                      key="del"
                      onPress={() => void push(k)}
                      disabled={disabled}
                      accessibilityRole="button"
                      accessibilityLabel="پاک کردن"
                      style={[keyStyle, { backgroundColor: 'transparent', shadowOpacity: 0, elevation: 0 }]}>
                      <Delete size={24} color={p.ink} />
                    </PressScale>
                  );
                }
                if (!k) {
                  return biometricUnlock ? (
                    <PressScale
                      key="bio"
                      onPress={() => void tryBiometric()}
                      disabled={busy || hasPin !== true}
                      accessibilityRole="button"
                      accessibilityLabel={dict.profile.biometric}
                      style={[keyStyle, { backgroundColor: p.lapisSoft, shadowOpacity: 0, elevation: 0 }]}>
                      <Fingerprint size={26} color={p.lapisText} />
                    </PressScale>
                  ) : (
                    <View key={`empty-${index}`} style={[keyStyle, { backgroundColor: 'transparent', shadowOpacity: 0, elevation: 0 }]} />
                  );
                }
                return (
                  <PressScale key={k} onPress={() => void push(k)} disabled={disabled} accessibilityRole="button" style={[keyStyle, disabled && { opacity: 0.5 }]}>
                    <AppText style={{ fontSize: 26, lineHeight: 38, color: p.ink, fontFamily: LAPIS_FONT.semibold }}>{k}</AppText>
                  </PressScale>
                );
              })}
            </View>
          </View>
        </View>
      </View>
    );
  }

  return <View style={styles.root}>{children}</View>;
}
