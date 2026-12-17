export const BLOG_PER_PAGE = 12;
export const BLOG_BASE_URL = 'https://www.winstonandharrystore.com';

/**
 * Parsea un parámetro de página estricto (solo dígitos positivos).
 * Devuelve null si no es un entero positivo válido.
 */
export function parsePositivePage(raw: string | null | undefined): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const num = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(num) || num < 1) return null;
  return num;
}

/**
 * Construye la ruta limpia de paginación del blog:
 * - página 1 -> /blog
 * - página N >= 2 -> /blog/pagina/N
 * Preserva filtro de categoría si está presente.
 */
export function getBlogPagePath(page: number, categoryId?: string): string {
  const safePage = Number.isFinite(page) && page >= 2 ? Math.floor(page) : 1;
  const base = safePage === 1 ? '/blog' : `/blog/pagina/${safePage}`;
  const cleanCat = (categoryId || '').trim();
  return cleanCat ? `${base}?categoria=${encodeURIComponent(cleanCat)}` : base;
}

/**
 * Construye la URL canónica absoluta de una página del blog.
 */
export function getBlogPageCanonical(page: number): string {
  const safePage = Number.isFinite(page) && page >= 2 ? Math.floor(page) : 1;
  return safePage === 1
    ? `${BLOG_BASE_URL}/blog`
    : `${BLOG_BASE_URL}/blog/pagina/${safePage}`;
}

/**
 * Genera el arreglo [1, 2, ..., totalPages] para los enlaces numéricos de paginación.
 */
export function getBlogPageNumbers(totalPages: number): number[] {
  const count = Math.max(1, Math.floor(totalPages || 1));
  return Array.from({ length: count }, (_, i) => i + 1);
}
