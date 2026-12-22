// node --test tests/review-tent-card.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const DIST_CLIENT = path.resolve(process.cwd(), 'dist/client');

const RUTAS_REVIEW = [
    { slug: 'review-unicentro', id: 'unicentro' },
    { slug: 'review-retiro', id: 'retiro' },
    { slug: 'review-santabarbara', id: 'santa_barbara' },
    { slug: 'review-palatino', id: 'palatino' },
];

function leerHtmlReview(slug) {
    const htmlPath = path.join(DIST_CLIENT, slug, 'index.html');
    assert.ok(fs.existsSync(htmlPath), `Falta el build de ${slug} en ${htmlPath}`);
    return fs.readFileSync(htmlPath, 'utf8');
}

function extraerScriptInline(html) {
    const match = html.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(match, 'No se encontró el script inline en el HTML generado');
    return match[1];
}

function ejecutarScriptReview(script, opts = {}) {
    const beacons = [];
    const fetches = [];
    const timeouts = [];
    const redirects = [];
    const dataLayer = [];
    let cookieStore = opts.cookie || '';

    const document = {
        title: opts.title || 'Deja tu reseña | Winston & Harry C.C. Unicentro',
        get cookie() {
            return cookieStore;
        },
        set cookie(val) {
            const pair = String(val).split(';')[0];
            cookieStore = cookieStore ? `${cookieStore}; ${pair}` : pair;
        },
    };

    const windowObj = {
        location: {
            href: opts.href || 'https://www.winstonandharrystore.com/review-unicentro',
            search: opts.search || '',
            replace(url) {
                redirects.push(url);
            },
        },
        dataLayer,
    };

    const navigatorObj =
        opts.hasSendBeacon === false
            ? {}
            : {
                  sendBeacon(url, body) {
                      beacons.push({ url, body });
                      return opts.sendBeaconResult !== undefined ? opts.sendBeaconResult : true;
                  },
              };

    const fetchFn = (url, init) => {
        fetches.push({ url, init });
        return Promise.resolve();
    };

    const setTimeoutFn = (fn, ms) => {
        timeouts.push({ fn, ms });
        return timeouts.length;
    };

    const context = vm.createContext({
        window: windowObj,
        document,
        navigator: navigatorObj,
        fetch: fetchFn,
        setTimeout: setTimeoutFn,
        URLSearchParams,
        Date,
        Math,
        Object,
        decodeURIComponent,
    });

    vm.runInContext(script, context);

    return {
        beacons,
        fetches,
        timeouts,
        redirects,
        dataLayer: windowObj.dataLayer,
        cookie: cookieStore,
    };
}

test('HTML generado en dist/client/review-* contiene envío directo a GA4, sendBeacon, fallback y retardo', () => {
    for (const { slug, id } of RUTAS_REVIEW) {
        const html = leerHtmlReview(slug);

        assert.match(html, /https:\/\/www\.google-analytics\.com\/g\/collect/);
        assert.match(html, /G-XTDEXLGJQZ/);
        assert.match(html, /postpurchase_tent_card_scan/);
        assert.match(html, /ep\.origen/);
        assert.match(html, /ep\.tienda_origen/);
        assert.match(html, /ep\.tienda/);
        assert.match(html, /ep\.destino/);
        assert.match(html, new RegExp(`"tienda":"${id}"`));
        assert.match(html, new RegExp(`"tienda_origen":"${id}"`));
        assert.match(html, /navigator\.sendBeacon/);
        assert.match(html, /keepalive:\s*true/);
        assert.match(html, /mode:\s*'no-cors'/);
        assert.match(html, /setTimeout\(ir,\s*400\)/);
        assert.match(html, /setTimeout\(ir,\s*2000\)/);
        assert.doesNotMatch(html, /eventCallback\s*:/);
        assert.match(html, /googletagmanager\.com\/gtm\.js\?id=GTM-NRK6FQ5N/);
        assert.match(html, /<noscript><meta http-equiv="refresh"/);
        assert.match(html, />Ir a Google<\/a>/);
    }
});

