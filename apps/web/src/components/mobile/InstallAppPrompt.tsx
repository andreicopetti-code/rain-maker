'use client';

import { useEffect, useId, useState } from 'react';
import { APP_NAME } from '@/lib/brand';
import { lockBodyScroll } from '@/lib/ui/body-scroll-lock';
import { useInstallApp } from '@/lib/pwa/use-install-app';

function ShareIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 3v10M8 7l4-4 4 4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IosInstallGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    const unlock = lockBodyScroll();
    return () => {
      document.removeEventListener('keydown', onKey);
      unlock();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="mobile-more-root install-ios-root" role="presentation">
      <button
        type="button"
        className="mobile-more-backdrop"
        aria-label="Fechar"
        onClick={onClose}
      />
      <div
        className="mobile-more-sheet install-ios-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="mobile-more-handle" aria-hidden />
        <div className="mobile-more-header">
          <h2 id={titleId} className="mobile-more-title">
            Instalar {APP_NAME}
          </h2>
          <button type="button" className="mobile-more-close" onClick={onClose}>
            Fechar
          </button>
        </div>
        <ol className="install-ios-steps">
          <li>
            Toque em <strong>Compartilhar</strong>
            <span className="install-ios-share-hint" aria-hidden>
              <ShareIcon />
            </span>
            na barra do Safari
          </li>
          <li>
            Role e escolha <strong>Adicionar à Tela de Início</strong>
          </li>
          <li>
            Confirme em <strong>Adicionar</strong>
          </li>
        </ol>
        <p className="install-ios-note">
          No iPhone/iPad o {APP_NAME} abre como app, sem a barra do Safari.
        </p>
      </div>
    </div>
  );
}

type MaisProps = {
  onCloseMais?: () => void;
};

/** Botão no sheet Mais — Android (BIP) ou iOS (abre guia). */
export function InstallAppMoreButton({ onCloseMais }: MaisProps) {
  const { standalone, iosGuide, canPrompt, promptInstall, setOpenIosGuide } = useInstallApp();

  if (standalone) return null;
  if (!iosGuide && !canPrompt) return null;

  return (
    <button
      type="button"
      className="mobile-more-theme install-more-btn"
      onClick={async () => {
        if (iosGuide) {
          onCloseMais?.();
          setOpenIosGuide(true);
          return;
        }
        const outcome = await promptInstall();
        if (outcome === 'accepted') onCloseMais?.();
      }}
    >
      <span className="install-more-icon" aria-hidden>
        ↓
      </span>
      <span>Instalar app</span>
    </button>
  );
}

/**
 * Banner discreto acima da tab bar + guia iOS (única instância do sheet).
 */
export function InstallAppBanner() {
  const {
    showBanner,
    iosGuide,
    canPrompt,
    promptInstall,
    dismissBanner,
    openIosGuide,
    setOpenIosGuide,
  } = useInstallApp();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!showBanner) {
      setVisible(false);
      return;
    }
    const t = window.setTimeout(() => setVisible(true), 6000);
    return () => window.clearTimeout(t);
  }, [showBanner]);

  return (
    <>
      {showBanner && visible ? (
        <div className="install-app-banner" role="region" aria-label={`Instalar ${APP_NAME}`}>
          <div className="install-app-banner-text">
            <strong>Instalar {APP_NAME}</strong>
            <span>Acesso rápido na tela inicial</span>
          </div>
          <div className="install-app-banner-actions">
            <button
              type="button"
              className="install-app-banner-dismiss"
              onClick={dismissBanner}
            >
              Agora não
            </button>
            <button
              type="button"
              className="install-app-banner-cta"
              onClick={async () => {
                if (iosGuide) {
                  setOpenIosGuide(true);
                  return;
                }
                if (canPrompt) await promptInstall();
              }}
            >
              Instalar
            </button>
          </div>
        </div>
      ) : null}
      <IosInstallGuide
        open={openIosGuide}
        onClose={() => {
          setOpenIosGuide(false);
          dismissBanner();
        }}
      />
    </>
  );
}
