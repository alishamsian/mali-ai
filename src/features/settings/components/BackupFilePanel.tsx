import React, { useState, useSyncExternalStore } from 'react';
import { Share, TextInput, View } from 'react-native';
import { AppText } from '../../../components/ui/AppText';
import { appToast } from '../../../components/ui/AppAlert';
import { PressScale } from '../../../components/ui/PressScale';
import { PrimaryButton } from '../../../components/ui/PrimaryButton';
import { interpolate, t } from '../../../i18n';
import {
  backupDocumentsAvailable,
  clearBackupDocument,
  getBackupDocumentState,
  MAX_BACKUP_BYTES,
  pickBackupDocument,
  saveBackupDocument,
  subscribeBackupDocuments,
} from '../../../services/security/backupDocuments';
import { resolveBackupInput, type BackupPayload } from '../../../services/security/backup';
import {
  backupPasswordValid,
  encryptSnapshotBackup,
} from '../../../services/security/backupCrypto';
import { useFinanceStore } from '../../../store/finance/store';
import { useAppTheme } from '../../../theme/ThemeBridge';
import { useThemedStyles } from '../../../theme/useThemedStyles';
import { toJalaliLabel } from '../../../utils/dates/jalali';
import { hapticSuccess, hapticWarn } from '../../../utils/haptics';
import { SettingsSection } from './SettingsUI';

const allowPaint = () => new Promise<void>(resolve => setTimeout(resolve, 0));

