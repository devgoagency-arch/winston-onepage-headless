const INTERNAL_HOSTS = new Set([
  'winstonandharrystore.com',
  'www.winstonandharrystore.com',
  'tienda.winstonandharrystore.com',
]);

const UTM_PARAMS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
] as const;

export type InternalClickEventName = 'click_cintillo' | 'click_banner_home';

export interface InternalClickPayload {
  event: InternalClickEventName;
  ubicacion: string;
  texto: string;
  destino: string;
}

const ALLOWED_EVENTS = new Set<string>(['click_cintillo', 'click_banner_home']);

/**
 * Elimina parámetros UTM de enlaces internos (rutas relativas o dominio propio)
 * preservando otros query params (p. ej. campaigntab) y hashes.
 * Deja intactos los enlaces externos.
 */
export function stripInternalUtms(href: string): string {
  if (!href || typeof href !== 'string') return href;
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('mailto:') || trimmed.startsWith('tel:')) {
    return trimmed;
  }

  const isRelative = trimmed.startsWith('/');
  try {
    const base = 'https://www.winstonandharrystore.com';
    const parsed = new URL(trimmed, base);

    if (!isRelative && !INTERNAL_HOSTS.has(parsed.hostname.toLowerCase())) {
      return trimmed;
    }

    let changed = false;
    for (const key of UTM_PARAMS) {
      if (parsed.searchParams.has(key)) {
        parsed.searchParams.delete(key);
        changed = true;
      }
    }

    if (!changed) return trimmed;

    if (isRelative) {
      const search = parsed.searchParams.toString();
      return `${parsed.pathname}${search ? `?${search}` : ''}${parsed.hash}`;
    }
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

/**
 * Construye un payload limpio y sin PII para eventos internos de GA4 (dataLayer.push).
 */
export function buildInternalClickPayload(input: {
  event?: string | null;
  ubicacion?: string | null;
  texto?: string | null;
  destino?: string | null;
}): InternalClickPayload | null {
  const eventName = (input.event || '').trim();
  if (!ALLOWED_EVENTS.has(eventName)) return null;

  const clean = (value: string | null | undefined, max = 160) =>
    (value || '').replace(/\s+/g, ' ').trim().slice(0, max);

  return {
    event: eventName as InternalClickEventName,
    ubicacion: clean(input.ubicacion, 80),
    texto: clean(input.texto, 120),
    destino: stripInternalUtms(clean(input.destino, 255)),
  };
}
