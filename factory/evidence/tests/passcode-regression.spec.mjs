import { test, expect } from '../scripts/sandbox.mjs';
import { passcodeFor, uiLoginToPasscode, uiEnterPasscode } from './helpers.mjs';

// #3171 in the browser: a second window (own browser context) starts a login for the same email inside
// the passcode rate limit window and the user types the code from the first window's mail.
test('second window inside the rate limit: the first code is "not correct", no error page', async ({ browser, page, request }) => {
  await uiLoginToPasscode(page, 'retry@factory.local');
  const code = await passcodeFor(request, 'retry@factory.local');

  const second = await browser.newContext({ baseURL: process.env.APP_URL, serviceWorkers: 'block' });
  // The kit fences only the default context: the second window gets the same fence by hand.
  const blocked = [];
  await second.route('**/*', (route) => {
    const url = route.request().url();
    if (/^http:\/\/(web:8080|hanko:8000|elements)\//.test(url)) return route.continue();
    blocked.push(url);
    return route.abort('blockedbyclient');
  });
  const window2 = await second.newPage();
  await uiLoginToPasscode(window2, 'retry@factory.local');
  await expect(window2.getByText('Too many requests have been made.')).toBeVisible();
  await uiEnterPasscode(window2, code);
  await window2.getByRole('button', { name: 'Continue' }).click();
  await expect(window2.getByText('The passcode provided was not correct.')).toBeVisible();
  await expect(window2.getByRole('heading', { name: 'Enter passcode' })).toBeVisible();
  await expect(window2.getByText('A technical error has occurred.')).toHaveCount(0);
  await second.close();
  expect(blocked, 'requests of the second window that tried to leave the sandbox').toEqual([]);
});

test('normal passcode login still signs in', async ({ page, request }) => {
  await uiLoginToPasscode(page, 'single@factory.local');
  const code = await passcodeFor(request, 'single@factory.local');
  await uiEnterPasscode(page, code);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Enter passcode' })).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByText('A technical error has occurred.')).toHaveCount(0);
});
