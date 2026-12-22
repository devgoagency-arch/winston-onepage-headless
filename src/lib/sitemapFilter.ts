/**
 * Normaliza una URL absoluta o ruta relativa a su pathname sin trailing slash
 * (excepto "/" que se conserva como "/").
 */
export function normalizeSitemapPath(urlOrPath: string): string {
  if (!urlOrPath || typeof urlOrPath !== 'string') return '';
  let pathname = urlOrPath.trim();
  try {
    if (/^https?:\/\//i.test(pathname)) {
      pathname = new URL(pathname).pathname;
    } else {
      pathname = pathname.split(/[?#]/)[0];
    }
  } catch {
    pathname = pathname.split(/[?#]/)[0];
  }
  if (!pathname.startsWith('/')) {
    pathname = `/${pathname}`;
  }
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }
  return pathname;
}

/**
 * Construye un Set de pathnames normalizados a partir de la tabla de redirects
 * de astro.config.mjs, para garantizar que ningún origen de redirect entre al sitemap.
 */
export function buildRedirectSourceSet(
  redirects: Record<string, unknown>
): Set<string> {
  const sources = new Set<string>();
  for (const key of Object.keys(redirects || {})) {
    const normalized = normalizeSitemapPath(key);
    if (normalized) sources.add(normalized);
  }
  return sources;
}

export interface SitemapFilterOptions {
  redirectSources: ReadonlySet<string>;
  giftCardSlug: string;
  excludedSlugs?: readonly string[];
}

/**
 * Crea el filtro de URLs del sitemap.
 * Excluye páginas internas no indexables (/review-*, /gracias, /carrito, /checkout,
 * /mi-cuenta*, /lista-de-deseos, /buscar, /api, /bono/tarjeta, etc.) y cualquier
 * ruta que sea origen de un redirect definido en astro.config.mjs.
 */
export function createSitemapFilter({
  redirectSources,
  giftCardSlug,
  excludedSlugs = [],
}: SitemapFilterOptions): (page: string) => boolean {
  const excludedPatterns = [
    '/wp-json/',
    '/wp-admin/',
    '/wp-content/',
    '/xmlrpc',
    '/api',
    '/carrito',
    '/checkout',
    '/cart/',
    '/mi-cuenta',
    '/my-account/',
    '/login',
    '/lost-password',
    '/edit-account',
    '/recuperar-password',
    '/lista-de-deseos',
    '/404',
    '/gracias',
    '/experiencia',
    '/buscar',
    '/tienda',
    '/look',
    '/review-',
    '/bono/tarjeta',
    'uncategorized',
    'sin-categorizar',
    '/productos/test',
    `/productos/${giftCardSlug}`,
    ...excludedSlugs.map((slug) => `/${slug}`),
  ];

  return (page: string): boolean => {
    if (!page || typeof page !== 'string') return false;
    if (
      page.includes('undefined') ||
      page.includes('null') ||
      page.includes('[object')
    ) {
      return false;
    }
    if (page.includes('?')) return false;

    const normalizedPath = normalizeSitemapPath(page);
    if (!normalizedPath) return false;

    if (redirectSources.has(normalizedPath)) {
      return false;
    }

    if (
      excludedPatterns.some((pattern) => {
        if (pattern === '/api' || pattern === '/look') {
          return normalizedPath === pattern || normalizedPath.startsWith(`${pattern}/`);
        }
        return normalizedPath.includes(pattern) || page.includes(pattern);
      })
    ) {
      return false;
    }

    return true;
  };
}
