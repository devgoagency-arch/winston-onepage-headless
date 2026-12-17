import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BIO_LINKS,
  BIO_SOCIALS,
  BIO_SUBTITLE,
  BIO_UTM_MEDIUM,
  BIO_UTM_SOURCE,
  buildLinkUrl,
} from '../src/lib/links.ts';

test('BIO_LINKS mantiene orden, textos y subtítulo oficiales de Linktree', () => {
  assert.equal(BIO_SUBTITLE, '100% Hechos a Mano 100% Colombianos');
  assert.deepEqual(
    BIO_LINKS.map((l) => l.label),
    [
      'Regalos de Navidad para Hombre',
      '2x1 en Suéteres Tejidos Escalera',
      'Compra Online con Envío GRATIS',
      'Contáctanos por WhatsApp',
      'Sale · Últimas Piezas',
      'Tiendas en Bogotá',
    ]
  );
});

test('buildLinkUrl agrega UTMs de bio (instagram/bio) a todos los enlaces de tienda', () => {
  const storeLinks = BIO_LINKS.filter((l) => l.isStoreLink);
  assert.equal(storeLinks.length, 5);

  for (const link of storeLinks) {
    const built = new URL(buildLinkUrl(link));
    assert.equal(built.origin, 'https://www.winstonandharrystore.com');
    assert.equal(built.searchParams.get('utm_source'), BIO_UTM_SOURCE);
    assert.equal(built.searchParams.get('utm_medium'), BIO_UTM_MEDIUM);
    assert.equal(built.searchParams.get('utm_campaign'), link.utmCampaign);
    assert.equal(built.searchParams.get('utm_content'), link.utmContent);
  }
});

test('buildLinkUrl deja WhatsApp y enlaces externos sin UTMs ni alteraciones', () => {
  const wa = BIO_LINKS.find((l) => l.id === 'whatsapp');
  assert.ok(wa);
  assert.equal(wa.isStoreLink, false);
  assert.equal(buildLinkUrl(wa), 'https://wa.link/kdb622');
});

test('BIO_SOCIALS conserva las 5 redes oficiales intactas y sin UTMs', () => {
  assert.deepEqual(
    BIO_SOCIALS.map((s) => s.href),
    [
      'https://www.facebook.com/winstonandharrystore/',
      'https://instagram.com/winstonandharrystore',
      'https://tiktok.com/@winstonandharrystore',
      'https://www.youtube.com/@winstonandharrystore',
      'mailto:info@winstonandharrystore.com',
    ]
  );
  for (const social of BIO_SOCIALS) {
    assert.equal(social.href.includes('utm_'), false);
  }
});
