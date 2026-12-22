// node --test tests/experiencia.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    armarEnvioHubspot,
    construirPageUriExperiencia,
    errorHubspot,
    normalizarOrigen,
    normalizarTiendaOrigen,
    obtenerUtmsExperiencia,
    traducirExperienciaAUtms,
    validarSuscripcion,
} from '../src/lib/experiencia.ts';

const base = {
    correo: 'ana@correo.co',
    telefono: '+57 310 000 0000',
    nombre: 'Ana',
    apellido: 'Pérez',
    datos: true,
};

test('origen solo admite qr y nfc', () => {
    assert.equal(normalizarOrigen('QR'), 'qr');
    assert.equal(normalizarOrigen(' nfc '), 'nfc');
    assert.equal(normalizarOrigen('<script>'), 'directo');
    assert.equal(normalizarOrigen(null), 'directo');
});

test('tienda_origen solo admite ids de tiendas', () => {
    const ids = ['unicentro', 'retiro', 'santa_barbara', 'palatino'];
    assert.equal(normalizarTiendaOrigen(' Retiro ', ids), 'retiro');
    assert.equal(normalizarTiendaOrigen('santa_barbara', ids), 'santa_barbara');
    assert.equal(normalizarTiendaOrigen('andino', ids), 'ninguna');
    assert.equal(normalizarTiendaOrigen(null, ids), 'ninguna');
});

test('validación exige todos los campos y la autorización de datos', () => {
    assert.deepEqual(validarSuscripcion(base), {});
    assert.deepEqual(
        Object.keys(validarSuscripcion({ correo: 'x@y', telefono: 'abc', nombre: ' ', apellido: '', datos: false })),
        ['correo', 'telefono', 'nombre', 'apellido', 'datos'],
    );
});

test('envía los mismos campos que el footer', () => {
    const envio = armarEnvioHubspot(base, { textoDatos: 'texto', pageUri: 'u', pageName: 'p' });
    assert.deepEqual(
        envio.fields.map((f) => f.name),
        ['email', 'mobilephone', 'firstname', 'lastname'],
    );
    assert.equal(envio.legalConsentOptions.consent.consentToProcess, true);
});

test('errores de HubSpot', () => {
    assert.equal(errorHubspot({ errors: [{ errorType: 'INVALID_EMAIL' }] }).campo, 'correo');
    assert.equal(errorHubspot(null).campo, undefined);
});

test('traducirExperienciaAUtms: qr+unicentro y nfc+santa_barbara', () => {
    const qr = traducirExperienciaAUtms('/experiencia', '?origen=qr&tienda=unicentro');
    assert.equal(
        qr,
        '?origen=qr&tienda=unicentro&utm_source=tarjeta_caja&utm_medium=qr&utm_campaign=experiencia&utm_content=unicentro',
    );

    const nfc = traducirExperienciaAUtms('/experiencia', '?origen=nfc&tienda=santa_barbara');
    assert.equal(
        nfc,
        '?origen=nfc&tienda=santa_barbara&utm_source=tarjeta_caja&utm_medium=nfc&utm_campaign=experiencia&utm_content=santa_barbara',
    );
});

test('traducirExperienciaAUtms: normaliza mayúsculas en los UTMs', () => {
    const res = traducirExperienciaAUtms('/experiencia', '?origen=NFC&tienda=Santa_Barbara');
    const params = new URLSearchParams(res);
    assert.equal(params.get('utm_source'), 'tarjeta_caja');
    assert.equal(params.get('utm_medium'), 'nfc');
    assert.equal(params.get('utm_campaign'), 'experiencia');
    assert.equal(params.get('utm_content'), 'santa_barbara');
});

test('traducirExperienciaAUtms: tienda inválida o ausente omite utm_content pero agrega los otros tres', () => {
    const invalida = traducirExperienciaAUtms('/experiencia', '?origen=qr&tienda=andino');
    const pInvalida = new URLSearchParams(invalida);
    assert.equal(pInvalida.get('utm_source'), 'tarjeta_caja');
    assert.equal(pInvalida.get('utm_medium'), 'qr');
    assert.equal(pInvalida.get('utm_campaign'), 'experiencia');
    assert.equal(pInvalida.has('utm_content'), false);

    const ausente = traducirExperienciaAUtms('/experiencia', '?origen=nfc');
    const pAusente = new URLSearchParams(ausente);
    assert.equal(pAusente.get('utm_source'), 'tarjeta_caja');
    assert.equal(pAusente.get('utm_medium'), 'nfc');
    assert.equal(pAusente.get('utm_campaign'), 'experiencia');
    assert.equal(pAusente.has('utm_content'), false);
});

