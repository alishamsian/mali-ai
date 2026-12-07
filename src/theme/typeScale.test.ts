import { compactSize, compactText } from './typeScale';

test('every written size lands on one of the eight roles', () => {
  expect([10, 10.5, 11.5].map(compactSize)).toEqual([11, 11, 11]);
  expect([12, 12.5, 13, 13.5, 14, 15].map(compactSize)).toEqual([12, 12, 13, 13, 14, 14]);
  expect([16, 18, 20, 22, 26, 28, 31, 36].map(compactSize)).toEqual([16, 16, 20, 20, 24, 24, 32, 32]);
  expect(compactSize(52)).toBe(50);
});

test('a given line height becomes the role line height; none stays none', () => {
  expect(compactText({ fontSize: 22, lineHeight: 34 })).toEqual({ fontSize: 20, lineHeight: 32 });
  expect(compactText({ fontSize: 13, lineHeight: 26 })).toEqual({ fontSize: 13, lineHeight: 26 });
  expect(compactText({ fontSize: 14 })).toEqual({ fontSize: 14, lineHeight: undefined });
  expect(compactText({ color: 'red' })).toEqual({ color: 'red' });
});
