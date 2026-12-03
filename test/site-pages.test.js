const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const fs = require('node:fs');
const vm = require('node:vm');
const app = require('../server');

const primaryPages = [['/', '/'], ['/index.html', '/'], ['/cors', '/cors'], ['/cors/playground', '/cors/playground'], ['/cors/errors', '/cors/errors']];
const guidePages = [
  ['/cors/no-access-control-allow-origin', 'No Access-Control-Allow-Origin header'],
  ['/cors/preflight-failed', 'CORS preflight / OPTIONS request failed'],
  ['/cors/works-locally-but-not-in-production', 'CORS works locally but fails in production'],
  ['/cors/blocked-by-cors-policy', 'Blocked by CORS policy']
];
const troubleshootingUrls = guidePages.map(([url]) => url);

const brandedPages = [...primaryPages, ['/contact', null], ['/docs', null], ...guidePages.map(([route]) => [route, route]), ['/missing-page', null, 404]];
for (const [route, active, status = 200] of brandedPages) {
  test(`${route} has the shared branding, navigation dropdown, and feedback footer`, async () => {
    const response = await request(app).get(route).expect(status);
    assert.match(response.text, /<a class="site-wordmark" href="\/" aria-label="AnotherExample\.com home">/);
    assert.match(response.text, /Another<span class="site-wordmark-accent">Example<\/span><span class="site-wordmark-domain">\.com<\/span>/);
    assert.match(response.text, /<span class="site-brand-tagline">The Second Origin<\/span>/);
    assert.match(response.text, /class="site-nav" aria-label="Main navigation"/);
    if (active) assert.ok(response.text.includes(`href="${active}" aria-current="page"`));
    for (const url of ['/', '/cors', '/cors/playground', '/cors/errors']) assert.ok(response.text.includes(`href="${url}"`));
    assert.match(response.text, /<details class="nav-dropdown"><summary>CORS Errors<\/summary>/);
    assert.match(response.text, /<nav class="nav-dropdown-menu" aria-label="CORS troubleshooting guides">/);
    assert.match(response.text, /<script src="\/nav-dropdown\.js"><\/script>/);
    for (const url of troubleshootingUrls) assert.ok(response.text.includes(`href="${url}"`));
    assert.doesNotMatch(response.text.match(/<nav class="site-nav"[\s\S]*?<\/nav><\/details><\/nav>/)[0], /href="\/contact"/);
    assert.match(response.text, /class="site-footer"><a href="\/contact">Contact AnotherExample/);
    assert.match(response.text, /<script src="\/page-feedback\.js(?:\?v=\d+)?"(?: data-feedback-path="\/404")? defer><\/script>/);
    assert.match(response.text, /<script src="\/analytics\.js" defer><\/script>/);
    assert.doesNotMatch(response.text, /googletagmanager\.com\/gtag\/js/);
  });
}

test('shared dropdown behavior is available as a public script', async () => {
  const response = await request(app).get('/nav-dropdown.js').expect(200);
  assert.match(response.headers['content-type'], /javascript/);
});

test('troubleshooting pages do not include legacy Related CORS guides panels', async () => {
  for (const route of troubleshootingUrls) {
    const {text} = await request(app).get(route).expect(200);
    assert.doesNotMatch(text, /<h2>Related CORS guides<\/h2>/);
  }
});
test('unknown URL returns branded HTML with 404 status and recovery links', async () => {
  const response = await request(app).get('/missing-page').expect(404);
  assert.match(response.text, /404 — Page not found/);
  assert.match(response.text, /href="\/cors"/);
  assert.doesNotMatch(response.text, /Cannot GET|aria-current/);
});
test('existing malformed JSON error handling is preserved', async () => {
  const response = await request(app).post('/api/echo').set('Content-Type', 'application/json').send('{').expect(400);
  assert.equal(response.body.error, 'Invalid JSON body.');
});

