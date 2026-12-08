import {
  amortize,
  doublingYears,
  instalmentEffectiveRate,
  loanPayment,
  monthsToReach,
  paymentLoad,
  presentValueOfPayments,
  realReturnPct,
} from './analyzer';

it('computes a level loan payment', () => {
  // 200 at 23% over 36 months ≈ 7.74 a month.
  expect(loanPayment(200, 23, 36)).toBeCloseTo(7.742, 2);
  expect(loanPayment(120, 0, 12)).toBe(10);
});

it('splits payments into principal and interest that add up', () => {
  const pay = loanPayment(200, 23, 36);
  const rows = amortize(200, 23 / 1200, pay, 36, 12);
  expect(rows).toHaveLength(3);
  const principal = rows.reduce((s, [p]) => s + p, 0);
  const interest = rows.reduce((s, [, i]) => s + i, 0);
  expect(principal).toBeCloseTo(200, 4);
  expect(principal + interest).toBeCloseTo(pay * 36, 4);
});

it('discounts future payments by inflation', () => {
  expect(presentValueOfPayments(10, 12, 0)).toBe(120);
  expect(presentValueOfPayments(10, 12, 35)).toBeLessThan(120);
});

it('finds the hidden rate in an instalment offer', () => {
  // 60 cash, 20 down, 12 × 4.2 → about 55% a year.
  const eff = instalmentEffectiveRate(60, 20, 4.2, 12);
  expect(eff).toBeGreaterThan(50);
  expect(eff).toBeLessThan(60);
  expect(instalmentEffectiveRate(60, 20, 3, 12)).toBe(0);
});

it('reads payment load against the 30/40 marks', () => {
  expect(paymentLoad(9, 42).level).toBe('ok');
  expect(paymentLoad(15, 42).level).toBe('edge');
  expect(paymentLoad(20, 42).level).toBe('heavy');
});

it('handles real return, doubling time and goal months', () => {
  expect(realReturnPct(25, 35)).toBeCloseTo(-7.41, 1);
  expect(doublingYears(35)).toBeCloseTo(2.31, 1);
  expect(monthsToReach(26, 6.5)).toBe(4);
  expect(monthsToReach(26, 0)).toBe(Infinity);
});
