const { expect, test } = require('@playwright/test');

const measurementId = 'G-5SFR35J7ME';
const production = 'https://anotherexample.com';
const target = 'https://test-target.example/private-path?token=example-private-value';

async function interceptRequests(page, origin, baseURL, { targetOutcome = 'readable', tagLoads = true } = {}) {
  const googleRequests = [];
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'www.googletagmanager.com') {
      googleRequests.push(url.searchParams.get('id'));
      if (!tagLoads) return route.abort();
      return route.fulfill({ contentType: 'application/javascript', body: '/* GA4 stub */' });
    }
    if (url.origin === 'https://test-target.example' || url.origin === 'https://cors.anotherexample.com') {
      if (url.origin === 'https://test-target.example' && targetOutcome === 'failed') return route.abort();
      return route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        json: { result: 'sample response content' },
      });
    }
    if (url.origin === origin) {
      const response = await route.fetch({ url: baseURL + url.pathname + url.search });
      return route.fulfill({ response });
    }
    return route.abort();
  });
  return googleRequests;
}

function events(page) {
  return page.evaluate(() => (window.dataLayer || [])
    .map(entry => Array.from(entry))
    .filter(([command]) => command === 'event'));
}

async function runComparison(page) {
  await page.locator('#target').fill(target);
  await page.getByRole('button', { name: 'Run comparison' }).click();
  await expect(page.locator('#run-status')).toContainText('Comparison complete');
}

for (const targetOutcome of ['readable', 'failed']) {
  test(`tracks a rendered ${targetOutcome} comparison once per run`, async ({ page, baseURL }) => {
    const requests = await interceptRequests(page, production, baseURL, { targetOutcome });
    await page.goto(production + '/cors/playground?source=private-value');
    await expect.poll(() => requests).toEqual([measurementId]);

    await page.locator('#target').fill('ftp://test-target.example/');
    await page.getByRole('button', { name: 'Run comparison' }).click();
    await expect(page.locator('#form-error')).toBeVisible();
    expect(await events(page)).toEqual([]);

    const event = ['event', 'playground_comparison_completed', {
      page_location: production + '/cors/playground',
      control_outcome: 'readable',
      target_outcome: targetOutcome,
    }];
    await runComparison(page);
    expect(await events(page)).toEqual([event]);
    await runComparison(page);
    expect(await events(page)).toEqual([event, event]);
  });
}

test('a timed-out comparison counts once and ignores overlapping submissions', async ({ page, baseURL }) => {
  await interceptRequests(page, production, baseURL);
  await page.clock.install();
  await page.goto(production + '/cors/playground');
  await page.evaluate(targetUrl => {
    const fetch = window.fetch;
    window.fetch = (url, options) => {
      if (url !== targetUrl) return fetch(url, options);
      return new Promise((_, reject) => {
        options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
      });
    };
  }, target);
  await page.locator('#target').fill(target);
  await page.getByRole('button', { name: 'Run comparison' }).click();
  await expect(page.locator('#results')).toHaveAttribute('aria-busy', 'true');
  await page.locator('#request-form').dispatchEvent('submit', { cancelable: true });
  expect(await events(page)).toEqual([]);

  await page.clock.fastForward(10_000);
  await expect(page.locator('#run-status')).toContainText('Comparison complete');
  expect(await events(page)).toEqual([
    ['event', 'playground_comparison_completed', {
      page_location: production + '/cors/playground',
      control_outcome: 'readable',
      target_outcome: 'timeout',
    }],
  ]);
});

for (const tag of ['missing', 'throwing']) {
  test(`a ${tag} analytics tag leaves the comparison intact`, async ({ page, baseURL }) => {
    await interceptRequests(page, production, baseURL, { tagLoads: false });
    await page.goto(production + '/cors/playground');
    await page.evaluate(behavior => {
      if (behavior === 'missing') {
        delete window.gtag;
      } else {
        window.gtag = () => { throw new Error('analytics unavailable'); };
      }
    }, tag);
    await runComparison(page);
    await expect(page.locator('#diagnosis')).toBeVisible();
  });
}

test('an undisplayable comparison emits no event', async ({ page, baseURL }) => {
  await interceptRequests(page, production, baseURL);
  await page.goto(production + '/cors/playground');
  await page.evaluate(() => document.getElementById('diagnosis').remove());
  await page.getByRole('button', { name: 'Run comparison' }).click();
  await expect(page.locator('#run-status')).toContainText('could not be displayed');
  expect(await events(page)).toEqual([]);
});

for (const [vote, hostname] of [['yes', 'anotherexample.com'], ['no', 'www.anotherexample.com']]) {
  test(`queues ${vote} feedback on ${hostname} and remembers the vote`, async ({ page, baseURL }) => {
    const origin = 'https://' + hostname;
    const requests = await interceptRequests(page, origin, baseURL, { tagLoads: vote === 'yes' });
    await page.goto(origin + '/?source=private-value');
    await expect.poll(() => requests).toEqual([measurementId]);
    await page.locator(`[data-feedback-vote="${vote}"]`).click();

    await expect(page.locator('.page-feedback-status')).toHaveText('Thanks for your feedback.');
    expect(await events(page)).toEqual([
      ['event', 'page_feedback_' + vote, { page_location: production + '/' }],
    ]);
    await page.reload();
    await expect(page.locator(`[data-feedback-vote="${vote}"]`)).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-feedback-vote]:not([aria-pressed="true"])').evaluate(button => button.click());
    expect(await events(page)).toEqual([]);
  });
}

test('feedback still works without local storage or analytics', async ({ page, baseURL }) => {
  await interceptRequests(page, production, baseURL, { tagLoads: false });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage unavailable', 'SecurityError'); },
    });
  });
  await page.goto(production + '/');
  await page.evaluate(() => { delete window.gtag; });
  await page.locator('[data-feedback-vote="yes"]').click();
  await expect(page.locator('.page-feedback-status')).toHaveText('Thanks for your feedback.');
  await expect(page.locator('[data-feedback-vote="yes"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await events(page)).toEqual([]);
});

for (const hostname of ['localhost', 'anotherexample-preview.vercel.app']) {
  test(`keeps analytics disabled on ${hostname}`, async ({ page, baseURL }) => {
    const origin = hostname === 'localhost' ? 'http://localhost:4173' : 'https://' + hostname;
    const requests = await interceptRequests(page, origin, baseURL);
    await page.goto(origin + '/cors/playground');
    expect(await page.evaluate(() => typeof window.gtag)).toBe('undefined');
    await page.evaluate(() => {
      window.dataLayer = [];
      window.gtag = (...args) => window.dataLayer.push(args);
    });
    await runComparison(page);
    await page.locator('[data-feedback-vote="yes"]').click();
    expect(requests).toEqual([]);
    expect(await events(page)).toEqual([]);
  });
}

test('homepage tagline is italic at desktop and mobile widths', async ({ page }) => {
  await page.goto('/');
  for (const width of [1200, 375]) {
    await page.setViewportSize({ width, height: 800 });
    const tagline = page.getByText("Sometimes one example isn't enough.");
    await expect(tagline).toBeVisible();
    await expect(tagline).toHaveCSS('font-style', 'italic');
    await expect(page.locator('.site-brand-tagline')).toHaveCSS('font-style', 'normal');
  }
});
