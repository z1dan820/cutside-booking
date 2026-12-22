import type { BookingStatus, PaymentStatus } from '../../types/database';
import { useLanguage } from '../../i18n/LanguageContext';

const BOOKING_STYLES: Record<BookingStatus, string> = {
  pending_payment: 'border-amber-700 bg-amber-50 text-amber-900',
  payment_submitted: 'border-cobalt bg-cobalt/5 text-cobalt',
  confirmed: 'border-emerald-700 bg-emerald-50 text-emerald-900',
  completed: 'border-ink bg-ink text-white',
  cancelled: 'border-red-700 bg-red-50 text-red-900',
  expired: 'border-hairline bg-ground text-muted',
};

const PAYMENT_STYLES: Record<PaymentStatus, string> = {
  pending: 'border-amber-700 bg-amber-50 text-amber-900',
  submitted: 'border-cobalt bg-cobalt/5 text-cobalt',
  verified: 'border-emerald-700 bg-emerald-50 text-emerald-900',
  rejected: 'border-red-700 bg-red-50 text-red-900',
};

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  const { t } = useLanguage();
  return (
    <span
      className={`inline-flex items-center border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider whitespace-nowrap ${BOOKING_STYLES[status]}`}
    >
      {t.bookingStatus[status]}
    </span>
  );
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const { t } = useLanguage();
  return (
    <span
      className={`inline-flex items-center border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap ${PAYMENT_STYLES[status]}`}
    >
      {t.paymentStatus[status]}
    </span>
  );
}