export function BackupFilePanel() {
  const dict = t();
  const copy = dict.settings;
  const { colors } = useAppTheme();
  const styles = useThemedStyles(c => ({
    panel: { padding: 12, gap: 10 },
    input: {
      minHeight: 48,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.border,
      color: c.text,
      paddingHorizontal: 12,
      backgroundColor: c.surfaceSolid,
    },
    multiline: { minHeight: 95, textAlignVertical: 'top' },
    right: { textAlign: 'right', lineHeight: 22 },
    action: {
      minHeight: 44,
      paddingHorizontal: 6,
      justifyContent: 'center',
      alignSelf: 'flex-end',
    },
    actionText: { color: c.primary },
    message: { textAlign: 'right', color: c.warning, lineHeight: 22 },
  }));
  const latestFileAt = useFinanceStore(s => s.snapshot.settings.lastBackupFileAt);
  const canUndo = useFinanceStore(s => s.backupRestorePointAvailable);
  const document = useSyncExternalStore(subscribeBackupDocuments, getBackupDocumentState);
  const filePicker = backupDocumentsAvailable();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [restorePassword, setRestorePassword] = useState('');
  const [legacyOpen, setLegacyOpen] = useState(false);
  const [paste, setPaste] = useState('');
  const [preview, setPreview] = useState<BackupPayload | null>(null);
  const [undoConfirm, setUndoConfirm] = useState(false);
  const [work, setWork] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const busy = work || document.working != null;
  const raw = document.selected?.text ?? paste;
  const message =
    error ??
    (document.error === 'size'
      ? copy.backupFileTooLarge
      : document.error === 'io'
      ? copy.backupFileError
      : null);

  const clearSelection = () => {
    clearBackupDocument();
    setLegacyOpen(false);
    setPaste('');
    setRestorePassword('');
    setPreview(null);
    setError(null);
  };

  const fail = (text: string) => {
    setError(text);
    hapticWarn();
  };

  const save = async () => {
    if (busy) return;
    if (!backupPasswordValid(password)) {
      fail(copy.backupPasswordShort);
      return;
    }
    if (password !== confirmation) {
      fail(copy.backupPasswordMismatch);
      return;
    }
    setError(null);
    setWork(true);
    try {
      await allowPaint();
      const createdAt = new Date();
      const encrypted = encryptSnapshotBackup(useFinanceStore.getState().snapshot, password);
      if (filePicker) {
        const name = `Polt-backup-${createdAt.toISOString().replace(/[:.]/g, '-')}.json`;
        if (await saveBackupDocument(name, encrypted)) {
          useFinanceStore.getState().updateSettings({ lastBackupFileAt: new Date().toISOString() });
          hapticSuccess();
          appToast(copy.backupFileSaved);
        }
      } else {
        await Share.share({ message: encrypted, title: copy.backupShareTitle });
      }
    } catch {
      fail(copy.backupFileError);
    } finally {
      setPassword('');
      setConfirmation('');
      setWork(false);
    }
  };

  const inspect = async () => {
    if (!raw.trim() || busy) return;
    if (raw.length > MAX_BACKUP_BYTES) {
      fail(copy.backupFileTooLarge);
      return;
    }
    setError(null);
    setWork(true);
    try {
      await allowPaint();
      const passwordToUse = backupPasswordValid(restorePassword) ? restorePassword : undefined;
      const result = resolveBackupInput(raw.trim(), passwordToUse);
      if (!result.ok) {
        fail(
          result.error === 'password-required'
            ? copy.backupPasswordRequired
            : result.error === 'mac' || result.error === 'decrypt'
            ? copy.backupPasswordWrong
            : copy.restoreInvalid,
        );
        return;
      }
      setRestorePassword('');
      setPreview(result.data);
    } finally {
      setWork(false);
    }
  };

  const apply = () => {
    if (busy || !preview) return;
    const result = useFinanceStore.getState().restorePreparedBackup(preview);
    if (!result.ok) {
      fail(result.error === 'busy' ? copy.restoreBusy : copy.restoreFail);
      return;
    }
    clearSelection();
    hapticSuccess();
    appToast(copy.restoreOk);
  };

  const undo = () => {
    if (busy) return;
    const result = useFinanceStore.getState().undoBackupRestore();
    if (!result.ok) {
      fail(result.error === 'busy' ? copy.restoreBusy : copy.restoreFail);
      return;
    }
    setUndoConfirm(false);
    setError(null);
    hapticSuccess();
    appToast(copy.restoreUndoDone);
  };

  return (
    <>
      <SettingsSection title={copy.backupSaveSection}>
        <View style={styles.panel}>
          <AppText variant="caption" style={styles.right}>
            {copy.backupEncryptedHint}
          </AppText>
          <AppText variant="caption" style={styles.right}>
            {latestFileAt ? toJalaliLabel(latestFileAt) : copy.syncNever}
          </AppText>
          <TextInput
            accessibilityLabel={copy.backupPasswordExport}
            value={password}
            onChangeText={setPassword}
            placeholder={copy.backupPasswordExport}
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            textAlign="right"
            style={styles.input}
          />
          <TextInput
            accessibilityLabel={copy.backupPasswordConfirm}
            value={confirmation}
            onChangeText={setConfirmation}
            placeholder={copy.backupPasswordConfirm}
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            textAlign="right"
            style={styles.input}
          />
          <PrimaryButton
            label={filePicker ? copy.exportFullBackup : copy.backupShareTitle}
            disabled={busy}
            onPress={() => void save()}
          />
        </View>
      </SettingsSection>
      <SettingsSection title={copy.restoreBackup}>
        <View style={styles.panel}>
          {filePicker ? (
            <PrimaryButton
              label={copy.restoreBackupHint}
              disabled={busy}
              onPress={() => {
                setError(null);
                setPreview(null);
                setRestorePassword('');
                setLegacyOpen(false);
                setPaste('');
                void pickBackupDocument();
              }}
            />
          ) : null}
          {!document.selected && !preview ? (
            <PressScale
              accessibilityRole="button"
              style={styles.action}
              disabled={busy}
              onPress={() => {
                setError(null);
                setLegacyOpen(current => !current);
              }}>
              <AppText style={styles.actionText}>{copy.restorePasteTitle}</AppText>
            </PressScale>
          ) : null}
          {document.selected || legacyOpen ? (
            preview ? (
              <>
                <AppText variant="label" style={styles.right}>
                  {copy.restorePreview}
                </AppText>
                {Number.isFinite(Date.parse(preview.exportedAt)) ? (
                  <AppText variant="caption" style={styles.right}>
                    {interpolate(copy.restorePreviewDate, {
                      date: toJalaliLabel(preview.exportedAt),
                    })}
                  </AppText>
                ) : null}
                <AppText style={styles.right}>
                  {interpolate(copy.restorePreviewCounts, {
                    accounts: preview.accounts.length,
                    transactions: preview.transactions.length,
                    budgets: preview.budgets?.length ?? 0,
                    goals: preview.goals?.length ?? 0,
                    obligations:
                      (preview.installmentPlans?.length ?? 0) +
                      (preview.cheques?.length ?? 0) +
                      (preview.debts?.length ?? 0),
                  })}
                </AppText>
                <AppText style={styles.message}>{copy.restoreReplaceHint}</AppText>
                <PrimaryButton label={copy.restoreConfirm} disabled={busy} onPress={apply} />
              </>
            ) : (
              <>
                {document.selected?.name ? (
                  <AppText numberOfLines={2} style={styles.right}>
                    {document.selected.name}
                  </AppText>
                ) : null}
                {legacyOpen ? (
                  <TextInput
                    accessibilityLabel={copy.restorePasteTitle}
                    value={paste}
                    onChangeText={setPaste}
                    placeholder={copy.restorePasteBody}
                    multiline
                    placeholderTextColor={colors.textMuted}
                    textAlign="right"
                    style={[styles.input, styles.multiline]}
                  />
                ) : null}
                <TextInput
                  accessibilityLabel={copy.backupPasswordRestore}
                  value={restorePassword}
                  onChangeText={setRestorePassword}
                  placeholder={copy.backupPasswordRestore}
                  placeholderTextColor={colors.textMuted}
                  textAlign="right"
                  secureTextEntry
                  style={styles.input}
                />
                <PrimaryButton
                  label={copy.restoreInspect}
                  disabled={busy || !raw}
                  onPress={() => void inspect()}
                />
              </>
            )
          ) : null}
          {document.selected || legacyOpen ? (
            <PressScale
              accessibilityRole="button"
              style={styles.action}
              disabled={busy}
              onPress={clearSelection}>
              <AppText style={styles.actionText}>{dict.common.cancel}</AppText>
            </PressScale>
          ) : null}
          {busy ? (
            <AppText accessibilityLiveRegion="polite" style={styles.right}>
              {copy.backupWorking}
            </AppText>
          ) : null}
          {message ? (
            <AppText accessibilityLiveRegion="polite" style={styles.message}>
              {message}
            </AppText>
          ) : null}
        </View>
      </SettingsSection>
      {canUndo ? (
        <SettingsSection title={copy.restoreUndo}>
          <View style={styles.panel}>
            <AppText style={styles.right}>{copy.restoreUndoHint}</AppText>
            <PrimaryButton
              label={undoConfirm ? dict.common.confirm : copy.restoreUndo}
              disabled={busy}
              onPress={() => {
                if (undoConfirm) undo();
                else setUndoConfirm(true);
              }}
            />
            {undoConfirm ? (
              <PressScale
                accessibilityRole="button"
                style={styles.action}
                disabled={busy}
                onPress={() => setUndoConfirm(false)}>
                <AppText style={styles.actionText}>{dict.common.cancel}</AppText>
              </PressScale>
            ) : null}
          </View>
        </SettingsSection>
      ) : null}
    </>
  );
}
