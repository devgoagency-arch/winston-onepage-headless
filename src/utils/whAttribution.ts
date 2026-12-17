export const WH_ATTR_PARAMS = [
    'gclid',
    'gbraid',
    'wbraid',
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_content',
    'utm_term',
] as const;

export type WhAttrParamKey = (typeof WH_ATTR_PARAMS)[number];
export type WhAttrValue = string | number | null;

export interface WhAttribution {
    gclid?: WhAttrValue;
    gbraid?: WhAttrValue;
    wbraid?: WhAttrValue;
    utm_source?: WhAttrValue;
    utm_medium?: WhAttrValue;
    utm_campaign?: WhAttrValue;
    utm_content?: WhAttrValue;
    utm_term?: WhAttrValue;
    ts?: number;
    landing?: WhAttrValue;
}

export interface WhWindowLike {
    location?: {
        search?: string;
        host?: string;
        pathname?: string;
        hostname?: string;
        protocol?: string;
    };
    document?: {
        cookie: string;
    };
    localStorage?: {
        setItem(key: string, value: string): void;
    };
}

const MAX_STR_LEN = 255;
const COOKIE_NAME = 'wh_attr';
const COOKIE_MAX_AGE = 7776000;
const PROD_DOMAIN = 'winstonandharrystore.com';

export function buildAttrFromSearch(
    search: string,
    host: string,
    pathname: string,
    nowMs: number = Date.now(),
): WhAttribution | null {
    const params = new URLSearchParams(search || '');
    const result: WhAttribution = {};
    let hasAttr = false;

    for (const key of WH_ATTR_PARAMS) {
        const raw = params.get(key);
        if (typeof raw === 'string') {
            const trimmed = raw.trim();
            if (trimmed.length > 0) {
                result[key] = trimmed.slice(0, MAX_STR_LEN);
                hasAttr = true;
            }
        }
    }

    if (!hasAttr) {
        return null;
    }

    result.ts = Math.floor(nowMs);
    const cleanHost = String(host || '').trim();
    const cleanPath = String(pathname || '').split('?')[0].split('#')[0];
    result.landing = `${cleanHost}${cleanPath}`.slice(0, MAX_STR_LEN);
    return result;
}

function sanitizeFieldValue(val: unknown): { valid: true; value: WhAttrValue } | { valid: false } {
    if (val === null) {
        return { valid: true, value: null };
    }
    if (typeof val === 'number') {
        if (Number.isFinite(val)) {
            return { valid: true, value: val };
        }
        return { valid: false };
    }
    if (typeof val === 'string') {
        const trimmed = val.trim();
        if (trimmed.length > 0) {
            return { valid: true, value: trimmed.slice(0, MAX_STR_LEN) };
        }
        return { valid: false };
    }
    return { valid: false };
}

export function sanitizeAttr(input: unknown): WhAttribution | null {
    if (input === null || input === undefined) {
        return null;
    }

    let obj: Record<string, unknown> | null = null;

    if (typeof input === 'string') {
        const trimmed = input.trim();
        if (!trimmed) return null;

        let parsed: unknown = null;
        try {
            parsed = JSON.parse(trimmed);
        } catch {
            try {
                parsed = JSON.parse(decodeURIComponent(trimmed));
            } catch {
                return null;
            }
        }

        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            obj = parsed as Record<string, unknown>;
        } else {
            return null;
        }
    } else if (typeof input === 'object' && !Array.isArray(input)) {
        obj = input as Record<string, unknown>;
    } else {
        return null;
    }

    const result: WhAttribution = {};
    let hasAttr = false;

    for (const key of WH_ATTR_PARAMS) {
        const sanitized = sanitizeFieldValue(obj[key]);
        if (sanitized.valid) {
            result[key] = sanitized.value;
            if (sanitized.value !== null) {
                hasAttr = true;
            }
        }
    }

    if (!hasAttr) {
        return null;
    }

    const rawTs = obj.ts;
    if (typeof rawTs === 'number') {
        if (Number.isSafeInteger(rawTs) && rawTs > 0) {
            result.ts = rawTs;
        }
    } else if (typeof rawTs === 'string') {
        const trimmedTs = rawTs.trim();
        if (/^\d+$/.test(trimmedTs)) {
            const parsedTs = Number(trimmedTs);
            if (Number.isSafeInteger(parsedTs) && parsedTs > 0) {
                result.ts = parsedTs;
            }
        }
    }

    const sanitizedLanding = sanitizeFieldValue(obj.landing);
    if (sanitizedLanding.valid) {
        result.landing = sanitizedLanding.value;
    }

    return result;
}

export function readCookieValue(
    cookieHeader: string | null | undefined,
    name: string,
): string | null {
    if (!cookieHeader || !name) {
        return null;
    }

    const parts = cookieHeader.split(';');
    for (const part of parts) {
        const eqIdx = part.indexOf('=');
        if (eqIdx === -1) continue;
        const key = part.slice(0, eqIdx).trim();
        if (key === name) {
            return part.slice(eqIdx + 1).trim();
        }
    }

    return null;
}

export function serializeAttrCookie(
    obj: WhAttribution,
    hostname: string,
    protocol: string,
): string {
    const encoded = encodeURIComponent(JSON.stringify(obj));
    let cookie = `${COOKIE_NAME}=${encoded}; Path=/; Max-Age=${COOKIE_MAX_AGE}; SameSite=Lax`;

    const normalizedHost = (hostname || '').toLowerCase();
    if (
        normalizedHost === PROD_DOMAIN ||
        normalizedHost.endsWith(`.${PROD_DOMAIN}`)
    ) {
        cookie += `; Domain=.${PROD_DOMAIN}`;
    }

    if ((protocol || '').toLowerCase() === 'https:') {
        cookie += '; Secure';
    }

    return cookie;
}

export function captureWhAttr(
    win: WhWindowLike | undefined = typeof window !== 'undefined' ? window : undefined,
): WhAttribution | null {
    try {
        if (!win || !win.location) {
            return null;
        }

        const attr = buildAttrFromSearch(
            win.location.search || '',
            win.location.host || win.location.hostname || '',
            win.location.pathname || '',
        );

        if (!attr) {
            return null;
        }

        try {
            if (win.document) {
                win.document.cookie = serializeAttrCookie(
                    attr,
                    win.location.hostname || '',
                    win.location.protocol || '',
                );
            }
        } catch {
            // ignore cookie write errors
        }

        try {
            win.localStorage?.setItem(COOKIE_NAME, JSON.stringify(attr));
        } catch {
            // ignore storage write errors
        }

        return attr;
    } catch {
        return null;
    }
}

export function buildCheckoutExtensions(
    existing: Record<string, unknown> | undefined,
    attr: WhAttribution | null,
): Record<string, unknown> | undefined {
    if (!attr) {
        return existing;
    }
    return {
        ...(existing || {}),
        'wh-attribution': attr,
    };
}

export function resolveRequestAttr(
    cookieHeader: string | null | undefined,
    bodyValue: unknown,
): WhAttribution | null {
    const fromCookie = sanitizeAttr(readCookieValue(cookieHeader, COOKIE_NAME));
    if (fromCookie) {
        return fromCookie;
    }
    return sanitizeAttr(bodyValue);
}
