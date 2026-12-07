import { describeTools, isToolCall } from './registry';

describe('isToolCall', () => {
  it('accepts a well-formed call', () => {
    expect(isToolCall({ tool: 'categorySpend', args: { period: 'current', category: 'food' } })).toBe(true);
    expect(isToolCall({ tool: 'balance', args: {} })).toBe(true);
  });

  it.each([
    ['unknown tool', { tool: 'deleteEverything', args: {} }],
    ['missing args', { tool: 'balance' }],
    ['missing param', { tool: 'transfers', args: {} }],
    ['bad enum', { tool: 'categorySpend', args: { period: 'current', category: 'crypto' } }],
    ['out of range', { tool: 'topCategories', args: { period: 'current', limit: 50 } }],
    ['not an integer', { tool: 'topMerchants', args: { days: 30.5 } }],
    ['extra key', { tool: 'balance', args: { accountId: 'x' } }],
    ['prototype key', { tool: 'toString', args: {} }],
    ['not an object', 'balance'],
  ])('refuses %s', (_name, value) => {
    expect(isToolCall(value)).toBe(false);
  });
});

describe('describeTools', () => {
  it('lists every tool with a description and plain-data params', () => {
    const tools = describeTools();
    expect(tools.map(t => t.name)).toContain('forecast');
    expect(tools.every(t => t.description.length > 0)).toBe(true);
    expect(JSON.parse(JSON.stringify(tools))).toEqual(tools);
  });
});
