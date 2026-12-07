import { NativeModules, Platform } from 'react-native';
import { appToast } from '../../components/ui/AppAlert';
import { transactionsToCsv } from '../../engine/insights/transactionCsv';
import { t } from '../../i18n';
import type { FinancialAccount, Transaction } from '../../types/finance';
import { isGuestFingerprint } from '../../database/seed/guestPreview';

type CsvDocuments = { saveCsv?: (filename: string, text: string) => Promise<true | null> };
let saving = false;

export async function exportTransactionCsv(
  transactions: Transaction[],
  accounts: Pick<FinancialAccount, 'id' | 'name'>[],
  options: { notes?: boolean } = {},
): Promise<void> {
  if (saving) {
    return;
  }
  const copy = t().csv;
  const module = Platform.OS === 'android' ? NativeModules.BackupDocuments as CsvDocuments | undefined : undefined;
  if (!module?.saveCsv) {
    appToast(copy.unavailable);
    return;
  }
  const rows = transactions.filter(tx => !isGuestFingerprint(tx.fingerprint, tx.id));
  if (!rows.length) {
    appToast(copy.empty);
    return;
  }
  saving = true;
  try {
    const now = new Date();
    const date = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('-');
    if (await module.saveCsv(`poolet-transactions-${date}.csv`, transactionsToCsv(rows, accounts, options))) {
      appToast(copy.saved);
    }
  } catch (error) {
    const oversized = (error as { code?: string } | null)?.code === 'backup-file-size';
    appToast(oversized ? copy.tooLarge : copy.failed);
  } finally {
    saving = false;
  }
}
