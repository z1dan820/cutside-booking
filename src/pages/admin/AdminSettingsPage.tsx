import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { CheckCircle2, QrCode, Upload } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  fetchBusinessSettings,
  updateBusinessSettings,
  uploadBrandAsset,
} from '../../services/adminService';
import type { BusinessSettings } from '../../types/database';

export function AdminSettingsPage() {
  const { t, translateError } = useLanguage();
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingQris, setUploadingQris] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSettings(await fetchBusinessSettings());
    } catch (err) {
      setError(translateError(err));
    } finally {
      setLoading(false);
    }
  }, [translateError]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleUploadQris = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !settings) return;
    setUploadingQris(true);
    setError(null);
    try {
      const url = await uploadBrandAsset('qris', file);
      setSettings({ ...settings, qris_image_url: url });
    } catch (err) {
      setError(translateError(err));
    } finally {
      setUploadingQris(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await updateBusinessSettings(settings);
      setNotice(t.admin.settings.saved);
    } catch (err) {
      setError(translateError(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="editorial-frame p-12 text-center">
        <div className="mx-auto h-7 w-7 animate-spin border-2 border-hairline border-t-cobalt" />
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="border border-red-700 bg-red-50 p-4 text-xs text-red-900">
        {error || t.errors.UNKNOWN_ERROR}
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <h2 className="font-display text-xl font-extrabold uppercase text-ink">
        {t.admin.settings.title}
      </h2>

      {error && <div className="border border-red-700 bg-red-50 p-3 text-xs text-red-900">{error}</div>}
      {notice && (
        <div className="flex items-center gap-2 border border-emerald-700 bg-emerald-50 p-3 text-xs text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {/* Studio Profile */}
      <section className="editorial-frame grid gap-4 p-5 sm:grid-cols-2">
        <div>
          <label className="block text-[11px] font-bold uppercase">{t.admin.settings.businessName}</label>
          <input
            type="text"
            required
            value={settings.business_name}
            onChange={(e) => setSettings({ ...settings, business_name: e.target.value })}
            className="mt-1 w-full border border-ink px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold uppercase">{t.admin.settings.whatsapp}</label>
          <input
            type="text"
            value={settings.whatsapp_number}
            onChange={(e) => setSettings({ ...settings, whatsapp_number: e.target.value })}
            placeholder="62812..."
            className="mt-1 w-full border border-ink px-3 py-2 text-sm"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-bold uppercase">{t.admin.settings.tagline}</label>
          <input
            type="text"
            value={settings.tagline}
            onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
            className="mt-1 w-full border border-ink px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold uppercase">{t.admin.settings.address1}</label>
          <input
            type="text"
            value={settings.address_line_1}
            onChange={(e) => setSettings({ ...settings, address_line_1: e.target.value })}
            className="mt-1 w-full border border-ink px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold uppercase">{t.admin.settings.address2}</label>
          <input
            type="text"
            value={settings.address_line_2}
            onChange={(e) => setSettings({ ...settings, address_line_2: e.target.value })}
            className="mt-1 w-full border border-ink px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold uppercase">{t.admin.settings.instagram}</label>
          <input
            type="text"
            value={settings.instagram_handle}
            onChange={(e) => setSettings({ ...settings, instagram_handle: e.target.value })}
            className="mt-1 w-full border border-ink px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold uppercase">{t.admin.settings.tiktok}</label>
          <input
            type="text"
            value={settings.tiktok_handle}
            onChange={(e) => setSettings({ ...settings, tiktok_handle: e.target.value })}
            className="mt-1 w-full border border-ink px-3 py-2 text-sm"
          />
        </div>
      </section>

      {/* QRIS Config */}
      <section className="editorial-frame space-y-4 p-5">
        <h3 className="font-display text-base font-extrabold uppercase text-ink">
          {t.admin.settings.qrisSection}
        </h3>

        <div className="grid gap-5 sm:grid-cols-[200px_1fr]">
          <div className="flex flex-col items-center justify-center border border-ink bg-ground p-3">
            {settings.qris_image_url ? (
              <img
                src={settings.qris_image_url}
                alt="QRIS"
                className="max-h-48 w-auto bg-white object-contain p-1"
              />
            ) : (
              <QrCode className="h-14 w-14 text-muted" aria-hidden="true" />
            )}
            <label className="mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 border border-ink bg-white px-3 py-2 text-[11px] font-bold uppercase tracking-wider hover:bg-cobalt hover:text-white">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{uploadingQris ? t.auth.working : t.admin.settings.uploadQris}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleUploadQris}
                className="sr-only"
              />
            </label>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-bold uppercase">{t.admin.settings.qrisMerchant}</label>
              <input
                type="text"
                value={settings.qris_merchant_name}
                onChange={(e) => setSettings({ ...settings, qris_merchant_name: e.target.value })}
                className="mt-1 w-full border border-ink px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase">{t.admin.settings.qrisInstructionsEn}</label>
              <textarea
                rows={2}
                value={settings.qris_instructions_en}
                onChange={(e) => setSettings({ ...settings, qris_instructions_en: e.target.value })}
                className="mt-1 w-full border border-ink px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase">{t.admin.settings.qrisInstructionsId}</label>
              <textarea
                rows={2}
                value={settings.qris_instructions_id}
                onChange={(e) => setSettings({ ...settings, qris_instructions_id: e.target.value })}
                className="mt-1 w-full border border-ink px-3 py-2 text-sm"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Booking Rules */}
      <section className="editorial-frame space-y-4 p-5">
        <h3 className="font-display text-base font-extrabold uppercase text-ink">
          {t.admin.settings.rulesSection}
        </h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-[11px] font-bold uppercase">{t.admin.settings.expiryMins}</label>
            <input
              type="number"
              min={10}
              max={1440}
              value={settings.payment_expiry_minutes}
              onChange={(e) =>
                setSettings({ ...settings, payment_expiry_minutes: Number(e.target.value) || 30 })
              }
              className="mt-1 w-full border border-ink px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase">{t.admin.settings.cancelCutoffHrs}</label>
            <input
              type="number"
              min={0}
              max={72}
              value={settings.cancellation_cutoff_hours}
              onChange={(e) =>
                setSettings({ ...settings, cancellation_cutoff_hours: Number(e.target.value) || 0 })
              }
              className="mt-1 w-full border border-ink px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase">{t.admin.settings.minLeadMins}</label>
            <input
              type="number"
              min={0}
              max={1440}
              value={settings.min_booking_lead_minutes}
              onChange={(e) =>
                setSettings({ ...settings, min_booking_lead_minutes: Number(e.target.value) || 0 })
              }
              className="mt-1 w-full border border-ink px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase">{t.admin.settings.maxAdvanceDays}</label>
            <input
              type="number"
              min={1}
              max={180}
              value={settings.max_advance_booking_days}
              onChange={(e) =>
                setSettings({ ...settings, max_advance_booking_days: Number(e.target.value) || 30 })
              }
              className="mt-1 w-full border border-ink px-3 py-2 text-sm tabular-nums"
            />
          </div>
        </div>
      </section>

      <button
        type="submit"
        disabled={saving || uploadingQris}
        className="bg-cobalt px-8 py-3.5 text-xs font-bold uppercase tracking-widest text-white hover:bg-cobalt-hover disabled:opacity-50 touch-target"
      >
        {saving ? t.dashboard.saving : t.admin.settings.saveSettings}
      </button>
    </form>
  );
}
