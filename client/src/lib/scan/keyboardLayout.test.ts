import { describe, expect, it } from 'vitest';
import { latinFromKeyboardLayout } from './keyboardLayout';

describe('код, набраний сканером в українській розкладці', () => {
  it('цифри лишаються як є', () => {
    expect(latinFromKeyboardLayout('4006381333931')).toBe('4006381333931');
  });

  it('латиниця лишається як є (і крапка, і скісна риска)', () => {
    expect(latinFromKeyboardLayout('ABC-123.5/7')).toBe('ABC-123.5/7');
  });

  it('великі кириличні літери → латинські за місцем клавіші', () => {
    expect(latinFromKeyboardLayout('ЗІ-1234')).toBe('PS-1234');
  });

  it('малі кириличні літери → малі латинські', () => {
    expect(latinFromKeyboardLayout('фіва')).toBe('asdf');
  });

  it('російська розкладка теж: Ы → S', () => {
    expect(latinFromKeyboardLayout('ЫЫ1')).toBe('SS1');
  });

  it('у кириличному коді крапка стоїть на місці «/», а «ю» — на місці крапки', () => {
    expect(latinFromKeyboardLayout('Ф.1ю2')).toBe('A/1.2');
  });
});
