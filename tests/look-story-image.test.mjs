import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {
    LOOK_STORY_UPLOADS_PREFIX,
    validateLookStoryImage,
} from '../src/lib/lookStoryImage.ts';
import { POST as uploadLookImage } from '../src/pages/api/look/upload-image.ts';

const LOOK_UPLOAD_ENV_KEYS = [
    'LOOK_BUILDER_PASSWORD',
    'LOOK_BUILDER_PASSWORD_SALT',
    'LOOK_BUILDER_PASSWORD_HASH',
    'WP_MEDIA_USER',
    'WP_MEDIA_APP_PASSWORD',
];

async function withLookUploadEnv(overrides, fn) {
    const previous = new Map();
    for (const key of LOOK_UPLOAD_ENV_KEYS) {
        previous.set(key, process.env[key]);
        delete process.env[key];
    }

    try {
        for (const [key, value] of Object.entries(overrides)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
        return await fn();
    } finally {
        for (const [key, value] of previous.entries()) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    }
}

test('validateLookStoryImage acepta archivo plano válido y reconstruye la URL completa', () => {
    const res1 = validateLookStoryImage('winston-and-harry-reatas-azul-1469-01.jpg');
    assert.deepEqual(res1, {
        relPath: 'winston-and-harry-reatas-azul-1469-01.jpg',
        url: `${LOOK_STORY_UPLOADS_PREFIX}winston-and-harry-reatas-azul-1469-01.jpg`,
    });

    const res2 = validateLookStoryImage('look_story-01.v2.webp');
    assert.deepEqual(res2, {
        relPath: 'look_story-01.v2.webp',
        url: `${LOOK_STORY_UPLOADS_PREFIX}look_story-01.v2.webp`,
    });

    const res3 = validateLookStoryImage('foto_historia.jpeg');
    assert.deepEqual(res3, {
        relPath: 'foto_historia.jpeg',
        url: `${LOOK_STORY_UPLOADS_PREFIX}foto_historia.jpeg`,
    });

    const res4 = validateLookStoryImage('historia.png');
    assert.deepEqual(res4, {
        relPath: 'historia.png',
        url: `${LOOK_STORY_UPLOADS_PREFIX}historia.png`,
    });
});

test('validateLookStoryImage acepta ruta YYYY/MM/archivo.ext válida', () => {
    const res = validateLookStoryImage('2026/04/look-story-1713000000-abcdef.webp');
    assert.deepEqual(res, {
        relPath: '2026/04/look-story-1713000000-abcdef.webp',
        url: `${LOOK_STORY_UPLOADS_PREFIX}2026/04/look-story-1713000000-abcdef.webp`,
    });
});

test('validateLookStoryImage acepta URL completa exacta del dominio tienda', () => {
    const flatFull = `${LOOK_STORY_UPLOADS_PREFIX}winston-and-harry-reatas-azul-1469-01.jpg`;
    assert.deepEqual(validateLookStoryImage(flatFull), {
        relPath: 'winston-and-harry-reatas-azul-1469-01.jpg',
        url: flatFull,
    });

    const datedFull = `${LOOK_STORY_UPLOADS_PREFIX}2026/04/look-story-123.png`;
    assert.deepEqual(validateLookStoryImage(datedFull), {
        relPath: '2026/04/look-story-123.png',
        url: datedFull,
    });
});

test('validateLookStoryImage rechaza entradas vacías, URLs externas, javascript:, traversal, backslashes, hosts parecidos, extensiones y segmentos extra', () => {
    const invalidCases = [
        null,
        undefined,
        '',
        '   ',
        'https://evil.com/foto.jpg',
        'https://www.winstonandharrystore.com/wp-content/uploads/foto.jpg',
        'http://tienda.winstonandharrystore.com/wp-content/uploads/foto.jpg',
        'https://tienda.winstonandharrystore.com.evil.com/wp-content/uploads/foto.jpg',
        'https://evil-tienda.winstonandharrystore.com/wp-content/uploads/foto.jpg',
        'https://tienda.winstonandharrystore.com@evil.com/wp-content/uploads/foto.jpg',
        '//tienda.winstonandharrystore.com/wp-content/uploads/foto.jpg',
        '/foto.jpg',
        'javascript:alert(1)',
        'javascript:alert(1).jpg',
        'data:image/png;base64,abc.png',
        '..',
        '../foto.jpg',
        '../../etc/passwd.jpg',
        '2026/04/../foto.jpg',
        'foo..bar.jpg',
        '..jpg',
        '%2e%2e/foto.jpg',
        '2026/04/%2e%2e/foto.jpg',
        `${LOOK_STORY_UPLOADS_PREFIX}../wp-config.jpg`,
        '2026\\04\\foto.jpg',
        'foo\\bar.jpg',
        '..\\foto.jpg',
        'foto.jpg?x=1',
        'foto.jpg#hash',
        'foto con espacios.jpg',
        ' foto.jpg',
        'foto.jpg ',
        'foto.svg',
        'foto.gif',
        'foto.html',
        'foto.js',
        'foto.php',
        'foto.jpg.php',
        'sin-extension',
        '.jpg',
        '2026/04/extra/foto.jpg',
        'subcarpeta/foto.jpg',
        '2026/4/foto.jpg',
        '26/04/foto.jpg',
        `${LOOK_STORY_UPLOADS_PREFIX}2026/04/extra/foto.jpg`,
        `${LOOK_STORY_UPLOADS_PREFIX}foto.jpg?v=2`,
        `${LOOK_STORY_UPLOADS_PREFIX}foto.jpg#top`,
    ];

    for (const input of invalidCases) {
        assert.equal(
            validateLookStoryImage(input),
            null,
            `Debió rechazar el valor: ${String(input)}`
        );
    }
});

test('POST /api/look/upload-image usa fallback a LOOK_BUILDER_PASSWORD cuando no hay hash definido', async () => {
    await withLookUploadEnv(
        {
            LOOK_BUILDER_PASSWORD: 'test-only-dummy-password',
        },
        async () => {
            // 1. Sin header ni body
            const reqNoAuth = new Request(
                'https://www.winstonandharrystore.com/api/look/upload-image',
                {
                    method: 'POST',
                }
            );
            const resNoAuth = await uploadLookImage({ request: reqNoAuth });
            assert.equal(resNoAuth.status, 401);
            const jsonNoAuth = await resNoAuth.json();
            assert.equal(jsonNoAuth.ok, false);

            // 2. Con header incorrecto
            const reqWrongHeader = new Request(
                'https://www.winstonandharrystore.com/api/look/upload-image',
                {
                    method: 'POST',
                    headers: { 'x-look-builder-password': 'clave-equivocada' },
                }
            );
            const resWrongHeader = await uploadLookImage({ request: reqWrongHeader });
            assert.equal(resWrongHeader.status, 401);
            const jsonWrongHeader = await resWrongHeader.json();
            assert.equal(jsonWrongHeader.ok, false);

            // 3. Con multipart sin clave
            const emptyForm = new FormData();
            emptyForm.append(
                'file',
                new File([new Uint8Array([1, 2, 3])], 'test.webp', { type: 'image/webp' })
            );
            const reqMultipartNoAuth = new Request(
                'https://www.winstonandharrystore.com/api/look/upload-image',
                {
                    method: 'POST',
                    body: emptyForm,
                }
            );
            const resMultipartNoAuth = await uploadLookImage({ request: reqMultipartNoAuth });
            assert.equal(resMultipartNoAuth.status, 401);

            // 4. Con clave válida pero formato prohibido (415, no llama a WordPress)
            const svgForm = new FormData();
            svgForm.append('file', new File(['<svg></svg>'], 'bad.svg', { type: 'image/svg+xml' }));
            const reqBadMime = new Request(
                'https://www.winstonandharrystore.com/api/look/upload-image',
                {
                    method: 'POST',
                    headers: { 'x-look-builder-password': 'test-only-dummy-password' },
                    body: svgForm,
                }
            );
            const resBadMime = await uploadLookImage({ request: reqBadMime });
            assert.equal(resBadMime.status, 415);

            // 5. Con clave válida por campo password, imagen válida, sin credenciales WP -> 503 (no llama a WordPress)
            const validForm = new FormData();
            validForm.append('password', 'test-only-dummy-password');
            validForm.append(
                'file',
                new File([new Uint8Array([0x52, 0x49, 0x46, 0x46])], 'story.webp', {
                    type: 'image/webp',
                })
            );
            const reqNoWpCreds = new Request(
                'https://www.winstonandharrystore.com/api/look/upload-image',
                {
                    method: 'POST',
                    body: validForm,
                }
            );
            const resNoWpCreds = await uploadLookImage({ request: reqNoWpCreds });
            assert.equal(resNoWpCreds.status, 503);
        }
    );
});

test('POST /api/look/upload-image verifica clave con LOOK_BUILDER_PASSWORD_SALT y LOOK_BUILDER_PASSWORD_HASH (scrypt)', async () => {
    const dummySalt = '0123456789abcdef0123456789abcdef';
    const dummyPassword = 'dummy-scrypt-password-2026';
    const dummyHash = crypto.scryptSync(dummyPassword, dummySalt, 32).toString('hex');

    await withLookUploadEnv(
        {
            LOOK_BUILDER_PASSWORD_SALT: dummySalt,
            LOOK_BUILDER_PASSWORD_HASH: dummyHash,
        },
        async () => {
            // 1. Clave válida en header pasa autenticación y llega a validación de multipart/archivo (400)
            const formNoFile = new FormData();
            const reqValidHeader = new Request(
                'https://www.winstonandharrystore.com/api/look/upload-image',
                {
                    method: 'POST',
                    headers: { 'x-look-builder-password': dummyPassword },
                    body: formNoFile,
                }
            );
            const resValidHeader = await uploadLookImage({ request: reqValidHeader });
            assert.equal(resValidHeader.status, 400);
            const jsonValidHeader = await resValidHeader.json();
            assert.equal(jsonValidHeader.ok, false);

            // 2. Clave válida en campo password de FormData también pasa autenticación (400 por falta de archivo)
            const formWithPassNoFile = new FormData();
            formWithPassNoFile.append('password', dummyPassword);
            const reqValidForm = new Request(
                'https://www.winstonandharrystore.com/api/look/upload-image',
                {
                    method: 'POST',
                    body: formWithPassNoFile,
                }
            );
            const resValidForm = await uploadLookImage({ request: reqValidForm });
            assert.equal(resValidForm.status, 400);

            // 3. Clave faltante -> 401
            const reqMissing = new Request(
                'https://www.winstonandharrystore.com/api/look/upload-image',
                {
                    method: 'POST',
                }
            );
            const resMissing = await uploadLookImage({ request: reqMissing });
            assert.equal(resMissing.status, 401);

            // 4. Clave incorrecta en header -> 401
            const reqWrong = new Request(
                'https://www.winstonandharrystore.com/api/look/upload-image',
                {
                    method: 'POST',
                    headers: { 'x-look-builder-password': 'wrong-dummy-password' },
                }
            );
            const resWrong = await uploadLookImage({ request: reqWrong });
            assert.equal(resWrong.status, 401);

            // 5. Clave incorrecta en FormData -> 401
            const wrongForm = new FormData();
            wrongForm.append('password', 'wrong-dummy-password');
            const reqWrongForm = new Request(
                'https://www.winstonandharrystore.com/api/look/upload-image',
                {
                    method: 'POST',
                    body: wrongForm,
                }
            );
            const resWrongForm = await uploadLookImage({ request: reqWrongForm });
            assert.equal(resWrongForm.status, 401);
        }
    );

    // 6. Confirma que el salt se pasa como string tal cual y no convertido a Buffer
    const hashWithBufferSalt = crypto
        .scryptSync(dummyPassword, Buffer.from(dummySalt, 'hex'), 32)
        .toString('hex');
    await withLookUploadEnv(
        {
            LOOK_BUILDER_PASSWORD_SALT: dummySalt,
            LOOK_BUILDER_PASSWORD_HASH: hashWithBufferSalt,
        },
        async () => {
            const req = new Request('https://www.winstonandharrystore.com/api/look/upload-image', {
                method: 'POST',
                headers: { 'x-look-builder-password': dummyPassword },
            });
            const res = await uploadLookImage({ request: req });
            assert.equal(res.status, 401);
        }
    );
});

test('POST /api/look/upload-image prioriza LOOK_BUILDER_PASSWORD_HASH y deshabilita LOOK_BUILDER_PASSWORD', async () => {
    const dummySalt = 'fedcba9876543210fedcba9876543210';
    const newPassword = 'dummy-new-hashed-password';
    const oldPassword = 'dummy-legacy-plain-password';
    const newHash = crypto.scryptSync(newPassword, dummySalt, 32).toString('hex');

    await withLookUploadEnv(
        {
            LOOK_BUILDER_PASSWORD: oldPassword,
            LOOK_BUILDER_PASSWORD_SALT: dummySalt,
            LOOK_BUILDER_PASSWORD_HASH: newHash,
        },
        async () => {
            // La clave anterior en LOOK_BUILDER_PASSWORD ya no funciona
            const reqOld = new Request(
                'https://www.winstonandharrystore.com/api/look/upload-image',
                {
                    method: 'POST',
                    headers: { 'x-look-builder-password': oldPassword },
                }
            );
            const resOld = await uploadLookImage({ request: reqOld });
            assert.equal(resOld.status, 401);

            // La nueva clave verificada contra el hash sí pasa auth (400 por no ser multipart)
            const reqNew = new Request(
                'https://www.winstonandharrystore.com/api/look/upload-image',
                {
                    method: 'POST',
                    headers: { 'x-look-builder-password': newPassword },
                }
            );
            const resNew = await uploadLookImage({ request: reqNew });
            assert.equal(resNew.status, 400);
        }
    );
});

test('POST /api/look/upload-image falla cerrado (503) si falta salt o el hash es inválido aunque exista LOOK_BUILDER_PASSWORD', async () => {
    const dummySalt = '00112233445566778899aabbccddeeff';
    const validHash = crypto.scryptSync('dummy-pass', dummySalt, 32).toString('hex');

    // Hash definido sin salt -> 503 (no hace fallback a LOOK_BUILDER_PASSWORD)
    await withLookUploadEnv(
        {
            LOOK_BUILDER_PASSWORD: 'dummy-legacy-password',
            LOOK_BUILDER_PASSWORD_HASH: validHash,
        },
        async () => {
            const req = new Request('https://www.winstonandharrystore.com/api/look/upload-image', {
                method: 'POST',
                headers: { 'x-look-builder-password': 'dummy-legacy-password' },
            });
            const res = await uploadLookImage({ request: req });
            assert.equal(res.status, 503);
        }
    );

    // Hash inválido (no hex / longitud incorrecta) -> 503 (no hace fallback a LOOK_BUILDER_PASSWORD)
    for (const badHash of ['not-valid-hex', 'ab'.repeat(31), `${'g'.repeat(64)}`, 'ab'.repeat(33)]) {
        await withLookUploadEnv(
            {
                LOOK_BUILDER_PASSWORD: 'dummy-legacy-password',
                LOOK_BUILDER_PASSWORD_SALT: dummySalt,
                LOOK_BUILDER_PASSWORD_HASH: badHash,
            },
            async () => {
                const req = new Request(
                    'https://www.winstonandharrystore.com/api/look/upload-image',
                    {
                        method: 'POST',
                        headers: { 'x-look-builder-password': 'dummy-legacy-password' },
                    }
                );
                const res = await uploadLookImage({ request: req });
                assert.equal(res.status, 503, `Debió responder 503 para hash inválido: ${badHash}`);
            }
        );
    }
});

test('POST /api/look/upload-image responde 503 cuando no hay configuración de autenticación', async () => {
    await withLookUploadEnv({}, async () => {
        const req = new Request('https://www.winstonandharrystore.com/api/look/upload-image', {
            method: 'POST',
        });
        const res = await uploadLookImage({ request: req });
        assert.equal(res.status, 503);
        const json = await res.json();
        assert.equal(json.ok, false);
    });
});

test('src/pages/look/index.astro conserva validación de imagen, usa textos de Piezas seleccionadas, grilla de 3 columnas y JSON-LD sin Total del look', () => {
    const source = fs.readFileSync(
        new URL('../src/pages/look/index.astro', import.meta.url),
        'utf8'
    );

    // Conserva validación estricta e imagen OG en Layout
    assert.match(source, /validateLookStoryImage\(url\.searchParams\.get\("img"\)\)/);
    assert.match(source, /image=\{storyImage \? storyImage\.url : undefined\}/);

    // Título, metadatos y textos editoriales de "Piezas seleccionadas" (con y sin imagen)
    assert.match(source, /title="Piezas seleccionadas \| Winston & Harry"/);
    assert.match(source, /name:\s*"Piezas seleccionadas \| Winston & Harry"/);
    const h1Matches = source.match(/<h1 class="look-heading">[\s\S]*?Piezas seleccionadas[\s\S]*?<\/h1>/g) || [];
    assert.equal(h1Matches.length, 2, 'Debe usar el h1 "Piezas seleccionadas" con y sin imagen');

    // Conteo singular y plural
    assert.match(source, /productCount === 1 \? "1 pieza" : `\$\{productCount\} piezas`/);
    assert.match(source, /`\$\{countLabel\} · Elige tu talla`/);
    assert.match(source, /`\$\{countLabel\} · Elige tu talla en cada una`/);

    // Encabezado de grilla, alt de imagen, estado vacío, aria-labels y descripciones
    assert.match(source, /Piezas de esta selección \(\{productCount\}\)/);
    assert.match(source, /name:\s*`Piezas de esta selección \(\$\{productCount\}\)`/);
    const altMatches = source.match(/alt="Selección Winston & Harry"/g) || [];
    assert.equal(altMatches.length, 2, 'Debe usar alt "Selección Winston & Harry" con y sin productos');
    const emptyMatches = source.match(/No encontramos piezas para esta selección/g) || [];
    assert.equal(emptyMatches.length, 2, 'Debe usar el estado vacío actualizado con y sin imagen');
    assert.match(source, /aria-label="Encabezado de piezas seleccionadas Winston & Harry"/);
    assert.match(source, /aria-label="Piezas de esta selección Winston & Harry"/);
    assert.match(source, /aria-label="Resumen de piezas seleccionadas Winston & Harry"/);
    assert.match(
        source,
        /Piezas seleccionadas de Winston & Harry\. Descubre \$\{countLabel\} y elige tu talla\./
    );
    assert.match(
        source,
        /Piezas seleccionadas de Winston & Harry\. Descubre \$\{countLabel\} y elige tu talla en cada una\./
    );
    assert.match(
        source,
        /Piezas seleccionadas de moda masculina y cuero artesanal en Winston & Harry\./
    );
    assert.match(source, /Ver toda la tienda/);

    // Sin textos antiguos, sin eyebrow/nota eliminados ni CSS sin uso
    assert.doesNotMatch(source, /historia/i);
    assert.doesNotMatch(source, /Lleva este look/i);
    assert.doesNotMatch(source, /LOOK COMPLETO/i);
    assert.doesNotMatch(source, /Compra el look completo/i);
    assert.doesNotMatch(source, /Prendas de este look/i);
    assert.doesNotMatch(source, /Imagen del look/i);
    assert.doesNotMatch(source, /Resumen del look/i);
    assert.doesNotMatch(source, /No encontramos productos para este look/i);
    assert.doesNotMatch(source, /look-eyebrow|look-story-summary|look-story-note/);

    // Sin bloque ni cálculo de "Total del look"
    assert.doesNotMatch(source, /Total del look/i);
    assert.doesNotMatch(
        source,
        /allProductsHaveValidPrice|formattedTotalPrice|look-total-row|look-banner-total/
    );

    // Grilla para 1, 2 y 3+ piezas (3 columnas en escritorio, incluyendo 4 piezas)
    assert.match(source, /productCount === 2\b/);
    assert.doesNotMatch(source, /productCount === 2 \|\| productCount === 4/);
    assert.match(source, /look-story-grid--single/);
    assert.match(source, /look-story-grid--two/);
    assert.match(source, /look-story-grid--multi/);

    // Centrado vertical en celular junto a la foto y protección contra desborde del título
    assert.match(source, /grid-template-areas:\s*"media header"/);
    assert.match(source, /align-items:\s*center/);
    assert.match(source, /align-self:\s*center/);
    assert.match(source, /overflow-wrap:\s*break-word/);

    // Schema JSON-LD con CollectionPage + ItemList + imagen + precios individuales Offer
    assert.match(source, /application\/ld\+json/);
    assert.match(source, /CollectionPage/);
    assert.match(source, /ItemList/);
    assert.match(source, /caption:\s*"Selección Winston & Harry"/);
    assert.match(source, /priceCurrency:\s*"COP"/);
});
