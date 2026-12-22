import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Calendar, Pencil, Plus, Upload, X } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { DAY_NAMES } from '../../lib/format';
import {
  fetchAllBarbers,
  fetchBarberSchedules,
  saveBarber,
  uploadBrandAsset,
  upsertBarberSchedules,
} from '../../services/adminService';
import type { Barber } from '../../types/database';

interface BarberFormState {
  id?: string;
  name: string;
  position: string;
  specialty: string;
  monogram: string;
  avatar_url: string;
  bio_en: string;
  bio_id: string;
  sort_order: string;
  is_active: boolean;
}

interface ShiftDraft {
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_day_off: boolean;
}

const DEFAULT_SHIFTS: ShiftDraft[] = [0, 1, 2, 3, 4, 5, 6].map((dow) => ({
  day_of_week: dow,
  start_time: '10:00',
  end_time: '21:00',
  is_day_off: dow === 0,
}));

export function AdminBarbersPage() {
  const { lang, t, translateError } = useLanguage();
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [form, setForm] = useState<BarberFormState | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [shiftBarber, setShiftBarber] = useState<Barber | null>(null);
  const [shifts, setShifts] = useState<ShiftDraft[]>(DEFAULT_SHIFTS);
  const [savingShifts, setSavingShifts] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setBarbers(await fetchAllBarbers());
    } catch (err) {
      setError(translateError(err));
    } finally {
      setLoading(false);
    }
  }, [translateError]);

  useEffect(() => {
    void load();
  }, [load]);

  const openShifts = async (brb: Barber) => {
    setShiftBarber(brb);
    setNotice(null);
    setError(null);
    try {
      const existing = await fetchBarberSchedules(brb.id);
      const map = new Map(existing.map((r) => [r.day_of_week, r]));
      setShifts(
        [0, 1, 2, 3, 4, 5, 6].map((dow) => {
          const found = map.get(dow);
          return found
            ? {
                day_of_week: dow,
                start_time: found.start_time.slice(0, 5),
                end_time: found.end_time.slice(0, 5),
                is_day_off: found.is_day_off,
              }
            : { day_of_week: dow, start_time: '10:00', end_time: '21:00', is_day_off: dow === 0 };
        }),
      );
    } catch (err) {
      setError(translateError(err));
    }
  };

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !form) return;
    setUploading(true);
    setError(null);
    try {
      const url = await uploadBrandAsset('barbers', file);
      setForm({ ...form, avatar_url: url });
    } catch (err) {
      setError(translateError(err));
    } finally {
      setUploading(false);
    }
  };

  const handleSaveBarber = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setError(null);
    try {
      await saveBarber({
        id: form.id,
        name: form.name,
        position: form.position,
        specialty: form.specialty,
        monogram: form.monogram,
        avatar_url: form.avatar_url || null,
        bio_en: form.bio_en,
        bio_id: form.bio_id,
        sort_order: Number(form.sort_order) || 1,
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

  const handleSaveShifts = async () => {
    if (!shiftBarber) return;
    setSavingShifts(true);
    setError(null);
    setNotice(null);
    try {
      await upsertBarberSchedules(shiftBarber.id, shifts);
      setNotice(t.admin.barbers.shiftsSaved);
      setShiftBarber(null);
    } catch (err) {
      setError(translateError(err));
    } finally {
      setSavingShifts(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-extrabold uppercase text-ink">
          {t.admin.barbers.title}
        </h2>
        <button
          type="button"
          onClick={() =>
            setForm({
              name: '',
              position: '',
              specialty: '',
              monogram: 'CS',
              avatar_url: '',
              bio_en: '',
              bio_id: '',
              sort_order: String(barbers.length + 1),
              is_active: true,
            })
          }
          className="inline-flex items-center gap-2 bg-cobalt px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-white hover:bg-cobalt-hover"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{t.admin.barbers.add}</span>
        </button>
      </div>

      {error && <div className="border border-red-700 bg-red-50 p-3 text-xs text-red-900">{error}</div>}
      {notice && (
        <div className="border border-emerald-700 bg-emerald-50 p-3 text-xs text-emerald-900">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="editorial-frame p-10 text-center">
          <div className="mx-auto h-7 w-7 animate-spin border-2 border-hairline border-t-cobalt" />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {barbers.map((brb) => (
            <div key={brb.id} className="editorial-frame flex flex-col justify-between gap-4 p-5">
              <div className="flex items-start gap-4">
                {brb.avatar_url ? (
                  <img
                    src={brb.avatar_url}
                    alt={brb.name}
                    className="h-14 w-14 shrink-0 border border-ink object-cover"
                  />
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center border border-ink bg-ground font-display text-base font-extrabold">
                    {brb.monogram}
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="font-display text-base font-extrabold uppercase text-ink">
                    {brb.name}
                  </h3>
                  <p className="text-xs font-medium text-cobalt">{brb.position}</p>
                  {brb.specialty && <p className="mt-1 text-xs text-muted">{brb.specialty}</p>}
                  <span
                    className={`mt-2 inline-block border px-2 py-0.5 text-[10px] font-bold uppercase ${
                      brb.is_active
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                        : 'border-hairline bg-ground text-muted'
                    }`}
                  >
                    {brb.is_active ? t.admin.services.active : t.admin.services.inactive}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 border-t border-hairline pt-3">
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      id: brb.id,
                      name: brb.name,
                      position: brb.position,
                      specialty: brb.specialty,
                      monogram: brb.monogram,
                      avatar_url: brb.avatar_url ?? '',
                      bio_en: brb.bio_en,
                      bio_id: brb.bio_id,
                      sort_order: String(brb.sort_order),
                      is_active: brb.is_active,
                    })
                  }
                  className="inline-flex items-center gap-1.5 border border-ink px-3 py-2 text-[11px] font-bold uppercase tracking-wider hover:bg-ink hover:text-white"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.admin.barbers.edit}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void openShifts(brb)}
                  className="inline-flex items-center gap-1.5 border border-cobalt px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-cobalt hover:bg-cobalt hover:text-white"
                >
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.admin.barbers.shiftsTitle}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Barber Edit Modal */}
      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleSaveBarber} className="editorial-frame max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-hairline pb-3">
              <h3 className="font-display text-lg font-extrabold uppercase">
                {form.id ? t.admin.barbers.edit : t.admin.barbers.add}
              </h3>
              <button type="button" onClick={() => setForm(null)} className="border border-hairline p-1.5">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold uppercase">{t.admin.barbers.name}</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1 w-full border border-ink px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase">{t.admin.barbers.position}</label>
                <input
                  type="text"
                  value={form.position}
                  onChange={(e) => setForm({ ...form, position: e.target.value })}
                  className="mt-1 w-full border border-ink px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase">{t.admin.barbers.monogram}</label>
                <input
                  type="text"
                  maxLength={3}
                  value={form.monogram}
                  onChange={(e) => setForm({ ...form, monogram: e.target.value.toUpperCase() })}
                  className="mt-1 w-full border border-ink px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold uppercase">{t.admin.barbers.specialty}</label>
                <input
                  type="text"
                  value={form.specialty}
                  onChange={(e) => setForm({ ...form, specialty: e.target.value })}
                  className="mt-1 w-full border border-ink px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase">{t.admin.barbers.sortOrder}</label>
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
                <span>{t.admin.barbers.active}</span>
              </label>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase">{t.admin.barbers.avatar}</label>
              <div className="mt-1.5 flex items-center gap-3">
                {form.avatar_url && (
                  <img src={form.avatar_url} alt="" className="h-12 w-12 border border-ink object-cover" />
                )}
                <label className="inline-flex cursor-pointer items-center gap-2 border border-ink bg-white px-3 py-2 text-xs font-bold uppercase tracking-wider hover:bg-ground">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{uploading ? t.auth.working : t.admin.barbers.uploadAvatar}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleAvatarUpload}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving || uploading}
              className="w-full bg-cobalt px-5 py-3 text-xs font-bold uppercase tracking-widest text-white hover:bg-cobalt-hover disabled:opacity-50"
            >
              {saving ? t.dashboard.saving : t.admin.barbers.save}
            </button>
          </form>
        </div>
      )}

      {/* Weekly Shift Modal */}
      {shiftBarber && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4" role="dialog" aria-modal="true">
          <div className="editorial-frame max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-hairline pb-3">
              <div>
                <h3 className="font-display text-lg font-extrabold uppercase">{t.admin.barbers.shiftsTitle}</h3>
                <p className="text-xs text-muted">{shiftBarber.name}</p>
              </div>
              <button type="button" onClick={() => setShiftBarber(null)} className="border border-hairline p-1.5">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              {shifts.map((s, idx) => (
                <div
                  key={s.day_of_week}
                  className="grid grid-cols-[110px_1fr_1fr_auto] items-center gap-2 border border-hairline bg-ground p-2.5 text-xs"
                >
                  <span className="font-bold uppercase">{DAY_NAMES[lang][s.day_of_week]}</span>
                  <input
                    type="time"
                    disabled={s.is_day_off}
                    value={s.start_time}
                    onChange={(e) => {
                      const next = [...shifts];
                      next[idx] = { ...s, start_time: e.target.value };
                      setShifts(next);
                    }}
                    className="border border-ink bg-white px-2 py-1.5 disabled:opacity-40"
                  />
                  <input
                    type="time"
                    disabled={s.is_day_off}
                    value={s.end_time}
                    onChange={(e) => {
                      const next = [...shifts];
                      next[idx] = { ...s, end_time: e.target.value };
                      setShifts(next);
                    }}
                    className="border border-ink bg-white px-2 py-1.5 disabled:opacity-40"
                  />
                  <label className="flex items-center gap-1.5 font-semibold uppercase">
                    <input
                      type="checkbox"
                      checked={s.is_day_off}
                      onChange={(e) => {
                        const next = [...shifts];
                        next[idx] = { ...s, is_day_off: e.target.checked };
                        setShifts(next);
                      }}
                      className="h-4 w-4 accent-cobalt"
                    />
                    <span>{t.admin.barbers.dayOff}</span>
                  </label>
                </div>
              ))}
            </div>

            <button
              type="button"
              disabled={savingShifts}
              onClick={() => void handleSaveShifts()}
              className="w-full bg-cobalt px-5 py-3 text-xs font-bold uppercase tracking-widest text-white hover:bg-cobalt-hover disabled:opacity-50"
            >
              {savingShifts ? t.dashboard.saving : t.admin.barbers.saveShifts}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
