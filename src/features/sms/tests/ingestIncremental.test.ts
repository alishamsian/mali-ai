import { emptySnapshot } from '../../../database/schema/snapshot';
import { accountFromSms, ingestIncomingSms, resolveAccountId } from '../ingest';
import { addVerifiedSender } from '../senders/verified';

describe('SMS account ownership', () => {
  const card = (last4?: string, bankId = 'mellat') => accountFromSms({
    userId: 'u1', bankId, cardLast4: last4, now: '2026-11-02T06:00:00.000Z',
  });
  it('keeps a new card separate from another card at the same bank', () => {
    const snapshot = emptySnapshot('u1');
    snapshot.accounts = [card('1234')];
    expect(resolveAccountId(snapshot, 'mellat', '1234')).toBe(snapshot.accounts[0].id);
    expect(resolveAccountId(snapshot, 'mellat', '5678')).toBeUndefined();
  });
  it('does not guess between cards when the SMS has no card identifier', () => {
    const snapshot = emptySnapshot('u1');
    snapshot.accounts = [card('1234'), card('5678')];
    expect(resolveAccountId(snapshot, 'mellat')).toBeUndefined();
    snapshot.accounts.push(card());
    expect(resolveAccountId(snapshot, 'mellat')).toBe('acc_sms_mellat_main');
  });
  it('does not guess between banks when the same suffix is used twice', () => {
    const snapshot = emptySnapshot('u1');
    snapshot.accounts = [card('1234'), card('1234', 'melli')];
    expect(resolveAccountId(snapshot, undefined, '1234')).toBeUndefined();
    expect(resolveAccountId(snapshot, 'melli', '1234')).toBe('acc_sms_melli_1234');
  });
  it('creates a separate account when ingesting a real message for a second card', () => {
    const snapshot = emptySnapshot('u1');
    snapshot.settings.smsProcessingEnabled = true;
    snapshot.settings.bankConnections = addVerifiedSender([], 'mellat', '9909', 'user_selected_sms');
    snapshot.accounts = [card('1234')];
    const result = ingestIncomingSms(snapshot, {
      sender: '9909',
      body: 'بانک ملت\nخرید از دیجی کالا\nمبلغ 2,500,000 ریال کسر شد\nمانده 98,000,000\nکارت ****5678',
      receivedAt: '2026-11-02T06:00:00.000Z', sourceSmsId: 'second-card',
    });
    expect(result.transaction?.accountId).toBe('acc_sms_mellat_5678');
    expect(result.account?.cardLast4).toBe('5678');
  });
});

describe('ingestIncomingSms verified-sender mode', () => {
  test('TEST 16: unverified sender ignored; verified sender processed despite selectedBankIds', () => {
    const snapshot = emptySnapshot('u1');
    snapshot.settings.smsProcessingEnabled = true;
    snapshot.settings.selectedBankIds = ['melli'];
    snapshot.settings.bankConnections = addVerifiedSender(
      [],
      'mellat',
      '9909',
      'user_selected_sms',
    );

    const payload = {
      sender: '9909',
      body: 'بانک ملت\nواریز مبلغ 250000 ریال\nمانده 1000000',
      receivedAt: new Date().toISOString(),
      sourceSmsId: 'sms-mellat-1',
    };

    const live = ingestIncomingSms(snapshot, payload, { mode: 'live' });
    expect(live.kind).not.toBe('ignored');

    const other = ingestIncomingSms(
      snapshot,
      { ...payload, sender: '983000', sourceSmsId: 'sms-other' },
      { mode: 'live' },
    );
    expect(other.kind).toBe('ignored');
  });

  test('TEST 15: verified sender unfamiliar transactional body → unknown or non_transactional', () => {
    const snapshot = emptySnapshot('u1');
    snapshot.settings.smsProcessingEnabled = true;
    snapshot.settings.bankConnections = addVerifiedSender(
      [],
      'mellat',
      '9909',
      'user_selected_sms',
    );

    const result = ingestIncomingSms(
      snapshot,
      {
        sender: '9909',
        body: 'بانک ملت اطلاع رسانی عمومی بدون مبلغ مشخص',
        receivedAt: new Date().toISOString(),
        sourceSmsId: 'sms-odd-1',
      },
      { mode: 'incremental' },
    );

    expect(['unknown', 'non_transactional']).toContain(result.kind);
  });
});
