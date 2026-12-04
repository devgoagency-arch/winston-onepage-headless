// node --test tests/abandoned-cart-recovery.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    PAID_ORDER_STATUSES,
    isPaidOrderStatus,
    markCartRecovered,
} from '../src/lib/abandonedCartRecovery.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readRepoFile(relPath) {
    return readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('CheckoutPage.tsx ya no llama a /api/abandoned-cart con action: clear y conserva capture y debounce', () => {
    const checkoutSrc = readRepoFile('src/components/checkout/CheckoutPage.tsx');

    assert.equal(
        /action\s*:\s*['"]clear['"]/.test(checkoutSrc),
        false,
        'CheckoutPage.tsx no debe contener action: clear al crear el pedido',
    );
    assert.equal(
        /action\s*:\s*['"]capture['"]/.test(checkoutSrc),
        true,
        'CheckoutPage.tsx debe seguir conteniendo action: capture',
    );
    assert.equal(
        checkoutSrc.includes('clearTimeout(abandonedDebounceRef.current)'),
        true,
        'CheckoutPage.tsx debe mantener clearTimeout(abandonedDebounceRef.current)',
    );
    assert.equal(
        checkoutSrc.includes("if (step === 'processing') return;"),
        true,
        'CheckoutPage.tsx debe mantener el guard step === processing',
    );
});

test('get-order.ts llama a markCartRecovered solo después de validar order_key y comprobar isPaidOrderStatus', () => {
    const getOrderSrc = readRepoFile('src/pages/api/get-order.ts');

    const keyCheckIdx = getOrderSrc.indexOf('wcOrder.order_key !== orderKey');
    const paidGuardMatch = getOrderSrc.match(
        /if\s*\(\s*isPaidOrderStatus\(\s*wcOrder\.status\s*\)[\s\S]*?markCartRecovered\(\s*wcOrder\.billing\.email\s*\)/,
    );

    assert.ok(keyCheckIdx > -1, 'get-order.ts debe validar wcOrder.order_key !== orderKey');
    assert.ok(
        paidGuardMatch && paidGuardMatch.index !== undefined,
        'get-order.ts debe invocar markCartRecovered detrás de isPaidOrderStatus(wcOrder.status)',
    );
    assert.ok(
        paidGuardMatch.index > keyCheckIdx,
        'La recuperación del carrito debe ejecutarse después de validar order_key',
    );

    const callMatches = getOrderSrc.match(/markCartRecovered\(/g) || [];
    assert.equal(
        callMatches.length,
        1,
        'get-order.ts debe invocar markCartRecovered una sola vez (solo dentro del guard de pago confirmado)',
    );
});

test('POST /api/abandoned-cart conserva soporte para action clear', () => {
    const apiSrc = readRepoFile('src/pages/api/abandoned-cart.ts');
    assert.equal(
        apiSrc.includes("action !== 'capture' && action !== 'clear'"),
        true,
        'abandoned-cart.ts debe mantener el soporte existente para action clear',
    );
});

test('isPaidOrderStatus y PAID_ORDER_STATUSES aceptan solo estados de pago confirmado', () => {
    const expectedPaid = ['processing', 'completed', 'transaccion-aprobada', 'addi-approved'];
    const expectedUnpaid = ['pending', 'cancelled', 'failed', 'on-hold', 'refunded', 'checkout-draft'];

    assert.deepEqual([...PAID_ORDER_STATUSES].sort(), [...expectedPaid].sort());

    for (const status of expectedPaid) {
        assert.equal(isPaidOrderStatus(status), true, `Estado ${status} debe considerarse pagado`);
        assert.equal(
            isPaidOrderStatus(`  ${status.toUpperCase()}  `),
            true,
            `Estado ${status} con espacios/mayúsculas debe considerarse pagado`,
        );
    }

    for (const status of expectedUnpaid) {
        assert.equal(isPaidOrderStatus(status), false, `Estado ${status} NO debe considerarse pagado`);
    }

    assert.equal(isPaidOrderStatus(''), false);
    assert.equal(isPaidOrderStatus(null), false);
    assert.equal(isPaidOrderStatus(undefined), false);
    assert.equal(isPaidOrderStatus(123), false);
});

test('markCartRecovered no lanza error si falta DIGAPP_COMMERCE_SERVICE_ROLE_KEY y no expone email en logs', async () => {
    const prevKey = process.env.DIGAPP_COMMERCE_SERVICE_ROLE_KEY;
    const prevWarn = console.warn;
    const warnings = [];

    delete process.env.DIGAPP_COMMERCE_SERVICE_ROLE_KEY;
    console.warn = (...args) => {
        warnings.push(args.join(' '));
    };

    try {
        const testEmail = 'cliente-prueba@ejemplo.com';
        const ok = await markCartRecovered(testEmail);
        assert.equal(ok, false);
        assert.ok(warnings.length >= 1, 'Debe emitir console.warn cuando falta la clave');
        for (const msg of warnings) {
            assert.equal(msg.includes(testEmail), false, 'Nunca debe loguear el email del cliente');
        }
    } finally {
        if (prevKey !== undefined) {
            process.env.DIGAPP_COMMERCE_SERVICE_ROLE_KEY = prevKey;
        }
        console.warn = prevWarn;
    }
});

test('markCartRecovered llama la RPC carrito_marcar_recuperado con los parámetros esperados y es best-effort', async () => {
    const prevUrl = process.env.DIGAPP_COMMERCE_URL;
    const prevKey = process.env.DIGAPP_COMMERCE_SERVICE_ROLE_KEY;
    const prevSlug = process.env.DIGAPP_TIENDA_SLUG;
    const prevFetch = globalThis.fetch;
    const prevWarn = console.warn;

    process.env.DIGAPP_COMMERCE_URL = 'https://digapp.example.test/';
    process.env.DIGAPP_COMMERCE_SERVICE_ROLE_KEY = 'fake-service-role-key-test';
    process.env.DIGAPP_TIENDA_SLUG = 'winston-harry';

    const calls = [];
    const warnings = [];
    console.warn = (...args) => {
        warnings.push(args.join(' '));
    };

    try {
        // Caso exitoso
        globalThis.fetch = async (url, init) => {
            calls.push({ url, init });
            return new Response(JSON.stringify({ ok: true }), { status: 200 });
        };

        const ok = await markCartRecovered('  comprador@ejemplo.com  ');
        assert.equal(ok, true);
        assert.equal(calls.length, 1);
        assert.equal(calls[0].url, 'https://digapp.example.test/rest/v1/rpc/carrito_marcar_recuperado');
        assert.equal(calls[0].init.method, 'POST');
        assert.equal(calls[0].init.headers.apikey, 'fake-service-role-key-test');
        assert.equal(calls[0].init.headers.Authorization, 'Bearer fake-service-role-key-test');
        assert.ok(calls[0].init.signal instanceof AbortSignal, 'Debe usar AbortController signal');
        assert.deepEqual(JSON.parse(calls[0].init.body), {
            p_tienda_slug: 'winston-harry',
            p_email: 'comprador@ejemplo.com',
            p_carrito_id: null,
        });

        // Caso error de red: no debe lanzar ni filtrar email/clave en logs
        globalThis.fetch = async () => {
            throw new Error('simulated network failure for comprador@ejemplo.com');
        };
        const failed = await markCartRecovered('comprador@ejemplo.com');
        assert.equal(failed, false);
        for (const msg of warnings) {
            assert.equal(msg.includes('comprador@ejemplo.com'), false);
            assert.equal(msg.includes('fake-service-role-key-test'), false);
        }

        // Caso email inválido: no debe llamar fetch
        const beforeCalls = calls.length;
        assert.equal(await markCartRecovered('no-es-un-email'), false);
        assert.equal(await markCartRecovered(''), false);
        assert.equal(calls.length, beforeCalls);
    } finally {
        globalThis.fetch = prevFetch;
        console.warn = prevWarn;
        if (prevUrl !== undefined) process.env.DIGAPP_COMMERCE_URL = prevUrl;
        else delete process.env.DIGAPP_COMMERCE_URL;
        if (prevKey !== undefined) process.env.DIGAPP_COMMERCE_SERVICE_ROLE_KEY = prevKey;
        else delete process.env.DIGAPP_COMMERCE_SERVICE_ROLE_KEY;
        if (prevSlug !== undefined) process.env.DIGAPP_TIENDA_SLUG = prevSlug;
        else delete process.env.DIGAPP_TIENDA_SLUG;
    }
});
