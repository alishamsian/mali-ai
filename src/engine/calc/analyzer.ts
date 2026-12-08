/**
 * Plain loan / instalment / deposit / inflation maths for the analyser screen.
 * Amounts are in whatever unit the caller uses (the screen uses million toman);
 * rates are yearly percentages. Nothing here gives advice — it only computes.
 */

/** Level monthly payment of an amortising loan. */
export function loanPayment(principal: number, annualPct: number, months: number): number {
  if (months <= 0) {
    return 0;
  }
  const r = annualPct / 1200;
  return r ? (principal * r) / (1 - Math.pow(1 + r, -months)) : principal / months;
}

/** Principal and interest paid, summed over every `group` months (e.g. 12 = per year). */
export function amortize(principal: number, monthlyRate: number, payment: number, months: number, group: number): [number, number][] {
  const out: [number, number][] = [];
  let balance = principal;
  let pr = 0;
  let it = 0;
  for (let i = 1; i <= months; i++) {
    const interest = balance * monthlyRate;
    const paid = Math.max(0, Math.min(balance, payment - interest));
    balance -= paid;
    pr += paid;
    it += interest;
    if (i % group === 0 || i === months) {
      out.push([pr, it]);
      pr = 0;
      it = 0;
    }
  }
  return out;
}

/** Today's value of `months` equal payments when prices rise `inflationPct` a year. */
export function presentValueOfPayments(payment: number, months: number, inflationPct: number): number {
  const im = Math.pow(1 + inflationPct / 100, 1 / 12) - 1;
  return im ? (payment * (1 - Math.pow(1 + im, -months))) / im : payment * months;
}

/**
 * The yearly rate hidden in a «pay X down, then k payments of Y» offer, compared to
 * the cash price. Found by bisection on the monthly rate.
 */
export function instalmentEffectiveRate(cashPrice: number, downPayment: number, monthly: number, count: number): number {
  const financed = cashPrice - downPayment;
  if (financed <= 0 || monthly <= 0 || count <= 0) {
    return 0;
  }
  if (monthly * count <= financed) {
    return 0;
  }
  let lo = 1e-7;
  let hi = 0.5;
  for (let i = 0; i < 80; i++) {
    const r = (lo + hi) / 2;
    const pv = (monthly * (1 - Math.pow(1 + r, -count))) / r;
    if (pv > financed) {
      lo = r;
    } else {
      hi = r;
    }
  }
  const r = (lo + hi) / 2;
  return (Math.pow(1 + r, 12) - 1) * 100;
}

/** Real (after-inflation) yearly return of a nominal rate. */
export function realReturnPct(nominalPct: number, inflationPct: number): number {
  return ((1 + nominalPct / 100) / (1 + inflationPct / 100) - 1) * 100;
}

/** Years until prices double at a yearly inflation rate. */
export function doublingYears(inflationPct: number): number {
  return inflationPct > 0 ? Math.log(2) / Math.log(1 + inflationPct / 100) : Infinity;
}

/** Share of income a monthly payment takes, and how that reads against the 30% / 40% marks. */
export function paymentLoad(payment: number, monthlyIncome: number): { share: number; level: 'ok' | 'edge' | 'heavy' } {
  const share = monthlyIncome > 0 ? payment / monthlyIncome : 1;
  return { share, level: share <= 0.3 ? 'ok' : share <= 0.4 ? 'edge' : 'heavy' };
}

/** Months to reach what is left of a goal at a monthly saving; Infinity when nothing is left over. */
export function monthsToReach(remaining: number, monthlySaving: number): number {
  if (remaining <= 0) {
    return 0;
  }
  return monthlySaving > 0 ? Math.ceil(remaining / monthlySaving) : Infinity;
}
