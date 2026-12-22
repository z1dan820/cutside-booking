import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useLanguage } from '../../i18n/LanguageContext';

export function OfflineIndicator() {
  const online = useOnlineStatus();
  const { t } = useLanguage();

  if (online) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-ink bg-ink text-white"
    >
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5 text-xs sm:px-6">
        <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="leading-snug">
          <strong className="font-semibold uppercase tracking-wider">{t.offlineBanner.title}</strong>{' '}
          <span className="text-white/85">{t.offlineBanner.body}</span>
        </p>
      </div>
    </div>
  );
}
