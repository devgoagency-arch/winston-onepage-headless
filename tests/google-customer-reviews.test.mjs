import test from 'node:test';
import assert from 'node:assert/strict';

import {
    GCR_MERCHANT_ID,
    GCR_PAID_STATUSES,
    bogotaDateParts,
    addBusinessDays,
    isValidGcrEmail,
    shouldShowGcrOptin,
    buildGcrOptinPayload,
    showGcrOptin,
} from '../src/utils/googleCustomerReviews.ts';

const PROD_HOST = 'www.winstonandharrystore.com';

test('constantes exportadas de GCR', () => {
    assert.equal(GCR_MERCHANT_ID, 668385028);
    assert.deepEqual([...GCR_PAID_STATUSES], [
        'processing',
        'completed',
        'transaccion-aprobada',
        'addi-approved',
    ]);
});

test('addBusinessDays: lunes 2026-12-14 (mediodía Bogotá) + 4 -> 2026-12-18', () => {
    // 12:00 en Bogotá (UTC-5) = 17:00Z
    const mondayNoonBogota = new Date('2026-12-14T17:00:00Z');
    assert.deepEqual(bogotaDateParts(mondayNoonBogota), { year: 2026, month: 12, day: 14 });
    assert.equal(addBusinessDays(mondayNoonBogota, 4), '2026-12-18');
});

test('addBusinessDays: viernes 2026-12-18 + 4 -> jueves 2026-12-24', () => {
    const friday = new Date('2026-12-18T17:00:00Z');
    assert.equal(addBusinessDays(friday, 4), '2026-12-24');
});

test('addBusinessDays: sábado 2026-12-19 y domingo 2026-12-20 + 4 -> jueves 2026-12-24', () => {
    const saturday = new Date('2026-12-19T17:00:00Z');
    const sunday = new Date('2026-12-20T17:00:00Z');
    assert.equal(addBusinessDays(saturday, 4), '2026-12-24');
    assert.equal(addBusinessDays(sunday, 4), '2026-12-24');
});

test('addBusinessDays: cambio de mes viernes 2027-01-29 + 4 -> 2027-02-04', () => {
    const jan29 = new Date('2027-01-29T17:00:00Z');
    assert.equal(addBusinessDays(jan29, 4), '2027-02-04');
});

test('addBusinessDays: cambio de año martes 2026-12-29 + 4 -> 2027-01-04', () => {
    const dec29 = new Date('2026-12-29T17:00:00Z');
    assert.equal(addBusinessDays(dec29, 4), '2027-01-04');
});

test('addBusinessDays: zona horaria 2026-12-19T03:00:00Z (= viernes 18 22:00 Bogotá) + 4 -> 2026-12-24', () => {
    const fridayLateBogota = new Date('2026-12-19T03:00:00Z');
    assert.deepEqual(bogotaDateParts(fridayLateBogota), { year: 2026, month: 12, day: 18 });
    assert.equal(addBusinessDays(fridayLateBogota, 4), '2026-12-24');
});

test('isValidGcrEmail valida formato básico de correo', () => {
    assert.equal(isValidGcrEmail('cliente@ejemplo.com'), true);
    assert.equal(isValidGcrEmail('  cliente+1@sub.dominio.co  '), true);
    assert.equal(isValidGcrEmail(''), false);
    assert.equal(isValidGcrEmail('sin-arroba.com'), false);
    assert.equal(isValidGcrEmail('mal@dominio'), false);
    assert.equal(isValidGcrEmail('con espacio@ejemplo.com'), false);
    assert.equal(isValidGcrEmail(null), false);
    assert.equal(isValidGcrEmail(undefined), false);
});

test('shouldShowGcrOptin: true solo para estados pagados válidos en hostname de producción', () => {
    for (const status of ['processing', 'completed', 'transaccion-aprobada', 'addi-approved', '  PROCESSING  ']) {
        assert.equal(
            shouldShowGcrOptin({ id: 12345, status, email: 'cliente@ejemplo.com' }, PROD_HOST),
            true,
            `Debe ser true para estado "${status}"`
        );
    }
});

