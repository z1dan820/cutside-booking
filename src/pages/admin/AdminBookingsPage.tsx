import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  RefreshCw,
  X,
  XCircle,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import {
  formatIdr,
  formatShortDate,
  formatShortTime,
  formatTimestampWib,
} from '../../lib/format';
import {
  fetchAdminBookings,
  getPaymentProofSignedUrl,
  subscribeToAdminBookings,
  updateBookingStatus,
  verifyPayment,
} from '../../services/adminService';
import type { BookingStatus, BookingWithDetails } from '../../types/database';
import { BookingStatusBadge, PaymentStatusBadge } from '../../components/booking/StatusBadge';

const STATUS_OPTIONS: BookingStatus[] = [
  'pending_payment',
  'payment_submitted',
  'confirmed',
  'completed',
  'cancelled',
  'expired',
];

export function AdminBookingsPage() {
  const { lang, t, translateError } = useLanguage();
  const online = useOnlineStatus();

  const [bookings, setBookings] = useState<BookingWithDetails[]>([]);
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<BookingStatus | ''>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Proof review modal state
  const [reviewTarget, setReviewTarget] = useState<BookingWithDetails | null>(null);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loadingProof, setLoadingProof] = useState(false);
  const [actionReason, setActionReason] = useState('');
  const [reopenForReupload, setReopenForReupload] = useState(true);
  const [acting, setActing] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Cancel modal state
  const [cancelTarget, setCancelTarget] = useState<BookingWithDetails | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminBookings({
        date: dateFilter || undefined,
        status: statusFilter,
      });
      setBookings(data);
    } catch (err) {
      setError(translateError(err));
    } finally {
      setLoading(false);
    }
  }, [dateFilter, statusFilter, translateError]);

  useEffect(() => {
    void loadBookings();
    const unsub = subscribeToAdminBookings(() => {
      void loadBookings();
    });
    return unsub;
  }, [loadBookings]);

  const openProofModal = async (bk: BookingWithDetails) => {
    setReviewTarget(bk);
    setSignedUrl(null);
    setActionReason('');
    setReopenForReupload(true);
    setModalError(null);

    if (bk.payment?.proof_storage_path) {
      setLoadingProof(true);
      try {
        const url = await getPaymentProofSignedUrl(bk.payment.proof_storage_path);
        setSignedUrl(url);
      } catch (err) {
        setModalError(translateError(err));
      } finally {
        setLoadingProof(false);
      }
    }
  };

  const handleVerify = async (decision: 'approve' | 'reject') => {
    if (!reviewTarget || !online) return;
    if (decision === 'reject' && actionReason.trim().length < 3) {
      setModalError(t.errors.REASON_REQUIRED);
      return;
    }

    setActing(true);
    setModalError(null);
    try {
      await verifyPayment({
        bookingId: reviewTarget.id,
        decision,
        reason: actionReason,
        reopenForReupload: decision === 'reject' ? reopenForReupload : false,
      });
      setReviewTarget(null);
      await loadBookings();
    } catch (err) {
      setModalError(translateError(err));
      await loadBookings();
    } finally {
      setActing(false);
    }
  };

  const handleQuickStatus = async (bk: BookingWithDetails, newStatus: BookingStatus, reason = '') => {
    if (!online) return;
    setActing(true);
    setError(null);
    setCancelError(null);
    try {
      await updateBookingStatus({
        bookingId: bk.id,
        newStatus,
        reason,
      });
      setCancelTarget(null);
      setCancelReason('');
      await loadBookings();
    } catch (err) {
      const msg = translateError(err);
      if (cancelTarget) setCancelError(msg);
      else setError(msg);
      await loadBookings();
    } finally {
      setActing(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-extrabold uppercase text-ink">
          {t.admin.bookings.title}
        </h2>
        <button
          type="button"
          onClick={() => void loadBookings()}
          className="inline-flex items-center gap-2 border border-ink bg-white px-4 py-2 text-xs font-bold uppercase tracking-wider text-ink hover:bg-ground"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{t.dashboard.refresh}</span>
        </button>
      </div>

      {/* Filters */}
      <div className="editorial-frame grid gap-3 p-4 sm:grid-cols-3">
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-muted">
            {t.admin.bookings.filterDate}
          </label>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="mt-1 w-full border border-ink bg-white px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-muted">
            {t.admin.bookings.filterStatus}
          </label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as BookingStatus | '')}
            className="mt-1 w-full border border-ink bg-white px-3 py-2 text-sm"
          >
            <option value="">{t.admin.bookings.allStatuses}</option>
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {t.bookingStatus[st]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end">
          <button
            type="button"
            onClick={() => {
              setDateFilter('');
              setStatusFilter('');
            }}
            className="w-full border border-hairline bg-ground px-3 py-2 text-xs font-bold uppercase tracking-wider text-ink hover:border-ink"
          >
            {t.admin.bookings.allDates} / {t.admin.bookings.allStatuses}
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 border border-red-700 bg-red-50 p-3 text-xs text-red-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="editorial-frame p-12 text-center">
          <div className="mx-auto h-7 w-7 animate-spin border-2 border-hairline border-t-cobalt" />
        </div>
      ) : bookings.length === 0 ? (
        <div className="editorial-frame p-10 text-center text-sm text-muted">
          {t.admin.bookings.empty}
        </div>
      ) : (
        <div className="space-y-3">
          {bookings.map((bk) => {
            const canReviewProof =
              bk.status === 'payment_submitted' && bk.payment?.status === 'submitted';
            const canComplete =
              bk.status === 'confirmed' && bk.payment?.status === 'verified';
            const canCancel =
              bk.status === 'pending_payment' ||
              bk.status === 'payment_submitted' ||
              bk.status === 'confirmed';
            const canExpire =
              bk.status === 'pending_payment' && new Date(bk.expires_at).getTime() <= Date.now();

            return (
              <article key={bk.id} className="editorial-frame p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-xs font-extrabold uppercase tracking-wider text-cobalt tabular-nums">
                        {bk.booking_code}
                      </span>
                      <BookingStatusBadge status={bk.status} />
                      {bk.payment && <PaymentStatusBadge status={bk.payment.status} />}
                    </div>
                    <h3 className="mt-2 font-display text-base font-extrabold uppercase text-ink">
                      {bk.service_name_snapshot}
                    </h3>
                    <p className="mt-0.5 text-xs text-muted tabular-nums">
                      {formatShortDate(bk.booking_date, lang)} · {formatShortTime(bk.start_time)}–
                      {formatShortTime(bk.end_time)} WIB · {bk.barber?.name || 'Barber'}
                    </p>
                    <p className="mt-1 text-xs text-ink">
                      <strong>{bk.customer?.full_name || 'Customer'}</strong>
                      {bk.customer?.phone ? ` · ${bk.customer.phone}` : ''}
                    </p>
                    {bk.notes && (
                      <p className="mt-1.5 text-xs text-muted">
                        <strong>{t.dashboard.viewNotes}:</strong> {bk.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <span className="font-display text-lg font-extrabold text-ink tabular-nums">
                      {formatIdr(bk.price_snapshot_idr)}
                    </span>
                    <div className="flex flex-wrap justify-end gap-2">
                      {canReviewProof && (
                        <button
                          type="button"
                          onClick={() => void openProofModal(bk)}
                          className="inline-flex items-center gap-1.5 bg-cobalt px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider text-white hover:bg-cobalt-hover"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.admin.bookings.viewProof}</span>
                        </button>
                      )}
                      {canComplete && (
                        <button
                          type="button"
                          disabled={acting || !online}
                          onClick={() => void handleQuickStatus(bk, 'completed')}
                          className="inline-flex items-center gap-1.5 bg-ink px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider text-white hover:bg-cobalt disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.admin.bookings.complete}</span>
                        </button>
                      )}
                      {canExpire && (
                        <button
                          type="button"
                          disabled={acting || !online}
                          onClick={() => void handleQuickStatus(bk, 'expired')}
                          className="border border-amber-700 bg-amber-50 px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-amber-900 disabled:opacity-50"
                        >
                          {t.admin.bookings.markExpired}
                        </button>
                      )}
                      {canCancel && (
                        <button
                          type="button"
                          disabled={acting || !online}
                          onClick={() => {
                            setCancelTarget(bk);
                            setCancelReason('');
                            setCancelError(null);
                          }}
                          className="inline-flex items-center gap-1 border border-red-700 bg-white px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-red-700 hover:bg-red-700 hover:text-white disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.admin.bookings.cancel}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Payment Verification Modal */}
      {reviewTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="editorial-frame max-h-[92vh] w-full max-w-2xl overflow-y-auto p-6">
            <div className="flex items-start justify-between gap-3 border-b border-hairline pb-4">
              <div>
                <h3 className="font-display text-lg font-extrabold uppercase text-ink">
                  {t.admin.bookings.proofModalTitle}
                </h3>
                <p className="mt-1 text-xs text-muted tabular-nums">
                  {reviewTarget.booking_code} · {reviewTarget.customer?.full_name} ·{' '}
                  {formatIdr(reviewTarget.price_snapshot_idr)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="border border-hairline p-2 hover:border-ink"
                aria-label={t.pwa.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid gap-5 sm:grid-cols-2">
              <div className="flex flex-col items-center justify-center border border-ink bg-ground p-3">
                {loadingProof ? (
                  <p className="py-12 text-xs text-muted">{t.admin.bookings.loadingProof}</p>
                ) : signedUrl ? (
                  <a href={signedUrl} target="_blank" rel="noopener noreferrer">
                    <img
                      src={signedUrl}
                      alt="Payment proof"
                      className="max-h-80 w-auto object-contain bg-white"
                    />
                  </a>
                ) : (
                  <p className="py-12 text-xs text-muted">{t.admin.bookings.noProof}</p>
                )}
              </div>

              <div className="space-y-4 text-xs">
                <dl className="space-y-2 border-b border-hairline pb-3">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted">{t.admin.bookings.submittedAt}</dt>
                    <dd className="font-semibold tabular-nums">
                      {formatTimestampWib(reviewTarget.payment?.submitted_at, lang)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted">{t.admin.bookings.expiresAt}</dt>
                    <dd className="font-semibold tabular-nums">
                      {formatTimestampWib(reviewTarget.expires_at, lang)}
                    </dd>
                  </div>
                </dl>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-ink">
                    {t.admin.bookings.reasonLabel}
                  </label>
                  <textarea
                    rows={3}
                    maxLength={300}
                    value={actionReason}
                    onChange={(e) => setActionReason(e.target.value)}
                    placeholder={t.admin.bookings.reasonPlaceholder}
                    className="mt-1.5 w-full border border-ink bg-white p-2.5 text-sm"
                  />
                </div>

                <label className="flex items-start gap-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={reopenForReupload}
                    onChange={(e) => setReopenForReupload(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-cobalt"
                  />
                  <span>{t.admin.bookings.reopenLabel}</span>
                </label>

                {modalError && (
                  <div className="border border-red-700 bg-red-50 p-3 text-xs text-red-900">
                    {modalError}
                  </div>
                )}

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={acting || !online}
                    onClick={() => void handleVerify('approve')}
                    className="w-full bg-emerald-700 px-4 py-3 text-xs font-bold uppercase tracking-widest text-white hover:bg-emerald-800 disabled:opacity-50 touch-target"
                  >
                    {t.admin.bookings.approve}
                  </button>
                  <button
                    type="button"
                    disabled={acting || !online}
                    onClick={() => void handleVerify('reject')}
                    className="w-full border border-red-700 bg-white px-4 py-3 text-xs font-bold uppercase tracking-widest text-red-700 hover:bg-red-700 hover:text-white disabled:opacity-50 touch-target"
                  >
                    {t.admin.bookings.reject}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Booking Modal */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="editorial-frame w-full max-w-md p-6">
            <div className="flex items-start justify-between gap-3 border-b border-hairline pb-3">
              <div>
                <h3 className="font-display text-lg font-extrabold uppercase text-ink">
                  {t.admin.bookings.confirmCancelTitle}
                </h3>
                <p className="mt-0.5 text-xs text-muted tabular-nums">{cancelTarget.booking_code}</p>
              </div>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="border border-hairline p-2 hover:border-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-ink">
                {t.admin.bookings.reasonLabel}
              </label>
              <textarea
                rows={3}
                maxLength={300}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder={t.admin.bookings.reasonPlaceholder}
                className="mt-1.5 w-full border border-ink bg-white p-2.5 text-sm"
              />
            </div>

            {cancelError && (
              <p className="mt-3 border border-red-700 bg-red-50 p-2.5 text-xs text-red-900">
                {cancelError}
              </p>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="border border-ink bg-white px-4 py-2 text-xs font-bold uppercase tracking-wider"
              >
                {t.dashboard.keepBooking}
              </button>
              <button
                type="button"
                disabled={acting || !online}
                onClick={() => void handleQuickStatus(cancelTarget, 'cancelled', cancelReason)}
                className="bg-red-700 px-5 py-2 text-xs font-bold uppercase tracking-wider text-white disabled:opacity-50"
              >
                {t.admin.bookings.cancel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
