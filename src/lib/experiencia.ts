// Lógica pura de /experiencia: sin DOM, para poder probarla en tests/experiencia.test.mjs.

export interface DatosSuscripcion {
    correo: string;
    telefono: string;
    nombre: string;
    apellido: string;
    datos: boolean;
}

export interface Contexto {
    textoDatos: string;
    pageUri: string;
    pageName: string;
}

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TELEFONO = /^\+?[\d\s()-]{7,20}$/;

export const IDS_TIENDAS_EXPERIENCIA = ['unicentro', 'retiro', 'santa_barbara', 'palatino'] as const;
const UTM_EXPLICITO_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const;
const UTM_EVENTO_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'] as const;

/** Solo acepta qr/nfc; cualquier otro valor cuenta como acceso directo. */
export function normalizarOrigen(valor: string | null | undefined): 'qr' | 'nfc' | 'directo' {
    const limpio = (valor ?? '').trim().toLowerCase();
    return limpio === 'qr' || limpio === 'nfc' ? limpio : 'directo';
}

/** Tienda del QR/NFC: solo un `id` de TIENDAS; cualquier otro valor cuenta como ninguna. */
export function normalizarTiendaOrigen(valor: string | null | undefined, ids: readonly string[]): string {
    const limpio = (valor ?? '').trim().toLowerCase();
    return ids.includes(limpio) ? limpio : 'ninguna';
}

/**
 * Traduce ?origen=qr|nfc(&tienda=...) en /experiencia a UTMs estándar sin sobrescribir UTMs explícitos.
 * Devuelve el nuevo search ("?...") si aplica, o null si no debe modificarse.
 */
export function traducirExperienciaAUtms(
    pathname: string,
    search: string,
    idsTiendas: readonly string[] = IDS_TIENDAS_EXPERIENCIA,
): string | null {
    const pathLimpio = (pathname || '').split('?')[0].split('#')[0];
    if (pathLimpio !== '/experiencia' && pathLimpio !== '/experiencia/') {
        return null;
    }

    const params = new URLSearchParams(search || '');

    for (const key of UTM_EXPLICITO_KEYS) {
        const val = params.get(key);
        if (typeof val === 'string' && val.trim().length > 0) {
            return null;
        }
    }

    const origen = normalizarOrigen(params.get('origen'));
    if (origen === 'directo') {
        return null;
    }

    params.set('utm_source', 'tarjeta_caja');
    params.set('utm_medium', origen);
    params.set('utm_campaign', 'experiencia');

    const tienda = normalizarTiendaOrigen(params.get('tienda'), idsTiendas);
    if (tienda !== 'ninguna') {
        params.set('utm_content', tienda);
    }

    return `?${params.toString()}`;
}

/** Devuelve los UTMs para el evento experiencia_form_submit (desde la URL si ya existen, o calculados de la tarjeta). */
export function obtenerUtmsExperiencia(
    search: string,
    origen: 'qr' | 'nfc' | 'directo',
    tiendaOrigen: string,
    idsTiendas: readonly string[] = IDS_TIENDAS_EXPERIENCIA,
): Record<string, string> {
    const params = new URLSearchParams(search || '');
    const tieneUtmExplicito = UTM_EXPLICITO_KEYS.some((key) => {
        const val = params.get(key);
        return typeof val === 'string' && val.trim().length > 0;
    });

    if (tieneUtmExplicito) {
        const utms: Record<string, string> = {};
        for (const key of UTM_EVENTO_KEYS) {
            const val = params.get(key)?.trim();
            if (val) utms[key] = val;
        }
        return utms;
    }

    if (origen !== 'qr' && origen !== 'nfc') {
        return {};
    }

    const utms: Record<string, string> = {
        utm_source: 'tarjeta_caja',
        utm_medium: origen,
        utm_campaign: 'experiencia',
    };
    const tienda = normalizarTiendaOrigen(tiendaOrigen, idsTiendas);
    if (tienda !== 'ninguna') {
        utms.utm_content = tienda;
    }
    return utms;
}

/** Garantiza que pageUri en HubSpot incluya los UTMs traducidos de /experiencia si aplican. */
export function construirPageUriExperiencia(
    href: string,
    idsTiendas: readonly string[] = IDS_TIENDAS_EXPERIENCIA,
): string {
    try {
        const url = new URL(href);
        const searchTraducido = traducirExperienciaAUtms(url.pathname, url.search, idsTiendas);
        if (!searchTraducido) return href;
        url.search = searchTraducido;
        return url.toString();
    } catch {
        return href;
    }
}

export function validarSuscripcion(d: DatosSuscripcion): Record<string, string> {
    const errores: Record<string, string> = {};
    if (!CORREO.test(d.correo.trim())) errores.correo = 'Escribe un correo válido.';
    if (!TELEFONO.test(d.telefono.trim())) errores.telefono = 'Escribe un teléfono válido.';
    if (d.nombre.trim().length < 2) errores.nombre = 'Escribe tu nombre.';
    if (d.apellido.trim().length < 2) errores.apellido = 'Escribe tu apellido.';
    if (!d.datos) errores.datos = 'Necesitamos tu autorización para registrar tus datos.';
    return errores;
}

/** Mismos campos que envía la suscripción del footer. */
export function armarEnvioHubspot(d: DatosSuscripcion, c: Contexto) {
    const campos: [string, string][] = [
        ['email', d.correo.trim()],
        ['mobilephone', d.telefono.trim()],
        ['firstname', d.nombre.trim()],
        ['lastname', d.apellido.trim()],
    ];
    return {
        fields: campos.map(([name, value]) => ({ objectTypeId: '0-1', name, value })),
        context: { pageUri: c.pageUri, pageName: c.pageName },
        legalConsentOptions: {
            consent: { consentToProcess: true, text: c.textoDatos },
        },
    };
}

/** Traduce la respuesta de error de HubSpot a un mensaje sin datos técnicos. */
export function errorHubspot(cuerpo: any): { campo?: string; mensaje: string } {
    const errores = Array.isArray(cuerpo?.errors) ? cuerpo.errors : [];
    if (errores.some((e: any) => e?.errorType === 'INVALID_EMAIL' || e?.errorType === 'BLOCKED_EMAIL')) {
        return { campo: 'correo', mensaje: 'Revisa tu correo: no pudimos aceptarlo.' };
    }
    return { mensaje: 'No pudimos completar tu suscripción. Inténtalo de nuevo en unos minutos.' };
}
