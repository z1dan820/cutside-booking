import { NavLink, Outlet } from 'react-router-dom';
import {
  CalendarCheck2,
  Clock,
  FileText,
  Scissors,
  Settings,
  Users,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';

export function AdminLayout() {
  const { t } = useLanguage();

  const items = [
    { to: '/admin', end: true, icon: CalendarCheck2, label: t.admin.nav.bookings },
    { to: '/admin/services', end: false, icon: Scissors, label: t.admin.nav.services },
    { to: '/admin/barbers', end: false, icon: Users, label: t.admin.nav.barbers },
    { to: '/admin/schedules', end: false, icon: Clock, label: t.admin.nav.schedules },
    { to: '/admin/settings', end: false, icon: Settings, label: t.admin.nav.settings },
    { to: '/admin/logs', end: false, icon: FileText, label: t.admin.nav.logs },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="border-b border-ink pb-5">
        <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-cobalt">
          {t.admin.eyebrow}
        </p>
        <h1 className="mt-1 font-display text-3xl font-extrabold uppercase tracking-tight text-ink">
          {t.admin.title}
        </h1>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[220px_1fr]">
        <nav
          className="flex flex-wrap gap-1.5 lg:flex-col lg:gap-1"
          aria-label="Admin navigation"
        >
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `inline-flex items-center gap-2.5 border px-3.5 py-2.5 text-xs font-bold uppercase tracking-wider transition-colors touch-target ${
                    isActive
                      ? 'border-cobalt bg-cobalt text-white'
                      : 'border-hairline bg-white text-ink hover:border-ink'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="min-w-0">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
