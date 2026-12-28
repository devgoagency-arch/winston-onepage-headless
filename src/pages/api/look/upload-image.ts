export const prerender = false;

import type { APIRoute } from 'astro';
import crypto from 'node:crypto';
import { validateLookStoryImage } from '../../../lib/lookStoryImage.ts';

const WP_MEDIA_ENDPOINT = 'https://tienda.winstonandharrystore.com/wp-json/wp/v2/media';
const MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MB
const SCRYPT_KEY_LENGTH = 32;
const HEX_HASH_RE = /^[0-9a-f]{64}$/i;

const ALLOWED_MIME_EXTENSIONS: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
};

function readEnv(key: string): string {
    const fromProcess =
        typeof process !== 'undefined' && process.env ? process.env[key] : undefined;
    const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    const fromMeta = metaEnv ? metaEnv[key] : undefined;
    return (fromProcess || fromMeta || '').trim();
}

function timingSafeEqualString(provided: string, expected: string): boolean {
    const hashProvided = crypto.createHash('sha256').update(provided, 'utf8').digest();
    const hashExpected = crypto.createHash('sha256').update(expected, 'utf8').digest();
    return crypto.timingSafeEqual(hashProvided, hashExpected);
}

type LookBuilderAuthConfig =
    | { mode: 'scrypt'; salt: string; expectedHash: Buffer }
    | { mode: 'plain'; expectedPassword: string }
    | { mode: 'unconfigured' };

function resolveLookBuilderAuthConfig(): LookBuilderAuthConfig {
    const hashHex = readEnv('LOOK_BUILDER_PASSWORD_HASH');
    if (hashHex) {
        const salt = readEnv('LOOK_BUILDER_PASSWORD_SALT');
        if (!salt || !HEX_HASH_RE.test(hashHex)) {
            return { mode: 'unconfigured' };
        }
        const expectedHash = Buffer.from(hashHex, 'hex');
        if (expectedHash.length !== SCRYPT_KEY_LENGTH) {
            return { mode: 'unconfigured' };
        }
        return { mode: 'scrypt', salt, expectedHash };
    }

    const expectedPassword = readEnv('LOOK_BUILDER_PASSWORD');
    if (expectedPassword) {
        return { mode: 'plain', expectedPassword };
    }

    return { mode: 'unconfigured' };
}

function verifyLookBuilderPassword(provided: string, config: LookBuilderAuthConfig): boolean {
    if (!provided) return false;
    if (config.mode === 'scrypt') {
        const derived = crypto.scryptSync(provided, config.salt, SCRYPT_KEY_LENGTH);
        if (derived.length !== config.expectedHash.length) return false;
        return crypto.timingSafeEqual(derived, config.expectedHash);
    }
    if (config.mode === 'plain') {
        return timingSafeEqualString(provided, config.expectedPassword);
    }
    return false;
}

function jsonResponse(status: number, body: Record<string, unknown>): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
        },
    });
}

