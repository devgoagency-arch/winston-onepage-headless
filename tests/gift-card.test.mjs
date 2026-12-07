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

test('validateCustomGiftCardAmount valida rango 100.000..750.000 y múltiplos de 1.000', () => {
  assert.deepEqual(validateCustomGiftCardAmount(100000), { valid: true, amount: 100000 });
  assert.deepEqual(validateCustomGiftCardAmount(325000), { valid: true, amount: 325000 });
  assert.deepEqual(validateCustomGiftCardAmount(750000), { valid: true, amount: 750000 });

  for (const bad of [99000, 751000, 100500, 100000.5, 0, -100000, NaN, 'abc', '']) {
    const res = validateCustomGiftCardAmount(bad);
    assert.equal(res.valid, false, `Debería rechazar ${String(bad)}`);
    assert.match(res.error, /\$100\.000.*\$750\.000.*\$1\.000/);
  }
});

test('formatCop formatea montos en pesos colombianos con separador de miles', () => {
  assert.equal(formatCop(100000), '$100.000');
  assert.equal(formatCop(750000), '$750.000');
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
  assert.ok(src.includes('isCustomAmount, image, quantity = 1 }: AddGiftCardInput'));
  assert.ok(src.includes('item.quantity = (Number(existing.quantity) || 0) + qty;'));
});