test('script de review-unicentro envía beacon a GA4 con cid/sid, debug_mode, dataLayer y retardo de 400 ms', () => {
    const html = leerHtmlReview('review-unicentro');
    const script = extraerScriptInline(html);

    const res = ejecutarScriptReview(script, {
        cookie: '_ga=GA1.2.123456789.1700000001; _ga_XTDEXLGJQZ=GS2.1.s1700009999$o1$g1$t1700010000',
        href: 'https://www.winstonandharrystore.com/review-unicentro?debug_mode=1',
        search: '?debug_mode=1',
    });

    assert.equal(res.beacons.length, 1);
    assert.equal(res.fetches.length, 0);

    const beaconUrl = new URL(res.beacons[0].url);
    assert.equal(beaconUrl.origin + beaconUrl.pathname, 'https://www.google-analytics.com/g/collect');
    assert.equal(beaconUrl.searchParams.get('v'), '2');
    assert.equal(beaconUrl.searchParams.get('tid'), 'G-XTDEXLGJQZ');
    assert.equal(beaconUrl.searchParams.get('en'), 'postpurchase_tent_card_scan');
    assert.equal(beaconUrl.searchParams.get('cid'), '123456789.1700000001');
    assert.equal(beaconUrl.searchParams.get('sid'), '1700009999');
    assert.equal(beaconUrl.searchParams.get('dl'), 'https://www.winstonandharrystore.com/review-unicentro?debug_mode=1');
    assert.equal(beaconUrl.searchParams.get('dt'), 'Deja tu reseña | Winston & Harry C.C. Unicentro');
    assert.equal(beaconUrl.searchParams.get('ep.origen'), 'tent_card');
    assert.equal(beaconUrl.searchParams.get('ep.tienda_origen'), 'unicentro');
    assert.equal(beaconUrl.searchParams.get('ep.tienda'), 'unicentro');
    assert.equal(beaconUrl.searchParams.get('ep.destino'), 'https://g.page/r/CUpXPMxMDYUWEBM/review');
    assert.equal(beaconUrl.searchParams.get('_dbg'), '1');

    // dataLayer recibe gtm.js y postpurchase_tent_card_scan sin eventCallback
    const dlEvent = res.dataLayer.find((e) => e.event === 'postpurchase_tent_card_scan');
    assert.ok(dlEvent);
    assert.equal(dlEvent.tienda, 'unicentro');
    assert.equal('eventCallback' in dlEvent, false);

    // Retardo de redirección entre 300-500 ms y respaldo duro 1500-2000 ms
    const delays = res.timeouts.map((t) => t.ms).sort((a, b) => a - b);
    assert.deepEqual(delays, [400, 2000]);

    // Ejecutar ambos timeouts solo redirige una vez
    res.timeouts.forEach((t) => t.fn());
    assert.deepEqual(res.redirects, ['https://g.page/r/CUpXPMxMDYUWEBM/review']);
});

test('script genera y guarda cookie _ga si no existe, soporta GS1 para sid y cae a fetch keepalive si sendBeacon falla', () => {
    const html = leerHtmlReview('review-santabarbara');
    const script = extraerScriptInline(html);

    const res = ejecutarScriptReview(script, {
        cookie: '_ga_XTDEXLGJQZ=GS1.1.1712345678.1.1.1712345679.0.0.0',
        href: 'https://www.winstonandharrystore.com/review-santabarbara',
        search: '',
        sendBeaconResult: false,
    });

    assert.equal(res.beacons.length, 1);
    assert.equal(res.fetches.length, 1);
    assert.equal(res.fetches[0].init.method, 'POST');
    assert.equal(res.fetches[0].init.keepalive, true);
    assert.equal(res.fetches[0].init.mode, 'no-cors');

    const fetchUrl = new URL(res.fetches[0].url);
    assert.equal(fetchUrl.searchParams.get('ep.tienda'), 'santa_barbara');
    assert.equal(fetchUrl.searchParams.get('ep.tienda_origen'), 'santa_barbara');
    assert.equal(fetchUrl.searchParams.get('sid'), '1712345678');
    assert.equal(fetchUrl.searchParams.has('_dbg'), false);

    const cid = fetchUrl.searchParams.get('cid');
    assert.match(cid, /^\d+\.\d+$/);
    assert.ok(res.cookie.includes(`_ga=GA1.1.${cid}`), `Cookie _ga esperada con cid=${cid}, recibida: ${res.cookie}`);
});
