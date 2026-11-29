import mellatDeposit from '../tests/fixtures/sms/mellat/deposit.json';
import mellatTwinOne from '../tests/fixtures/sms/mellat/deposit/mellat-twin-deposit-1001.json';
import mellatTwinTwo from '../tests/fixtures/sms/mellat/deposit/mellat-twin-deposit-1002.json';
import mellatWithdrawal from '../tests/fixtures/sms/mellat/withdrawal/mellat-withdrawal-001.json';
import melliDeposit from '../tests/fixtures/sms/melli/deposit/melli-deposit-001.json';
import { hasDedicatedSmsParser } from '../src/features/sms/pipeline/run';
import { runFixture } from '../src/features/sms/fixtures/runner';
import { isRunnableFixture, type SmsFixture } from '../src/features/sms/fixtures/schema';

describe('real bank fixtures', () => {
  it('Mellat deposit fixture is marked until a real SMS is provided', () => {
    expect(mellatDeposit.status).toBe('NEEDS_FIXTURES');
    expect(isRunnableFixture(mellatWithdrawal as SmsFixture)).toBe(false);
  });

  it.each([mellatTwinOne, mellatTwinTwo, melliDeposit])(
    'runs the recorded $id against current dedicated coverage',
    sample => {
      const fixture = sample as SmsFixture;
      expect(isRunnableFixture(fixture)).toBe(true);
      expect(hasDedicatedSmsParser(fixture.bankId)).toBe(true);
      const result = runFixture(fixture);
      expect(result.fields.filter(field => field.expected != null && field.expected !== '' && !field.pass)).toEqual([]);
      expect(result.passed).toBe(true);
    },
  );

  it('keeps banks with only placeholder fixtures on general coverage', () => {
    expect(['saman', 'pasargad', 'tejarat'].every(id => !hasDedicatedSmsParser(id))).toBe(true);
  });
});
