import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { BellIcon, CalendarIcon, CarIcon, LinkIcon, LogoutIcon, SettingsIcon, TruckIcon } from '../../components/icons';
import { Button, Spinner } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';
import BookingsPage from './BookingsPage';
import CarsPage from './CarsPage';
import NotificationsPage from './NotificationsPage';
import SettingsPage from './SettingsPage';
import SuppliersPage from './SuppliersPage';

const tab = ({ isActive }: { isActive: boolean }) =>
  `flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors duration-150 ${
    isActive ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink'
  }`;

export default function CabinetPage() {
  const { user, ready, logout } = useAuth();
  const toast = useToast();
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;

  const bookingUrl = `${window.location.origin}/s/${user.stationSlug}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm text-muted">Кабінет СТО</div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{user.stationName}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            icon={<LinkIcon />}
            title={bookingUrl}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(bookingUrl);
                toast('Посилання для онлайн-запису скопійовано');
              } catch {
                window.prompt('Посилання для онлайн-запису', bookingUrl);
              }
            }}
          >
            Посилання для клієнтів
          </Button>
          <Button variant="ghost" icon={<LogoutIcon />} onClick={() => void logout()} title={`Вийти (${user.email})`}>
            Вийти
          </Button>
        </div>
      </div>

      <nav className="flex gap-0.5 overflow-x-auto rounded-lg bg-stone-200/70 p-0.5 [scrollbar-width:none] sm:inline-flex">
        <NavLink to="/cabinet" end className={tab}>
          <CalendarIcon /> Записи
        </NavLink>
        <NavLink to="/cabinet/cars" className={tab}>
          <CarIcon /> Авто клієнтів
        </NavLink>
        <NavLink to="/cabinet/suppliers" className={tab}>
          <TruckIcon /> Постачальники
        </NavLink>
        <NavLink to="/cabinet/notifications" className={tab}>
          <BellIcon /> Сповіщення
        </NavLink>
        <NavLink to="/cabinet/settings" className={tab}>
          <SettingsIcon /> Налаштування
        </NavLink>
      </nav>

      <Routes>
        <Route index element={<BookingsPage />} />
        <Route path="cars" element={<CarsPage />} />
        <Route path="suppliers" element={<SuppliersPage />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Routes>
    </div>
  );
}
