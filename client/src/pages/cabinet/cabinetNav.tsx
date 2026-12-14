import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { BillingPanel, SearchHistory } from '../../components/Billing';
import { Spinner } from '../../components/ui';
import {
  BellIcon,
  BoxIcon,
  CalendarIcon,
  CarIcon,
  ClipboardIcon,
  ClockIcon,
  ReceiptIcon,
  ScanIcon,
  SearchIcon,
  SettingsIcon,
  ShieldIcon,
  TruckIcon,
  UsersIcon,
} from '../../components/icons';
import type { StationKind } from '../../types';
import SearchPage from '../SearchPage';
import BookingsPage from './BookingsPage';
import CarsPage from './CarsPage';
import NotificationsPage from './NotificationsPage';
import ScanPage from './scan/ScanPage';
import SettingsPage from './SettingsPage';
import StockPage from './stock/StockPage';
import SuppliersPage from './SuppliersPage';

/** Клієнтська база, кошториси й замовлення потрібні не щодня — вантажимо розділи окремо */
const ClientsPage = lazy(() => import('./clients/ClientsPage'));
const EstimatesPage = lazy(() => import('./estimates/EstimatesPage'));
const OrdersPage = lazy(() => import('./orders/OrdersPage'));

export const CABINET_ROOT = '/cabinet';
/** Телефонне меню «Кабінет»: усі розділи списком */
export const CABINET_MENU_PATH = 'menu';
const SEARCH_PATH = 'search';

export interface CabinetSection {
  /** Шлях усередині /cabinet */
  path: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  element: ReactNode;
}

export interface CabinetNav {
  /** Розділ, що відкривається на /cabinet */
  homePath: string;
  /** Вкладки в порядку показу */
  sections: CabinetSection[];
  /** Нижня панель на телефоні; «Кабінет» (меню всіх розділів) додається останнім */
  phonePaths: string[];
}

type SectionTemplate = Omit<CabinetSection, 'element'>;

function section(template: SectionTemplate, element: ReactNode): CabinetSection {
  return { ...template, element };
}

const SEARCH: SectionTemplate = { path: SEARCH_PATH, label: 'Пошук', icon: SearchIcon };
const BOOKINGS: SectionTemplate = { path: 'bookings', label: 'Записи', icon: CalendarIcon };
const CARS: SectionTemplate = { path: 'cars', label: 'Авто клієнтів', icon: CarIcon };
const CLIENTS: SectionTemplate = { path: 'clients', label: 'Клієнти', icon: UsersIcon };
const ESTIMATES: SectionTemplate = { path: 'estimates', label: 'Кошториси', icon: ReceiptIcon };
const STOCK: SectionTemplate = { path: 'stock', label: 'Склад', icon: BoxIcon };
const SCAN: SectionTemplate = { path: 'scan', label: 'Сканування', icon: ScanIcon };
const ORDERS: SectionTemplate = { path: 'orders', label: 'Замовлення', icon: ClipboardIcon };
const SUPPLIERS: SectionTemplate = { path: 'suppliers', label: 'Постачальники', icon: TruckIcon };
const NOTIFICATIONS: SectionTemplate = { path: 'notifications', label: 'Сповіщення', icon: BellIcon };
const SUBSCRIPTION: SectionTemplate = { path: 'subscription', label: 'Підписка', icon: ShieldIcon };
const HISTORY: SectionTemplate = { path: 'history', label: 'Історія пошуків', icon: ClockIcon };
const SETTINGS: SectionTemplate = { path: 'settings', label: 'Налаштування', icon: SettingsIcon };

const searchHref = `${CABINET_ROOT}/${SEARCH_PATH}`;

const lazySection = (page: ReactNode) => <Suspense fallback={<Spinner />}>{page}</Suspense>;

const clientsPage = lazySection(<ClientsPage />);
const estimatesPage = lazySection(<EstimatesPage />);
const ordersPage = lazySection(<OrdersPage />);

export const CABINET_NAV: Record<StationKind, CabinetNav> = {
  shop: {
    homePath: SEARCH.path,
    sections: [
      section(SEARCH, <SearchPage embedded />),
      section(STOCK, <StockPage />),
      section(SCAN, <ScanPage />),
      section(CLIENTS, clientsPage),
      section(ORDERS, ordersPage),
      section(SUPPLIERS, <SuppliersPage />),
      section(NOTIFICATIONS, <NotificationsPage />),
      section(SETTINGS, <SettingsPage />),
      section(SUBSCRIPTION, <BillingPanel />),
      section(HISTORY, <SearchHistory searchPath={searchHref} />),
    ],
    phonePaths: [SEARCH.path, STOCK.path, SCAN.path, ORDERS.path],
  },
  sto: {
    homePath: BOOKINGS.path,
    sections: [
      section(SEARCH, <SearchPage embedded />),
      section(BOOKINGS, <BookingsPage />),
      section(CARS, <CarsPage />),
      section(CLIENTS, clientsPage),
      section(ESTIMATES, estimatesPage),
      section(SUPPLIERS, <SuppliersPage />),
      section(NOTIFICATIONS, <NotificationsPage />),
      section(SUBSCRIPTION, <BillingPanel />),
      section(HISTORY, <SearchHistory searchPath={searchHref} />),
      section(SETTINGS, <SettingsPage />),
    ],
    phonePaths: [SEARCH.path, BOOKINGS.path, ESTIMATES.path],
  },
};

/** Адреса розділу: головний розділ кабінету живе просто на /cabinet */
export function sectionHref(nav: CabinetNav, path: string): string {
  return path === nav.homePath ? CABINET_ROOT : `${CABINET_ROOT}/${path}`;
}