test('shouldShowGcrOptin: false para estados no pagados, sin email, email inválido, sin id o hostname no autorizado', () => {
    for (const status of ['pending', 'cancelled', 'failed', 'on-hold', 'refunded', '']) {
        assert.equal(
            shouldShowGcrOptin({ id: 12345, status, email: 'cliente@ejemplo.com' }, PROD_HOST),
            false,
            `Debe ser false para estado "${status}"`
        );
    }

    assert.equal(shouldShowGcrOptin({ id: 12345, status: 'processing', email: '' }, PROD_HOST), false);
    assert.equal(shouldShowGcrOptin({ id: 12345, status: 'processing' }, PROD_HOST), false);
    assert.equal(shouldShowGcrOptin({ id: 12345, status: 'processing', email: 'invalido' }, PROD_HOST), false);

    assert.equal(shouldShowGcrOptin({ status: 'processing', email: 'cliente@ejemplo.com' }, PROD_HOST), false);
    assert.equal(shouldShowGcrOptin({ id: 0, status: 'processing', email: 'cliente@ejemplo.com' }, PROD_HOST), false);
    assert.equal(shouldShowGcrOptin({ id: -5, status: 'processing', email: 'cliente@ejemplo.com' }, PROD_HOST), false);
    assert.equal(shouldShowGcrOptin({ id: 12.5, status: 'processing', email: 'cliente@ejemplo.com' }, PROD_HOST), false);
    assert.equal(shouldShowGcrOptin({ id: '12345', status: 'processing', email: 'cliente@ejemplo.com' }, PROD_HOST), false);
    assert.equal(shouldShowGcrOptin(null, PROD_HOST), false);

    assert.equal(shouldShowGcrOptin({ id: 12345, status: 'processing', email: 'cliente@ejemplo.com' }, 'localhost'), false);
    assert.equal(
        shouldShowGcrOptin({ id: 12345, status: 'processing', email: 'cliente@ejemplo.com' }, 'winston-preview.vercel.app'),
        false
    );
    assert.equal(
        shouldShowGcrOptin({ id: 12345, status: 'processing', email: 'cliente@ejemplo.com' }, 'winstonandharrystore.com'),
        false
    );
});

test('buildGcrOptinPayload construye payload correcto con fallback CO y sin products', () => {
    const fixedNow = new Date('2026-12-14T17:00:00Z');

    const payloadWithCountry = buildGcrOptinPayload(
        {
            id: 98765,
            status: 'processing',
            email: '  comprador@ejemplo.com  ',
            billing: { country: 'us' },
        },
        fixedNow
    );

    assert.deepEqual(payloadWithCountry, {
        merchant_id: 668385028,
        order_id: '98765',
        email: 'comprador@ejemplo.com',
        delivery_country: 'US',
        estimated_delivery_date: '2026-12-18',
    });
    assert.equal('products' in payloadWithCountry, false);

    const payloadFallbackCo = buildGcrOptinPayload(
        {
            id: 98766,
            status: 'completed',
            email: 'otro@ejemplo.com',
            billing: { country: 'Colombia' },
        },
        fixedNow
    );
    assert.equal(payloadFallbackCo.delivery_country, 'CO');
    assert.equal('products' in payloadFallbackCo, false);

    const payloadNoBilling = buildGcrOptinPayload(
        {
            id: 98767,
            status: 'completed',
            email: 'otro2@ejemplo.com',
        },
        fixedNow
    );
    assert.equal(payloadNoBilling.delivery_country, 'CO');
});

test('showGcrOptin inyecta platform.js una sola vez, renderiza en onload y evita duplicados', () => {
    const appendedScripts = [];
    const storageMap = new Map();
    const gapiLoadCalls = [];
    const renderCalls = [];

    const fakeWin = {
        location: { hostname: PROD_HOST },
        localStorage: {
            getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
            setItem: (k, v) => {
                storageMap.set(k, String(v));
            },
        },
        document: {
            createElement: (tag) => ({
                tagName: tag.toUpperCase(),
                src: '',
                async: false,
                defer: false,
                onload: null,
            }),
            head: {
                appendChild: (el) => {
                    appendedScripts.push(el);
                },
            },
        },
        gapi: {
            load: (moduleName, cb) => {
                gapiLoadCalls.push(moduleName);
                cb();
            },
            surveyoptin: {
                render: (payload) => {
                    renderCalls.push(payload);
                },
            },
        },
    };

    const order = {
        id: 55501,
        status: 'processing',
        email: 'cliente@ejemplo.com',
        billing: { country: 'CO' },
    };

    const first = showGcrOptin(order, fakeWin);
    assert.equal(first, true);
    assert.equal(appendedScripts.length, 1);
    assert.equal(appendedScripts[0].src, 'https://apis.google.com/js/platform.js');
    assert.equal(appendedScripts[0].async, true);
    assert.equal(appendedScripts[0].defer, true);
    assert.equal(typeof appendedScripts[0].onload, 'function');

    // Simular carga del script
    appendedScripts[0].onload();

    assert.deepEqual(gapiLoadCalls, ['surveyoptin']);
    assert.equal(renderCalls.length, 1);
    assert.equal(renderCalls[0].merchant_id, 668385028);
    assert.equal(renderCalls[0].order_id, '55501');
    assert.equal(renderCalls[0].email, 'cliente@ejemplo.com');
    assert.equal(renderCalls[0].delivery_country, 'CO');
    assert.match(renderCalls[0].estimated_delivery_date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal('products' in renderCalls[0], false);
    assert.equal(storageMap.get('gcr_optin_55501'), '1');

    // Segunda llamada en la misma ventana no reinyecta ni re-renderiza
    const second = showGcrOptin(order, fakeWin);
    assert.equal(second, false);
    assert.equal(appendedScripts.length, 1);
    assert.equal(renderCalls.length, 1);

    // Nueva ventana con el mismo localStorage tampoco reinyecta ni re-renderiza
    const secondWin = {
        ...fakeWin,
        __whGcrOptinTriggered: undefined,
    };
    const third = showGcrOptin(order, secondWin);
    assert.equal(third, false);
    assert.equal(appendedScripts.length, 1);
    assert.equal(renderCalls.length, 1);
});
