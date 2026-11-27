import path from 'node:path';
import fs from 'node:fs/promises';
import { test, expect, MOCK_URL } from '../scripts/sandbox.mjs';
import { createProofSession, highlightLocator, highlightAndClick, humanType } from '../scripts/proof-helpers.mjs';
import { apiLoginToPasscode, apiVerifyPasscode, passcodeFor, mailCount, waitForElementsReady } from './helpers.mjs';

// Proof for teamhanko/hanko#3171: with a strict passcode rate limit, a second login flow for the same
// email gets no passcode. Typing the first flow's code there must say "not correct" (before the fix:
// error page, HTTP 500 technical_error). Flow A stands for another tab or device; the video records one page,
// so flow A runs through the flow API (said in the step titles), flow B is the browser.

const OUT_DIR = process.env.EVIDENCE_OUT || path.resolve('./artifacts');
const SCREENSHOT_DIR = path.join(OUT_DIR, 'screenshots');
const EMAIL = 'proof@factory.local';

test.beforeAll(async () => {
  await fs.mkdir(SCREENSHOT_DIR, { recursive: true });
});

test('Level 1 focused proof (#3171): a rate-limited second login answers "passcode not correct"', async ({ page, request }) => {
  const TOTAL_STEPS = 4;
  const session = createProofSession(page, { outDir: OUT_DIR, screenshotDir: SCREENSHOT_DIR });

  // Flow A (another tab, through the flow API): passcode sent, mail in Mailpit.
  const flowA = await apiLoginToPasscode(request, EMAIL);
  expect(flowA.status).toBe(200);
  expect(flowA.flow.name).toBe('passcode_confirmation');
  const code = await passcodeFor(request, EMAIL);

  await page.goto(`${MOCK_URL}/`);
  const mailRow = page.getByText(EMAIL).first();
  await expect(mailRow).toBeVisible();
  session.markReady();

  // Step 1/4: the first tab's passcode mail
  await session.beginStep(1, TOTAL_STEPS, 'Flow A (other tab, via API): passcode mail in Mailpit');
  await highlightLocator(page, mailRow);
  await session.finishStep({
    screenshotFile: '01-first-passcode-mail.png',
    assertion: `Login flow A (standing for another tab, driven through the flow API) reached passcode_confirmation; Mailpit holds its passcode mail to ${EMAIL}`,
  });

  // Step 2/4: this tab starts a second login inside the limit
  await page.goto('/');
  const emailInput = page.getByLabel('Email');
  await waitForElementsReady(page);
  await session.beginStep(2, TOTAL_STEPS, 'Flow B (this browser), same email: rate limited');
  await humanType(page, emailInput, EMAIL);
  await highlightAndClick(page, page.getByRole('button', { name: 'Continue' }));
  await expect(page.getByRole('heading', { name: 'Enter passcode' })).toBeVisible();
  const limitNotice = page.getByText('Too many requests have been made.');
  await expect(limitNotice).toBeVisible();
  await highlightLocator(page, limitNotice);
  await session.finishStep({
    screenshotFile: '02-rate-limited-second-login.png',
    assertion: 'Flow B shows "Enter passcode" with "Too many requests have been made." (the passcode rate limit refused a second mail)',
  });

  // Step 3/4: the first mail's code in the second flow
  await session.beginStep(3, TOTAL_STEPS, 'Flow B, code from flow A\'s mail: "not correct", no error page');
  // The sixth digit submits the code.
  for (let i = 0; i < 6; i++) await humanType(page, page.getByLabel(`passcode-digit-${i + 1}`), code[i]);
  const invalid = page.getByText('The passcode provided was not correct.');
  await expect(invalid).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Enter passcode' })).toBeVisible();
  await expect(page.getByText('A technical error has occurred.')).toHaveCount(0);
  await highlightLocator(page, invalid);
  await session.finishStep({
    screenshotFile: '03-passcode-not-correct.png',
    assertion: 'Flow B stays on "Enter passcode" with "The passcode provided was not correct." (before the fix: error page, HTTP 500 technical_error)',
  });

  // Step 4/4: flow A signs in with its code (API); Mailpit still shows one mail
  const verifiedA = await apiVerifyPasscode(request, flowA.flow, code);
  expect(verifiedA.status).toBe(200);
  expect(verifiedA.flow.name).toBe('success');
  expect(await mailCount(request)).toBe(1);
  await page.goto(`${MOCK_URL}/`);
  const counter = page.getByText('1-1 of 1');
  await expect(counter).toBeVisible();
  await session.beginStep(4, TOTAL_STEPS, 'Flow A (API) signs in: HTTP 200 success; 1 mail in total');
  await highlightLocator(page, page.getByText(EMAIL).first());
  await highlightLocator(page, counter);
  await session.finishStep({
    screenshotFile: '04-flow-a-success-one-mail.png',
    assertion: 'Flow A verified its code through the flow API: HTTP 200, state success (not visible in the browser: API assertion). Mailpit shows "1-1 of 1": no second passcode was sent',
    holdEndMs: 2200,
  });

  await session.saveMetadata();
});