test('error page keeps compact input, local privacy note, and manual fallback', async () => {
  const {text} = await request(app).get('/cors/errors').expect(200);
  assert.match(text, /id="browserResult"\s+rows="3"\s+aria-describedby="errorPrivacy"/);
  assert.match(text, /Before you paste/);
  assert.match(text, /Remove anything private first\. Analysis stays local in your browser\./);
  assert.ok(text.indexOf('id="errorPrivacy"') < text.indexOf('<textarea'));
  assert.match(text, /id="explainBrowserResult"/);
  for (const script of ['/cors-diagnosis.js?v=3', '/cors-error-interpreter.js?v=3']) {
    assert.ok(text.includes(`src="${script}"`));
    await request(app).get(script).expect(200);
  }
});

test('troubleshooting dropdown lives in the shared navigation rather than page content', async () => {
  const {text} = await request(app).get('/cors/errors').expect(200);
  assert.doesNotMatch(text, /class="common-errors"|<summary>Common CORS errors<\/summary>/);
  const sharedNav = text.match(/<nav class="site-nav"[\s\S]*?<\/nav><\/details><\/nav>/)[0];
  for (const [url, label] of guidePages) {
    assert.ok(sharedNav.includes(`href="${url}">${label}</a>`));
    await request(app).get(url).expect(200);
  }
});

test('primary pages and guides use the same responsive page title treatment', async () => {
  for (const route of [...primaryPages.map(([route]) => route), ...guidePages.map(([route]) => route)]) {
    const {text} = await request(app).get(route).expect(200);
    assert.match(text, /<h1\b[^>]*\bclass="page-title"[^>]*>/);
  }
  const css = (await request(app).get('/site.css').expect(200)).text;
  assert.match(css, /\.page-title\{max-width:none;font-size:clamp\(1\.65rem,3\.2vw,2\.3rem\);line-height:1\.17/);
  for (const [, filename] of [
    ['/cors/no-access-control-allow-origin', 'cors-no-allow-origin.html'],
    ['/cors/preflight-failed', 'cors-preflight-failed.html'],
    ['/cors/works-locally-but-not-in-production', 'cors-works-locally-not-production.html'],
    ['/cors/blocked-by-cors-policy', 'cors-blocked-by-policy.html']
  ]) {
    const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'public', filename), 'utf8');
    assert.doesNotMatch(source, /guide-page \.page-title|max-width:900px/);
  }
});

test('missing Allow-Origin guide is reachable and routes into the tools', async () => {
  const {text} = await request(app).get('/cors/no-access-control-allow-origin').expect(200);
  assert.match(text, /No ‘Access-Control-Allow-Origin’ header is present/);
  assert.match(text, /href="\/cors"/);
  assert.match(text, /href="\/cors\/errors"/);
  assert.match(text, /href="\/cors\/playground"/);
  assert.match(text, /href="\/cors\/preflight-failed"/);
  assert.match(text, /href="\/cors\/works-locally-but-not-in-production"/);
  assert.match(text, /href="\/cors\/blocked-by-cors-policy"/);
  assert.match(text, /https:\/\/cors\.anotherexample\.com\/api\/cors\/open/);
});

test('preflight guide is reachable and demonstrates failing and successful OPTIONS responses', async () => {
  const {text} = await request(app).get('/cors/preflight-failed').expect(200);
  assert.match(text, /CORS preflight \/ OPTIONS request failed/);
  assert.match(text, /preflightStatus=403/);
  assert.match(text, /preflightStatus=204/);
  assert.match(text, /Access-Control-Allow-Methods/);
  assert.match(text, /Access-Control-Allow-Headers/);
  assert.match(text, /https:\/\/cors\.anotherexample\.com\/api\/cors\/lab/);
  assert.match(text, /href="\/cors"/);
  assert.match(text, /href="\/cors\/errors"/);
  assert.match(text, /href="\/cors\/playground"/);
  assert.match(text, /href="\/cors\/no-access-control-allow-origin"/);
  assert.match(text, /href="\/cors\/works-locally-but-not-in-production"/);
  assert.match(text, /href="\/cors\/blocked-by-cors-policy"/);
});

