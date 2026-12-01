// node --test tests/escalera-2x1.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('cart.ts exporta calculateSweater2x1Discount y la suma en calculateTotalDiscount', () => {
    const src = readFileSync(path.join(ROOT, 'src/store/cart.ts'), 'utf8');
    assert.match(src, /export\s+function\s+calculateSweater2x1Discount\s*\(/);
    assert.match(src, /isSweaterEscalera/);
    assert.match(src, /const\s+sweater2x1Discount\s*=\s*calculateSweater2x1Discount\(items\)/);
    assert.match(src, /total:\s*comboDiscount\s*\+\s*sweater2x1Discount\s*\+\s*armaTuBlackDiscount/);
});

test('la página /2x1-sueter-tejido-escalera existe y astro.config.mjs no la redirige', () => {
    assert.equal(existsSync(path.join(ROOT, 'src/pages/2x1-sueter-tejido-escalera.astro')), true);
    assert.equal(existsSync(path.join(ROOT, 'src/pages/_2x1-sueter-tejido-escalera.astro')), false);

    const astroConfig = readFileSync(path.join(ROOT, 'astro.config.mjs'), 'utf8');
    assert.equal(astroConfig.includes("'/2x1-sueter-tejido-escalera'"), false);
    assert.equal(astroConfig.includes('"/2x1-sueter-tejido-escalera"'), false);
});

test('carrito, carrito lateral, checkout y tarjetas muestran el 2x1 de Escalera', () => {
    for (const rel of [
        'src/components/CartView.tsx',
        'src/components/SideCart.tsx',
        'src/components/checkout/CheckoutPage.tsx',
    ]) {
        const src = readFileSync(path.join(ROOT, rel), 'utf8');
        assert.equal(src.includes('calculateSweater2x1Discount'), true, `${rel} debe usar calculateSweater2x1Discount`);
        assert.equal(src.includes('2x1 Suéter Escalera'), true, `${rel} debe mostrar la fila 2x1 Suéter Escalera`);
    }

    const cardSrc = readFileSync(path.join(ROOT, 'src/components/ProductCard.tsx'), 'utf8');
    assert.equal(cardSrc.includes('promo-2x1-badge'), true, 'ProductCard.tsx debe renderizar promo-2x1-badge');
});
