import test from 'node:test';
import assert from 'node:assert/strict';
import {
    LOOK_STORY_UPLOADS_PREFIX,
    validateLookStoryImage,
} from '../src/lib/lookStoryImage.ts';
import { POST as uploadLookImage } from '../src/pages/api/look/upload-image.ts';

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

test('POST /api/look/upload-image responde 401 sin clave o con clave incorrecta cuando LOOK_BUILDER_PASSWORD está definida', async () => {
    const prevLookPass = process.env.LOOK_BUILDER_PASSWORD;
    const prevWpUser = process.env.WP_MEDIA_USER;
    const prevWpPass = process.env.WP_MEDIA_APP_PASSWORD;

    try {
        process.env.LOOK_BUILDER_PASSWORD = 'test-only-dummy-password';
        delete process.env.WP_MEDIA_USER;
        delete process.env.WP_MEDIA_APP_PASSWORD;

        // 1. Sin header ni body
        const reqNoAuth = new Request('https://www.winstonandharrystore.com/api/look/upload-image', {
            method: 'POST',
        });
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
        emptyForm.append('file', new File([new Uint8Array([1, 2, 3])], 'test.webp', { type: 'image/webp' }));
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
            new File([new Uint8Array([0x52, 0x49, 0x46, 0x46])], 'story.webp', { type: 'image/webp' })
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
    } finally {
        if (prevLookPass === undefined) delete process.env.LOOK_BUILDER_PASSWORD;
        else process.env.LOOK_BUILDER_PASSWORD = prevLookPass;

        if (prevWpUser === undefined) delete process.env.WP_MEDIA_USER;
        else process.env.WP_MEDIA_USER = prevWpUser;

        if (prevWpPass === undefined) delete process.env.WP_MEDIA_APP_PASSWORD;
        else process.env.WP_MEDIA_APP_PASSWORD = prevWpPass;
    }
});

test('POST /api/look/upload-image responde 503 cuando LOOK_BUILDER_PASSWORD no está definida', async () => {
    const prevLookPass = process.env.LOOK_BUILDER_PASSWORD;
    try {
        delete process.env.LOOK_BUILDER_PASSWORD;
        const req = new Request('https://www.winstonandharrystore.com/api/look/upload-image', {
            method: 'POST',
        });
        const res = await uploadLookImage({ request: req });
        assert.equal(res.status, 503);
        const json = await res.json();
        assert.equal(json.ok, false);
    } finally {
        if (prevLookPass === undefined) delete process.env.LOOK_BUILDER_PASSWORD;
        else process.env.LOOK_BUILDER_PASSWORD = prevLookPass;
    }
});
