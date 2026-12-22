import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatIdr } from '../../lib/format';
import { deleteService, fetchAllServices, saveService } from '../../services/adminService';
import type { Service } from '../../types/database';

interface ServiceFormState {
  id?: string;
  slug: string;
  name: string;
  price_idr: string;
  duration_minutes: string;
  description_en: string;
  description_id: string;
  sort_order: string;
  is_active: boolean;
}

const EMPTY_FORM: ServiceFormState = {
  slug: '',
  name: '',
  price_idr: '35000',
  duration_minutes: '45',
  description_en: '',
  description_id: '',
  sort_order: '10',
  is_active: true,
};

export function AdminServicesPage() {
  const { t, translateError } = useLanguage();
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<ServiceFormState | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setServices(await fetchAllServices());
    } catch (err) {
      setError(translateError(err));
    } finally {
      setLoading(false);
    }
  }, [translateError]);

  useEffect(() => {
    void load();
  }, [load]);

  const openEdit = (s: Service) => {
    setForm({
      id: s.id,
      slug: s.slug,
      name: s.name,
      price_idr: String(s.price_idr),
      duration_minutes: String(s.duration_minutes),
      description_en: s.description_en,
      description_id: s.description_id,
      sort_order: String(s.sort_order),
      is_active: s.is_active,
    });
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setError(null);
    try {
      await saveService({
        id: form.id,
        slug: form.slug,
        name: form.name,
        price_idr: Number(form.price_idr) || 0,
        duration_minutes: Number(form.duration_minutes) || 45,
        description_en: form.description_en,
        description_id: form.description_id,
        sort_order: Number(form.sort_order) || 0,
        is_active: form.is_active,
      });
      setForm(null);
      await load();
    } catch (err) {
      setError(translateError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm(t.admin.services.confirmDelete)) return;
    setError(null);
    try {
      await deleteService(id);
      await load();
    } catch (err) {
      setError(translateError(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-extrabold uppercase text-ink">
          {t.admin.services.title}
        </h2>
        <button
          type="button"
          onClick={() => setForm({ ...EMPTY_FORM, sort_order: String(services.length + 1) })}
          className="inline-flex items-center gap-2 bg-cobalt px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-white hover:bg-cobalt-hover"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{t.admin.services.add}</span>
        </button>
      </div>

      {error && (
        <div className="border border-red-700 bg-red-50 p-3 text-xs text-red-900">{error}</div>
      )}

      {loading ? (
        <div className="editorial-frame p-10 text-center">
          <div className="mx-auto h-7 w-7 animate-spin border-2 border-hairline border-t-cobalt" />
        </div>
      ) : (
        <div className="editorial-frame overflow-x-auto">
          <table className="w-full min-w-[600px] divide-y divide-hairline text-left text-xs">
            <thead className="bg-ground uppercase tracking-wider text-muted">
              <tr>
                <th className="px-4 py-3">#</th>
                <th className="px-4 py-3">{t.admin.services.name}</th>
                <th className="px-4 py-3">{t.admin.services.price}</th>
                <th className="px-4 py-3">{t.admin.services.duration}</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">{t.admin.bookings.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline bg-white">
              {services.map((svc) => (
                <tr key={svc.id}>
                  <td className="px-4 py-3 font-semibold tabular-nums text-muted">{svc.sort_order}</td>
                  <td className="px-4 py-3">
                    <p className="font-display text-sm font-bold uppercase text-ink">{svc.name}</p>
                    <p className="text-[11px] text-muted">{svc.slug}</p>
                  </td>
                  <td className="px-4 py-3 font-bold tabular-nums text-ink">{formatIdr(svc.price_idr)}</td>
                  <td className="px-4 py-3 tabular-nums text-muted">{svc.duration_minutes}m</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block border px-2 py-0.5 text-[10px] font-bold uppercase ${
                        svc.is_active
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                          : 'border-hairline bg-ground text-muted'
                      }`}
                    >
                      {svc.is_active ? t.admin.services.active : t.admin.services.inactive}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(svc)}
                        className="border border-ink p-1.5 text-ink hover:bg-ink hover:text-white"
                        aria-label={t.admin.services.edit}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(svc.id)}
                        className="border border-red-700 p-1.5 text-red-700 hover:bg-red-700 hover:text-white"
                        aria-label={t.admin.services.delete}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {form && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="editorial-frame max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto p-6"
          >
            <div className="flex items-center justify-between border-b border-hairline pb-3">
              <h3 className="font-display text-lg font-extrabold uppercase">
                {form.id ? t.admin.services.edit : t.admin.services.add}
              </h3>
              <button type="button" onClick={() => setForm(null)} className="border border-hairline p-1.5">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider">{t.admin.services.name}</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1 w-full border border-ink px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider">{t.admin.services.slug}</label>
                <input
                  type="text"
                  required
                  pattern="[a-z0-9-]+"
                  value={form.slug}
                  onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })}
                  placeholder="haircut-blow"
                  className="mt-1 w-full border border-ink px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider">{t.admin.services.price}</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={form.price_idr}
                  onChange={(e) => setForm({ ...form, price_idr: e.target.value })}
                  className="mt-1 w-full border border-ink px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider">{t.admin.services.duration}</label>
                <input
                  type="number"
                  required
                  min={10}
                  max={480}
                  value={form.duration_minutes}
                  onChange={(e) => setForm({ ...form, duration_minutes: e.target.value })}
                  className="mt-1 w-full border border-ink px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider">{t.admin.services.sortOrder}</label>
                <input
                  type="number"
                  value={form.sort_order}
                  onChange={(e) => setForm({ ...form, sort_order: e.target.value })}
                  className="mt-1 w-full border border-ink px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <label className="mt-5 flex items-center gap-2 text-xs font-bold uppercase">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  className="h-4 w-4 accent-cobalt"
                />
                <span>{t.admin.services.active}</span>
              </label>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider">{t.admin.services.descEn}</label>
              <textarea
                rows={2}
                value={form.description_en}
                onChange={(e) => setForm({ ...form, description_en: e.target.value })}
                className="mt-1 w-full border border-ink px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider">{t.admin.services.descId}</label>
              <textarea
                rows={2}
                value={form.description_id}
                onChange={(e) => setForm({ ...form, description_id: e.target.value })}
                className="mt-1 w-full border border-ink px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full bg-cobalt px-5 py-3 text-xs font-bold uppercase tracking-widest text-white hover:bg-cobalt-hover disabled:opacity-50"
            >
              {saving ? t.dashboard.saving : t.admin.services.save}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
