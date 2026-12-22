import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

type AuthMode = 'login' | 'register' | 'forgot';

export function AuthPage() {
  const { user, signIn, signUp, sendPasswordReset } = useAuth();
  const { t, translateError } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from || '/dashboard';

  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      navigate(redirectTo, { replace: true });
    }
  }, [user, navigate, redirectTo]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (mode === 'register' && fullName.trim().length < 2) {
      setError(t.auth.nameShort);
      return;
    }
    if ((mode === 'login' || mode === 'register') && password.length < 6) {
      setError(t.auth.passwordShort);
      return;
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        await signIn(email, password);
        navigate(redirectTo, { replace: true });
      } else if (mode === 'register') {
        await signUp(fullName, email, password, phone);
        setNotice(t.auth.registerSuccess);
        setPassword('');
      } else {
        await sendPasswordReset(email);
        setNotice(t.auth.forgotSuccess);
      }
    } catch (err) {
      setError(translateError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:py-16">
      <div className="editorial-frame overflow-hidden">
        <div className="bg-cobalt px-6 py-6 text-white">
          <img
            src="/logo.png"
            alt="Cut Side"
            className="h-12 w-12 border border-white/30 object-cover"
          />
          <h1 className="mt-4 font-display text-2xl font-extrabold uppercase tracking-tight">
            {mode === 'login'
              ? t.auth.loginTab
              : mode === 'register'
                ? t.auth.registerTab
                : t.auth.forgotTab}
          </h1>
          <p className="mt-1 text-xs text-white/80">{t.brand.slogan}</p>
        </div>

        <div className="grid grid-cols-3 border-b border-ink text-[11px] font-bold uppercase tracking-wider">
          {(['login', 'register', 'forgot'] as AuthMode[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setMode(tab);
                setError(null);
                setNotice(null);
              }}
              className={`py-3 text-center transition-colors ${
                mode === tab
                  ? 'bg-ink text-white'
                  : 'bg-white text-muted hover:text-ink'
              }`}
            >
              {tab === 'login'
                ? t.auth.loginTab
                : tab === 'register'
                  ? t.auth.registerTab
                  : t.auth.forgotTab}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-ink">
                  {t.auth.fullName}
                </label>
                <input
                  type="text"
                  required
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
                  placeholder="0812..."
                  className="mt-1.5 w-full border border-ink bg-white px-3 py-2.5 text-sm touch-target"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-ink">
              {t.auth.email}
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full border border-ink bg-white px-3 py-2.5 text-sm touch-target"
            />
          </div>

          {mode !== 'forgot' && (
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-ink">
                {t.auth.password}
              </label>
              <input
                type="password"
                required
                minLength={6}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5 w-full border border-ink bg-white px-3 py-2.5 text-sm touch-target"
              />
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 border border-red-700 bg-red-50 p-3 text-xs text-red-900" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="flex items-start gap-2 border border-emerald-700 bg-emerald-50 p-3 text-xs text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{notice}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full bg-cobalt px-5 py-3.5 text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-cobalt-hover disabled:bg-hairline disabled:text-muted touch-target"
          >
            {busy
              ? t.auth.working
              : mode === 'login'
                ? t.auth.loginButton
                : mode === 'register'
                  ? t.auth.registerButton
                  : t.auth.forgotButton}
          </button>
        </form>
      </div>
    </div>
  );
}
