import { Linking, Share } from 'react-native';
import { appDownloadUrl } from '../../app/config/distribution';
import { appAlert } from '../../components/ui/AppAlert';
import { interpolate, t } from '../../i18n';

export async function openAppDownloadPage(): Promise<void> {
  const url = appDownloadUrl();
  if (!url) return;
  try {
    await Linking.openURL(url);
  } catch {
    appAlert(t().settings.downloadPage, t().settings.linkOpenError);
  }
}

export async function shareAppDownload(): Promise<void> {
  const url = appDownloadUrl();
  if (!url) return;
  const dict = t().settings;
  try {
    await Share.share({ message: interpolate(dict.inviteDraft, { url }), title: dict.inviteFriend });
  } catch {
    appAlert(dict.inviteFriend, dict.linkOpenError);
  }
}
