import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { ChevronIcon, GridIcon, LinkIcon, LogoutIcon } from '../../components/icons';
import { Button, Card, Spinner } from '../../components/ui';
import { cabinetTitle, useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';
import { CABINET_MENU_PATH, CABINET_NAV, CABINET_ROOT, sectionHref, type CabinetNav, type CabinetSection } from './cabinetNav';

const tab = ({ isActive }: { isActive: boolean }) =>
  `flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors duration-150 ${
    isActive ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink'
  }`;

const phoneTab = (isActive: boolean) =>
  `flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors duration-150 ${
    isActive ? 'text-accent' : 'text-muted'
  }`;

const MENU_HREF = `${CABINET_ROOT}/${CABINET_MENU_PATH}`;

export default function CabinetPage() {
  const { user, ready, logout } = useAuth();
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.kind === 'personal' || !user.stationKind) return <Navigate to="/me" replace />;

  const nav = CABINET_NAV[user.stationKind];
  const home = nav.sections.find((s) => s.path === nav.homePath)!;

  return (
    <div className="space-y-6 pb-20 sm:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm text-muted">{cabinetTitle(user)}</div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{user.stationName}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {user.stationKind === 'sto' && <BookingLinkButton slug={user.stationSlug!} />}
          <Button variant="ghost" icon={<LogoutIcon />} onClick={() => void logout()} title={`Вийти (${user.email})`} className="max-sm:hidden">
            Вийти
          </Button>
        </div>
      </div>

      <nav className="hidden gap-0.5 overflow-x-auto rounded-lg bg-stone-200/70 p-0.5 [scrollbar-width:none] sm:inline-flex">
        {nav.sections.map((s) => (
          <NavLink key={s.path} to={sectionHref(nav, s.path)} end={s.path === nav.homePath} className={tab}>
            <s.icon /> {s.label}
          </NavLink>
        ))}
      </nav>

      <Routes>
        <Route index element={home.element} />
        {nav.sections.map((s) => (
          // «/*»: розділ може мати власні сторінки, напр. /cabinet/estimates/:id
          <Route key={s.path} path={`${s.path}/*`} element={s.element} />
        ))}
        <Route path={CABINET_MENU_PATH} element={<CabinetMenu nav={nav} onLogout={() => void logout()} />} />
        <Route path="*" element={<Navigate to={CABINET_ROOT} replace />} />
      </Routes>

      <PhoneNav nav={nav} />
    </div>
  );
}

function BookingLinkButton({ slug }: { slug: string }) {
  const toast = useToast();
  const bookingUrl = `${window.location.origin}/s/${slug}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(bookingUrl);
      toast('Посилання для онлайн-запису скопійовано');
    } catch {
      window.prompt('Посилання для онлайн-запису', bookingUrl);
    }
  };
  return (
    <Button variant="outline" icon={<LinkIcon />} title={bookingUrl} onClick={() => void copy()} className="max-sm:h-11">
      Посилання для клієнтів
    </Button>
  );
}

/** Нижня панель на телефоні: головні розділи + «Кабінет» з усіма іншими */
function PhoneNav({ nav }: { nav: CabinetNav }) {
  const { pathname } = useLocation();
  const phoneSections = nav.phonePaths.map((path) => nav.sections.find((s) => s.path === path)!);
  const hrefs = phoneSections.map((s) => sectionHref(nav, s.path));
  const isOnPhoneTab = hrefs.some((href) => isActiveHref(pathname, href));

  return (
    <nav
      aria-label="Розділи кабінету"
      className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
    >
      {phoneSections.map((s, i) => (
        <Link key={s.path} to={hrefs[i]!} className={phoneTab(isActiveHref(pathname, hrefs[i]!))}>
          <s.icon className="size-5" />
          {s.label}
        </Link>
      ))}
      <Link to={MENU_HREF} className={phoneTab(!isOnPhoneTab)}>
        <GridIcon className="size-5" />
        Кабінет
      </Link>
    </nav>
  );
}

function isActiveHref(pathname: string, href: string): boolean {
  const current = pathname.replace(/\/+$/, '');
  return href === CABINET_ROOT ? current === CABINET_ROOT : current === href || current.startsWith(`${href}/`);
}

/** Телефонне меню «Кабінет»: усі розділи й вихід */
function CabinetMenu({ nav, onLogout }: { nav: CabinetNav; onLogout: () => void }) {
  return (
    <div className="space-y-4">
      <Card className="divide-y divide-line overflow-hidden">
        {nav.sections.map((s) => (
          <MenuLink key={s.path} section={s} href={sectionHref(nav, s.path)} />
        ))}
      </Card>
      <Button variant="outline" size="lg" icon={<LogoutIcon />} onClick={onLogout} className="w-full">
        Вийти
      </Button>
    </div>
  );
}

function MenuLink({ section, href }: { section: CabinetSection; href: string }) {
  return (
    <Link to={href} className="flex min-h-12 items-center gap-3 px-4 text-sm font-medium transition-colors hover:bg-stone-50">
      <section.icon className="size-5 text-muted" />
      <span className="flex-1">{section.label}</span>
      <ChevronIcon className="size-4 text-stone-400" />
    </Link>
  );
}
