import { chequeDaysLeft, chequeSummary } from './cheques';
import type { Cheque } from '../../types/obligations';

const now = new Date(2026, 11, 8, 10, 0);
const monthEnd = new Date(2026, 11, 21, 23, 59);
const at = (d: number) => new Date(2026, 11, d, 12, 0).toISOString();

const cheque = (over: Partial<Cheque>): Cheque => ({
  id: over.id ?? 'c',
  direction: 'issued',
  amountRial: 10_000_000,
  dueDate: at(15),
  counterparty: 'x',
  status: 'pending',
  createdAt: at(1),
  updatedAt: at(1),
  ...over,
});

it('counts whole days, negative when overdue', () => {
  expect(chequeDaysLeft({ dueDate: at(15) }, now)).toBe(7);
  expect(chequeDaysLeft({ dueDate: at(5) }, now)).toBe(-3);
});

it('sums only pending cheques due by the month end', () => {
  const s = chequeSummary(
    [
      cheque({ id: 'a', amountRial: 5 }),
      cheque({ id: 'b', amountRial: 7, dueDate: at(30) }),
      cheque({ id: 'c', amountRial: 3, status: 'cleared' }),
      cheque({ id: 'd', amountRial: 4, direction: 'received', dueDate: at(10) }),
    ],
    now,
    monthEnd,
    100,
  );
  expect(s.toPay.map(c => c.id)).toEqual(['a']);
  expect(s.toPayRial).toBe(5);
  expect(s.toCollectRial).toBe(4);
});

it('warns about the first issued cheque the balance cannot cover', () => {
  const s = chequeSummary(
    [cheque({ id: 'a', amountRial: 60, dueDate: at(10) }), cheque({ id: 'b', amountRial: 60, dueDate: at(14) })],
    now,
    monthEnd,
    100,
  );
  expect(s.coverage).toMatchObject({ kind: 'short', shortRial: 20 });
  expect(s.coverage.kind === 'short' && s.coverage.cheque.id).toBe('b');
});

it('counts a received cheque that clears first towards coverage', () => {
  const s = chequeSummary(
    [cheque({ id: 'in', direction: 'received', amountRial: 50, dueDate: at(9) }), cheque({ id: 'out', amountRial: 120, dueDate: at(12) })],
    now,
    monthEnd,
    100,
  );
  expect(s.coverage).toMatchObject({ kind: 'covered' });
});

it('puts a bounced issued cheque first', () => {
  const s = chequeSummary([cheque({ id: 'x', status: 'bounced', statusAt: at(7) })], now, monthEnd, 0);
  expect(s.coverage.kind).toBe('bounced');
  expect(s.bouncedCount).toBe(1);
});

it('does not fund future payments with an overdue uncollected cheque', () => {
  const s = chequeSummary([
    cheque({ direction: 'received', amountRial: 50, dueDate: at(7) }),
    cheque({ amountRial: 120, dueDate: at(12) }),
  ], now, monthEnd, 100);
  expect(s.coverage).toMatchObject({ kind: 'short', shortRial: 20 });
});

it('does not assume same-day receipts arrive before outgoing payments', () => {
  const incoming = cheque({ direction: 'received', amountRial: 50, dueDate: at(12) });
  const outgoing = cheque({ amountRial: 120, dueDate: at(12) });
  for (const cheques of [[incoming, outgoing], [outgoing, incoming]]) {
    expect(chequeSummary(cheques, now, monthEnd, 100).coverage).toMatchObject({ kind: 'short', shortRial: 20 });
  }
});
