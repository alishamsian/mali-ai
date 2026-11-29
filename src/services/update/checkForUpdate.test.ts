import { Linking } from 'react-native';
import { checkForUpdate, isNewerVersion } from './checkForUpdate';
import * as distribution from '../../app/config/distribution';
import { env } from '../../app/config/env';
import { appAlert } from '../../components/ui/AppAlert';
import { getStorageDriver } from '../../database/drivers/storageBootstrap';

jest.mock('../../app/config/distribution', () => ({ __esModule: true, DISTRIBUTION_CHANNEL: 'direct' }));
jest.mock('../../components/ui/AppAlert', () => ({ appAlert: jest.fn() }));
jest.mock('../../database/drivers/storageBootstrap', () => ({ getStorageDriver: jest.fn() }));

describe('channel-aware update checks', () => {
  const originalFetch = globalThis.fetch;
  const fetchMock = jest.fn();
  const storage = { get: jest.fn(() => undefined as string | undefined), set: jest.fn() };
  beforeEach(() => {
    jest.clearAllMocks();
    globalThis.fetch = fetchMock;
    (getStorageDriver as jest.Mock).mockReturnValue(storage);
    jest.replaceProperty(env, 'updateManifestUrl', 'https://github.com/owner/project/releases/latest/download/update.json');
    jest.replaceProperty(distribution, 'DISTRIBUTION_CHANNEL', 'direct');
  });
  afterEach(() => { jest.restoreAllMocks(); globalThis.fetch = originalFetch; });

  it.each(['bazaar', 'myket', 'unknown'] as const)('never fetches a direct update from the %s build', async channel => {
    jest.replaceProperty(distribution, 'DISTRIBUTION_CHANNEL', channel);
    await checkForUpdate();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getStorageDriver).not.toHaveBeenCalled();
    expect(appAlert).not.toHaveBeenCalled();
  });
  it('retains update notifications and the download link for direct installations', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ versionName: '99.0.0', url: 'https://example.org/app.apk' }) });
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await checkForUpdate();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(appAlert).toHaveBeenCalledTimes(1);
    const buttons = (appAlert as jest.Mock).mock.calls[0][2];
    buttons[0].onPress();
    expect(open).toHaveBeenCalledWith('https://example.org/app.apk');
  });
  it('keeps the existing interval between direct update checks', async () => {
    storage.get.mockReturnValueOnce(String(Date.now()));
    await checkForUpdate();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('isNewerVersion', () => {
  it('compares dotted versions numerically', () => {
    expect(isNewerVersion('1.10.0', '1.9.3')).toBe(true);
    expect(isNewerVersion('1.18.0', '1.18.0')).toBe(false);
    expect(isNewerVersion('1.17.9', '1.18.0')).toBe(false);
    expect(isNewerVersion('beta', '1.0.0')).toBe(false);
  });
});