test('local-vs-production guide is reachable and links to related troubleshooting', async () => {
  const {text} = await request(app).get('/cors/works-locally-but-not-in-production').expect(200);
  assert.match(text, /CORS works locally but fails in production/);
  assert.match(text, /location\.origin/);
  assert.match(text, /allowOrigin=echo/);
  assert.match(text, /href="\/cors\/blocked-by-cors-policy"/);
  assert.match(text, /href="\/cors\/preflight-failed"/);
  assert.match(text, /href="\/cors\/no-access-control-allow-origin"/);
  assert.match(text, /https:\/\/cors\.anotherexample\.com\/api\/cors\/lab/);
});

test('blocked-by-policy guide is reachable and routes to specific CORS causes', async () => {
  const {text} = await request(app).get('/cors/blocked-by-cors-policy').expect(200);
  assert.match(text, /Blocked by CORS policy: what it means and what to check/);
  assert.match(text, /href="\/cors\/no-access-control-allow-origin"/);
  assert.match(text, /href="\/cors\/preflight-failed"/);
  assert.match(text, /href="\/cors\/works-locally-but-not-in-production"/);
  assert.match(text, /https:\/\/cors\.anotherexample\.com\/api\/cors\/open/);
  assert.match(text, /href="\/cors\/errors"/);
});

