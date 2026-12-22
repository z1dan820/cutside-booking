import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Scissors,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  addDaysIso,
  DAY_NAMES,
  formatIdr,
  formatShortTime,
  formatWibDate,
  getDayOfWeekFromIso,
  getTodayWib,
} from '../lib/format';
import {
  createBooking,
  fetchAvailableSlots,
  fetchCatalog,
  type StudioCatalog,
} from '../services/bookingService';
import type { AvailableSlot, CreateBookingResult } from '../types/database';
import { PaymentUploadCard } from '../components/booking/PaymentUploadCard';

const DRAFT_KEY = 'cutside_booking_draft_v1';

interface DraftState {
  serviceId: string;
  barberId: string | null; // null = any barber
  bookingDate: string;
  startTime: string;
  notes: string;
  step: number;
}

function loadDraft(): Partial<DraftState> {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<DraftState>;
  } catch {
    return {};
  }
}

export function BookingPage() {
  const { user } = useAuth();
  const { lang, t, translateError } = useLanguage();
  const online = useOnlineStatus();
  const navigate = useNavigate();

  const [catalog, setCatalog] = useState<StudioCatalog | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const savedDraft = useMemo(() => loadDraft(), []);
  const [step, setStep] = useState<number>(Math.min(Math.max(savedDraft.step ?? 1, 1), 5));
  const [serviceId, setServiceId] = useState<string>(savedDraft.serviceId ?? '');
  const [barberId, setBarberId] = useState<string | null>(savedDraft.barberId ?? null);
  const [bookingDate, setBookingDate] = useState<string>(savedDraft.bookingDate ?? '');
  const [startTime, setStartTime] = useState<string>(savedDraft.startTime ?? '');
  const [notes, setNotes] = useState<string>(savedDraft.notes ?? '');

  const [slots, setSlots] = useState<AvailableSlot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdBooking, setCreatedBooking] = useState<CreateBookingResult | null>(null);
  const [paymentSubmitted, setPaymentSubmitted] = useState(false);

  const loadCatalog = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setCatalogLoading(false);
      return;
    }
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const data = await fetchCatalog();
      setCatalog(data);
    } catch (err) {
      setCatalogError(translateError(err));
    } finally {
      setCatalogLoading(false);
    }
  }, [translateError]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  // Persist draft so guests returning from /auth keep their selection
  useEffect(() => {
    if (createdBooking) return;
    try {
      const payload: DraftState = { serviceId, barberId, bookingDate, startTime, notes, step };
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota issues
    }
  }, [serviceId, barberId, bookingDate, startTime, notes, step, createdBooking]);

  const selectedService = useMemo(
    () => catalog?.services.find((s) => s.id === serviceId) ?? null,
    [catalog, serviceId],
  );

  const selectedBarber = useMemo(
    () => (barberId ? catalog?.barbers.find((b) => b.id === barberId) ?? null : null),
    [catalog, barberId],
  );

  const dateOptions = useMemo(() => {
    const today = getTodayWib();
    const maxDays = catalog?.settings?.max_advance_booking_days ?? 30;
    const hoursMap = new Map((catalog?.businessHours ?? []).map((h) => [h.day_of_week, h]));
    const fullDayStudioBlackouts = new Set(
      (catalog?.blackouts ?? [])
        .filter((b) => b.barber_id === null && b.start_time === null)
        .map((b) => b.blackout_date),
    );

    const list: Array<{
      date: string;
      dow: number;
      isClosed: boolean;
      closedLabel: string;
    }> = [];

    for (let i = 0; i <= Math.min(maxDays, 60); i++) {
      const d = addDaysIso(today, i);
      const dow = getDayOfWeekFromIso(d);
      const h = hoursMap.get(dow);
      const closedByHour = h ? h.is_closed : dow === 0;
      const closedByBlackout = fullDayStudioBlackouts.has(d);
      list.push({
        date: d,
        dow,
        isClosed: closedByHour || closedByBlackout,
        closedLabel: closedByBlackout
          ? t.bookingPage.studioHolidayLabel
          : dow === 0
            ? t.bookingPage.closedSunday
            : t.bookingPage.studioHolidayLabel,
      });
    }
    return list;
  }, [catalog, t.bookingPage.closedSunday, t.bookingPage.studioHolidayLabel]);

  const loadSlots = useCallback(async () => {
    if (!serviceId || !bookingDate || !isSupabaseConfigured) return;
    setSlotsLoading(true);
    setSlotsError(null);
    try {
      const data = await fetchAvailableSlots(serviceId, bookingDate, barberId);
      setSlots(data);
    } catch (err) {
      setSlotsError(translateError(err));
      setSlots([]);
    } finally {
      setSlotsLoading(false);
    }
  }, [serviceId, bookingDate, barberId, translateError]);

  useEffect(() => {
    if (step === 4 && serviceId && bookingDate) {
      void loadSlots();
    }
  }, [step, serviceId, bookingDate, barberId, loadSlots]);

  const handleConfirm = async () => {
    if (!user) {
      navigate('/auth', { state: { from: '/' } });
      return;
    }
    if (!selectedService || !bookingDate || !startTime || !online) return;

    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await createBooking({
        serviceId: selectedService.id,
        bookingDate,
        startTime,
        barberId,
        notes,
      });
      setCreatedBooking(res);
      setPaymentSubmitted(false);
      setStep(6);
      window.sessionStorage.removeItem(DRAFT_KEY);
    } catch (err) {
      setSubmitError(translateError(err));
      // Refresh slots immediately on conflict/capacity full
      void loadSlots();
    } finally {
      setSubmitting(false);
    }
  };

  const resetBookingFlow = () => {
    setCreatedBooking(null);
    setPaymentSubmitted(false);
    setServiceId('');
    setBarberId(null);
    setBookingDate('');
    setStartTime('');
    setNotes('');
    setSubmitError(null);
    setStep(1);
    window.sessionStorage.removeItem(DRAFT_KEY);
  };

  const assignedBarberName = useMemo(() => {
    if (!createdBooking) return '';
    return (
      catalog?.barbers.find((b) => b.id === createdBooking.barber_id)?.name ||
      selectedBarber?.name ||
      'Cut Side Barber'
    );
  }, [createdBooking, catalog, selectedBarber]);

  const stepItems = [
    { num: 1, label: t.bookingPage.steps.service },
    { num: 2, label: t.bookingPage.steps.barber },
    { num: 3, label: t.bookingPage.steps.date },
    { num: 4, label: t.bookingPage.steps.time },
    { num: 5, label: t.bookingPage.steps.review },
    { num: 6, label: t.bookingPage.steps.payment },
  ];

  const canProceed =
    (step === 1 && Boolean(selectedService)) ||
    step === 2 ||
    (step === 3 && Boolean(bookingDate)) ||
    (step === 4 && Boolean(startTime));

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="border-b border-ink pb-6">
        <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-cobalt">
          {t.bookingPage.eyebrow}
        </p>
        <h1 className="mt-2 font-display text-3xl font-extrabold uppercase tracking-tight text-ink sm:text-4xl">
          {t.bookingPage.title}
        </h1>
        <p className="mt-2 text-sm text-muted">{t.bookingPage.subtitle}</p>
      </div>

      {/* Step Indicator */}
      <ol
        className="mt-6 grid grid-cols-3 gap-2 sm:grid-cols-6"
        aria-label="Booking steps"
      >
        {stepItems.map((item) => {
          const isCurrent = step === item.num;
          const isDone = step > item.num;
          const clickable = item.num < step && !createdBooking;
          return (
            <li key={item.num}>
              <button
                type="button"
                disabled={!clickable}
                onClick={() => clickable && setStep(item.num)}
                className={`flex w-full items-center gap-2 border px-2.5 py-2.5 text-left transition-colors ${
                  isCurrent
                    ? 'border-cobalt bg-cobalt text-white'
                    : isDone
                      ? 'border-ink bg-white text-ink hover:bg-ground'
                      : 'border-hairline bg-white text-muted'
                } ${clickable ? 'cursor-pointer' : 'cursor-default'}`}
              >
                <span
                  className={`inline-flex h-5 w-5 shrink-0 items-center justify-center border text-[10px] font-bold tabular-nums ${
                    isCurrent
                      ? 'border-white text-white'
                      : isDone
                        ? 'border-ink bg-ink text-white'
                        : 'border-hairline text-muted'
                  }`}
                >
                  {isDone ? <Check className="h-3 w-3" /> : item.num}
                </span>
                <span className="truncate text-[11px] font-bold uppercase tracking-wider">
                  {item.label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      {catalogLoading ? (
        <div className="editorial-frame mt-8 p-12 text-center">
          <div className="mx-auto h-8 w-8 animate-spin border-2 border-hairline border-t-cobalt" />
        </div>
      ) : catalogError ? (
        <div className="editorial-frame mt-8 border-red-700 bg-red-50 p-6 text-center">
          <p className="text-sm font-semibold text-red-900">{catalogError}</p>
          <button
            type="button"
            onClick={loadCatalog}
            className="mt-4 bg-ink px-5 py-2.5 text-xs font-bold uppercase tracking-widest text-white"
          >
            {t.bookingPage.retry}
          </button>
        </div>
      ) : !isSupabaseConfigured ? (
        <div className="editorial-frame mt-8 p-8 text-center">
          <Scissors className="mx-auto h-8 w-8 text-cobalt" aria-hidden="true" />
          <h2 className="mt-3 font-display text-xl font-bold uppercase text-ink">
            {t.configBanner.title}
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-muted leading-relaxed">
            {t.configBanner.body}
          </p>
        </div>
      ) : (
        <div className="mt-8">
          {/* STEP 1: SERVICE */}
          {step === 1 && (
            <section>
              <h2 className="font-display text-xl font-bold uppercase text-ink">
                {t.bookingPage.selectService}
              </h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {catalog?.services.map((svc) => {
                  const selected = svc.id === serviceId;
                  return (
                    <button
                      key={svc.id}
                      type="button"
                      onClick={() => {
                        setServiceId(svc.id);
                        setStartTime('');
                      }}
                      className={`flex flex-col justify-between border p-5 text-left transition-colors ${
                        selected
                          ? 'border-cobalt bg-cobalt text-white'
                          : 'border-ink bg-white text-ink hover:bg-cobalt/5'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="font-display text-base font-extrabold uppercase leading-snug">
                            {svc.name}
                          </h3>
                          {selected && <Check className="h-4 w-4 shrink-0 text-white" />}
                        </div>
                        <p
                          className={`mt-2 text-xs leading-relaxed ${
                            selected ? 'text-white/85' : 'text-muted'
                          }`}
                        >
                          {lang === 'id' ? svc.description_id : svc.description_en}
                        </p>
                      </div>
                      <div
                        className={`mt-5 flex items-baseline justify-between border-t pt-3 ${
                          selected ? 'border-white/25' : 'border-hairline'
                        }`}
                      >
                        <span className="font-display text-lg font-extrabold tabular-nums">
                          {formatIdr(svc.price_idr)}
                        </span>
                        <span
                          className={`text-xs font-medium tabular-nums ${
                            selected ? 'text-white/85' : 'text-muted'
                          }`}
                        >
                          {svc.duration_minutes} {t.bookingPage.minutes}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* STEP 2: BARBER */}
          {step === 2 && (
            <section>
              <h2 className="font-display text-xl font-bold uppercase text-ink">
                {t.bookingPage.selectBarber}
              </h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setBarberId(null);
                    setStartTime('');
                  }}
                  className={`flex items-start gap-4 border p-5 text-left transition-colors ${
                    barberId === null
                      ? 'border-cobalt bg-cobalt text-white'
                      : 'border-ink bg-white text-ink hover:bg-cobalt/5'
                  }`}
                >
                  <div
                    className={`flex h-12 w-12 shrink-0 items-center justify-center border ${
                      barberId === null ? 'border-white/40 bg-white/10' : 'border-ink bg-ground'
                    }`}
                  >
                    <Users className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-base font-extrabold uppercase">
                      {t.bookingPage.anyBarber}
                    </h3>
                    <p
                      className={`mt-1 text-xs leading-relaxed ${
                        barberId === null ? 'text-white/85' : 'text-muted'
                      }`}
                    >
                      {t.bookingPage.anyBarberDesc}
                    </p>
                  </div>
                </button>

                {catalog?.barbers.map((brb) => {
                  const selected = barberId === brb.id;
                  return (
                    <button
                      key={brb.id}
                      type="button"
                      onClick={() => {
                        setBarberId(brb.id);
                        setStartTime('');
                      }}
                      className={`flex items-start gap-4 border p-5 text-left transition-colors ${
                        selected
                          ? 'border-cobalt bg-cobalt text-white'
                          : 'border-ink bg-white text-ink hover:bg-cobalt/5'
                      }`}
                    >
                      {brb.avatar_url ? (
                        <img
                          src={brb.avatar_url}
                          alt={brb.name}
                          className="h-12 w-12 shrink-0 border border-ink object-cover"
                        />
                      ) : (
                        <div
                          className={`flex h-12 w-12 shrink-0 items-center justify-center border font-display text-sm font-extrabold ${
                            selected ? 'border-white/40 bg-white/10' : 'border-ink bg-ground'
                          }`}
                        >
                          {brb.monogram}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <h3 className="font-display text-base font-extrabold uppercase">
                          {brb.name}
                        </h3>
                        <p
                          className={`mt-0.5 text-xs font-medium ${
                            selected ? 'text-white/85' : 'text-cobalt'
                          }`}
                        >
                          {brb.position}
                        </p>
                        {brb.specialty && (
                          <p
                            className={`mt-1 text-xs ${
                              selected ? 'text-white/75' : 'text-muted'
                            }`}
                          >
                            {brb.specialty}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* STEP 3: DATE */}
          {step === 3 && (
            <section>
              <h2 className="font-display text-xl font-bold uppercase text-ink">
                {t.bookingPage.selectDate}
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
                {dateOptions.map((opt) => {
                  const selected = bookingDate === opt.date;
                  const [, m, d] = opt.date.split('-');
                  return (
                    <button
                      key={opt.date}
                      type="button"
                      disabled={opt.isClosed}
                      onClick={() => {
                        setBookingDate(opt.date);
                        setStartTime('');
                      }}
                      className={`border px-3 py-3 text-left transition-colors touch-target ${
                        opt.isClosed
                          ? 'cursor-not-allowed border-hairline bg-ground text-muted/60 line-through'
                          : selected
                            ? 'border-cobalt bg-cobalt text-white'
                            : 'border-ink bg-white text-ink hover:bg-cobalt/5'
                      }`}
                    >
                      <span className="block text-[10px] font-bold uppercase tracking-wider opacity-80">
                        {DAY_NAMES[lang][opt.dow]}
                      </span>
                      <span className="mt-1 block font-display text-base font-extrabold tabular-nums">
                        {d}/{m}
                      </span>
                      {opt.isClosed && (
                        <span className="mt-0.5 block text-[10px] font-semibold uppercase no-underline">
                          {opt.closedLabel}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* STEP 4: TIME */}
          {step === 4 && (
            <section>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-xl font-bold uppercase text-ink">
                  {t.bookingPage.selectTime}
                </h2>
                <p className="text-xs font-medium text-muted">
                  {formatWibDate(bookingDate, lang)} · {selectedService?.duration_minutes}{' '}
                  {t.bookingPage.minutes}
                </p>
              </div>

              {slotsLoading ? (
                <div className="editorial-frame mt-4 flex items-center justify-center gap-3 p-10 text-xs font-semibold uppercase tracking-wider text-muted">
                  <div className="h-5 w-5 animate-spin border-2 border-hairline border-t-cobalt" />
                  <span>{t.bookingPage.loadingSlots}</span>
                </div>
              ) : slotsError ? (
                <div className="editorial-frame mt-4 border-red-700 bg-red-50 p-5 text-sm text-red-900">
                  {slotsError}
                </div>
              ) : slots.filter((s) => s.is_available).length === 0 ? (
                <div className="editorial-frame mt-4 p-8 text-center">
                  <Calendar className="mx-auto h-7 w-7 text-muted" aria-hidden="true" />
                  <p className="mt-3 text-sm text-muted">{t.bookingPage.noSlots}</p>
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="mt-4 border border-ink px-4 py-2 text-xs font-bold uppercase tracking-wider text-ink hover:bg-ink hover:text-white"
                  >
                    {t.bookingPage.back}
                  </button>
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
                  {slots.map((slot) => {
                    const slotStart = formatShortTime(slot.slot_time);
                    const slotEnd = formatShortTime(slot.end_time);
                    const selected = startTime === slotStart;
                    const effCap = Math.min(slot.available_barber_count, slot.remaining_capacity);
                    return (
                      <button
                        key={slot.slot_time}
                        type="button"
                        disabled={!slot.is_available}
                        onClick={() => setStartTime(slotStart)}
                        className={`border px-3 py-3 text-center transition-colors touch-target ${
                          !slot.is_available
                            ? 'cursor-not-allowed border-hairline bg-ground text-muted/50 line-through'
                            : selected
                              ? 'border-cobalt bg-cobalt text-white'
                              : 'border-ink bg-white text-ink hover:bg-cobalt/5'
                        }`}
                      >
                        <span className="block font-display text-base font-extrabold tabular-nums">
                          {slotStart}
                        </span>
                        <span className="mt-0.5 block text-[10px] opacity-80 tabular-nums">
                          – {slotEnd}
                        </span>
                        {slot.is_available && effCap > 0 && (
                          <span
                            className={`mt-1 block text-[10px] font-semibold tabular-nums ${
                              selected ? 'text-white/90' : 'text-cobalt'
                            }`}
                          >
                            {effCap} {t.bookingPage.capacityLeft}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* STEP 5: REVIEW & NOTES */}
          {step === 5 && selectedService && (
            <section className="grid gap-6 lg:grid-cols-5">
              <div className="editorial-frame p-6 lg:col-span-3">
                <h2 className="font-display text-xl font-bold uppercase text-ink">
                  {t.bookingPage.summaryTitle}
                </h2>
                <dl className="mt-5 divide-y divide-hairline text-sm">
                  <div className="flex items-start justify-between gap-4 py-3">
                    <dt className="flex items-center gap-2 text-muted">
                      <Scissors className="h-4 w-4 text-cobalt" aria-hidden="true" />
                      <span>{t.bookingPage.steps.service}</span>
                    </dt>
                    <dd className="text-right font-bold text-ink">{selectedService.name}</dd>
                  </div>
                  <div className="flex items-start justify-between gap-4 py-3">
                    <dt className="flex items-center gap-2 text-muted">
                      <UserCheck className="h-4 w-4 text-cobalt" aria-hidden="true" />
                      <span>{t.bookingPage.assignedBarber}</span>
                    </dt>
                    <dd className="text-right font-bold text-ink">
                      {selectedBarber ? selectedBarber.name : t.bookingPage.anyBarber}
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-4 py-3">
                    <dt className="flex items-center gap-2 text-muted">
                      <Calendar className="h-4 w-4 text-cobalt" aria-hidden="true" />
                      <span>{t.bookingPage.dateTime}</span>
                    </dt>
                    <dd className="text-right font-bold text-ink tabular-nums">
                      {formatWibDate(bookingDate, lang)}
                      <br />
                      {startTime} WIB
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-4 py-3">
                    <dt className="flex items-center gap-2 text-muted">
                      <Clock className="h-4 w-4 text-cobalt" aria-hidden="true" />
                      <span>{t.bookingPage.duration}</span>
                    </dt>
                    <dd className="text-right font-semibold text-ink tabular-nums">
                      {selectedService.duration_minutes} {t.bookingPage.minutes}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4 pt-4">
                    <dt className="text-xs font-bold uppercase tracking-wider text-ink">
                      {t.bookingPage.totalPrice}
                    </dt>
                    <dd className="font-display text-2xl font-extrabold text-cobalt tabular-nums">
                      {formatIdr(selectedService.price_idr)}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="editorial-frame flex flex-col justify-between gap-5 p-6 lg:col-span-2">
                <div>
                  <label
                    htmlFor="booking-notes"
                    className="block text-xs font-bold uppercase tracking-wider text-ink"
                  >
                    {t.bookingPage.notesLabel}
                  </label>
                  <textarea
                    id="booking-notes"
                    rows={4}
                    maxLength={500}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={t.bookingPage.notesPlaceholder}
                    className="mt-2 w-full border border-ink bg-white p-3 text-sm text-ink placeholder:text-muted/70 focus:border-cobalt focus:ring-0"
                  />
                  <p className="mt-1 text-right text-[11px] text-muted tabular-nums">
                    {notes.length} / 500
                  </p>
                </div>

                {submitError && (
                  <div
                    className="flex items-start gap-2 border border-red-700 bg-red-50 p-3 text-xs text-red-900"
                    role="alert"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{submitError}</span>
                  </div>
                )}

                {!user && (
                  <p className="border border-hairline bg-ground p-3 text-xs text-muted leading-relaxed">
                    {t.bookingPage.signInNotice}
                  </p>
                )}

                <button
                  type="button"
                  disabled={!online || submitting}
                  onClick={handleConfirm}
                  className="w-full bg-cobalt px-5 py-4 text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-cobalt-hover disabled:cursor-not-allowed disabled:bg-hairline disabled:text-muted touch-target"
                >
                  {submitting
                    ? t.bookingPage.confirming
                    : user
                      ? t.bookingPage.confirmButton
                      : t.bookingPage.signInToConfirm}
                </button>
              </div>
            </section>
          )}

          {/* STEP 6: PAYMENT */}
          {step === 6 && createdBooking && user && (
            <section className="space-y-6">
              <div className="editorial-frame border-cobalt p-6">
                <h2 className="font-display text-2xl font-extrabold uppercase text-ink">
                  {t.bookingPage.createdTitle}
                </h2>
                <p className="mt-1 text-sm text-muted">{t.bookingPage.createdSubtitle}</p>
                <div className="mt-4 grid gap-3 border-t border-hairline pt-4 text-xs sm:grid-cols-3">
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                      {t.payment.bookingCode}
                    </span>
                    <span className="mt-0.5 block font-display text-base font-extrabold text-cobalt tabular-nums">
                      {createdBooking.booking_code}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                      {t.bookingPage.assignedBarber}
                    </span>
                    <span className="mt-0.5 block font-semibold text-ink">{assignedBarberName}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                      {t.bookingPage.dateTime}
                    </span>
                    <span className="mt-0.5 block font-semibold text-ink tabular-nums">
                      {formatWibDate(createdBooking.booking_date, lang)} ·{' '}
                      {formatShortTime(createdBooking.start_time)}–
                      {formatShortTime(createdBooking.end_time)} WIB
                    </span>
                  </div>
                </div>
              </div>

              <PaymentUploadCard
                userId={user.id}
                bookingId={createdBooking.booking_id}
                bookingCode={createdBooking.booking_code}
                amountIdr={createdBooking.amount_idr}
                bookingStatus={paymentSubmitted ? 'payment_submitted' : 'pending_payment'}
                paymentStatus={paymentSubmitted ? 'submitted' : 'pending'}
                expiresAt={createdBooking.expires_at}
                settings={catalog?.settings ?? null}
                onSubmitted={() => setPaymentSubmitted(true)}
              />

              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to="/dashboard"
                  className="inline-flex items-center justify-center bg-ink px-6 py-3 text-xs font-bold uppercase tracking-widest text-white hover:bg-cobalt touch-target"
                >
                  {t.bookingPage.goToDashboard}
                </Link>
                <button
                  type="button"
                  onClick={resetBookingFlow}
                  className="inline-flex items-center justify-center border border-ink bg-white px-6 py-3 text-xs font-bold uppercase tracking-widest text-ink hover:bg-ground touch-target"
                >
                  {t.bookingPage.startNew}
                </button>
              </div>
            </section>
          )}

          {/* Step Navigation Bar */}
          {step < 6 && (
            <div className="mt-8 flex items-center justify-between gap-4 border-t border-hairline pt-6">
              <button
                type="button"
                disabled={step === 1}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                className="inline-flex items-center gap-2 border border-ink bg-white px-5 py-3 text-xs font-bold uppercase tracking-widest text-ink transition-colors hover:bg-ground disabled:invisible touch-target"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>{t.bookingPage.back}</span>
              </button>

              {step < 5 && (
                <button
                  type="button"
                  disabled={!canProceed}
                  onClick={() => setStep((s) => Math.min(5, s + 1))}
                  className="inline-flex items-center gap-2 bg-cobalt px-6 py-3 text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-cobalt-hover disabled:cursor-not-allowed disabled:bg-hairline disabled:text-muted touch-target"
                >
                  <span>{t.bookingPage.next}</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
