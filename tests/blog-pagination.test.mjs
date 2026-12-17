import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getBlogPageCanonical,
  getBlogPageNumbers,
  getBlogPagePath,
  parsePositivePage,
} from '../src/lib/blogPagination.ts';

test('parsePositivePage acepta solo enteros positivos válidos', () => {
  assert.equal(parsePositivePage('1'), 1);
  assert.equal(parsePositivePage('3'), 3);
  assert.equal(parsePositivePage('0'), null);
  assert.equal(parsePositivePage('-2'), null);
  assert.equal(parsePositivePage('abc'), null);
  assert.equal(parsePositivePage('2.5'), null);
  assert.equal(parsePositivePage(null), null);
});

test('getBlogPagePath genera /blog para página 1 y /blog/pagina/N para N >= 2', () => {
  assert.equal(getBlogPagePath(1), '/blog');
  assert.equal(getBlogPagePath(2), '/blog/pagina/2');
  assert.equal(getBlogPagePath(3), '/blog/pagina/3');
  assert.equal(getBlogPagePath(1, '42'), '/blog?categoria=42');
  assert.equal(getBlogPagePath(2, '42'), '/blog/pagina/2?categoria=42');
});

test('getBlogPageCanonical genera canonical absoluto con www', () => {
  assert.equal(getBlogPageCanonical(1), 'https://www.winstonandharrystore.com/blog');
  assert.equal(getBlogPageCanonical(2), 'https://www.winstonandharrystore.com/blog/pagina/2');
});

test('getBlogPageNumbers genera secuencia 1..N', () => {
  assert.deepEqual(getBlogPageNumbers(3), [1, 2, 3]);
  assert.deepEqual(getBlogPageNumbers(1), [1]);
});
