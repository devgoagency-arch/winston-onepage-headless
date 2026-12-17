// node --test tests/wh-attribution.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WH_ATTR_PARAMS,
  buildAttrFromSearch,
  sanitizeAttr,
  readCookieValue,
  serializeAttrCookie,
  captureWhAttr,
  buildCheckoutExtensions,
  resolveRequestAttr,
} from '../src/utils/whAttribution.ts';

function createFakeWindow({ search = '', host, pathname = '/', hostname = 'www.winstonandharrystore.com', protocol = 'https:', initialCookie = '', initialStorage = {} } = {}) {
  const storageMap = new Map(Object.entries(initialStorage));
  let cookieValue = initialCookie;
  let cookieWriteCount = 0;
  let storageSetCount = 0;

  return {
    location: { search, host: host ?? hostname, pathname, hostname, protocol },
    document: {
      get cookie() {
        return cookieValue;
      },
      set cookie(val) {
        cookieValue = val;
        cookieWriteCount += 1;
      },
    },
    localStorage: {
      getItem(k) {
        return storageMap.has(k) ? storageMap.get(k) : null;
      },
      setItem(k, v) {
        storageMap.set(k, String(v));
        storageSetCount += 1;
      },
    },
    _stats() {
      return { cookieValue, cookieWriteCount, storageSetCount, storage: Object.fromEntries(storageMap) };
    },
  };
}

test('WH_ATTR_PARAMS contiene exactamente los 8 parámetros de atribución esperados', () => {
  assert.deepEqual(
    [...WH_ATTR_PARAMS],
    ['gclid', 'gbraid', 'wbraid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'],
  );
});

test('buildAttrFromSearch con gclid + utm crea objeto solo con claves presentes, ts en ms y landing host+path sin query', () => {
  const nowMs = 1734400000999;
  const attr = buildAttrFromSearch(
    '?gclid=  Cj0KCQjw123  &utm_source=google&utm_campaign=zapatos_invierno&ignored=foo&utm_term=   ',
    'www.winstonandharrystore.com',
    '/productos/oxford-negro?extra=1',
    nowMs,
  );

  assert.deepEqual(attr, {
    gclid: 'Cj0KCQjw123',
    utm_source: 'google',
    utm_campaign: 'zapatos_invierno',
    ts: 1734400000999,
    landing: 'www.winstonandharrystore.com/productos/oxford-negro',
  });
  assert.equal('ignored' in attr, false);
  assert.equal('utm_term' in attr, false);
});

test('buildAttrFromSearch sin parámetros de atribución devuelve null', () => {
  assert.equal(buildAttrFromSearch('', 'www.winstonandharrystore.com', '/'), null);
  assert.equal(buildAttrFromSearch('?fbclid=abc&page=2', 'www.winstonandharrystore.com', '/tienda'), null);
  assert.equal(buildAttrFromSearch('?gclid=%20%20&utm_source=', 'www.winstonandharrystore.com', '/tienda'), null);
});

test('buildAttrFromSearch y sanitizeAttr recortan valores y landing a 255 caracteres', () => {
  const longVal = 'a'.repeat(300);
  const longPath = '/' + 'p'.repeat(300);
  const built = buildAttrFromSearch(
    `?gclid=${longVal}&utm_content=${longVal}`,
    'www.winstonandharrystore.com',
    longPath,
    1700000000000,
  );

  assert.equal(built.gclid.length, 255);
  assert.equal(built.utm_content.length, 255);
  assert.equal(built.landing.length, 255);

  const sanitized = sanitizeAttr({
    gbraid: 'b'.repeat(400),
    landing: 'www.winstonandharrystore.com/' + 'x'.repeat(400),
    ts: 1700000000000,
  });
  assert.equal(sanitized.gbraid.length, 255);
  assert.equal(sanitized.landing.length, 255);
});

test('captureWhAttr sin parámetros NO sobrescribe cookie ni localStorage previos', () => {
  const prevCookie = 'wh_attr=%7B%22gclid%22%3A%22prev123%22%7D; Path=/';
  const prevStorage = JSON.stringify({ gclid: 'prev123', ts: 1700000000, landing: '/inicio' });
  const win = createFakeWindow({
    search: '?page=2&sort=price',
    pathname: '/categoria/zapatos',
    initialCookie: prevCookie,
    initialStorage: { wh_attr: prevStorage },
  });

  const res = captureWhAttr(win);
  const stats = win._stats();

  assert.equal(res, null);
  assert.equal(stats.cookieWriteCount, 0);
  assert.equal(stats.storageSetCount, 0);
  assert.equal(stats.cookieValue, prevCookie);
  assert.equal(stats.storage.wh_attr, prevStorage);
});

