/**
 * Стартовий парк авто для пошуку й підбору: усі популярні в Україні марки —
 * європейські, японські, корейські, американські, китайські й українські.
 * Повний перелік модифікацій прийде від провайдера каталогу (TecDoc тощо).
 */
import { CHINA_MAKES } from './vehicles/china.js';
import { EUROPE_MAKES } from './vehicles/europe.js';
import { FRANCE_MAKES } from './vehicles/france.js';
import { GERMANY_MAKES } from './vehicles/germany.js';
import { JAPAN_MAKES } from './vehicles/japan.js';
import { KOREA_MAKES } from './vehicles/korea.js';
import type { MakeSeed } from './vehicles/types.js';
import { UKRAINE_MAKES } from './vehicles/ukraine.js';
import { USA_MAKES } from './vehicles/usa.js';
import { VAG_MAKES } from './vehicles/vag.js';

export * from './vehicles/types.js';
export { ENGINES } from './vehicles/engines.js';

/**
 * Порядок важливий: спільна платформа чи мотор отримують стиль номерів від першої марки
 * (Daewoo раніше за ЗАЗ — у Сенса номери GM Daewoo, Renault раніше за Opel Vivaro).
 */
export const MAKES: MakeSeed[] = [
  ...VAG_MAKES,
  ...GERMANY_MAKES,
  ...FRANCE_MAKES,
  ...EUROPE_MAKES,
  ...JAPAN_MAKES,
  ...KOREA_MAKES,
  ...USA_MAKES,
  ...CHINA_MAKES,
  ...UKRAINE_MAKES,
];
