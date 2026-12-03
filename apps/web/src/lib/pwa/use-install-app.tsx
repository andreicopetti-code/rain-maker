'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  dismissInstallPrompt,
  isAppleTouchDevice,
  isInstallDismissed,
  isPwaStandalone,
  type BeforeInstallPromptEventLike,
} from '@/lib/pwa/install-app';

type InstallContextValue = {
  standalone: boolean;
  iosGuide: boolean;
  canPrompt: boolean;
  showBanner: boolean;
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  dismissBanner: () => void;
  openIosGuide: boolean;
  setOpenIosGuide: (open: boolean) => void;
};

const InstallAppContext = createContext<InstallContextValue | null>(null);

export function InstallAppProvider({ children }: { children: ReactNode }) {
  const [standalone, setStandalone] = useState(false);
  const [iosGuide, setIosGuide] = useState(false);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEventLike | null>(null);
  const [dismissed, setDismissed] = useState(true);
  const [ready, setReady] = useState(false);
  const [openIosGuide, setOpenIosGuide] = useState(false);

  useEffect(() => {
    setStandalone(isPwaStandalone());
    setIosGuide(isAppleTouchDevice() && !isPwaStandalone());
    setDismissed(isInstallDismissed());
    setReady(true);

    function onBeforeInstall(e: Event) {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEventLike);
    }

    function onInstalled() {
      setDeferred(null);
      setStandalone(true);
      setIosGuide(false);
      dismissInstallPrompt();
      setDismissed(true);
    }

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferred) return 'unavailable' as const;
    try {
      await deferred.prompt();
      const { outcome } = await deferred.userChoice;
      setDeferred(null);
      if (outcome === 'accepted') {
        dismissInstallPrompt();
        setDismissed(true);
      }
      return outcome;
    } catch {
      return 'unavailable' as const;
    }
  }, [deferred]);

  const dismissBanner = useCallback(() => {
    dismissInstallPrompt();
    setDismissed(true);
    setOpenIosGuide(false);
  }, []);

  const canPrompt = Boolean(deferred) && !standalone;
  const showBanner =
    ready && !standalone && !dismissed && (canPrompt || iosGuide);

  const value = useMemo(
    () => ({
      standalone,
      iosGuide,
      canPrompt,
      showBanner,
      promptInstall,
      dismissBanner,
      openIosGuide,
      setOpenIosGuide,
    }),
    [
      standalone,
      iosGuide,
      canPrompt,
      showBanner,
      promptInstall,
      dismissBanner,
      openIosGuide,
    ],
  );

  return (
    <InstallAppContext.Provider value={value}>{children}</InstallAppContext.Provider>
  );
}

export function useInstallApp(): InstallContextValue {
  const ctx = useContext(InstallAppContext);
  if (!ctx) {
    return {
      standalone: true,
      iosGuide: false,
      canPrompt: false,
      showBanner: false,
      promptInstall: async () => 'unavailable',
      dismissBanner: () => {},
      openIosGuide: false,
      setOpenIosGuide: () => {},
    };
  }
  return ctx;
}
