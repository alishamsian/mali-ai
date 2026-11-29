import { parseSearchQuery } from './parseQuery';

const now = new Date('2026-11-12T12:00:00');

test('reads amounts in toman, relative dates and leaves the rest as text', () => {
  const q = parseSearchQuery('کافه ماه قبل بیشتر از ۲۰۰ هزار', now);
  expect(q.text).toBe('کافه');
  expect(q.minRial).toBe(2_000_000);
  expect(q.fromMs).toBeLessThan(q.toMs as number);
  expect(q.chips).toEqual(['بیشتر از 200 هزار', 'ماه قبل']);
  expect(parseSearchQuery('کمتر از ۱.۵ میلیون', now).maxRial).toBe(15_000_000);
  expect(parseSearchQuery('دیروز', now).toMs).toBe(new Date('2026-11-12T00:00:00').getTime());
  expect(parseSearchQuery('اسنپ', now)).toEqual({ text: 'اسنپ', chips: [] });
});