test('sitemap pages are served from public HTML with matching canonical URLs', async () => {
  const response = await request(app).get('/sitemap.xml').expect(200);
  assert.match(response.headers['content-type'], /xml/);
  const pageFiles = new Map([
    ['https://anotherexample.com/', 'index.html'],
    ['https://anotherexample.com/cors', 'cors.html'],
    ['https://anotherexample.com/cors/playground', 'cors-playground.html'],
    ['https://anotherexample.com/cors/errors', 'cors-errors.html'],
    ['https://anotherexample.com/cors/no-access-control-allow-origin', 'cors-no-allow-origin.html'],
    ['https://anotherexample.com/cors/preflight-failed', 'cors-preflight-failed.html'],
    ['https://anotherexample.com/cors/works-locally-but-not-in-production', 'cors-works-locally-not-production.html'],
    ['https://anotherexample.com/cors/blocked-by-cors-policy', 'cors-blocked-by-policy.html'],
    ['https://anotherexample.com/contact', 'contact.html'],
    ['https://anotherexample.com/docs', 'docs.html']
  ]);
  const sitemapUrls = [...response.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  assert.deepEqual(sitemapUrls, [...pageFiles.keys()]);

  for (const url of sitemapUrls) {
    const pathname = new URL(url).pathname;
    const filename = pageFiles.get(url);
    const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'public', filename), 'utf8');
    const servedPage = await request(app).get(pathname).expect('Content-Type', /html/).expect(200);
    assert.equal(servedPage.text, source, `${pathname} must serve public/${filename}`);

    const canonicalTags = servedPage.text.match(/<link\b[^>]*\brel=["']canonical["'][^>]*>/gi) || [];
    assert.equal(canonicalTags.length, 1, `${pathname} must contain exactly one canonical tag`);
    const href = canonicalTags[0].match(/\bhref=["']([^"']+)["']/i);
    assert.ok(href, `${pathname} canonical tag must have an href`);
    assert.equal(href[1], url);
    assert.doesNotMatch(href[1], /www\.anotherexample\.com/i);
  }
});

test('public pages include consistent Open Graph and Twitter sharing metadata', async () => {
  const routes = ['/', '/cors', '/cors/playground', '/cors/errors', ...troubleshootingUrls, '/contact'];

  for (const route of routes) {
    const {text} = await request(app).get(route).expect(200);
    const canonical = text.match(/<link\b[^>]*\brel=["']canonical["'][^>]*\bhref=["']([^"']+)["'][^>]*>/i);
    const ogUrl = text.match(/<meta\b[^>]*\bproperty=["']og:url["'][^>]*\bcontent=["']([^"']+)["'][^>]*>/i);

    assert.ok(canonical, `${route} needs a canonical URL`);
    assert.ok(ogUrl, `${route} needs an og:url`);
    assert.equal(ogUrl[1], canonical[1], `${route} og:url must match its canonical URL`);
    assert.match(text, /<meta\b[^>]*\bproperty=["']og:title["'][^>]*>/i);
    assert.match(text, /<meta\b[^>]*\bproperty=["']og:description["'][^>]*>/i);
    assert.match(text, /<meta\b[^>]*\bproperty=["']og:image["'][^>]*\bcontent=["']https:\/\/anotherexample\.com\/og-anotherexample\.png["'][^>]*>/i);
    assert.match(text, /<meta\b[^>]*\bname=["']twitter:card["'][^>]*\bcontent=["']summary_large_image["'][^>]*>/i);
    assert.match(text, /<meta\b[^>]*\bname=["']twitter:title["'][^>]*>/i);
    assert.match(text, /<meta\b[^>]*\bname=["']twitter:description["'][^>]*>/i);
    assert.match(text, /<meta\b[^>]*\bname=["']twitter:image["'][^>]*>/i);
  }

  const image = await request(app).get('/og-anotherexample.png').expect(200);
  assert.match(image.headers['content-type'], /image\/png/);
});

test('homepage accurately describes the echo endpoint privacy behavior', async () => {
  const {text} = await request(app).get('/').expect(200);
  assert.match(text, /Sensitive headers and client IP information are omitted\./);
  assert.doesNotMatch(text, /Returns method, headers, query parameters, body, IP, and timestamp\./);
});

test('robots.txt allows crawling and advertises the sitemap', async () => {
  const response = await request(app).get('/robots.txt').expect(200);
  assert.match(response.headers['content-type'], /text\/plain/);
  assert.match(response.text, /User-agent: \*/);
  assert.match(response.text, /Allow: \/(?:\r?\n|$)/);
  assert.match(response.text, /Sitemap: https:\/\/anotherexample\.com\/sitemap\.xml/);
});

test('debugger integrates the guided comparison and keeps the standalone error explainer', async () => {
  const debuggerPage = await request(app).get('/cors').expect(200);
  assert.match(debuggerPage.text, /href="\/cors\/errors"/);
  assert.match(debuggerPage.text, /Compare your request with a known-good control/);
  assert.match(debuggerPage.text, /Test B is configured to accept the same origin, method, headers, and credentials as your request/);
  assert.match(debuggerPage.text, /It will not correct broken code, malformed requests, or network problems/);
  assert.match(debuggerPage.text, /id="browserResult"/);
  assert.match(debuggerPage.text, /id="fixPanel"/);
  assert.match(debuggerPage.text, /data-stack="express"/);
  assert.match(debuggerPage.text, /data-stack="nginx"/);
  assert.match(debuggerPage.text, /data-stack="fastapi"/);
  const diagnosisScript = '/cors-diagnosis.js?v=3';
  const debuggerScript = '/cors-debugger.js?v=4';
  const diagnosisIndex = debuggerPage.text.indexOf(`src="${diagnosisScript}"`);
  assert.ok(diagnosisIndex >= 0 && diagnosisIndex < debuggerPage.text.indexOf(`src="${debuggerScript}"`));
  for (const script of [diagnosisScript, debuggerScript]) {
    await request(app).get(script).expect('Cache-Control', 'no-store').expect(200);
  }
  assert.match(debuggerPage.text, /class="outcome-failed">failed<\/b>/);
  assert.match(debuggerPage.text, /class="outcome-worked">worked<\/b>/);
  const outcomes = [...debuggerPage.text.matchAll(/class="outcome-button"/g)];
  assert.equal(outcomes.length, 4);
  for (const key of ['a-fail-b-work', 'both-work', 'both-fail', 'a-work-b-fail']) {
    assert.ok(debuggerPage.text.includes('aria-labelledby="' + key + '-title" aria-describedby="' + key + '-detail"'));
    assert.ok(debuggerPage.text.includes('<strong id="' + key + '-title">'));
    assert.ok(debuggerPage.text.includes('<span id="' + key + '-detail">'));
  }
  assert.doesNotMatch(debuggerPage.text, /id="allowOrigin"|id="preflight"|id="delay"/);
  for (const [step, target] of [[1, 'requestPanel'], [2, 'diagnostic'], [3, 'diagnosisPanel'], [4, 'fixPanel']]) {
    assert.ok(debuggerPage.text.includes(`href="#${target}" data-step-link="${step}"`));
  }
  assert.match(debuggerPage.text, /id="importComparison"/);
  assert.match(debuggerPage.text, /If a test failed, paste the red Console error in the next step/);
  assert.match(debuggerPage.text, /id="pasteGuidance"/);
  assert.match(debuggerPage.text, /id="recentTargetUrls"/);
  assert.match(debuggerPage.text, /id="clearSavedUrls"/);
  assert.equal((debuggerPage.text.match(/data-form-type="other"/g) || []).length, 2);
  for (const id of ['siteUrl', 'targetUrl', 'comparisonResult']) {
    assert.match(debuggerPage.text, new RegExp('id="' + id + '"[^>]*autocomplete="off"'));
  }
  for (const route of ['/']) {
    const page = await request(app).get(route).expect(200);
    assert.doesNotMatch(page.text, /Hi and Welcome/);
  }
});

test('shared styles explicitly cover visited links, hover, focus, and wrapping navigation', async () => {
  const {text} = await request(app).get('/site.css').expect(200);
  assert.match(text, /\.site-nav\{[^}]*flex-wrap:wrap/);
  assert.match(text, /\.nav-dropdown-menu\{[^}]*left:0;right:auto/);
  assert.match(text, /\.site-footer a:link,\.site-footer a:visited\{color:var\(--accent\)\}/);
  assert.match(text, /\.site-footer a:hover\{[^}]*color:var\(--text\)/);
  assert.match(text, /\.site-footer a:focus-visible\{[^}]*outline:2px solid var\(--accent\)/);
});


test('browser diagnosis distinguishes a missing ACAO header from an ambiguous origin rejection', () => {
  const parser = fs.readFileSync(require.resolve('../public/cors-diagnosis.js'), 'utf8');
  const diagnosis = message => vm.runInNewContext(parser + '\nfindBrowserDiagnosis(' + JSON.stringify(message) + ')', {URL});
  const explicit = diagnosis("Access to fetch at 'https://example.com/' from origin 'https://preview.example/' has been blocked by CORS policy: No 'Access-Control-Allow-Origin' header is present on the requested resource.");
  assert.equal(explicit.title, 'Missing Access-Control-Allow-Origin header');
  assert.match(explicit.explanation, /missing the Access-Control-Allow-Origin header/);
  const ambiguous = diagnosis("Access-Control-Allow-Origin: origin is not allowed by server");
  assert.equal(ambiguous.title, 'Origin not allowed by server');
  assert.doesNotMatch(ambiguous.explanation, /response is missing the/);
});


test('credentialed CORS diagnoses drive credentialed fix examples', () => {
  const debuggerSource = fs.readFileSync(require.resolve('../public/cors-debugger.js'), 'utf8');
  const debuggerMarkup = fs.readFileSync(require.resolve('../public/cors.html'), 'utf8');
  assert.match(debuggerSource, /\['credentials-wildcard', 'allow-credentials'\]\.includes\(diagnosis\?\.family\)/);
  assert.match(debuggerSource, /activeFixDiagnosis = diagnosis/);
  assert.match(debuggerSource, /const credentials = \$\('credentials'\)\.checked \|\|/);
  assert.match(debuggerMarkup, /id="fixContextNote"/);
});
