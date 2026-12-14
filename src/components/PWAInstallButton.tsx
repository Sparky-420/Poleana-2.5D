import { Download, WifiOff, X } from 'lucide-react';
import React, { useState } from 'react';
import { STRINGS } from '../game/i18n';
import type { Language } from '../game/types';
import { useOnlineStatus, usePWAInstall } from '../pwa/usePWAInstall';

interface PWAInstallButtonProps {
  lang: Language;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ lang }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-[#F97316]/60 bg-[#F97316]/15 px-4 py-2 text-sm font-semibold text-[#F1EDE4] hover:bg-[#F97316]/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-4 h-4 text-[#F97316]" />
        <span>{STRINGS[lang].installApp}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-[#2C3440] bg-[#1F252E] px-4 py-2 text-sm font-medium text-[#F1EDE4] hover:border-[#F97316]/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4 text-[#F97316]" />
          <span>{STRINGS[lang].installApp}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-sm rounded-xl border border-[#2C3440] bg-[#14181F] p-6 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-2xl font-bold text-[#F1EDE4]">
                  {lang === 'es' ? 'Instalar en iPhone / iPad' : 'Install on iPhone / iPad'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#9AA3B0] hover:text-[#F1EDE4]"
                  aria-label={STRINGS[lang].close}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#9AA3B0]">
                {lang === 'es'
                  ? '1. Toca el botón Compartir en Safari. 2. Elige "Agregar a inicio" para jugar sin conexión.'
                  : '1. Tap the Share button in Safari. 2. Select "Add to Home Screen" to play offline.'}
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 min-h-[44px] w-full rounded-lg bg-[#F97316] py-2.5 text-sm font-semibold text-[#0D1014] cursor-pointer"
              >
                {STRINGS[lang].close}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC<{ lang: Language }> = ({ lang }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-3 left-3 z-50 flex items-center gap-2 rounded-lg border border-[#F59E0B]/50 bg-[#14181F]/95 px-3 py-2 text-xs font-medium text-[#FBBF24] shadow-lg pointer-events-none">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>{STRINGS[lang].offlineBanner}</span>
    </div>
  );
};
