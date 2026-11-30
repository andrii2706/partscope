import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { Button, ErrorNote, Note, Spinner } from '../components/ui';
import { cabinetPath, useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import type { Payment } from '../types';

/**
 * Тестова оплата: замість сторінки платіжної системи.
 * Гроші не списуються — кнопка лише позначає оплату як проведену.
 */
export default function PayTestPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { user, ready } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [payment, setPayment] = useState<Payment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'paid' | 'cancelled' | null>(null);
  const ret = params.get('return');
  const back = ret && ret.startsWith('/') && !ret.startsWith('//') ? ret : user ? cabinetPath(user) : '/';

  useEffect(() => {
    if (!user) return;
    api.billing
      .payment(Number(id))
      .then(setPayment)
      .catch((e: ApiError) => setError(e.message));
  }, [id, user]);

  if (ready && !user) return <Navigate to="/login" replace />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!payment) return <Spinner />;

  const finish = async (result: 'paid' | 'cancelled') => {
    setBusy(result);
    try {
      await api.billing.testPay(payment.id, result);
      toast(result === 'paid' ? 'Оплату зараховано' : 'Оплату скасовано');
      navigate(back);
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-5 rounded-xl bg-white p-6 shadow-sm ring-1 ring-line">
      <div>
        <div className="text-sm text-muted">Оплата № {payment.id}</div>
        <h1 className="text-xl font-semibold">{payment.title}</h1>
        <div className="mt-2 text-3xl font-semibold">{payment.amountUah.toLocaleString('uk-UA')} ₴</div>
      </div>
      <Note tone="warn">Тестовий режим: гроші не списуються. Справжня оплата (LiqPay чи Monobank) замінить цю сторінку після підключення.</Note>
      {payment.status === 'pending' ? (
        <div className="flex gap-2">
          <Button variant="primary" size="lg" className="flex-1" loading={busy === 'paid'} onClick={() => void finish('paid')}>
            Оплатити (тест)
          </Button>
          <Button size="lg" loading={busy === 'cancelled'} onClick={() => void finish('cancelled')}>
            Скасувати
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm">{payment.status === 'paid' ? 'Цю оплату вже зараховано.' : 'Цю оплату скасовано.'}</p>
          <Button onClick={() => navigate(back)}>Повернутися</Button>
        </div>
      )}
    </div>
  );
}
