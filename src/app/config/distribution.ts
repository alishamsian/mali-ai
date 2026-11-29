import { NativeModules } from 'react-native';
import { URL } from 'react-native-url-polyfill';
import { env } from './env';

export type DistributionChannel = 'bazaar' | 'myket' | 'direct' | 'unknown';

export function resolveDistributionChannel(value: unknown): DistributionChannel {
  return value === 'bazaar' || value === 'myket' || value === 'direct' ? value : 'unknown';
}

// Missing native metadata disables direct update checks (including old development binaries).
export const DISTRIBUTION_CHANNEL = resolveDistributionChannel(NativeModules.AppDistribution?.channel);
export const STORE_NAMES = { bazaar: 'بازار', myket: 'مایکت' } as const;
const APP_ID = 'ir.maliai.app';

function httpsUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function appDownloadUrl(
  channel: DistributionChannel = DISTRIBUTION_CHANNEL,
  directUrl = env.appDownloadUrl,
  manifestUrl = env.updateManifestUrl,
): string | undefined {
  if (channel === 'bazaar') return `https://cafebazaar.ir/app/${APP_ID}`;
  if (channel === 'myket') return `https://myket.ir/app/${APP_ID}`;
  if (channel !== 'direct') return undefined;
  if (directUrl) return httpsUrl(directUrl);
  // Existing direct installations already configure this GitHub release manifest.
  const githubRelease = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/releases\/latest\/download\/update\.json$/.exec(manifestUrl);
  return githubRelease ? httpsUrl(`https://github.com/${githubRelease[1]}/releases/latest`) : undefined;
}
