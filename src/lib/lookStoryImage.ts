export const LOOK_STORY_UPLOADS_PREFIX =
    'https://tienda.winstonandharrystore.com/wp-content/uploads/';

const FLAT_REL_PATH_RE = /^[a-zA-Z0-9._-]+\.(?:jpe?g|png|webp)$/i;
const DATED_REL_PATH_RE = /^\d{4}\/\d{2}\/[a-zA-Z0-9._-]+\.(?:jpe?g|png|webp)$/i;

export interface ValidatedLookStoryImage {
    relPath: string;
    url: string;
}

/**
 * Valida estrictamente el parámetro `img` de una historia de Look total.
 *
 * Acepta únicamente:
 *  - Ruta relativa plana: `archivo.ext`
 *  - Ruta relativa con carpeta año/mes: `YYYY/MM/archivo.ext`
 *  - URL completa que empiece exactamente por
 *    `https://tienda.winstonandharrystore.com/wp-content/uploads/`
 *    seguida de una ruta relativa válida.
 *
 * Devuelve `{ relPath, url }` con la URL reconstruida, o `null` si es inválida.
 */
export function validateLookStoryImage(
    raw: string | null | undefined
): ValidatedLookStoryImage | null {
    if (typeof raw !== 'string' || raw.length === 0) {
        return null;
    }

    // Rechazar espacios, backslashes, query, hash, porcentajes codificados o traversal `..`
    if (/[\s\\?#%]/.test(raw) || raw.includes('..')) {
        return null;
    }

    let relPath: string;
    if (raw.startsWith(LOOK_STORY_UPLOADS_PREFIX)) {
        relPath = raw.slice(LOOK_STORY_UPLOADS_PREFIX.length);
    } else if (raw.includes('://') || raw.startsWith('//') || raw.startsWith('/')) {
        return null;
    } else {
        relPath = raw;
    }

    if (!relPath || relPath.includes('..')) {
        return null;
    }

    if (!FLAT_REL_PATH_RE.test(relPath) && !DATED_REL_PATH_RE.test(relPath)) {
        return null;
    }

    return {
        relPath,
        url: `${LOOK_STORY_UPLOADS_PREFIX}${relPath}`,
    };
}
