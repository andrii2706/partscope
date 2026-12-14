import { lazy, Suspense } from 'react';
import { productionText } from './lib/format';
import PayTestPage from './pages/PayTestPage';
import PersonalPage from './pages/PersonalPage';
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { CarIcon, CartIcon, SearchIcon, UserIcon, XIcon } from './components/icons';
import { VehiclePicker } from './components/VehiclePicker';
import { cabinetPath, cabinetTitle, useAuth } from './lib/auth';
import { useCart } from './lib/cart';
import { useVehicle } from './lib/vehicle';
import AdminPage from './pages/AdminPage';
import AuthPage from './pages/AuthPage';
import CabinetPage from './pages/cabinet/CabinetPage';
import CartPage from './pages/CartPage';
import PublicBookingPage from './pages/PublicBookingPage';
import PublicEstimatePage from './pages/PublicEstimatePage';
import SearchPage from './pages/SearchPage';
import { Spinner } from './components/ui';

/** Накладна для друку потрібна лише постачальнику — вантажимо окремо */
const DeliveryNotePage = lazy(() => import('./pages/DeliveryNotePage'));

function VehicleChip() {
  const { vehicle, openPicker, setModificationId, production } = useVehicle();
  if (!vehicle) {
    return (
      <button
        onClick={() => openPicker()}
        title="Оберіть авто, щоб бачити лише сумісні деталі"
        className="flex h-9 items-center gap-2 whitespace-nowrap rounded-lg bg-accent px-3 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
      >
        <CarIcon className="size-4" />
        <span className="hidden sm:inline">Обрати авто</span>
        <span className="sm:hidden">Авто</span>
      </button>
    );
  }
  return (
    <div className="flex h-9 max-w-[9rem] items-center rounded-lg bg-white pl-3 pr-1 text-sm ring-1 ring-line sm:max-w-[20rem]">
      <button
        onClick={() => openPicker()}
        className="flex min-w-0 items-center gap-2 font-medium transition-colors hover:text-accent"
        title="Змінити авто"
      >
        <CarIcon className="size-4 shrink-0 text-muted" />
        <span className="truncate">{vehicle.label}</span>
        {production && <span className="shrink-0 text-muted">· {productionText(production)}</span>}
      </button>
      <button
        onClick={() => setModificationId(null)}
        className="ml-1 rounded-md p-1 text-stone-400 transition-colors hover:bg-stone-100 hover:text-ink"
        title="Скинути авто"
        aria-label="Скинути авто"
      >
        <XIcon className="size-3.5" />
      </button>
    </div>
  );
}

const navClass = ({ isActive }: { isActive: boolean }) =>
  `relative flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm transition-colors duration-150 ${
    isActive ? 'font-medium text-accent' : 'text-muted hover:bg-stone-100 hover:text-ink'
  }`;

export default function App() {
  const { user } = useAuth();
  const { count } = useCart();
  const { pathname } = useLocation();
  // Публічні сторінки (запис /s/, кошторис /e/) і документи для друку (/print/) — без навігації сервісу
  const isStandalone = pathname.startsWith('/s/') || pathname.startsWith('/e/') || pathname.startsWith('/print/');

  return (
    <div className="flex min-h-screen flex-col">
      {!isStandalone && (
        <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-6xl items-center gap-1.5 px-4 sm:gap-3 sm:px-6">
            <Link to="/" className="group mr-1 flex items-center gap-2 font-semibold tracking-tight" title="На головну">
              <span className="flex size-8 items-center justify-center rounded-lg bg-accent text-white">
                <svg className="size-5" viewBox="0 0 32 32" fill="none" aria-hidden>
                  <circle cx="16" cy="16" r="8" stroke="currentColor" strokeWidth="3.5" />
                  <circle cx="16" cy="16" r="2.5" fill="currentColor" />
                </svg>
              </span>
              <span className="hidden md:inline">PartScope</span>
            </Link>
            <nav className="flex gap-0.5">
              <NavLink to="/" end className={navClass}>
                <SearchIcon />
                <span className="hidden sm:inline">Пошук</span>
              </NavLink>
              <NavLink to="/cart" className={navClass} title="Кошик деталей">
                <CartIcon />
                <span className="hidden sm:inline">Кошик</span>
                {count > 0 && (
                  <span className="ml-0.5 min-w-5 rounded-full bg-accent px-1.5 text-center text-[11px] font-bold leading-5 text-white">{count}</span>
                )}
              </NavLink>
              <NavLink
                to={user ? cabinetPath(user) : '/login'}
                className={navClass}
                title={
                  user ? `${cabinetTitle(user)}${user.stationName ? `: ${user.stationName}` : ''}` : 'Вхід: особистий кабінет, СТО, постачальник'
                }
              >
                <UserIcon />
                <span className="hidden sm:inline">{user ? cabinetTitle(user) : 'Увійти'}</span>
              </NavLink>
            </nav>
            <div className="ml-auto">
              <VehicleChip />
            </div>
          </div>
        </header>
      )}
      <main className={`mx-auto w-full flex-1 px-4 py-6 sm:px-6 sm:py-8 ${isStandalone ? 'max-w-2xl' : 'max-w-6xl'}`}>
        <Routes>
          <Route path="/" element={<SearchPage />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
          <Route path="/cabinet/*" element={<CabinetPage />} />
          <Route path="/me/*" element={<PersonalPage />} />
          <Route path="/pay/test/:id" element={<PayTestPage />} />
          <Route path="/s/:slug" element={<PublicBookingPage />} />
          <Route path="/e/:token" element={<PublicEstimatePage />} />
          <Route
            path="/print/orders/:id"
            element={
              <Suspense fallback={<Spinner />}>
                <DeliveryNotePage />
              </Suspense>
            }
          />
          <Route path="/admin" element={<AdminPage />} />
        </Routes>
      </main>
      <footer className="border-t border-line px-4 py-6 text-center text-xs leading-relaxed text-muted">
        PartScope · пошук запчастин за народними назвами й номерами
        {!isStandalone && (
          <>
            {' · '}
            <Link to="/admin" className="underline-offset-2 hover:text-ink hover:underline">
              Адміністрування
            </Link>
          </>
        )}
      </footer>
      <VehiclePicker />
    </div>
  );
}
