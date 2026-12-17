import test from 'node:test';
import assert from 'node:assert/strict';
import {
  stripInternalUtms,
  buildInternalClickPayload,
} from '../src/utils/gaInternalTracking.ts';

test('stripInternalUtms quita parámetros UTM en rutas relativas y preserva otros params y hash', () => {
  assert.equal(
    stripInternalUtms('/regalos-para-hombre?utm_source=cintillo&utm_medium=site&utm_campaign=navidad'),
    '/regalos-para-hombre'
  );
  assert.equal(
    stripInternalUtms('/regalos-para-hombre?campaigntab=precio-200&utm_source=home&utm_medium=site#favoritos-sticky'),
    '/regalos-para-hombre?campaigntab=precio-200#favoritos-sticky'
  );
  assert.equal(stripInternalUtms('/#tienda'), '/#tienda');
});

test('stripInternalUtms quita UTMs en URLs absolutas del dominio propio pero deja intactos enlaces externos', () => {
  assert.equal(
    stripInternalUtms('https://www.winstonandharrystore.com/sale?utm_source=home&utm_medium=site'),
    'https://www.winstonandharrystore.com/sale'
  );
  assert.equal(
    stripInternalUtms('https://wa.link/kdb622?utm_source=external'),
    'https://wa.link/kdb622?utm_source=external'
  );
});

test('buildInternalClickPayload genera payload sin PII para click_cintillo y click_banner_home', () => {
  assert.deepEqual(
    buildInternalClickPayload({
      event: 'click_cintillo',
      ubicacion: 'cintillo_navidad',
      texto: '  Lista de regalos de Navidad  ',
      destino: '/regalos-para-hombre?utm_source=cintillo',
    }),
    {
      event: 'click_cintillo',
      ubicacion: 'cintillo_navidad',
      texto: 'Lista de regalos de Navidad',
      destino: '/regalos-para-hombre',
    }
  );

  assert.deepEqual(
    buildInternalClickPayload({
      event: 'click_banner_home',
      ubicacion: 'home_split_left',
      texto: 'Zapatos de cuero',
      destino: '/categoria/zapatos-cuero-hombre',
    }),
    {
      event: 'click_banner_home',
      ubicacion: 'home_split_left',
      texto: 'Zapatos de cuero',
      destino: '/categoria/zapatos-cuero-hombre',
    }
  );
});

test('buildInternalClickPayload descarta eventos no permitidos', () => {
  assert.equal(
    buildInternalClickPayload({
      event: 'purchase',
      ubicacion: 'checkout',
      texto: 'x',
      destino: '/gracias',
    }),
    null
  );
});
