import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Plus,
  RefreshCw,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  formatIdr,
  formatShortTime,
  formatTimestampWib,
  formatWibDate,
} from '../lib/format';
import {
  cancelMyBooking,
  fetchCatalog,
  fetchMyBookings,
  subscribeToCustomerBookings,
  updateMyProfile,
} from '../services/bookingService';
import type { BookingWithDetails, BusinessSettings } from '../types/database';
import { BookingStatusBadge, PaymentStatusBadge } from '../components/booking/StatusBadge';
import { PaymentUploadCard } from '../components/booking/PaymentUploadCard';

export function DashboardPage() {
  const { user, profile, authLoading, refreshProfile } = useAuth();
  const { lang, t, translateError } = useLanguage();
  const online = useOnlineStatus();
  const location = useLocation();
  const deniedAdmin = Boolean((location.state as { denied?: boolean } | null)?.denied);

  const [bookings, setBookings] = useState<BookingWithDetails[]>([]);
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'active' | 'history'>('active');

  // Profile form state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Cancel modal state
  const [cancelTarget, setCancelTarget] = useState<BookingWithDetails | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name);
      setPhone(profile.phone ?? '');
    }
  }, [profile]);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [bkList, catalog] = await Promise.all([fetchMyBookings(), fetchCatalog()]);
      setBookings(bkList);
      setSettings(catalog.settings);
    } catch (err) {
      setError(translateError(err));
    } finally {
      setLoading(false);
    }
  }, [user, translateError]);

  useEffect(() => {
    if (!user) return;
    void loadData();
    const unsubscribe = subscribeToCustomerBookings(user.id, () => {
      void loadData();
    });
    return unsubscribe;
  }, [user, loadData]);

  const activeBookings = useMemo(
    () =>
      bookings.filter(
        (b) =>
          b.status === 'pending_payment' ||
          b.status === 'payment_submitted' ||
          b.status === 'confirmed',
      ),
    [bookings],
  );

  const historyBookings = useMemo(
    () =>
      bookings.filter(
        (b) => b.status === 'completed' || b.status === 'cancelled' || b.status === 'expired',
      ),
    [bookings],
  );

  if (authLoading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 text-center">
        <div className="mx-auto h-8 w-8 animate-spin border-2 border-hairline border-t-cobalt" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" replace state={{ from: '/dashboard' }} />;
  }

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileNotice(null);
    setProfileError(null);
    setProfileSaving(true);
    try {
      await updateMyProfile(user.id, fullName, phone);
      await refreshProfile();
      setProfileNotice(t.dashboard.profileSaved);
    } catch (err) {
      setProfileError(translateError(err));
    } finally {
      setProfileSaving(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget || !online) return;
    setCancelling(true);
    setCancelError(null);
    try {
      await cancelMyBooking(cancelTarget.id, cancelReason);
      setCancelTarget(null);
      setCancelReason('');
      await loadData();
    } catch (err) {
      setCancelError(translateError(err));
      await loadData();
    } finally {
      setCancelling(false);
    }
  };

  const visibleList = tab === 'active' ? activeBookings : historyBookings;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      {deniedAdmin && (
        <div className="mb-6 flex items-center gap-2 border border-red-700 bg-red-50 px-4 py-3 text-xs font-semibold text-red-900">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.admin.accessDenied}</span>
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-ink pb-6">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-cobalt">
            {t.dashboard.eyebrow}
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold uppercase tracking-tight text-ink">
            {t.dashboard.title}
          </h1>
          <p className="mt-1 text-sm text-muted">{t.dashboard.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-2 border border-ink bg-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-ink hover:bg-ground touch-target"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{t.dashboard.refresh}</span>
          </button>
          <Link
            to="/"
            className="inline-flex items-center gap-2 bg-cobalt px-5 py-2.5 text-xs font-bold uppercase tracking-widest text-white hover:bg-cobalt-hover touch-target"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t.dashboard.newBooking}</span>
          </Link>
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-3">
        {/* Bookings Column */}
        <div className="lg:col-span-2">
          <div className="flex border-b border-ink">
            <button
              type="button"
              onClick={() => setTab('active')}
              className={`px-5 py-3 text-xs font-bold uppercase tracking-widest transition-colors ${
                tab === 'active'
                  ? 'bg-ink text-white'
                  : 'bg-white text-muted hover:text-ink'
              }`}
            >
              {t.dashboard.activeTab} ({activeBookings.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`px-5 py-3 text-xs font-bold uppercase tracking-widest transition-colors ${
                tab === 'history'
                  ? 'bg-ink text-white'
                  : 'bg-white text-muted hover:text-ink'
              }`}
            >
              {t.dashboard.historyTab} ({historyBookings.length})
            </button>
          </div>

          {error && (
            <div className="mt-4 flex items-start gap-2 border border-red-700 bg-red-50 p-4 text-xs text-red-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="editorial-frame mt-4 p-12 text-center">
              <div className="mx-auto h-7 w-7 animate-spin border-2 border-hairline border-t-cobalt" />
            </div>
          ) : visibleList.length === 0 ? (
            <div className="editorial-frame mt-4 p-10 text-center">
              <Calendar className="mx-auto h-8 w-8 text-muted" aria-hidden="true" />
              <p className="mt-3 text-sm text-muted">
                {tab === 'active' ? t.dashboard.emptyActive : t.dashboard.emptyHistory}
              </p>
              {tab === 'active' && (
                <Link
                  to="/"
                  className="mt-5 inline-flex items-center gap-2 bg-cobalt px-5 py-3 text-xs font-bold uppercase tracking-widest text-white hover:bg-cobalt-hover touch-target"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {t.dashboard.newBooking}
                </Link>
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-5">
              {visibleList.map((bk) => {
                const isActiveStatus =
                  bk.status === 'pending_payment' ||
                  bk.status === 'payment_submitted' ||
                  bk.status === 'confirmed';
                const stepIdx =
                  bk.status === 'completed'
                    ? 4
                    : bk.status === 'confirmed'
                      ? 3
                      : bk.status === 'payment_submitted'
                        ? 2
                        : 1;

                return (
                  <article key={bk.id} className="editorial-frame overflow-hidden">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline bg-white px-5 py-4">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-cobalt tabular-nums">
                          {bk.booking_code}
                        </p>
                        <h3 className="mt-1 font-display text-lg font-extrabold uppercase text-ink">
                          {bk.service_name_snapshot}
                        </h3>
                        <p className="mt-1 text-xs text-muted tabular-nums">
                          {formatWibDate(bk.booking_date, lang)} · {formatShortTime(bk.start_time)}–
                          {formatShortTime(bk.end_time)} WIB · {bk.barber?.name || 'Barber'}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <BookingStatusBadge status={bk.status} />
                        {bk.payment && <PaymentStatusBadge status={bk.payment.status} />}
                      </div>
                    </div>

                    <div className="space-y-4 p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                        <span className="font-display text-lg font-extrabold text-ink tabular-nums">
                          {formatIdr(bk.price_snapshot_idr)}
                        </span>
                        <span className="text-xs text-muted tabular-nums">
                          {bk.duration_snapshot_minutes} {t.bookingPage.minutes}
                        </span>
                      </div>

                      {bk.notes && (
                        <p className="border-l-2 border-cobalt bg-ground px-3 py-2 text-xs text-ink/85">
                          <strong className="uppercase tracking-wider">{t.dashboard.viewNotes}:</strong>{' '}
                          {bk.notes}
                        </p>
                      )}

                      {bk.status === 'cancelled' && bk.cancel_reason && (
                        <p className="border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
                          <strong>{t.dashboard.cancelledByReason}:</strong> {bk.cancel_reason}
                        </p>
                      )}

                      {/* Status Timeline for non-cancelled/expired */}
                      {bk.status !== 'cancelled' && bk.status !== 'expired' && (
                        <div className="grid grid-cols-4 gap-1 text-[10px] font-bold uppercase tracking-wider">
                          {[
                            t.dashboard.timeline.created,
                            t.dashboard.timeline.submitted,
                            t.dashboard.timeline.verified,
                            t.dashboard.timeline.completed,
                          ].map((label, idx) => {
                            const active = idx + 1 <= stepIdx;
                            return (
                              <div key={label}>
                                <div className={`h-1.5 ${active ? 'bg-cobalt' : 'bg-hairline'}`} />
                                <span className={`mt-1 block truncate ${active ? 'text-ink' : 'text-muted'}`}>
                                  {label}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Embedded QRIS Payment Upload */}
                      {(bk.status === 'pending_payment' || bk.status === 'payment_submitted') &&
                        bk.payment && (
                          <PaymentUploadCard
                            userId={user.id}
                            bookingId={bk.id}
                            bookingCode={bk.booking_code}
                            amountIdr={bk.payment.amount_idr}
                            bookingStatus={bk.status}
                            paymentStatus={bk.payment.status}
                            expiresAt={bk.expires_at}
                            rejectionReason={bk.payment.rejection_reason}
                            proofHistory={bk.payment.proof_history ?? []}
                            settings={settings}
                            onSubmitted={() => void loadData()}
                          />
                        )}

                      {isActiveStatus && (
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3">
                          <span className="text-[11px] text-muted">
                            {bk.status === 'confirmed' && settings
                              ? `${t.dashboard.cutoffNote} ${settings.cancellation_cutoff_hours} ${t.dashboard.hoursBefore}`
                              : bk.status === 'pending_payment'
                                ? `${t.admin.bookings.expiresAt}: ${formatTimestampWib(bk.expires_at, lang)}`
                                : ''}
                          </span>
                          <button
                            type="button"
                            disabled={!online}
                            onClick={() => {
                              setCancelTarget(bk);
                              setCancelReason('');
                              setCancelError(null);
                            }}
                            className="border border-red-700 bg-white px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-red-700 hover:bg-red-700 hover:text-white disabled:opacity-50"
                          >
                            {t.dashboard.cancelButton}
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Profile Sidebar */}
        <aside>
          <div className="editorial-frame p-6">
            <div className="flex items-center gap-2 border-b border-hairline pb-4">
              <User className="h-5 w-5 text-cobalt" aria-hidden="true" />
              <h2 className="font-display text-base font-extrabold uppercase text-ink">
                {t.dashboard.profileTitle}
              </h2>
            </div>

            <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-muted">
                  {t.auth.email}
                </label>
                <p className="mt-1 truncate text-sm font-medium text-ink">{user.email}</p>
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-ink">
                  {t.auth.fullName}
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1.5 w-full border border-ink bg-white px-3 py-2.5 text-sm touch-target"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-ink">
                  {t.auth.phone}
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1.5 w-full border border-ink bg-white px-3 py-2.5 text-sm touch-target"
                />
              </div>

              {profileError && (
                <p className="border border-red-700 bg-red-50 p-2.5 text-xs text-red-900">
                  {profileError}
                </p>
              )}
              {profileNotice && (
                <p className="flex items-center gap-1.5 border border-emerald-700 bg-emerald-50 p-2.5 text-xs text-emerald-900">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{profileNotice}</span>
                </p>
              )}

              <button
                type="submit"
                disabled={profileSaving || !online}
                className="w-full bg-ink px-4 py-3 text-xs font-bold uppercase tracking-widest text-white hover:bg-cobalt disabled:opacity-50 touch-target"
              >
                {profileSaving ? t.dashboard.saving : t.dashboard.saveProfile}
              </button>
            </form>
          </div>
        </aside>
      </div>

      {/* Cancel Modal */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="editorial-frame w-full max-w-md p-6">
            <div className="flex items-start justify-between gap-3 border-b border-hairline pb-4">
              <div>
                <h3 className="font-display text-lg font-extrabold uppercase text-ink">
                  {t.dashboard.cancelTitle}
                </h3>
                <p className="mt-1 text-xs text-muted tabular-nums">
                  {cancelTarget.booking_code} · {cancelTarget.service_name_snapshot}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="border border-hairline p-2 hover:border-ink"
                aria-label={t.pwa.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-ink">
                {t.dashboard.cancelReasonLabel}
              </label>
              <textarea
                rows={3}
                maxLength={300}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="mt-1.5 w-full border border-ink bg-white p-3 text-sm"
              />
            </div>

            {cancelError && (
              <p className="mt-3 border border-red-700 bg-red-50 p-3 text-xs text-red-900">
                {cancelError}
              </p>
            )}

            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="border border-ink bg-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-ink touch-target"
              >
                {t.dashboard.keepBooking}
              </button>
              <button
                type="button"
                disabled={cancelling || !online}
                onClick={handleConfirmCancel}
                className="bg-red-700 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-red-800 disabled:opacity-50 touch-target"
              >
                {cancelling ? t.auth.working : t.dashboard.cancelConfirm}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
