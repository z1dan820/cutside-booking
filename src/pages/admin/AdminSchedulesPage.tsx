import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { DAY_NAMES, formatShortDate, formatShortTime, getTodayWib } from '../../lib/format';
import {
  createBlackout,
  deleteBlackout,
  fetchAllBarbers,
  fetchAllBlackouts,
  fetchAllBusinessHours,
  updateBusinessHoursRow,
} from '../../services/adminService';
import type { Barber, BusinessHours, ScheduleBlackout } from '../../types/database';

export function AdminSchedulesPage() {
  const { lang, t, translateError } = useLanguage();

  const [hours, setHours] = useState<BusinessHours[]>([]);
  const [blackouts, setBlackouts] = useState<ScheduleBlackout[]>([]);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const [blkBarberId, setBlkBarberId] = useState('');
  const [blkDate, setBlkDate] = useState(getTodayWib());
  const [blkStart, setBlkStart] = useState('');
  const [blkEnd, setBlkEnd] = useState('');
  const [blkReason, setBlkReason] = useState('');
  const [addingBlk, setAddingBlk] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [h, blk, brb] = await Promise.all([
        fetchAllBusinessHours(),
        fetchAllBlackouts(),
        fetchAllBarbers(),
      ]);
      setHours(h);
      setBlackouts(blk);
      setBarbers(brb);
    } catch (err) {
      setError(translateError(err));
    } finally {
      setLoading(false);
    }
  }, [translateError]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveHour = async (row: BusinessHours) => {
    setSavingId(row.id);
    setError(null);
    setNotice(null);
    try {
      await updateBusinessHoursRow(row);
      setNotice(t.admin.schedules.hoursSaved);
      await load();
    } catch (err) {
      setError(translateError(err));
    } finally {
      setSavingId(null);
    }
  };

  const handleAddBlackout = async (e: FormEvent) => {
    e.preventDefault();
    setAddingBlk(true);
    setError(null);
    setNotice(null);
    try {
      await createBlackout({
        barber_id: blkBarberId || null,
        blackout_date: blkDate,
        start_time: blkStart || null,
        end_time: blkEnd || null,
        reason: blkReason,
      });
      setBlkStart('');
      setBlkEnd('');
      setBlkReason('');
      await load();
    } catch (err) {
      setError(translateError(err));
    } finally {
      setAddingBlk(false);
    }
  };

  const handleDeleteBlackout = async (id: string) => {
    setError(null);
    try {
      await deleteBlackout(id);
      await load();
    } catch (err) {
      setError(translateError(err));
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase text-ink">
          {t.admin.schedules.title}
        </h2>
        <p className="mt-1 border-l-2 border-cobalt bg-white px-3 py-2 text-xs text-muted leading-relaxed">
          {t.admin.schedules.capacityHint}
        </p>
      </div>

      {error && <div className="border border-red-700 bg-red-50 p-3 text-xs text-red-900">{error}</div>}
      {notice && (
        <div className="border border-emerald-700 bg-emerald-50 p-3 text-xs text-emerald-900">
          {notice}
        </div>
      )}

      {/* Weekly Business Hours */}
      <section className="editorial-frame p-5">
        <h3 className="font-display text-base font-extrabold uppercase text-ink">
          {t.admin.schedules.hoursTitle}
        </h3>
        {loading ? (
          <div className="py-8 text-center">
            <div className="mx-auto h-6 w-6 animate-spin border-2 border-hairline border-t-cobalt" />
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {hours.map((row, idx) => (
              <div
                key={row.id}
                className="grid gap-2 border border-hairline bg-ground p-3 text-xs md:grid-cols-[110px_1fr_1fr_90px_80px_auto_auto] md:items-center"
              >
                <span className="font-bold uppercase text-ink">
                  {DAY_NAMES[lang][row.day_of_week]}
                </span>
                <label className="flex items-center gap-1.5">
                  <span className="text-muted md:sr-only">{t.admin.schedules.open}</span>
                  <input
                    type="time"
                    disabled={row.is_closed}
                    value={row.open_time.slice(0, 5)}
                    onChange={(e) => {
                      const next = [...hours];
                      next[idx] = { ...row, open_time: e.target.value };
                      setHours(next);
                    }}
                    className="w-full border border-ink bg-white px-2 py-1.5 disabled:opacity-40"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="text-muted md:sr-only">{t.admin.schedules.close}</span>
                  <input
                    type="time"
                    disabled={row.is_closed}
                    value={row.close_time.slice(0, 5)}
                    onChange={(e) => {
                      const next = [...hours];
                      next[idx] = { ...row, close_time: e.target.value };
                      setHours(next);
                    }}
                    className="w-full border border-ink bg-white px-2 py-1.5 disabled:opacity-40"
                  />
                </label>
                <select
                  disabled={row.is_closed}
                  value={row.slot_interval_minutes}
                  aria-label={t.admin.schedules.interval}
                  onChange={(e) => {
                    const next = [...hours];
                    next[idx] = {
                      ...row,
                      slot_interval_minutes: Number(e.target.value) as 15 | 30 | 45 | 60,
                    };
                    setHours(next);
                  }}
                  className="border border-ink bg-white px-2 py-1.5 tabular-nums disabled:opacity-40"
                >
                  {[15, 30, 45, 60].map((m) => (
                    <option key={m} value={m}>
                      {m}m
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={50}
                  aria-label={t.admin.schedules.capacity}
                  value={row.max_capacity_per_slot}
                  onChange={(e) => {
                    const next = [...hours];
                    next[idx] = { ...row, max_capacity_per_slot: Math.max(1, Number(e.target.value) || 1) };
                    setHours(next);
                  }}
                  className="border border-ink bg-white px-2 py-1.5 tabular-nums"
                />
                <label className="flex items-center gap-1.5 font-bold uppercase">
                  <input
                    type="checkbox"
                    checked={row.is_closed}
                    onChange={(e) => {
                      const next = [...hours];
                      next[idx] = { ...row, is_closed: e.target.checked };
                      setHours(next);
                    }}
                    className="h-4 w-4 accent-cobalt"
                  />
                  <span>{t.admin.schedules.closed}</span>
                </label>
                <button
                  type="button"
                  disabled={savingId === row.id}
                  onClick={() => void handleSaveHour(row)}
                  className="bg-ink px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-white hover:bg-cobalt disabled:opacity-50"
                >
                  {savingId === row.id ? '...' : t.admin.schedules.saveHours}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Blackouts / Holidays */}
      <section className="editorial-frame p-5">
        <h3 className="font-display text-base font-extrabold uppercase text-ink">
          {t.admin.schedules.blackoutsTitle}
        </h3>

        <form onSubmit={handleAddBlackout} className="mt-4 grid gap-3 border-b border-hairline pb-5 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-muted">
              {t.admin.schedules.scope}
            </label>
            <select
              value={blkBarberId}
              onChange={(e) => setBlkBarberId(e.target.value)}
              className="mt-1 w-full border border-ink bg-white px-2.5 py-2 text-xs"
            >
              <option value="">{t.admin.schedules.entireStudio}</option>
              {barbers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-muted">
              {t.admin.schedules.date}
            </label>
            <input
              type="date"
              required
              value={blkDate}
              onChange={(e) => setBlkDate(e.target.value)}
              className="mt-1 w-full border border-ink bg-white px-2.5 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-muted">
              {t.admin.schedules.startTime}
            </label>
            <input
              type="time"
              value={blkStart}
              onChange={(e) => setBlkStart(e.target.value)}
              className="mt-1 w-full border border-ink bg-white px-2.5 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-muted">
              {t.admin.schedules.endTime}
            </label>
            <input
              type="time"
              value={blkEnd}
              onChange={(e) => setBlkEnd(e.target.value)}
              className="mt-1 w-full border border-ink bg-white px-2.5 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-muted">
              {t.admin.schedules.reason}
            </label>
            <input
              type="text"
              value={blkReason}
              onChange={(e) => setBlkReason(e.target.value)}
              className="mt-1 w-full border border-ink bg-white px-2.5 py-2 text-xs"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2 lg:col-span-5">
            <span className="text-[11px] text-muted">{t.admin.schedules.fullDayHint}</span>
            <button
              type="submit"
              disabled={addingBlk}
              className="bg-cobalt px-4 py-2 text-xs font-bold uppercase tracking-widest text-white hover:bg-cobalt-hover disabled:opacity-50"
            >
              {t.admin.schedules.addBlackout}
            </button>
          </div>
        </form>

        {blackouts.length === 0 ? (
          <p className="mt-4 text-xs text-muted">{t.admin.schedules.noBlackouts}</p>
        ) : (
          <ul className="mt-4 space-y-2">
            {blackouts.map((blk) => {
              const barberName = blk.barber_id
                ? barbers.find((b) => b.id === blk.barber_id)?.name ?? 'Barber'
                : t.admin.schedules.entireStudio;
              return (
                <li
                  key={blk.id}
                  className="flex flex-wrap items-center justify-between gap-3 border border-hairline bg-ground px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-bold text-ink tabular-nums">
                      {formatShortDate(blk.blackout_date, lang)}
                    </span>
                    <span className="mx-2 text-muted">·</span>
                    <span className="font-semibold text-cobalt">{barberName}</span>
                    {blk.start_time && blk.end_time && (
                      <span className="ml-2 text-muted tabular-nums">
                        ({formatShortTime(blk.start_time)}–{formatShortTime(blk.end_time)})
                      </span>
                    )}
                    {blk.reason && <span className="ml-2 text-muted">— {blk.reason}</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteBlackout(blk.id)}
                    className="inline-flex items-center gap-1 border border-red-700 px-2.5 py-1 text-[10px] font-bold uppercase text-red-700 hover:bg-red-700 hover:text-white"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    <span>{t.admin.schedules.remove}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
