import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useLanguage } from '../../i18n/LanguageContext';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstalled, canPromptNative, showIosGuide, promptInstall } = usePWAInstall();
  const { t } = useLanguage();
  const [iosOpen, setIosOpen] = useState(false);

  if (isInstalled || (!canPromptNative && !showIosGuide)) {
    return null;
  }

  const handleClick = async () => {
    if (canPromptNative) {
      await promptInstall();
    } else if (showIosGuide) {
      setIosOpen(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center gap-2 border border-ink bg-white text-ink transition-colors hover:bg-cobalt hover:text-white hover:border-cobalt ${
          compact ? 'px-3 py-2 text-xs font-semibold uppercase tracking-wider' : 'px-4 py-2.5 text-xs font-semibold uppercase tracking-wider touch-target'
        }`}
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{t.pwa.install}</span>
      </button>

      {iosOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={t.pwa.iosTitle}
        >
          <div className="editorial-frame w-full max-w-md p-6">
            <div className="flex items-start justify-between gap-4 border-b border-hairline pb-4">
              <h3 className="text-lg font-bold text-ink">{t.pwa.iosTitle}</h3>
              <button
                type="button"
                onClick={() => setIosOpen(false)}
                className="inline-flex h-10 w-10 items-center justify-center border border-hairline text-ink hover:border-ink"
                aria-label={t.pwa.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ol className="mt-4 space-y-3 text-sm text-ink">
              <li className="flex items-start gap-3">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center bg-cobalt text-xs font-bold text-white tabular-nums">
                  1
                </span>
                <span className="flex items-center gap-1.5">
                  {t.pwa.iosStep1} <Share className="inline h-4 w-4 text-cobalt shrink-0" aria-hidden="true" />
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center bg-cobalt text-xs font-bold text-white tabular-nums">
                  2
                </span>
                <span>{t.pwa.iosStep2}</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center bg-cobalt text-xs font-bold text-white tabular-nums">
                  3
                </span>
                <span>{t.pwa.iosStep3}</span>
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setIosOpen(false)}
              className="mt-6 w-full bg-cobalt px-4 py-3 text-xs font-semibold uppercase tracking-widest text-white transition-colors hover:bg-cobalt-hover touch-target"
            >
              {t.pwa.close}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
