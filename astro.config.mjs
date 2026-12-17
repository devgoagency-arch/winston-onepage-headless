// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import vercel from '@astrojs/vercel';
import sitemap from '@astrojs/sitemap';
import partytown from '@astrojs/partytown';

import fs from "node:fs";
import path from "node:path";
import { EXCLUDED_SLUGS } from "./src/lib/menuCategories.ts";
import { GIFT_CARD_SLUG, isGiftCard } from "./src/lib/giftCard.ts";
import { BLOG_PER_PAGE } from "./src/lib/blogPagination.ts";
import {
  buildRedirectSourceSet,
  createSitemapFilter,
} from "./src/lib/sitemapFilter.ts";

const SITE_URL = 'https://www.winstonandharrystore.com';
const WP_URL = (process.env.PUBLIC_WP_URL || 'https://tienda.winstonandharrystore.com').replace(/\/$/, '');

const REDIRECTS = {
  // Black Days terminó el 1 dic 2026.
  '/black-days': { status: 302, destination: '/' },
  // /review-* (tent cards) ya no son redirects: ver src/pages/review-[tienda].astro, que mide y luego lleva a Google.
  '/categoria/reatascinturones': '/categoria/cinturones-reatas-cuero-hombre',
  '/categoria/billeteras': '/categoria/billeteras-cuero-hombre',
  '/categoria/limpieza': '/categoria/limpieza-cuidado-zapatos',
  '/productos/limpiador-en-seco': '/categoria/accesorios-hombre',
  '/regalos-dia-del-padre': '/',
  '/categoria/maletas-morrales-cuero': '/categoria/maletas-morrales-cuero-hombre',
  '/categoria/maletas-morrales-potafolios-cuero': '/categoria/maletas-morrales-cuero-hombre',
  '/categoria/maletas-de-cuero-para-viajar-hombre': '/categoria/maletas-viaje-cuero-hombre',
  '/categoria/portafolios-de-cuero-para-hombre': '/categoria/maletines-cuero-hombre',

  // Redirects Categorías Legacy (eliminadas)
  '/categoria/menos-de-200000': '/sale',
  '/categoria/menos-de-350000': '/sale',
  '/categoria/menos-de-499000': '/sale',
  '/categoria/mas-de-500000': '/sale',
  '/categoria/outlet-zapatos-ropa': '/sale',
  '/categoria/sin-categorizar': '/',
  '/categoria/ideas-regalo-hombre': '/',
  '/categoria/bono-regalo-hombre': '/',
  '/categoria/zapatos-maletas-cuero-hombre': '/categoria/zapatos-cuero-hombre',
  '/categoria/chaquetas-cuero-hombre': '/categoria/ropa-hombre-colombia',
  '/categoria/cinturones-cuero-hombre': '/categoria/cinturones',

  // Redirects Productos 404 Muertos a sus categorías superiores
  '/productos/collar-perro-trenzado': '/categoria/collares-cuero-perro',
  '/productos/collar-perro-cuero': '/categoria/collares-cuero-perro',
  '/productos/reata-670': '/categoria/cinturones',
  '/productos/reata-7586-04': '/categoria/cinturones',
  '/productos/portabilletes-rfid': '/categoria/billeteras-cuero-hombre',
  '/productos/wallet': '/categoria/billeteras-cuero-hombre',
  '/productos/clip-card-holder': '/categoria/billeteras-cuero-hombre',
  '/productos/crema-humectante': '/categoria/limpieza-cuidado-zapatos',
  '/productos/botas-chelsea-marron-winston': '/productos/bota-chelsea-marron',
  // El producto se llamaba "Norflok" (error de escritura); Google aún tiene indexada la URL vieja
  '/productos/norflok': '/productos/norfolk',
  '/productos/sueter-tejido-escalera-negro': '/categoria/sueteres-chalecos-hombre',
  '/productos/bono-de-regalo-2': '/',
  '/productos/producto': '/',
  '/productos/kit-animales': '/categoria/collares-cuero-perro',
  '/productos/kit-animales-2': '/categoria/collares-cuero-perro',
  '/productos/huntingdon': '/categoria/zapatos-cuero-hombre',
  '/productos/dorset': '/categoria/zapatos-cuero-hombre',
  '/productos/maicao': '/categoria/zapatos-cuero-hombre',
  '/productos/cumbria-ii': '/categoria/zapatos-cuero-hombre',
  '/productos/manchester': '/categoria/zapatos-cuero-hombre',
  '/productos/wiltshire': '/categoria/zapatos-cuero-hombre',
  '/productos/rutland': '/categoria/zapatos-cuero-hombre',
  '/productos/amberley': '/categoria/zapatos-cuero-hombre',
  '/productos/morral-viscount': '/categoria/maletas-morrales-cuero',
  '/productos/berkshire': '/categoria/zapatos-cuero-hombre',
  '/productos/ramsey': '/categoria/zapatos-cuero-hombre',
  '/productos/exester': '/categoria/zapatos-cuero-hombre',
  '/productos/cesar': '/categoria/zapatos-cuero-hombre',
};

