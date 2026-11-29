import { Linking, Share } from 'react-native';
import { appDownloadUrl } from '../../app/config/distribution';
import { appAlert } from '../../components/ui/AppAlert';
import { openAppDownloadPage, shareAppDownload } from './distributionActions';

jest.mock('../../app/config/distribution', () => ({ appDownloadUrl: jest.fn() }));
jest.mock('../../components/ui/AppAlert', () => ({ appAlert: jest.fn() }));
afterEach(() => { jest.restoreAllMocks(); jest.clearAllMocks(); });

it.each(['https://cafebazaar.ir/app/ir.maliai.app', 'https://myket.ir/app/ir.maliai.app'])('uses the same store URL for download and invitation: %s', async url => {
  (appDownloadUrl as jest.Mock).mockReturnValue(url);
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction });
  await openAppDownloadPage();
  await shareAppDownload();
  expect(open).toHaveBeenCalledWith(url);
  expect(share).toHaveBeenCalledWith({ message: expect.stringContaining(url), title: 'دعوت دوست' });
  expect(share.mock.calls[0][0]).not.toEqual(expect.objectContaining({ message: expect.stringMatching(/Pro|APK|\{\{/i) }));
});
it('does not expose an invitation without a real download destination', async () => {
  (appDownloadUrl as jest.Mock).mockReturnValue(undefined);
  const open = jest.spyOn(Linking, 'openURL');
  const share = jest.spyOn(Share, 'share');
  await openAppDownloadPage();
  await shareAppDownload();
  expect(open).not.toHaveBeenCalled();
  expect(share).not.toHaveBeenCalled();
});
it('handles a missing URL handler without an unhandled rejection', async () => {
  (appDownloadUrl as jest.Mock).mockReturnValue('https://myket.ir/app/ir.maliai.app');
  jest.spyOn(Linking, 'openURL').mockRejectedValueOnce(new Error('no handler'));
  await openAppDownloadPage();
  expect(appAlert).toHaveBeenCalled();
});
