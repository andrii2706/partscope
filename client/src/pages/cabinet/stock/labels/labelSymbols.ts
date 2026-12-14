/** SVG-розмітка QR чи Code 128 для етикетки. Вміст — лише внутрішній код позиції (цифри), не посилання. */
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import type { LabelSymbology } from '../../../../lib/scan/labelSheet';

const SVG_NS = 'http://www.w3.org/2000/svg';
const BAR_HEIGHT = 60;

function code128Svg(code: string): string {
  const svg = document.createElementNS(SVG_NS, 'svg');
  JsBarcode(svg, code, { format: 'CODE128', displayValue: false, margin: 0, height: BAR_HEIGHT, width: 2 });
  svg.setAttribute('preserveAspectRatio', 'none');
  return svg.outerHTML;
}

function qrSvg(code: string): Promise<string> {
  return QRCode.toString(code, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' });
}

/** Один SVG на кожен унікальний код: на аркуші той самий товар може повторюватися */
export async function labelSymbols(codes: string[], symbology: LabelSymbology): Promise<Map<string, string>> {
  const unique = [...new Set(codes)];
  const svgs = await Promise.all(unique.map((code) => (symbology === 'qr' ? qrSvg(code) : code128Svg(code))));
  return new Map(unique.map((code, i) => [code, svgs[i]!]));
}
