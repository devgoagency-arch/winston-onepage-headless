// node --test tests/rombo-2x1.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { isSweaterEscalera, isSweaterRombo } from '../src/lib/blackDays.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadCart2x1Functions() {
    const src = readFileSync(path.join(ROOT, 'src/store/cart.ts'), 'utf8');
    const start = src.indexOf('function calculateGroup2x1Discount(');
    const end = src.indexOf('export function calculateTotalDiscount(');
    assert.ok(start !== -1 && end !== -1 && end > start, 'No se pudo localizar la sección 2x1 en src/store/cart.ts');
    const snippet = src.slice(start, end).replace(/export\s+function\s+/g, 'function ');
    const js = stripTypeScriptTypes(snippet);
    const factory = new Function(
        'isSweaterEscalera',
        'isSweaterRombo',
        `${js}\nreturn { calculateSweater2x1Breakdown, calculateSweater2x1Discount };`
    );
    return factory(isSweaterEscalera, isSweaterRombo);
}

test('cart.ts exporta calculateSweater2x1Breakdown y calculateSweater2x1Discount con isSweaterRombo', () => {
    const src = readFileSync(path.join(ROOT, 'src/store/cart.ts'), 'utf8');
    assert.match(src, /export\s+function\s+calculateSweater2x1Breakdown\s*\(/);
    assert.match(src, /export\s+function\s+calculateSweater2x1Discount\s*\(/);
    assert.match(src, /isSweaterRombo/);
    assert.match(src, /const\s+sweater2x1Discount\s*=\s*calculateSweater2x1Discount\(items\)/);
    assert.match(src, /total:\s*comboDiscount\s*\+\s*sweater2x1Discount\s*\+\s*armaTuBlackDiscount/);
});

test('la página /2x1-sueter-tejido-rombo existe y astro.config.mjs no la redirige', () => {
    assert.equal(existsSync(path.join(ROOT, 'src/pages/2x1-sueter-tejido-rombo.astro')), true);
    assert.equal(existsSync(path.join(ROOT, 'src/pages/_2x1-sueter-tejido-rombo.astro')), false);

    const astroConfig = readFileSync(path.join(ROOT, 'astro.config.mjs'), 'utf8');
    assert.equal(astroConfig.includes("'/2x1-sueter-tejido-rombo'"), false);
    assert.equal(astroConfig.includes('"/2x1-sueter-tejido-rombo"'), false);
});

test('carrito, carrito lateral, checkout y tarjetas muestran el 2x1 de Rombo', () => {
    for (const rel of [
        'src/components/CartView.tsx',
        'src/components/SideCart.tsx',
        'src/components/checkout/CheckoutPage.tsx',
    ]) {
        const src = readFileSync(path.join(ROOT, rel), 'utf8');
        assert.equal(src.includes('calculateSweater2x1Breakdown'), true, `${rel} debe usar calculateSweater2x1Breakdown`);
        assert.equal(src.includes('2x1 Suéter Rombo'), true, `${rel} debe mostrar la fila 2x1 Suéter Rombo`);
    }

    const cardSrc = readFileSync(path.join(ROOT, 'src/components/ProductCard.tsx'), 'utf8');
    assert.equal(cardSrc.includes('isSweaterRombo'), true, 'ProductCard.tsx debe usar isSweaterRombo');
    assert.equal(cardSrc.includes('promo-2x1-badge'), true, 'ProductCard.tsx debe renderizar promo-2x1-badge');
});

test('isSweaterRombo detecta los 3 suéteres Rombo y excluye Chaleco Rombos y Escalera', () => {
    assert.equal(isSweaterRombo({ slug: 'sueter-tejido-rombo-camel', name: 'Sueter Tejido Rombo' }), true);
    assert.equal(isSweaterRombo({ slug: 'sueter-tejido-rombo-gris', name: 'Suéter Tejido Rombo' }), true);
    assert.equal(isSweaterRombo({ slug: 'sueter-tejido-rombo-negro', name: 'Sueter Tejido Rombo' }), true);
    assert.equal(isSweaterRombo({ slug: 'chaleco-rombos', name: 'Chaleco Rombos' }), false);
    assert.equal(isSweaterRombo({ slug: 'sueter-tejido-escalera-rojo', name: 'Sueter Tejido Escalera' }), false);
    assert.equal(isSweaterRombo({ slug: 'camisa-rombo', name: 'Camisa Rombo' }), false);
});

test('lógica 2x1 Rombo y Escalera en grupos separados', () => {
    const { calculateSweater2x1Breakdown, calculateSweater2x1Discount } = loadCart2x1Functions();

    const romboCamel = { slug: 'sueter-tejido-rombo-camel', name: 'Sueter Tejido Rombo', price: 245000, quantity: 1 };
    const romboNegro = { slug: 'sueter-tejido-rombo-negro', name: 'Sueter Tejido Rombo', price: 245000, quantity: 1 };
    const escaleraRojo = { slug: 'sueter-tejido-escalera-rojo', name: 'Sueter Tejido Escalera', price: 245000, quantity: 1 };
    const escaleraNaranja = { slug: 'sueter-tejido-escalera-naranja', name: 'Sueter Tejido Escalera', price: 245000, quantity: 1 };
    const chalecoRombos = { slug: 'chaleco-rombos', name: 'Chaleco Rombos', price: 245000, quantity: 1 };

    // 2 Rombo a 245000 -> 245000 de descuento
    assert.deepEqual(calculateSweater2x1Breakdown([romboCamel, romboNegro]), { escalera: 0, rombo: 245000 });
    assert.equal(calculateSweater2x1Discount([romboCamel, romboNegro]), 245000);
    assert.equal(calculateSweater2x1Discount([{ ...romboCamel, quantity: 2 }]), 245000);

    // 1 Rombo -> 0
    assert.deepEqual(calculateSweater2x1Breakdown([romboCamel]), { escalera: 0, rombo: 0 });
    assert.equal(calculateSweater2x1Discount([romboCamel]), 0);

    // 1 Rombo + 1 Escalera -> 0 (no se mezclan grupos)
    assert.deepEqual(calculateSweater2x1Breakdown([romboCamel, escaleraRojo]), { escalera: 0, rombo: 0 });
    assert.equal(calculateSweater2x1Discount([romboCamel, escaleraRojo]), 0);

    // 2 Escalera sigue igual
    assert.deepEqual(calculateSweater2x1Breakdown([escaleraRojo, escaleraNaranja]), { escalera: 245000, rombo: 0 });
    assert.equal(calculateSweater2x1Discount([escaleraRojo, escaleraNaranja]), 245000);

    // 2 Rombo + 2 Escalera -> suma ambos grupos por separado
    assert.deepEqual(
        calculateSweater2x1Breakdown([romboCamel, romboNegro, escaleraRojo, escaleraNaranja]),
        { escalera: 245000, rombo: 245000 }
    );
    assert.equal(calculateSweater2x1Discount([romboCamel, romboNegro, escaleraRojo, escaleraNaranja]), 490000);

    // Chaleco Rombos no cuenta ni solo ni combinado con Rombo
    assert.deepEqual(calculateSweater2x1Breakdown([{ ...chalecoRombos, quantity: 2 }]), { escalera: 0, rombo: 0 });
    assert.deepEqual(calculateSweater2x1Breakdown([romboCamel, chalecoRombos]), { escalera: 0, rombo: 0 });
    assert.equal(calculateSweater2x1Discount([romboCamel, chalecoRombos]), 0);

    // 3 Rombo con precios distintos: ordena mayor a menor, índice 1 gratis
    assert.deepEqual(
        calculateSweater2x1Breakdown([
            { ...romboCamel, price: 200000 },
            { ...romboNegro, price: 300000 },
            { slug: 'sueter-tejido-rombo-gris', name: 'Sueter Tejido Rombo', price: 245000, quantity: 1 },
        ]),
        { escalera: 0, rombo: 245000 }
    );
});
