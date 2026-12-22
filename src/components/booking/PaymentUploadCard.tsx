import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { AlertCircle, CheckCircle2, Clock, QrCode, UploadCloud } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { formatCountdown, formatIdr, formatTimestampWib } from '../../lib/format';
import { uploadAndSubmitPaymentProof, validateProofFile } from '../../services/bookingService';
import type { BusinessSettings, PaymentStatus, ProofHistoryEntry } from '../../types/database';

interface PaymentUploadCardProps {
  userId: string;
  bookingId: string;
  bookingCode: string;
  amountIdr: number;
  bookingStatus: 'pending_payment' | 'payment_submitted' | 'confirmed' | 'completed' | 'cancelled' | 'expired';
  paymentStatus: PaymentStatus;
  expiresAt: string;
  rejectionReason?: string | null;
  proofHistory?: ProofHistoryEntry[];
  settings: BusinessSettings | null;
  onSubmitted: () => void;
}

export function PaymentUploadCard({
  userId,
  bookingId,
  bookingCode,
  amountIdr,
  bookingStatus,
  paymentStatus,
  expiresAt,
  rejectionReason,
  proofHistory = [],
  settings,
  onSubmitted,
}: PaymentUploadCardProps) {
  const { lang, t, translateError } = useLanguage();
  const online = useOnlineStatus();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (bookingStatus !== 'pending_payment') return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [bookingStatus]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const countdown = formatCountdown(expiresAt, nowMs);
  const isExpired = bookingStatus === 'expired' || (bookingStatus === 'pending_payment' && countdown.expired);
  const qrisInstructions =
    lang === 'id'
      ? settings?.qris_instructions_id ||
        'Pindai kode QRIS, transfer sesuai nominal tepat yang tertera, lalu unggah bukti pembayaran di bawah. Tim kami akan memverifikasi pembayaran secara manual.'
      : settings?.qris_instructions_en ||
        'Scan the QRIS code, transfer the exact total shown, and upload your receipt screenshot below. Our team will verify your payment manually.';

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) return;

    try {
      validateProofFile(file);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setSelectedFile(file);
      setPreviewUrl(URL.createObjectURL(file));
    } catch (err) {
      setSelectedFile(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      setError(translateError(err));
      e.target.value = '';
    }
  };

  const handleUpload = async () => {
    if (!selectedFile || !online || isExpired) return;
    setUploading(true);
    setError(null);
    try {
      await uploadAndSubmitPaymentProof({
        userId,
        bookingId,
        file: selectedFile,
      });
      setSelectedFile(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      onSubmitted();
    } catch (err) {
      setError(translateError(err));
      // Refresh parent if server marked booking expired
      onSubmitted();
    } finally {
      setUploading(false);
    }
  };

  if (bookingStatus === 'payment_submitted') {
    return (
      <div className="editorial-frame border-cobalt bg-cobalt/5 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-cobalt" aria-hidden="true" />
          <div>
            <h4 className="font-display text-base font-bold uppercase text-cobalt">
              {t.payment.awaitingTitle}
            </h4>
            <p className="mt-1 text-sm text-ink/85 leading-relaxed">{t.payment.awaitingBody}</p>
            <p className="mt-3 text-xs text-muted tabular-nums">
              {t.payment.bookingCode}: <strong className="text-ink">{bookingCode}</strong> ·{' '}
              {t.payment.amountLabel}: <strong className="text-ink">{formatIdr(amountIdr)}</strong>
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (bookingStatus === 'confirmed' || bookingStatus === 'completed') {
    return (
      <div className="editorial-frame border-emerald-700 bg-emerald-50 p-5">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
          <div>
            <h4 className="font-display text-base font-bold uppercase text-emerald-900">
              {t.payment.verifiedTitle}
            </h4>
            <p className="mt-1 text-sm text-emerald-900/85">{t.payment.verifiedBody}</p>
          </div>
        </div>
      </div>
    );
  }

  if (bookingStatus === 'cancelled' || isExpired) {
    return (
      <div className="editorial-frame border-hairline bg-ground p-5">
        <p className="text-sm font-semibold text-muted">{t.payment.expiredLabel}</p>
      </div>
    );
  }

  return (
    <div className="editorial-frame p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
        <div className="flex items-center gap-2">
          <QrCode className="h-5 w-5 text-cobalt" aria-hidden="true" />
          <h4 className="font-display text-base font-bold uppercase text-ink">{t.payment.title}</h4>
        </div>
        <div className="inline-flex items-center gap-1.5 border border-amber-700 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900 tabular-nums">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {t.payment.deadlineLabel}: {countdown.label}
          </span>
        </div>
      </div>

      {paymentStatus === 'rejected' && (
        <div className="mt-4 border border-red-700 bg-red-50 p-4 text-sm text-red-900">
          <p className="font-bold uppercase tracking-wider text-xs">{t.payment.rejectedTitle}</p>
          {rejectionReason && <p className="mt-1 font-medium">{rejectionReason}</p>}
          <p className="mt-1 text-xs text-red-900/80">{t.payment.rejectedReupload}</p>
        </div>
      )}

      <div className="mt-5 grid gap-6 md:grid-cols-2">
        <div className="flex flex-col items-center justify-center border border-ink bg-ground p-4">
          {settings?.qris_image_url ? (
            <img
              src={settings.qris_image_url}
              alt="Cut Side QRIS"
              className="max-h-72 w-auto border border-hairline bg-white object-contain p-2"
            />
          ) : (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <QrCode className="h-12 w-12 text-muted" aria-hidden="true" />
              <p className="mt-3 max-w-xs text-xs text-muted leading-relaxed">
                {t.payment.noQrisConfigured}
              </p>
            </div>
          )}
          <div className="mt-4 w-full border-t border-hairline pt-3 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-muted">
              {t.payment.merchantLabel}
            </p>
            <p className="font-display text-sm font-extrabold uppercase text-ink">
              {settings?.qris_merchant_name || 'CUT SIDE'}
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="border border-hairline bg-ground p-3">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted">
                  {t.payment.bookingCode}
                </p>
                <p className="mt-1 font-display text-sm font-extrabold text-ink tabular-nums">
                  {bookingCode}
                </p>
              </div>
              <div className="border border-ink bg-white p-3">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted">
                  {t.payment.amountLabel}
                </p>
                <p className="mt-1 font-display text-base font-extrabold text-cobalt tabular-nums">
                  {formatIdr(amountIdr)}
                </p>
              </div>
            </div>

            <p className="text-xs text-muted leading-relaxed">{qrisInstructions}</p>

            <div>
              <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-ink">
                {t.payment.uploadLabel}
              </label>
              <input
                ref={inputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="sr-only"
                disabled={!online || uploading || isExpired}
              />

              {previewUrl && selectedFile ? (
                <div className="border border-ink bg-ground p-3">
                  <img
                    src={previewUrl}
                    alt="Selected receipt preview"
                    className="mx-auto max-h-40 w-auto border border-hairline object-contain bg-white"
                  />
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-ink">
                      {t.payment.fileSelected}: {selectedFile.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => inputRef.current?.click()}
                      disabled={uploading}
                      className="shrink-0 font-bold uppercase tracking-wider text-cobalt underline underline-offset-4"
                    >
                      {t.payment.changeFile}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={!online || uploading || isExpired}
                  className="flex w-full flex-col items-center justify-center gap-2 border border-dashed border-ink bg-ground px-4 py-7 text-center transition-colors hover:bg-cobalt/5 disabled:cursor-not-allowed disabled:opacity-50 touch-target"
                >
                  <UploadCloud className="h-6 w-6 text-cobalt" aria-hidden="true" />
                  <span className="text-xs font-bold uppercase tracking-wider text-ink">
                    {t.payment.uploadLabel}
                  </span>
                  <span className="text-[11px] text-muted">{t.payment.uploadHint}</span>
                </button>
              )}
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 border border-red-700 bg-red-50 p-3 text-xs text-red-900" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleUpload}
            disabled={!selectedFile || !online || uploading || isExpired}
            className="w-full bg-cobalt px-5 py-3.5 text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-cobalt-hover disabled:cursor-not-allowed disabled:bg-hairline disabled:text-muted touch-target"
          >
            {uploading ? t.payment.submitting : t.payment.submitButton}
          </button>
        </div>
      </div>

      {proofHistory.length > 0 && (
        <div className="mt-5 border-t border-hairline pt-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
            {t.payment.previousProofs}
          </p>
          <ul className="mt-2 space-y-2">
            {proofHistory.map((item, idx) => (
              <li
                key={`${item.path}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 border border-hairline bg-ground px-3 py-2 text-xs"
              >
                <span className="font-medium text-ink">{item.reason}</span>
                <span className="text-muted tabular-nums">{formatTimestampWib(item.rejected_at, lang)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
