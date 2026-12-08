import type { Cheque } from '../../types/obligations';

const DAY = 86_400_000;

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Whole local days from today to the cheque's due date; negative when it is overdue. */
export function chequeDaysLeft(cheque: Pick<Cheque, 'dueDate'>, now: Date): number {
  return Math.round((startOfDay(new Date(cheque.dueDate)) - startOfDay(now)) / DAY);
}

export type ChequeCoverage =
  | { kind: 'bounced'; cheque: Cheque }
  | { kind: 'short'; cheque: Cheque; shortRial: number }
  | { kind: 'covered'; cheque: Cheque }
  | { kind: 'clear' };

export type ChequeSummary = {
  /** Issued, still pending, due on or before the month end (overdue included). */
  toPay: Cheque[];
  toPayRial: number;
  /** Received, still pending, due on or before the month end. */
  toCollect: Cheque[];
  toCollectRial: number;
  coverage: ChequeCoverage;
  /** Issued cheques recorded as bounced and not yet resolved. */
  bouncedCount: number;
};

/**
 * What the cheque page leads with. Coverage walks the issued cheques due in the next
 * `horizonDays` in date order and checks the liquid balance (plus received cheques that
 * clear first) against them; the first one that would not clear is the one to warn about.
 */
export function chequeSummary(
  cheques: Cheque[],
  now: Date,
  monthEnd: Date,
  liquidRial: number,
  horizonDays = 30,
): ChequeSummary {
  const pending = cheques.filter(c => c.status === 'pending');
  const byDate = (a: Cheque, b: Cheque) => a.dueDate.localeCompare(b.dueDate);
  const end = monthEnd.getTime();
  const toPay = pending.filter(c => c.direction === 'issued' && new Date(c.dueDate).getTime() <= end).sort(byDate);
  const toCollect = pending.filter(c => c.direction === 'received' && new Date(c.dueDate).getTime() <= end).sort(byDate);
  const bounced = cheques.filter(c => c.direction === 'issued' && c.status === 'bounced');

  let coverage: ChequeCoverage = { kind: 'clear' };
  if (bounced.length) {
    coverage = { kind: 'bounced', cheque: [...bounced].sort((a, b) => (b.statusAt ?? '').localeCompare(a.statusAt ?? ''))[0] };
  } else {
    const window = pending
      .filter(c => chequeDaysLeft(c, now) <= horizonDays && (c.direction === 'issued' || chequeDaysLeft(c, now) >= 0))
      // Same-day receipts are not guaranteed to arrive before an issued cheque clears.
      .sort((a, b) => startOfDay(new Date(a.dueDate)) - startOfDay(new Date(b.dueDate)) ||
        Number(a.direction === 'received') - Number(b.direction === 'received'));
    let balance = liquidRial;
    let firstOut: Cheque | undefined;
    for (const c of window) {
      if (c.direction === 'received') {
        balance += c.amountRial;
        continue;
      }
      firstOut = firstOut ?? c;
      balance -= c.amountRial;
      if (balance < 0) {
        coverage = { kind: 'short', cheque: c, shortRial: -balance };
        break;
      }
    }
    if (coverage.kind === 'clear' && firstOut) {
      coverage = { kind: 'covered', cheque: firstOut };
    }
  }

  return {
    toPay,
    toPayRial: toPay.reduce((s, c) => s + c.amountRial, 0),
    toCollect,
    toCollectRial: toCollect.reduce((s, c) => s + c.amountRial, 0),
    coverage,
    bouncedCount: bounced.length,
  };
}
