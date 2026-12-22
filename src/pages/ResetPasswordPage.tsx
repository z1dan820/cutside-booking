import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

export function ResetPasswordPage() {
  const { user, isRecovery, authLoading, updatePassword } = useAuth();
  const { t, translateError } = useLanguage();
  const navigate = useNavigate();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 6) {
      setError(t.auth.passwordShort);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t.auth.passwordMismatch);
      return;
    }

    setBusy(true);
    try {
      await updatePassword(newPassword);
      setDone(true);
      window.setTimeout(() => navigate('/dashboard', { replace: true }), 1500);
    } catch (err) {
      setError(translateError(err));
    } finally {
      setBusy(false);
    }
  };

  if (authLoading) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="mx-auto h-8 w-8 animate-spin border-2 border-hairline border-t-cobalt" />
      </div>
    );
  }

  const canReset = Boolean(user || isRecovery);

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:py-16">
      <div className="editorial-frame p-6 sm:p-8">
        <h1 className="font-display text-2xl font-extrabold uppercase text-ink">
          {t.auth.recoveryTitle}
        </h1>
        <p className="mt-1 text-sm text-muted">{t.auth.recoverySubtitle}</p>

        {!canReset && !done ? (
          <div className="mt-6 space-y-4">
            <div className="flex items-start gap-2 border border-amber-700 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.auth.invalidRecovery}</span>
            </div>
            <Link
              to="/auth"
              className="inline-flex w-full items-center justify-center bg-cobalt px-5 py-3 text-xs font-bold uppercase tracking-widest text-white touch-target"
            >
              {t.auth.requestNewLink}
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-ink">
                {t.auth.newPassword}
              </label>
              <input
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1.5 w-full border border-ink bg-white px-3 py-2.5 text-sm touch-target"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-ink">
                {t.auth.confirmPassword}
              </label>
              <input
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="mt-1.5 w-full border border-ink bg-white px-3 py-2.5 text-sm touch-target"
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 border border-red-700 bg-red-50 p-3 text-xs text-red-900" role="alert">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {done && (
              <div className="flex items-start gap-2 border border-emerald-700 bg-emerald-50 p-3 text-xs text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t.auth.resetSuccess}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy || done}
              className="w-full bg-cobalt px-5 py-3.5 text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-cobalt-hover disabled:bg-hairline disabled:text-muted touch-target"
            >
              {busy ? t.auth.working : t.auth.resetButton}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
