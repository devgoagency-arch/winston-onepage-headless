// node --test tests/gift-card.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  GIFT_CARD_PRODUCT_ID,
  GIFT_CARD_CUSTOM_VARIATION_ID,
  GIFT_CARD_SLUG,
  isGiftCard,
  isGiftCardCouponCode,
  isCustomAmountVariation,
  validateCustomGiftCardAmount,
  formatCop,
  sanitizeGiftCardPersonalization,
  giftCardPersonalizationHash,
  formatGiftCardRecipientLine,
  truncateGiftCardMessage,
  parseGiftCardCodes,
} from '../src/lib/giftCard.ts';
import { validateSnapshot } from '../src/lib/snapshotGuard.mjs';

test('isGiftCard identifica producto padre 27884, slug bono-de-regalo, variación 27886 y bandera is_gift_card', () => {
  assert.equal(isGiftCard({ id: GIFT_CARD_PRODUCT_ID, slug: 'cualquiera' }), true);
  assert.equal(isGiftCard({ id: 99999, slug: GIFT_CARD_SLUG }), true);
  assert.equal(isGiftCard({ id: GIFT_CARD_CUSTOM_VARIATION_ID }), true);
  assert.equal(isGiftCard({ id: 27893, product_id: GIFT_CARD_PRODUCT_ID }), true);
  assert.equal(isGiftCard({ id: 1, is_gift_card: true }), true);
  assert.equal(isGiftCard({ id: 24237, slug: 'oxford-negro' }), false);
  assert.equal(isGiftCard(null), false);
});

test('isGiftCardCouponCode detecta prefijo wh-bono- sin distinguir mayúsculas', () => {
  assert.equal(isGiftCardCouponCode('WH-BONO-0001-ABCDE'), true);
  assert.equal(isGiftCardCouponCode('  wh-bono-1234  '), true);
  assert.equal(isGiftCardCouponCode('BIENVENIDO10'), false);
  assert.equal(isGiftCardCouponCode(''), false);
  assert.equal(isGiftCardCouponCode(null), false);
});

test('validateCustomGiftCardAmount valida rango 100.000..2.000.000 y múltiplos de 1.000', () => {
  assert.deepEqual(validateCustomGiftCardAmount(100000), { valid: true, amount: 100000 });
  assert.deepEqual(validateCustomGiftCardAmount(325000), { valid: true, amount: 325000 });
  assert.deepEqual(validateCustomGiftCardAmount(2000000), { valid: true, amount: 2000000 });

  for (const bad of [99000, 2000001, 2001000, 100500, 100000.5, 0, -100000, NaN, 'abc', '']) {
    const res = validateCustomGiftCardAmount(bad);
    assert.equal(res.valid, false, `Debería rechazar ${String(bad)}`);
    assert.match(res.error, /\$100\.000.*\$2\.000\.000.*\$1\.000/);
  }
});

test('formatCop formatea montos en pesos colombianos con separador de miles', () => {
  assert.equal(formatCop(100000), '$100.000');
  assert.equal(formatCop(2000000), '$2.000.000');
  assert.equal(formatCop(1000), '$1.000');
});

test('snapshot contiene producto 27884 en products (con 10 fijas + 27886) y lo excluye de inStockProducts', () => {
  const snapDir = path.join(process.cwd(), 'src', 'data', 'snapshot');
  const res = validateSnapshot(snapDir);

  const gc = res.products.find((p) => Number(p.id) === GIFT_CARD_PRODUCT_ID);
  assert.ok(gc, 'El producto 27884 debe estar en products.json');
  assert.equal(gc.slug, GIFT_CARD_SLUG);

  const vars = Array.isArray(gc.variations) ? gc.variations : [];
  assert.ok(vars.some((v) => Number(v.id) === GIFT_CARD_CUSTOM_VARIATION_ID), 'Debe incluir variación 27886');

  const fixedVars = vars.filter((v) => !isCustomAmountVariation(v, GIFT_CARD_CUSTOM_VARIATION_ID));
  assert.equal(fixedVars.length, 10, 'Debe tener exactamente 10 variaciones de monto fijo');

  assert.equal(
    res.inStockProducts.some((p) => isGiftCard(p)),
    false,
    'El bono de regalo NO debe aparecer en inStockProducts (listados/catálogos)'
  );
});

