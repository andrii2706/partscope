import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { BillingPanel, SearchHistory } from '../components/Billing';
import { CarIcon, LogoutIcon, SearchIcon, SettingsIcon } from '../components/icons';
import { Button, Spinner } from '../components/ui';
import { useAuth } from '../lib/auth';
import MyCarsPage from './MyCarsPage';
import SearchPage from './SearchPage';

const tab = ({ isActive }: { isActive: boolean }) =>
  `flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-3 py-1.5 text-sm max-sm:min-h-11 font-medium transition-colors duration-150 ${
    isActive ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink'
  }`;

/** Особистий кабінет приватної особи: пошук, баланс пошуків, історія */
export default function PersonalPage() {
  const { user, ready, logout } = useAuth();
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.kind !== 'personal') return <Navigate to="/cabinet" replace />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm text-muted">Мій кабінет</div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{user.name}</h1>
        </div>
        <Button variant="ghost" icon={<LogoutIcon />} onClick={() => void logout()} title={`Вийти (${user.email})`}>
          Вийти
        </Button>
      </div>
      <nav className="flex gap-0.5 overflow-x-auto rounded-lg bg-stone-200/70 p-0.5 [scrollbar-width:none] sm:inline-flex">
        <NavLink to="/me" end className={tab}>
          <SearchIcon /> Пошук
        </NavLink>
        <NavLink to="/me/cars" className={tab}>
          <CarIcon /> Мої авто
        </NavLink>
        <NavLink to="/me/balance" className={tab}>
          <SettingsIcon /> Баланс і оплата
        </NavLink>
        <NavLink to="/me/history" className={tab}>
          Історія пошуків
        </NavLink>
      </nav>
      <Routes>
        <Route index element={<SearchPage embedded />} />
        <Route path="cars" element={<MyCarsPage />} />
        <Route path="balance" element={<BillingPanel />} />
        <Route path="history" element={<SearchHistory searchPath="/me" />} />
      </Routes>
    </div>
  );
}
