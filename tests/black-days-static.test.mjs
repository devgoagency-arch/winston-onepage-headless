// node --test tests/black-days-static.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// Permite importar src/lib/snapshot.ts con imports relativos sin extensión y JSON del snapshot
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !path.extname(specifier) &&
      context.parentURL
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const tsCandidate = path.resolve(parentDir, specifier + '.ts');
      if (existsSync(tsCandidate)) {
        return { url: pathToFileURL(tsCandidate).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith('.json')) {
      const raw = readFileSync(fileURLToPath(url), 'utf8');
      return {
        format: 'module',
        source: `export default ${raw};`,
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

const {
  getSnapshotAllProducts,
  getSnapshotProductsByCategory,
  getSnapshotProductBySlug,
  toLightweightProduct,
} = await import('../src/lib/snapshot.ts');
const {
  BLACK_DAYS_TAB_IDS,
  buildBlackDaysSalePool,
  orderBlackDays,
  toMinimalBlackDaysProduct,
} = await import('../src/lib/blackDays.ts');
const { getFromPrice } = await import('../src/lib/variationPricing.ts');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BLACK_DAYS_DIR = path.join(ROOT, 'public', 'data', 'black-days');

// Asegura que los JSON estáticos estén generados desde el snapshot actual antes de validar
execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'prepare-from-snapshot.mjs')], {
  cwd: ROOT,
  stdio: 'pipe',
});