const redirectSources = buildRedirectSourceSet(REDIRECTS);
const sitemapFilter = createSitemapFilter({
  redirectSources,
  giftCardSlug: GIFT_CARD_SLUG,
  excludedSlugs: EXCLUDED_SLUGS,
});

/** Obtiene todas las URLs de productos para el sitemap exclusivamente desde el snapshot commiteado (cero red) */
function getSnapshotProductPages() {
  const snapshotPath = path.join(process.cwd(), 'src', 'data', 'snapshot', 'products.json');
  if (!fs.existsSync(snapshotPath)) {
    throw new Error(
      `[Sitemap] Falta el snapshot de productos (${snapshotPath}). Ejecuta "npm run snapshot" antes del build.`
    );
  }
  const products = JSON.parse(fs.readFileSync(snapshotPath, 'utf-8'));
  if (!Array.isArray(products) || products.length === 0) {
    throw new Error('[Sitemap] El snapshot src/data/snapshot/products.json está vacío.');
  }

  const allUrls = [];
  for (const p of products) {
    if (isGiftCard(p)) continue;
    if (p && p.slug && typeof p.slug === 'string') {
      const cleanSlug = p.slug.trim();
      if (cleanSlug && !cleanSlug.includes('undefined') && !cleanSlug.includes('null') && !cleanSlug.includes('[object')) {
        const url = `${SITE_URL}/productos/${cleanSlug}`;
        if (sitemapFilter(url)) {
          allUrls.push(url);
        }
      }
    }
  }
  return allUrls;
}

/**
 * Obtiene las URLs del blog (/blog, /blog/pagina/N y /blog/<slug>) porque las rutas del blog
 * son SSR (prerender = false) y @astrojs/sitemap no las descubre automáticamente.
 * Consulta WordPress REST API en build y cae al snapshot cms.json si no hay red.
 */