test('captureWhAttr con parámetros reemplaza el objeto completo en cookie y localStorage', () => {
  const prevStorage = JSON.stringify({ gclid: 'old_click', utm_source: 'old_source', ts: 1600000000, landing: '/old' });
  const win = createFakeWindow({
    search: '?wbraid=new_wbraid&utm_medium=cpc',
    pathname: '/coleccion/botas',
    hostname: 'www.winstonandharrystore.com',
    protocol: 'https:',
    initialCookie: 'wh_attr=old',
    initialStorage: { wh_attr: prevStorage },
  });

  const res = captureWhAttr(win);
  const stats = win._stats();

  assert.ok(res);
  assert.equal(stats.cookieWriteCount, 1);
  assert.equal(stats.storageSetCount, 1);

  const stored = JSON.parse(stats.storage.wh_attr);
  assert.equal(stored.wbraid, 'new_wbraid');
  assert.equal(stored.utm_medium, 'cpc');
  assert.equal(stored.landing, 'www.winstonandharrystore.com/coleccion/botas');
  assert.equal('gclid' in stored, false);
  assert.equal('utm_source' in stored, false);
  assert.equal(Number.isInteger(stored.ts) && stored.ts > 1_000_000_000_000, true);

  assert.match(stats.cookieValue, /^wh_attr=/);
  assert.match(stats.cookieValue, /Domain=\.winstonandharrystore\.com/);
  assert.match(stats.cookieValue, /; Secure$/);
});

test('sanitizeAttr descarta claves no permitidas, ts inválido, conserva número y null, y acepta JSON plano y URI-encoded', () => {
  const cleaned = sanitizeAttr({
    gclid: '  click_1  ',
    utm_source: 'google',
    utm_campaign: 2026,
    utm_term: null,
    utm_content: true,
    wbraid: Infinity,
    fbclid: 'not_allowed',
    extra: 'evil',
    ts: 123.45,
    landing: 'www.winstonandharrystore.com/zapatos',
  });
  assert.deepEqual(cleaned, {
    gclid: 'click_1',
    utm_source: 'google',
    utm_campaign: 2026,
    utm_term: null,
    landing: 'www.winstonandharrystore.com/zapatos',
  });
  assert.equal('ts' in cleaned, false);
  assert.equal('utm_content' in cleaned, false);
  assert.equal('wbraid' in cleaned, false);
  assert.equal('fbclid' in cleaned, false);
  assert.equal('extra' in cleaned, false);

  // ts como string numérico entero positivo en ms sí se convierte a número
  const withStringTs = sanitizeAttr({ gbraid: 'gb_1', ts: '1734400000123', landing: null });
  assert.deepEqual(withStringTs, { gbraid: 'gb_1', ts: 1734400000123, landing: null });

  // ts <= 0, null o no entero en string se descarta
  assert.equal('ts' in sanitizeAttr({ gbraid: 'gb_1', ts: 0 }), false);
  assert.equal('ts' in sanitizeAttr({ gbraid: 'gb_1', ts: -10 }), false);
  assert.equal('ts' in sanitizeAttr({ gbraid: 'gb_1', ts: null }), false);
  assert.equal('ts' in sanitizeAttr({ gbraid: 'gb_1', ts: '123.45' }), false);
  assert.equal('ts' in sanitizeAttr({ gbraid: 'gb_1', ts: 'abc' }), false);

  // Sin ninguno de los 8 parámetros de atribución con valor no nulo -> null
  assert.equal(sanitizeAttr({ ts: 1734400000000, landing: 'www.winstonandharrystore.com/' }), null);
  assert.equal(sanitizeAttr({ gclid: null, utm_source: null, ts: 1734400000000 }), null);
  assert.equal(sanitizeAttr({ fbclid: 'only_fb' }), null);
  assert.equal(sanitizeAttr('not-json'), null);
  assert.equal(sanitizeAttr(null), null);

  // String JSON URI-encoded
  const payload = {
    gclid: 'enc_123',
    utm_campaign: 'promo',
    utm_medium: null,
    ts: 1734400000000,
    landing: 'www.winstonandharrystore.com/promo',
    hack: 'x',
  };
  const uriEncoded = encodeURIComponent(JSON.stringify(payload));
  assert.deepEqual(sanitizeAttr(uriEncoded), {
    gclid: 'enc_123',
    utm_campaign: 'promo',
    utm_medium: null,
    ts: 1734400000000,
    landing: 'www.winstonandharrystore.com/promo',
  });
});