function loadTabFromDisk(tabId) {
  const manifestPath = path.join(BLACK_DAYS_DIR, 'manifest.json');
  assert.equal(existsSync(manifestPath), true, 'Debe existir public/data/black-days/manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const files = manifest[tabId];
  assert.ok(Array.isArray(files) && files.length > 0, `Manifest debe listar archivos para la pestaña ${tabId}`);

  const items = [];
  for (const file of files) {
    const filePath = path.join(BLACK_DAYS_DIR, file);
    assert.equal(existsSync(filePath), true, `Debe existir ${file}`);
    const raw = readFileSync(filePath, 'utf8');
    assert.ok(
      Buffer.byteLength(raw, 'utf8') <= 150 * 1024,
      `${file} excede 150 KB sin comprimir (${Buffer.byteLength(raw, 'utf8')} bytes)`
    );
    assert.equal(raw.includes('variation_images_map'), false, `${file} no debe incluir variation_images_map`);
    const parsed = JSON.parse(raw);
    assert.ok(Array.isArray(parsed), `${file} debe contener un arreglo JSON`);
    items.push(...parsed);
  }
  return items;
}

test('cada pestaña Black Days existe en JSON mínimo, <=150 KB por chunk y sin variation_images_map ni variations', () => {
  for (const tabId of BLACK_DAYS_TAB_IDS) {
    const items = loadTabFromDisk(tabId);
    assert.ok(items.length > 0, `La pestaña ${tabId} debe tener productos`);

    for (const p of items) {
      assert.equal(typeof p.id, 'number');
      assert.equal(typeof p.name, 'string');
      assert.equal(typeof p.slug, 'string');
      assert.equal(typeof p.type, 'string');
      assert.equal(typeof p.on_sale, 'boolean');
      assert.equal(typeof p.stock_status, 'string');
      assert.ok(p.prices && typeof p.prices.price === 'string' && typeof p.prices.regular_price === 'string');
      assert.ok(p.prices.currency_symbol, `Falta currency_symbol en ${p.slug}`);
      assert.ok(Array.isArray(p.images) && p.images.length <= 2, `${p.slug} debe tener máximo 2 imágenes`);
      assert.ok(Array.isArray(p.categories));
      assert.ok(Array.isArray(p.tags));
      for (const tag of p.tags) {
        assert.deepEqual(Object.keys(tag), ['id'], `Tag en ${p.slug} debe tener solo id`);
      }
      assert.equal('variation_images_map' in p, false, `${p.slug} no debe tener variation_images_map`);
      assert.equal('variations' in p, false, `${p.slug} no debe tener variations`);
      assert.equal('description' in p, false, `${p.slug} no debe tener description`);
      assert.equal('short_description' in p, false, `${p.slug} no debe tener short_description`);
    }
  }

  // Zapatos (63) debe contener todas las páginas (>100 productos)
  const shoes = loadTabFromDisk('63');
  assert.ok(shoes.length > 100, `Se esperaban >100 zapatos en la pestaña 63, encontrados: ${shoes.length}`);
});

function collectAllPages(fetchPage) {
  const seen = new Set();
  const out = [];
  for (let page = 1; ; page++) {
    const chunk = fetchPage(page);
    if (!Array.isArray(chunk) || chunk.length === 0) break;
    for (const p of chunk) {
      if (!p || seen.has(p.id)) continue;
      seen.add(p.id);
      out.push(p);
    }
    if (chunk.length < 100) break;
  }
  return out;
}

test('para cada pestaña el orden de slugs de los JSON coincide exactamente con snapshot.ts (popularity/desc) + orderBlackDays', () => {
  const baseListsByTab = {
    '63': collectAllPages((page) => getSnapshotProductsByCategory('63', 100, page, 'popularity', 'desc')),
    '126': collectAllPages((page) => getSnapshotProductsByCategory('126', 100, page, 'popularity', 'desc')),
    '190': collectAllPages((page) => getSnapshotProductsByCategory('190', 100, page, 'popularity', 'desc')),
    '249': collectAllPages((page) => getSnapshotProductsByCategory('249', 100, page, 'popularity', 'desc')),
    '955': collectAllPages((page) => getSnapshotProductsByCategory('955', 100, page, 'popularity', 'desc')),
    'all': collectAllPages((page) => getSnapshotAllProducts(100, page, 'popularity', 'desc')),
    'sale': collectAllPages((page) => getSnapshotAllProducts(100, page, 'popularity', 'desc', true)),
  };

  const expectedByTab = {
    sale: orderBlackDays(buildBlackDaysSalePool(baseListsByTab)),
    all: orderBlackDays(baseListsByTab.all),
    '63': orderBlackDays(baseListsByTab['63']),
    '126': orderBlackDays(baseListsByTab['126']),
    '190': orderBlackDays(baseListsByTab['190']),
    '249': orderBlackDays(baseListsByTab['249']),
    '955': orderBlackDays(baseListsByTab['955']),
  };

  for (const tabId of BLACK_DAYS_TAB_IDS) {
    const fromJson = loadTabFromDisk(tabId);
    const expected = expectedByTab[tabId];
    assert.deepEqual(
      fromJson.map((p) => p.slug),
      expected.map((p) => p.slug),
      `El orden de slugs en la pestaña ${tabId} debe coincidir con snapshot.ts (popularity/desc) + orderBlackDays`
    );
  }

  // Los primeros 12 productos de sale JSON coinciden exactamente con el HTML inicial de black-days.astro
  const saleFromJson = loadTabFromDisk('sale');
  const expectedFirst12 = expectedByTab.sale.slice(0, 12).map(toMinimalBlackDaysProduct);
  assert.deepEqual(
    saleFromJson.slice(0, 12),
    expectedFirst12,
    'Los primeros 12 productos de sale JSON deben coincidir exactamente con el HTML inicial'
  );

  // Verificación de humo: Norfolk aparece entre los primeros de 'sale' y de '63' (Zapatos)
  const shoesFromJson = loadTabFromDisk('63');
  assert.ok(
    saleFromJson.slice(0, 12).some((p) => p.slug.includes('norfolk')),
    'Norfolk debe aparecer entre los primeros 12 de sale'
  );
  assert.ok(
    shoesFromJson.slice(0, 12).some((p) => p.slug.includes('norfolk')),
    'Norfolk debe aparecer entre los primeros 12 de 63 (Zapatos)'
  );
});

test('precios "desde" de Southampton y Barnet coinciden con toLightweightProduct/getFromPrice de snapshot.ts', () => {
  const saleItems = loadTabFromDisk('sale');
  const shoesItems = loadTabFromDisk('63');
  const allItems = loadTabFromDisk('all');

  for (const slug of ['southampton', 'barnet']) {
    const raw = getSnapshotProductBySlug(slug);
    assert.ok(raw, `Debe existir ${slug} en el snapshot`);

    const expectedLw = toLightweightProduct(raw);
    const expectedFrom = getFromPrice(raw);

    assert.equal(Number(expectedLw.prices.price), Math.round(expectedFrom.price));
    assert.equal(
      Number(expectedLw.prices.regular_price),
      Math.round(expectedFrom.regular > 0 ? expectedFrom.regular : expectedFrom.price)
    );

    for (const [tabName, list] of [
      ['sale', saleItems],
      ['63', shoesItems],
      ['all', allItems],
    ]) {
      const found = list.find((p) => p.slug === slug);
      assert.ok(found, `${slug} debe aparecer en la pestaña ${tabName}`);
      assert.equal(found.prices.price, expectedLw.prices.price, `${slug} price en ${tabName}`);
      assert.equal(found.prices.regular_price, expectedLw.prices.regular_price, `${slug} regular_price en ${tabName}`);
      assert.equal(found.prices.sale_price, expectedLw.prices.sale_price, `${slug} sale_price en ${tabName}`);
      assert.equal(found.on_sale, expectedLw.on_sale, `${slug} on_sale en ${tabName}`);
      assert.deepEqual(found.sizes_in_stock, expectedLw.sizes_in_stock, `${slug} sizes_in_stock en ${tabName}`);
      assert.deepEqual(found.colors_in_stock, expectedLw.colors_in_stock, `${slug} colors_in_stock en ${tabName}`);
    }
  }
});
