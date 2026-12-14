import { describe, expect, it } from 'vitest';
import { countSavedMessage, scanResultMessage } from './scanMessages';

const item = { qtyOnHand: 7, location: null as string | null };
const movement = (qty: number, qtyAfter: number) => ({ qty, qtyAfter });

describe('повідомлення про скан', () => {
  it('прихід: скільки додано і скільки тепер', () => {
    expect(scanResultMessage('receipt', { item, movement: movement(1, 7) })).toBe('+1 шт · на складі 7 шт');
  });

  it('видача: мінус і залишок', () => {
    expect(scanResultMessage('issue', { item: { ...item, qtyOnHand: 2 }, movement: movement(-1, 2) })).toBe('−1 шт · на складі 2 шт');
  });

  it('пошук: залишок і місце', () => {
    expect(scanResultMessage('find', { item: { qtyOnHand: 4, location: 'A-1' }, movement: null })).toBe('На складі 4 шт · A-1');
  });

  it('пошук без місця', () => {
    expect(scanResultMessage('find', { item: { qtyOnHand: 4, location: null }, movement: null })).toBe('На складі 4 шт');
  });

  it('інвентаризація: скан лише додає до підрахунку', () => {
    expect(scanResultMessage('count', { item, movement: null })).toBe('+1 до підрахунку');
  });

  it('записана інвентаризація: факт і різниця', () => {
    expect(countSavedMessage(movement(-2, 3))).toBe('Інвентаризація: 3 шт (−2)');
  });

  it('інвентаризація без розбіжностей', () => {
    expect(countSavedMessage(movement(0, 5))).toBe('Інвентаризація: 5 шт (без змін)');
  });
});
