import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRedirectSourceSet,
  createSitemapFilter,
  normalizeSitemapPath,
} from '../src/lib/sitemapFilter.ts';

const REDIRECTS_SAMPLE = {
  '/black-days': { status: 302, destination: '/' },
  '/productos/limpiador-en-seco': '/categoria/accesorios-hombre',
  '/productos/collar-perro-trenzado': '/categoria/collares-cuero-perro',
  '/productos/collar-perro-cuero': '/categoria/collares-cuero-perro',
  '/productos/reata-670': '/categoria/cinturones',
  '/productos/reata-7586-04': '/categoria/cinturones',
  '/productos/portabilletes-rfid': '/categoria/billeteras-cuero-hombre',
  '/productos/wallet': '/categoria/billeteras-cuero-hombre',
  '/productos/clip-card-holder': '/categoria/billeteras-cuero-hombre',
  '/productos/crema-humectante': '/categoria/limpieza-cuidado-zapatos',
};

const filter = createSitemapFilter({
  redirectSources: buildRedirectSourceSet(REDIRECTS_SAMPLE),
  giftCardSlug: 'bono-de-regalo',
  excludedSlugs: ['sin-categorizar'],
});

test('normalizeSitemapPath normaliza URLs absolutas y rutas relativas sin trailing slash', () => {
  assert.equal(normalizeSitemapPath('https://www.winstonandharrystore.com/'), '/');
  assert.equal(normalizeSitemapPath('https://www.winstonandharrystore.com/blog/'), '/blog');
  assert.equal(normalizeSitemapPath('/productos/wallet/'), '/productos/wallet');
});

test('sitemapFilter excluye /review-*, /gracias y páginas internas no indexables', () => {
  const excluded = [
    'https://www.winstonandharrystore.com/review-unicentro',
    'https://www.winstonandharrystore.com/review-retiro',
    'https://www.winstonandharrystore.com/review-santabarbara',
    'https://www.winstonandharrystore.com/review-palatino',
    'https://www.winstonandharrystore.com/gracias',
    'https://www.winstonandharrystore.com/carrito',
    'https://www.winstonandharrystore.com/checkout',
    'https://www.winstonandharrystore.com/mi-cuenta',
    'https://www.winstonandharrystore.com/mi-cuenta/pedidos',
    'https://www.winstonandharrystore.com/lista-de-deseos',
    'https://www.winstonandharrystore.com/buscar',
    'https://www.winstonandharrystore.com/look',
    'https://www.winstonandharrystore.com/look/armar',
    'https://www.winstonandharrystore.com/api/products',
    'https://www.winstonandharrystore.com/bono/tarjeta',
    'https://www.winstonandharrystore.com/productos/bono-de-regalo',
  ];

  for (const url of excluded) {
    assert.equal(filter(url), false, `Debió excluir ${url}`);
  }
});

test('sitemapFilter excluye todos los orígenes de redirect (incluidos los 9 slugs de productos)', () => {
  for (const sourcePath of Object.keys(REDIRECTS_SAMPLE)) {
    const url = `https://www.winstonandharrystore.com${sourcePath}`;
    assert.equal(filter(url), false, `Debió excluir origen de redirect ${url}`);
  }
});

test('sitemapFilter incluye blog, paginación de blog, /links y productos válidos', () => {
  const included = [
    'https://www.winstonandharrystore.com/',
    'https://www.winstonandharrystore.com/blog',
    'https://www.winstonandharrystore.com/blog/pagina/2',
    'https://www.winstonandharrystore.com/blog/zapatos-blancos-para-hombre-como-usarlos-sin-cometer-errores',
    'https://www.winstonandharrystore.com/links',
    'https://www.winstonandharrystore.com/productos/norfolk',
    'https://www.winstonandharrystore.com/blog/mejor-look-hombre',
    'https://www.winstonandharrystore.com/categoria/zapatos-cuero-hombre',
  ];

  for (const url of included) {
    assert.equal(filter(url), true, `Debió incluir ${url}`);
  }
});
