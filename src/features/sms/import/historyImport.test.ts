import { detectBanksQuickly, importBankSms } from './historyImport';
import { readBankSenderBatch, readSenderSamples } from '../native/SmsModule';
import { emptySnapshot } from '../../../database/schema/snapshot';
import { useFinanceStore } from '../../../store/finance/store';

jest.mock('../native/SmsModule', () => ({
  ...jest.requireActual('../native/SmsModule'),
  readSenderSamples: jest.fn(),
  readBankSenderBatch: jest.fn(),
}));

const melli = 'بانك ملي ايران\nانتقال:1,500,000+\nحساب:61008\nمانده:117,896,079\n0603-19:36';
const sms = (sender: string, body: string) => ({
  sourceSmsId: `${sender}-${body.length}`,
  sender,
  body,
  receivedAt: '2026-10-01T10:00:00Z',
});

test('finds banks from a few samples per sender and estimates the import window from counts', async () => {
  jest.mocked(readSenderSamples).mockResolvedValue([
    // 4 of 5 samples are transactions; 300 messages fall in the import window.
    {
      sender: '9830009417',
      count: 2400,
      recentCount: 300,
      rows: [
        ...Array.from({ length: 4 }, () => sms('9830009417', melli)),
        sms('9830009417', 'رمز پویا: 123456'),
      ],
    },
    { sender: 'Irancell', count: 9000, recentCount: 800, rows: [sms('Irancell', 'بسته فعال شد')] },
  ]);
  const found = await detectBanksQuickly(Date.parse('2026-10-20T10:00:00Z'));
  expect(found.map(f => [f.bankId, f.sender, f.transactionCount])).toEqual([
    ['melli', '9830009417', 240],
  ]);
  // One pass over a year of senders; message bodies beyond the samples never cross over.
  expect(jest.mocked(readSenderSamples).mock.calls[0][0].minDateMs).toBe(
    Date.parse('2026-10-20T10:00:00Z') - 365 * 86_400_000,
  );
});

test('partial import preserves committed rows and skips them when the same window resumes', async () => {
  const store = useFinanceStore.getState();
  await store.hydrate();
  useFinanceStore.setState({ snapshot: emptySnapshot() });
  store.verifyBankSender({ bankId: 'mellat', sender: '9909' });
  const payloads = [1, 2, 3].map(i => ({
    sender: '9909',
    sourceSmsId: String(i),
    receivedAt: new Date(Date.UTC(2026, 10, 25, 8, i)).toISOString(),
    body: `بانک ملت\nواریز مبلغ 500,000 ریال\nمانده ${1_000_000 + i * 500_000} ریال`,
  }));
  jest.mocked(readBankSenderBatch).mockResolvedValue(payloads);
  const input = {
    senders: ['9909'],
    fromMs: Date.UTC(2026, 10, 1),
    toMs: Date.UTC(2026, 10, 30),
  };
  let pause = false;
  const first = await importBankSms({
    ...input,
    shouldPause: () => pause,
    onProgress: done => { pause = done > 0; },
  });
  expect(first).toMatchObject({ paused: true, created: 1 });
  expect(useFinanceStore.getState().snapshot.transactions).toHaveLength(1);

  const resumed = await importBankSms(input);
  expect(resumed).toMatchObject({ paused: false, created: 2 });
  const snapshot = useFinanceStore.getState().snapshot;
  expect(snapshot.transactions.map(tx => tx.sourceSmsId).sort()).toEqual(['1', '2', '3']);
  expect(snapshot.accounts[0].balanceRial).toBe(2_500_000);
});
