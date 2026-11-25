import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../api';
import { Button, Card, Note, Spinner } from '../../components/ui';
import { useToast } from '../../lib/toast';
import type { DemoStats, TecDocStatus } from '../../types';

/** Звідки дані: демо проти справжніх, TecDoc */
export function DataTab({ token }: { token: string }) {
  const admin = api.admin(token);
  const [demo, setDemo] = useState<DemoStats | null>(null);
  const [tecdoc, setTecdoc] = useState<TecDocStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const load = useCallback(() => {
    api.admin(token).demo().then(setDemo).catch(() => {});
    api.admin(token).tecdoc().then(setTecdoc).catch(() => {});
  }, [token]);
  useEffect(load, [load]);

  if (!demo) return <Spinner />;
  const hasDemo = demo.articles > 0 || demo.suppliers > 0 || demo.demoStation;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="space-y-3 p-5">
        <h2 className="font-semibold">Демо-дані</h2>
        {hasDemo ? (
          <>
            <ul className="space-y-1 text-sm">
              <li>
                Демо-деталей (вигадані номери): <b>{demo.articles.toLocaleString('uk-UA')}</b>
              </li>
              <li>
                Демо-постачальників: <b>{demo.suppliers}</b> (згенерованих цін: {demo.offers.toLocaleString('uk-UA')})
              </li>
              <li>Демо-кабінет СТО (demo@partscope.local): {demo.demoStation ? 'є' : 'немає'}</li>
              <li>
                Справжніх деталей із прайсів: <b>{demo.realArticles.toLocaleString('uk-UA')}</b>
              </li>
            </ul>
            {demo.realArticles === 0 && (
              <Note tone="warn">
                Справжніх деталей ще немає. Після видалення демо пошук буде порожнім, доки не підключите прайс постачальника (вкладка
                «Постачальники платформи» або кабінет СТО).
              </Note>
            )}
            <p className="text-xs text-muted">
              Не зачіпає: словник, марки й моделі авто, загальні схеми, Exist.ua / DOK.ua, справжні кабінети СТО, деталі й ціни з прайсів.
            </p>
            <Button
              variant="danger"
              loading={busy}
              onClick={async () => {
                if (prompt('Видалити всі демо-дані? Це не можна скасувати. Введіть ВИДАЛИТИ:') !== 'ВИДАЛИТИ') return;
                setBusy(true);
                try {
                  const r = await admin.clearDemo();
                  toast(`Видалено ${r.removed.articles} демо-деталей і ${r.removed.suppliers} демо-постачальників`);
                  load();
                } catch (e) {
                  toast((e as ApiError).message, 'error');
                } finally {
                  setBusy(false);
                }
              }}
            >
              Видалити демо-дані
            </Button>
          </>
        ) : (
          <p className="text-sm text-muted">
            Демо-даних немає. У каталозі {demo.realArticles.toLocaleString('uk-UA')} справжніх деталей із підключених прайсів.
          </p>
        )}
      </Card>

      <Card className="space-y-3 p-5">
        <h2 className="font-semibold">TecDoc</h2>
        {!tecdoc ? (
          <Spinner />
        ) : !tecdoc.configured ? (
          <p className="text-sm text-muted">
            Не підключено. Додайте в <code>server/.env</code> ключі від TecAlliance: <code>TECDOC_API_KEY</code> і <code>TECDOC_PROVIDER_ID</code>, потім
            перезапустіть сервер. Тоді для деталей підтягуватимуться OE-номери та список авто, до яких вони підходять.
          </p>
        ) : (
          <>
            <Note tone={tecdoc.ok ? 'ok' : tecdoc.ok === false ? 'warn' : 'info'}>{tecdoc.message}</Note>
            <ul className="space-y-1 text-sm">
              <li>
                Деталей, доповнених з TecDoc: <b>{tecdoc.enrichedArticles.toLocaleString('uk-UA')}</b>
              </li>
              <li>
                Прив’язок до авто: <b>{tecdoc.linkages.toLocaleString('uk-UA')}</b>
              </li>
            </ul>
            <p className="text-xs text-muted">Дані підтягуються, коли деталь відкривають уперше, і оновлюються раз на 30 днів.</p>
          </>
        )}
      </Card>
    </div>
  );
}
