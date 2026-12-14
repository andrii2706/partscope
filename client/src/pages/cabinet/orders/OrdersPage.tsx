import { Route, Routes } from 'react-router-dom';
import { OrderCard } from './OrderCard';
import { OrderList } from './OrderList';

/** Замовлення постачальника: список і картка (/cabinet/orders/:id) */
export default function OrdersPage() {
  return (
    <Routes>
      <Route index element={<OrderList />} />
      <Route path=":id" element={<OrderCard />} />
    </Routes>
  );
}
