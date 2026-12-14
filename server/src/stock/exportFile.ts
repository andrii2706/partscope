/** Вивантаження складу в CSV чи Excel — у тих самих колонках, які розуміє імпорт */
import ExcelJS from 'exceljs';
import { availableQty } from './rules.js';

export interface StockExportRow {
  brand: string;
  number: string;
  name: string;
  qtyOnHand: number;
  qtyReserved: number;
  minQty: number;
  costUah: number | null;
  priceUah: number;
  location: string | null;
  barcodes: string[];
}

type Cell = string | number | null;

const HEADER = ['Бренд', 'Номер', 'Назва', 'Кількість', 'Резерв', 'Доступно', 'Мін. залишок', 'Собівартість', 'Ціна', 'Місце', 'Штрихкоди'];
const BOM = '﻿';
const CSV_DELIMITER = ';';
const CSV_LINE_END = '\r\n';

function cells(r: StockExportRow): Cell[] {
  return [r.brand, r.number, r.name, r.qtyOnHand, r.qtyReserved, availableQty(r), r.minQty, r.costUah, r.priceUah, r.location, r.barcodes.join(' ')];
}

function csvCell(value: Cell): string {
  if (value === null) return '';
  const text = typeof value === 'number' ? String(value).replace('.', ',') : value;
  return /[";\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function stockCsv(rows: StockExportRow[]): string {
  const lines = [HEADER, ...rows.map(cells)].map((line) => line.map(csvCell).join(CSV_DELIMITER));
  return BOM + lines.join(CSV_LINE_END) + CSV_LINE_END;
}

export async function stockXlsx(rows: StockExportRow[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Склад');
  sheet.addRow(HEADER).font = { bold: true };
  for (const r of rows) sheet.addRow(cells(r));
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