export const POST: APIRoute = async ({ request }) => {
    const authConfig = resolveLookBuilderAuthConfig();
    if (authConfig.mode === 'unconfigured') {
        return jsonResponse(503, {
            ok: false,
            error: 'La carga de imágenes no está configurada en el servidor.',
        });
    }

    const contentType = (request.headers.get('content-type') || '').toLowerCase();
    const isMultipart = contentType.includes('multipart/form-data');

    let formData: FormData | null = null;
    let providedPassword = (request.headers.get('x-look-builder-password') || '').trim();

    if (!providedPassword && isMultipart) {
        try {
            formData = await request.formData();
            const passwordField = formData.get('password');
            if (typeof passwordField === 'string') {
                providedPassword = passwordField.trim();
            }
        } catch {
            return jsonResponse(400, {
                ok: false,
                error: 'No se pudo procesar el formulario enviado.',
            });
        }
    }

    if (!providedPassword || !verifyLookBuilderPassword(providedPassword, authConfig)) {
        return jsonResponse(401, {
            ok: false,
            error: 'Clave del equipo incorrecta o faltante.',
        });
    }

    if (!isMultipart) {
        return jsonResponse(400, {
            ok: false,
            error: 'La solicitud debe enviarse como multipart/form-data.',
        });
    }

    if (!formData) {
        try {
            formData = await request.formData();
        } catch {
            return jsonResponse(400, {
                ok: false,
                error: 'No se pudo procesar el formulario enviado.',
            });
        }
    }

    const fileEntry = formData.get('file');
    if (
        !fileEntry ||
        typeof fileEntry === 'string' ||
        typeof fileEntry.arrayBuffer !== 'function'
    ) {
        return jsonResponse(400, {
            ok: false,
            error: 'Falta el archivo de imagen en el campo file.',
        });
    }

    const mimeType = (fileEntry.type || '').toLowerCase().trim();
    const extension = ALLOWED_MIME_EXTENSIONS[mimeType];
    if (!extension) {
        return jsonResponse(415, {
            ok: false,
            error: 'Tipo de imagen no permitido. Usa JPG, PNG o WebP.',
        });
    }

    if (fileEntry.size <= 0) {
        return jsonResponse(400, {
            ok: false,
            error: 'El archivo de imagen está vacío.',
        });
    }

    if (fileEntry.size > MAX_FILE_BYTES) {
        return jsonResponse(400, {
            ok: false,
            error: 'La imagen supera el límite máximo de 4 MB.',
        });
    }

    const wpUser = readEnv('WP_MEDIA_USER');
    const wpAppPassword = readEnv('WP_MEDIA_APP_PASSWORD');
    if (!wpUser || !wpAppPassword) {
        return jsonResponse(503, {
            ok: false,
            error: 'Las credenciales de medios de WordPress no están configuradas.',
        });
    }

    let fileBytes: Buffer;
    try {
        fileBytes = Buffer.from(await fileEntry.arrayBuffer());
    } catch {
        return jsonResponse(400, {
            ok: false,
            error: 'No se pudo leer el contenido de la imagen.',
        });
    }

    if (fileBytes.byteLength <= 0 || fileBytes.byteLength > MAX_FILE_BYTES) {
        return jsonResponse(400, {
            ok: false,
            error: 'Tamaño de imagen inválido (máximo 4 MB).',
        });
    }

    const randomSuffix = crypto.randomBytes(6).toString('hex');
    const safeFilename = `look-story-${Date.now()}-${randomSuffix}.${extension}`;
    const basicAuth = Buffer.from(`${wpUser}:${wpAppPassword}`, 'utf8').toString('base64');

    let wpRes: Response;
    try {
        wpRes = await fetch(WP_MEDIA_ENDPOINT, {
            method: 'POST',
            headers: {
                Authorization: `Basic ${basicAuth}`,
                'Content-Type': mimeType,
                'Content-Disposition': `attachment; filename="${safeFilename}"`,
                Accept: 'application/json',
            },
            body: new Uint8Array(fileBytes),
        });
    } catch {
        console.error('[Look Upload] Error de red al conectar con WordPress Media API.');
        return jsonResponse(502, {
            ok: false,
            error: 'No se pudo conectar con WordPress para subir la imagen.',
        });
    }

    if (!wpRes.ok) {
        console.error(`[Look Upload] WordPress Media API respondió con estado ${wpRes.status}.`);
        return jsonResponse(502, {
            ok: false,
            error: 'WordPress rechazó la subida de la imagen.',
        });
    }

    let wpData: { id?: number; source_url?: string } | null = null;
    try {
        wpData = (await wpRes.json()) as { id?: number; source_url?: string };
    } catch {
        console.error('[Look Upload] Respuesta JSON inválida desde WordPress Media API.');
        return jsonResponse(502, {
            ok: false,
            error: 'Respuesta inválida al subir la imagen a WordPress.',
        });
    }

    const sourceUrl = typeof wpData?.source_url === 'string' ? wpData.source_url : '';
    const validated = validateLookStoryImage(sourceUrl);
    if (!validated) {
        console.error('[Look Upload] source_url de WordPress no pasó la validación estricta.');
        return jsonResponse(502, {
            ok: false,
            error: 'La imagen subida no devolvió una ruta válida de WordPress.',
        });
    }

    return jsonResponse(200, {
        ok: true,
        id: typeof wpData?.id === 'number' ? wpData.id : null,
        url: validated.url,
        img: validated.relPath,
    });
};