test('readCookieValue extrae el valor exacto de una cookie en un header Cookie', () => {
  const header = 'foo=bar; wh_attr=%7B%22gclid%22%3A%22xyz%22%7D; other=1=2';
  assert.equal(readCookieValue(header, 'wh_attr'), '%7B%22gclid%22%3A%22xyz%22%7D');
  assert.equal(readCookieValue(header, 'foo'), 'bar');
  assert.equal(readCookieValue(header, 'other'), '1=2');
  assert.equal(readCookieValue(header, 'missing'), null);
  assert.equal(readCookieValue(null, 'wh_attr'), null);
  assert.equal(readCookieValue(undefined, 'wh_attr'), null);
});

test('serializeAttrCookie incluye Domain y Secure en producción y los omite en http://localhost', () => {
  const attr = { gclid: 'abc123', ts: 1734400000, landing: '/' };

  const prodSub = serializeAttrCookie(attr, 'www.winstonandharrystore.com', 'https:');
  assert.equal(
    prodSub,
    `wh_attr=${encodeURIComponent(JSON.stringify(attr))}; Path=/; Max-Age=7776000; SameSite=Lax; Domain=.winstonandharrystore.com; Secure`,
  );
  assert.equal(prodSub.includes('HttpOnly'), false);

  const prodApex = serializeAttrCookie(attr, 'winstonandharrystore.com', 'https:');
  assert.match(prodApex, /; Domain=\.winstonandharrystore\.com; Secure$/);

  const local = serializeAttrCookie(attr, 'localhost', 'http:');
  assert.equal(
    local,
    `wh_attr=${encodeURIComponent(JSON.stringify(attr))}; Path=/; Max-Age=7776000; SameSite=Lax`,
  );
  assert.equal(local.includes('Domain='), false);
  assert.equal(local.includes('Secure'), false);
  assert.equal(local.includes('HttpOnly'), false);
});

test('buildCheckoutExtensions arma extensions["wh-attribution"] y conserva extensiones existentes', () => {
  const attr = { gclid: 'g_1', ts: 1734400000, landing: '/' };
  const existing = { 'other-plugin': { flag: true } };

  assert.equal(buildCheckoutExtensions(undefined, null), undefined);
  assert.equal(buildCheckoutExtensions(existing, null), existing);

  assert.deepEqual(buildCheckoutExtensions(undefined, attr), {
    'wh-attribution': attr,
  });

  const merged = buildCheckoutExtensions(existing, attr);
  assert.deepEqual(merged, {
    'other-plugin': { flag: true },
    'wh-attribution': attr,
  });
  // No muta existing
  assert.equal('wh-attribution' in existing, false);
});

test('resolveRequestAttr prioriza la cookie wh_attr y cae al body cuando no hay cookie válida', () => {
  const cookieObj = { gclid: 'from_cookie', ts: 1734400001, landing: '/cookie' };
  const bodyObj = { gclid: 'from_body', utm_source: 'google', ts: 1734400002, landing: '/body' };
  const cookieHeader = `session=1; wh_attr=${encodeURIComponent(JSON.stringify(cookieObj))}`;

  assert.deepEqual(resolveRequestAttr(cookieHeader, bodyObj), cookieObj);
  assert.deepEqual(resolveRequestAttr('session=1', bodyObj), bodyObj);
  assert.deepEqual(resolveRequestAttr('wh_attr=corrupt_json', bodyObj), bodyObj);
  assert.equal(resolveRequestAttr(null, null), null);
  assert.equal(resolveRequestAttr('wh_attr=%7B%22ts%22%3A123%7D', { foo: 'bar' }), null);
});
