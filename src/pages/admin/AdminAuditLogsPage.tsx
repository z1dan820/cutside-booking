import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatTimestampWib } from '../../lib/format';
import { fetchAuditLogs } from '../../services/adminService';
import type { AdminActivityLog } from '../../types/database';

export function AdminAuditLogsPage() {
  const { lang, t, translateError } = useLanguage();
  const [logs, setLogs] = useState<AdminActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setLogs(await fetchAuditLogs(100));
    } catch (err) {
      setError(translateError(err));
    } finally {
      setLoading(false);
    }
  }, [translateError]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-extrabold uppercase text-ink">
            {t.admin.logs.title}
          </h2>
          <p className="mt-0.5 text-xs text-muted">{t.admin.logs.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-2 border border-ink bg-white px-4 py-2 text-xs font-bold uppercase tracking-wider hover:bg-ground"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{t.admin.logs.refresh}</span>
        </button>
      </div>

      {error && <div className="border border-red-700 bg-red-50 p-3 text-xs text-red-900">{error}</div>}

      {loading ? (
        <div className="editorial-frame p-10 text-center">
          <div className="mx-auto h-7 w-7 animate-spin border-2 border-hairline border-t-cobalt" />
        </div>
      ) : logs.length === 0 ? (
        <div className="editorial-frame p-10 text-center text-sm text-muted">
          {t.admin.logs.empty}
        </div>
      ) : (
        <div className="editorial-frame overflow-x-auto">
          <table className="w-full min-w-[680px] divide-y divide-hairline text-left text-xs">
            <thead className="bg-ground uppercase tracking-wider text-muted">
              <tr>
                <th className="px-4 py-3">{t.admin.logs.time}</th>
                <th className="px-4 py-3">{t.admin.logs.actor}</th>
                <th className="px-4 py-3">{t.admin.logs.action}</th>
                <th className="px-4 py-3">{t.admin.logs.entity}</th>
                <th className="px-4 py-3">{t.admin.logs.details}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline bg-white align-top">
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-3 whitespace-nowrap tabular-nums text-muted">
                    {formatTimestampWib(log.created_at, lang)}
                  </td>
                  <td className="px-4 py-3 font-semibold text-ink">
                    {log.actor?.full_name || 'System'}
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-block border border-cobalt bg-cobalt/5 px-2 py-0.5 text-[10px] font-bold uppercase text-cobalt">
                      {log.action}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-muted">
                    {log.entity_type}
                    {log.entity_id && (
                      <span className="mt-0.5 block font-mono text-[10px]">{log.entity_id.slice(0, 8)}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-[10px] text-ink/80">
                    {log.before_state && (
                      <div className="mb-1 break-all text-muted">
                        <strong>B:</strong> {JSON.stringify(log.before_state)}
                      </div>
                    )}
                    {log.after_state && (
                      <div className="break-all">
                        <strong>A:</strong> {JSON.stringify(log.after_state)}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
