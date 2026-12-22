import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { AlertTriangle, ExternalLink, LogOut, Menu, Shield, User, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { isSupabaseConfigured, mainWebsiteUrl } from '../../lib/supabase';
import { OfflineIndicator } from '../pwa/OfflineIndicator';
import { PWAInstallButton } from '../pwa/PWAInstallButton';

export function AppShell({ children }: { children: ReactNode }) {
  const { user, profile, isAdmin, signOut } = useAuth();
  const { lang, toggleLang, t } = useLanguage();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleSignOut = async () => {
    setMenuOpen(false);
    await signOut();
    navigate('/');
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center px-3 py-2 text-xs font-semibold uppercase tracking-wider transition-colors touch-target ${
      isActive
        ? 'bg-cobalt text-white'
        : 'text-ink hover:text-cobalt'
    }`;

  return (
    <div className="flex min-h-screen flex-col bg-ground text-ink">
      <OfflineIndicator />

      {!isSupabaseConfigured && (
        <div className="border-b border-ink bg-amber-50 text-ink">
          <div className="mx-auto flex max-w-6xl items-start gap-3 px-4 py-3 text-xs sm:px-6">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <p className="font-bold uppercase tracking-wider text-amber-900">{t.configBanner.title}</p>
              <p className="mt-0.5 text-amber-900/90 leading-relaxed">{t.configBanner.body}</p>
            </div>
          </div>
        </div>
      )}

      <header className="sticky top-0 z-40 border-b border-ink bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            to="/"
            className="flex items-center gap-3 shrink-0"
            onClick={() => setMenuOpen(false)}
          >
            <img
              src="/pwa-192x192.png"
              alt="Cut Side"
              className="h-9 w-9 border border-ink object-cover"
            />
            <div className="leading-none">
              <span className="block font-display text-base font-extrabold uppercase tracking-tight text-ink">
                Cut Side
              </span>
              <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
                {t.brand.subtitle}
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary navigation">
            <NavLink to="/" end className={navLinkClass}>
              {t.nav.book}
            </NavLink>
            <NavLink to="/dashboard" className={navLinkClass}>
              {t.nav.myBookings}
            </NavLink>
            {isAdmin && (
              <NavLink to="/admin" className={navLinkClass}>
                <Shield className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {t.nav.admin}
              </NavLink>
            )}
          </nav>

          <div className="hidden items-center gap-2 md:flex">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex h-9 items-center border border-hairline px-2.5 text-[11px] font-bold uppercase tracking-widest text-ink hover:border-ink"
              aria-label="Toggle language"
            >
              {lang === 'id' ? 'ID' : 'EN'}
            </button>
            <a
              href={mainWebsiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 border border-hairline px-3 text-[11px] font-semibold uppercase tracking-wider text-muted hover:border-ink hover:text-ink"
            >
              <span>{t.nav.backToWebsite}</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex h-9 items-center gap-1.5 border border-ink bg-white px-3 text-[11px] font-semibold uppercase tracking-wider text-ink hover:bg-ink hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.nav.signOut}</span>
              </button>
            ) : (
              <Link
                to="/auth"
                className="inline-flex h-9 items-center gap-1.5 bg-cobalt px-4 text-[11px] font-semibold uppercase tracking-widest text-white hover:bg-cobalt-hover"
              >
                <User className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.nav.signIn}</span>
              </Link>
            )}
          </div>

          <div className="flex items-center gap-2 md:hidden">
            <button
              type="button"
              onClick={toggleLang}
              className="inline-flex h-10 w-10 items-center justify-center border border-hairline text-[11px] font-bold uppercase text-ink"
              aria-label="Toggle language"
            >
              {lang === 'id' ? 'ID' : 'EN'}
            </button>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="inline-flex h-10 w-10 items-center justify-center border border-ink text-ink"
              aria-label="Toggle menu"
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="border-t border-ink bg-white px-4 py-4 md:hidden">
            <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
              <NavLink to="/" end className={navLinkClass} onClick={() => setMenuOpen(false)}>
                {t.nav.book}
              </NavLink>
              <NavLink to="/dashboard" className={navLinkClass} onClick={() => setMenuOpen(false)}>
                {t.nav.myBookings}
              </NavLink>
              {isAdmin && (
                <NavLink to="/admin" className={navLinkClass} onClick={() => setMenuOpen(false)}>
                  <Shield className="mr-2 h-4 w-4" aria-hidden="true" />
                  {t.nav.admin}
                </NavLink>
              )}
              <a
                href={mainWebsiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-between px-3 py-2 text-xs font-semibold uppercase tracking-wider text-muted hover:text-ink touch-target"
                onClick={() => setMenuOpen(false)}
              >
                <span>{t.nav.backToWebsite}</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </nav>

            <div className="mt-3 flex flex-col gap-2 border-t border-hairline pt-3">
              <PWAInstallButton />
              {user ? (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="truncate text-xs font-medium text-muted">
                    {profile?.full_name || user.email}
                  </span>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex shrink-0 items-center gap-1.5 border border-ink px-4 py-2 text-xs font-semibold uppercase tracking-wider text-ink touch-target"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.nav.signOut}
                  </button>
                </div>
              ) : (
                <Link
                  to="/auth"
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex items-center justify-center gap-2 bg-cobalt px-4 py-3 text-xs font-semibold uppercase tracking-widest text-white touch-target"
                >
                  <User className="h-4 w-4" aria-hidden="true" />
                  {t.nav.signIn}
                </Link>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="mt-16 border-t border-ink bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <span className="font-display font-bold uppercase tracking-wider text-ink">Cut Side</span>
            <span className="mx-2 text-hairline">|</span>
            <span>{t.brand.slogan}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="tabular-nums">Mon–Sat · 10:00–21:00 WIB</span>
            <span>IG: @cutside.id</span>
            <span>TikTok: @cutside.id</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