async function getBlogSitemapPages() {
  const slugs = [];
  let fetchedFromWp = false;

  try {
    let page = 1;
    let totalPages = 1;
    while (page <= totalPages) {
      const res = await fetch(
        `${WP_URL}/wp-json/wp/v2/posts?per_page=100&page=${page}&status=publish&_fields=slug`,
        { signal: AbortSignal.timeout(10000) }
      );
      if (!res.ok) break;
      const batch = await res.json();
      if (!Array.isArray(batch)) break;
      for (const post of batch) {
        if (post && typeof post.slug === 'string' && post.slug.trim()) {
          slugs.push(post.slug.trim());
        }
      }
      totalPages = Number(res.headers.get('X-WP-TotalPages') || 1);
      fetchedFromWp = true;
      page += 1;
    }
  } catch (err) {
    console.warn('[Sitemap] No se pudieron consultar posts del blog desde WP, usando fallback snapshot:', err?.message || err);
  }

  if (!fetchedFromWp) {
    try {
      const cmsPath = path.join(process.cwd(), 'src', 'data', 'snapshot', 'cms.json');
      if (fs.existsSync(cmsPath)) {
        const cms = JSON.parse(fs.readFileSync(cmsPath, 'utf-8'));
        if (Array.isArray(cms?.blogPosts)) {
          for (const post of cms.blogPosts) {
            if (post && typeof post.slug === 'string' && post.slug.trim()) {
              slugs.push(post.slug.trim());
            }
          }
        }
      }
    } catch {
      // Fallback silencioso
    }
  }

  const uniqueSlugs = [...new Set(slugs)];
  const totalBlogPages = Math.max(1, Math.ceil(uniqueSlugs.length / BLOG_PER_PAGE));

  const urls = [`${SITE_URL}/blog`];
  for (let p = 2; p <= totalBlogPages; p += 1) {
    urls.push(`${SITE_URL}/blog/pagina/${p}`);
  }
  for (const slug of uniqueSlugs) {
    urls.push(`${SITE_URL}/blog/${slug}`);
  }

  return urls.filter(sitemapFilter);
}

const productPages = getSnapshotProductPages();
const blogPages = await getBlogSitemapPages();

const allSitemapPages = [
  ...productPages,
  ...blogPages,
  `${SITE_URL}/sale`,
].filter(sitemapFilter);

// Set para evitar duplicados en el sitemap durante el proceso de generación
const seenUrls = new Set();

export default defineConfig({
  // Dominio maestro estricto para evitar canibalización y alinear los canonicals y sitemaps
  site: SITE_URL,
  integrations: [
    react(),
    sitemap({
      customPages: allSitemapPages,
      serialize(item) {
        if (!item || !item.url || typeof item.url !== 'string') return undefined;
        if (item.url.includes('undefined') || item.url.includes('null') || item.url.includes('[object')) return undefined;
        if (item.url.includes('?')) return undefined;

        // Transformación y consolidación de dominio
        if (item.url.includes('tienda.winstonandharrystore.com')) {
          item.url = item.url.replace('tienda.winstonandharrystore.com', 'www.winstonandharrystore.com');
        }

        // Si por alguna razón Astro intenta generar URLs sin www, las forzamos
        if (item.url.startsWith('https://winstonandharrystore.com')) {
          item.url = item.url.replace('https://winstonandharrystore.com', 'https://www.winstonandharrystore.com');
        }

        if (item.url.includes('/product/')) {
          item.url = item.url.replace('/product/', '/productos/');
        }
        if (item.url.includes('/product-category/')) {
          item.url = item.url.replace('/product-category/', '/categoria/');
        }

        if (item.url !== `${SITE_URL}/` && item.url !== SITE_URL && item.url.endsWith('/')) {
          item.url = item.url.slice(0, -1);
        }

        if (!sitemapFilter(item.url)) return undefined;

        if (seenUrls.has(item.url)) return undefined;
        seenUrls.add(item.url);

        return item;
      },
      filter: sitemapFilter,
    }),
    partytown({
      config: {
        forward: [] // Meta Pixel corre en hilo principal (is:inline), no necesita forwarding
      }
    })
  ],
  redirects: REDIRECTS,
  output: 'static',
  adapter: vercel({
    maxDuration: 300
  }),
  security: {
    checkOrigin: false
  },
  trailingSlash: 'never',
  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'hover'
  },
  image: {
    domains: ["winstonandharrystore.com", "staging.winstonandharrystore.com", "tienda.winstonandharrystore.com"],
    remotePatterns: [{ protocol: 'https', hostname: 'tienda.winstonandharrystore.com' }]
  },
  vite: {
    server: {
      watch: {
        ignored: ['**/public/data/build-cache/**', '**/public/data/catalog/**']
      }
    }
  }
});