test('traducirExperienciaAUtms: origen directo o ausente no traduce', () => {
    assert.equal(traducirExperienciaAUtms('/experiencia', '?origen=directo&tienda=unicentro'), null);
    assert.equal(traducirExperienciaAUtms('/experiencia', '?origen=otro&tienda=unicentro'), null);
    assert.equal(traducirExperienciaAUtms('/experiencia', '?tienda=unicentro'), null);
    assert.equal(traducirExperienciaAUtms('/experiencia', ''), null);
});

test('traducirExperienciaAUtms: URL con utm_* explícito no sobrescribe ni traduce', () => {
    assert.equal(traducirExperienciaAUtms('/experiencia', '?origen=qr&tienda=unicentro&utm_source=email'), null);
    assert.equal(traducirExperienciaAUtms('/experiencia', '?origen=qr&utm_medium=cpc'), null);
    assert.equal(traducirExperienciaAUtms('/experiencia', '?origen=nfc&utm_campaign=lanzamiento'), null);
    assert.equal(traducirExperienciaAUtms('/experiencia', '?origen=qr&utm_content=banner'), null);
    assert.equal(traducirExperienciaAUtms('/experiencia', '?origen=qr&utm_term=zapatos'), null);
});

test('traducirExperienciaAUtms: path distinto de /experiencia no cambia y barra final sí aplica', () => {
    assert.equal(traducirExperienciaAUtms('/look', '?origen=qr&tienda=unicentro'), null);
    assert.equal(traducirExperienciaAUtms('/', '?origen=qr&tienda=unicentro'), null);
    assert.equal(traducirExperienciaAUtms('/experiencia/sub', '?origen=qr&tienda=unicentro'), null);

    const conBarra = traducirExperienciaAUtms('/experiencia/', '?origen=qr&tienda=palatino');
    assert.equal(
        conBarra,
        '?origen=qr&tienda=palatino&utm_source=tarjeta_caja&utm_medium=qr&utm_campaign=experiencia&utm_content=palatino',
    );
});

test('obtenerUtmsExperiencia devuelve UTMs de la URL, o de la tarjeta, o vacío en directo', () => {
    assert.deepEqual(
        obtenerUtmsExperiencia(
            '?origen=qr&tienda=unicentro&utm_source=tarjeta_caja&utm_medium=qr&utm_campaign=experiencia&utm_content=unicentro',
            'qr',
            'unicentro',
        ),
        {
            utm_source: 'tarjeta_caja',
            utm_medium: 'qr',
            utm_campaign: 'experiencia',
            utm_content: 'unicentro',
        },
    );

    assert.deepEqual(obtenerUtmsExperiencia('', 'nfc', 'retiro'), {
        utm_source: 'tarjeta_caja',
        utm_medium: 'nfc',
        utm_campaign: 'experiencia',
        utm_content: 'retiro',
    });

    assert.deepEqual(obtenerUtmsExperiencia('', 'qr', 'ninguna'), {
        utm_source: 'tarjeta_caja',
        utm_medium: 'qr',
        utm_campaign: 'experiencia',
    });

    assert.deepEqual(obtenerUtmsExperiencia('', 'directo', 'ninguna'), {});

    assert.deepEqual(
        obtenerUtmsExperiencia('?origen=qr&utm_source=email&utm_medium=newsletter', 'qr', 'unicentro'),
        { utm_source: 'email', utm_medium: 'newsletter' },
    );
});

test('construirPageUriExperiencia y armarEnvioHubspot incluyen UTMs traducidos sin agregar campos extra', () => {
    const uri = construirPageUriExperiencia('https://www.winstonandharrystore.com/experiencia?origen=qr&tienda=unicentro');
    assert.equal(
        uri,
        'https://www.winstonandharrystore.com/experiencia?origen=qr&tienda=unicentro&utm_source=tarjeta_caja&utm_medium=qr&utm_campaign=experiencia&utm_content=unicentro',
    );

    assert.equal(construirPageUriExperiencia(uri), uri);

    const envio = armarEnvioHubspot(base, { textoDatos: 'texto', pageUri: uri, pageName: 'Experiencia' });
    assert.deepEqual(
        envio.fields.map((f) => f.name),
        ['email', 'mobilephone', 'firstname', 'lastname'],
    );
    assert.equal(envio.context.pageUri, uri);
});