test('tienda-all.json no incluye el bono de regalo si ya fue generado', () => {
  const tiendaAllPath = path.join(process.cwd(), 'public', 'data', 'catalog', 'tienda-all.json');
  if (!fs.existsSync(tiendaAllPath)) return;
  const items = JSON.parse(fs.readFileSync(tiendaAllPath, 'utf-8'));
  assert.equal(items.some((p) => isGiftCard(p)), false);
});

test('addGiftCardToCart acepta cantidad opcional (por defecto 1) y la suma a la línea existente', () => {
  // cart.ts no se puede importar en node (imports sin extensión), se verifica el código fuente
  const src = fs.readFileSync(path.join(process.cwd(), 'src', 'store', 'cart.ts'), 'utf-8');
  assert.ok(src.includes('quantity?: number;'));
  assert.ok(src.includes('isCustomAmount, image, quantity = 1, whbr_to, whbr_from, whbr_message }: AddGiftCardInput'));
  assert.ok(src.includes('item.quantity = (Number(existing.quantity) || 0) + qty;'));
});

test('sanitizeGiftCardPersonalization limpia control, colapsa espacios y topa largos', () => {
  const r = sanitizeGiftCardPersonalization({
    whbr_to: '  Juan\n\t  Pérez\u0000 ',
    whbr_from: 'A'.repeat(100),
    whbr_message: 'Hola\r\n\r\n  feliz   cumple ' + 'x'.repeat(400),
  });
  assert.equal(r.whbr_to, 'Juan Pérez');
  assert.equal(r.whbr_from.length, 60);
  assert.equal(r.whbr_message.length, 250);
  assert.ok(r.whbr_message.startsWith('Hola feliz cumple x'));
  assert.deepEqual(sanitizeGiftCardPersonalization(null), { whbr_to: '', whbr_from: '', whbr_message: '' });
  assert.deepEqual(sanitizeGiftCardPersonalization({ whbr_to: { a: 1 }, whbr_from: undefined }), { whbr_to: '', whbr_from: '', whbr_message: '' });
});

test('giftCardPersonalizationHash es estable, vacío sin datos y distinto con otro mensaje', () => {
  assert.equal(giftCardPersonalizationHash({}), '');
  assert.equal(giftCardPersonalizationHash({ whbr_to: '  ' }), '');
  const a = giftCardPersonalizationHash({ whbr_to: 'Juan', whbr_from: 'Ana', whbr_message: 'Hola' });
  const b = giftCardPersonalizationHash({ whbr_to: ' Juan ', whbr_from: 'Ana', whbr_message: 'Hola  ' });
  const c = giftCardPersonalizationHash({ whbr_to: 'Juan', whbr_from: 'Ana', whbr_message: 'Chao' });
  assert.ok(a.length > 0);
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test('formatGiftCardRecipientLine, truncateGiftCardMessage y parseGiftCardCodes', () => {
  assert.equal(formatGiftCardRecipientLine({ whbr_to: 'Juan', whbr_from: 'Ana' }), 'Para: Juan · De: Ana');
  assert.equal(formatGiftCardRecipientLine({ whbr_from: 'Ana' }), 'De: Ana');
  assert.equal(formatGiftCardRecipientLine({}), '');
  assert.equal(truncateGiftCardMessage('corto'), 'corto');
  const t = truncateGiftCardMessage('a'.repeat(100));
  assert.equal(t.length, 60);
  assert.ok(t.endsWith('…'));
  assert.deepEqual(parseGiftCardCodes('WH-BONO-1, WH-BONO-2'), ['WH-BONO-1', 'WH-BONO-2']);
  assert.deepEqual(parseGiftCardCodes(''), []);
  assert.deepEqual(parseGiftCardCodes(null), []);
});

test('create-order, carrito y checkout reenvían Para/De/Mensaje (verificación de código fuente)', () => {
  const read = (...p) => fs.readFileSync(path.join(process.cwd(), ...p), 'utf-8');
  assert.ok(read('src', 'pages', 'api', 'create-order.ts').includes('whbr_message'));
  assert.ok(read('src', 'store', 'cart.ts').includes('giftCardPersonalizationHash'));
  assert.ok(read('src', 'components', 'checkout', 'CheckoutPage.tsx').includes('whbr_message'));
});
