import { appAlert } from '../../components/ui/AppAlert';
import { useEffect } from 'react';
import { Linking } from 'react-native';
import { completeSignInFromUrl, isAuthRedirect } from '../../services/supabase/auth';
import { useFinanceStore } from '../../store/finance/store';
import { hapticSuccess, hapticWarn } from '../../utils/haptics';
import { t } from '../../i18n';

/** Each sign-in link is exchanged once: its code is single-use, a second try only fails. */
const handledLinks = new Set<string>();

/**
 * Finishes cloud sign-in when the email link (poolet://auth?code=…) opens the app, whether
 * it was cold-started by the link or already running. Mounted above LockGate: the lock screen
 * replaces the navigator while the app is locked, and a link that arrives then (the usual
 * case, since opening the email app locks this one) must not be dropped.
 */
export function useCloudAuthLinks(): void {
  useEffect(() => {
    let alive = true;
    const handle = async (url: string | null) => {
      if (!isAuthRedirect(url) || handledLinks.has(url)) {
        return;
      }
      handledLinks.add(url);
      const copy = t().cloud;
      const result = await completeSignInFromUrl(url);
      if (!alive) {
        return;
      }
      if (!result.ok) {
        hapticWarn();
        appAlert(copy.failedTitle, copy.linkFailed);
        return;
      }
      hapticSuccess();
      appAlert(copy.signedInTitle, copy.signedInBody);
      await useFinanceStore.getState().completeCloudSignIn();
    };
    void Linking.getInitialURL().then(handle);
    const sub = Linking.addEventListener('url', event => void handle(event.url));
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
}
