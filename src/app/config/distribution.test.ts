import { appDownloadUrl, resolveDistributionChannel } from './distribution';

describe('signed distribution channel', () => {
  it.each(['bazaar', 'myket', 'direct'] as const)('recognizes %s', channel => {
    expect(resolveDistributionChannel(channel)).toBe(channel);
  });
  it.each([undefined, null, '', 'play', { channel: 'direct' }])('fails closed for invalid native metadata %p', value => {
    expect(resolveDistributionChannel(value)).toBe('unknown');
  });
  it.each([
    ['bazaar', 'https://cafebazaar.ir/app/ir.maliai.app'],
    ['myket', 'https://myket.ir/app/ir.maliai.app'],
  ] as const)('keeps %s invitations and updates on the matching store', (channel, url) => {
    expect(appDownloadUrl(channel, 'https://example.org/direct.apk', 'https://example.org/update.json')).toBe(url);
  });
  it('does not fall back to direct downloads when the channel is unknown', () => {
    expect(appDownloadUrl('unknown', 'https://example.org/app.apk')).toBeUndefined();
  });
  it('preserves existing GitHub direct-distribution links', () => {
    expect(appDownloadUrl('direct', '', 'https://github.com/owner/project/releases/latest/download/update.json')).toBe('https://github.com/owner/project/releases/latest');
  });
  // eslint-disable-next-line no-script-url -- Untrusted input must be rejected, never opened.
  it.each(['http://example.org/app.apk', 'javascript:alert(1)', 'https://user:password@example.org', 'not a URL'])('rejects an invalid direct download link %s', url => {
    expect(appDownloadUrl('direct', url, '')).toBeUndefined();
  });
  it('accepts a configured HTTPS direct download page', () => {
    expect(appDownloadUrl('direct', 'https://example.org/app.apk', '')).toBe('https://example.org/app.apk');
  });
});
