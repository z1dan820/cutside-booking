import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';

export function ProtectedAdminRoute({ children }: { children: ReactNode }) {
  const { user, profile, loading, profileError, isAdmin, verifyServerSession } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();
  const [serverChecked, setServerChecked] = useState(false);
  const [serverValid, setServerValid] = useState(false);

  const userId = user?.id ?? null;

  useEffect(() => {
    let active = true;

    if (loading) return;
    if (!userId || !isAdmin) {
      setServerValid(false);
      setServerChecked(true);
      return;
    }

    setServerChecked(false);
    verifyServerSession()
      .then((verifiedUser) => {
        if (!active) return;
        setServerValid(Boolean(verifiedUser && verifiedUser.id === userId));
        setServerChecked(true);
      })
      .catch(() => {
        if (!active) return;
        setServerValid(false);
        setServerChecked(true);
      });

    return () => {
      active = false;
    };
  }, [loading, userId, isAdmin, verifyServerSession]);

  if (loading || (isAdmin && !serverChecked)) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="editorial-frame p-8">
          <div className="mx-auto h-8 w-8 animate-spin border-2 border-hairline border-t-cobalt" />
          <p className="mt-4 text-xs font-semibold uppercase tracking-widest text-muted">
            {t.admin.verifyingAccess}
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" replace state={{ from: location.pathname }} />;
  }

  // Fail closed: profile must match user, have no load error, be admin, and pass server getUser()
  if (profileError || !profile || profile.id !== user.id || !isAdmin || !serverValid) {
    return <Navigate to="/dashboard" replace state={{ denied: true }} />;
  }

  return <>{children}</>;
}
