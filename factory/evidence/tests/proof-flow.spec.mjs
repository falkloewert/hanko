import path from 'node:path';
import fs from 'node:fs/promises';
import { test, expect, MOCK_URL } from '../scripts/sandbox.mjs';
import { createProofSession, highlightLocator, highlightAndClick, humanType } from '../scripts/proof-helpers.mjs';
import { apiLoginToPasscode, apiVerifyPasscode, passcodeFor, mailCount } from './helpers.mjs';

// Proof for teamhanko/hanko#3171: with a strict passcode rate limit, a second login flow for the same
// email gets no passcode. Typing the first flow's code there must say "not correct" (before the fix:
// error page, HTTP 500 technical_error). The first flow (another tab, driven through the API) still signs in.

const OUT_DIR = process.env.EVIDENCE_OUT || path.resolve('./artifacts');
const SCREENSHOT_DIR = path.join(OUT_DIR, 'screenshots');
const EMAIL = 'proof@factory.local';

test.beforeAll(async () => {
  await fs.mkdir(SCREENSHOT_DIR, { recursive: true });
});

test('Level 1 focused proof (#3171): a rate-limited second login answers "passcode not correct"', async ({ page, request }) => {
  const TOTAL_STEPS = 4;
  const session = createProofSession(page, { outDir: OUT_DIR, screenshotDir: SCREENSHOT_DIR });

  // Flow A, as in another tab: passcode sent, mail in Mailpit.
  const flowA = await apiLoginToPasscode(request, EMAIL);
  expect(flowA.status).toBe(200);
  expect(flowA.flow.name).toBe('passcode_confirmation');
  const code = await passcodeFor(request, EMAIL);

  await page.goto(`${MOCK_URL}/`);
  const mailRow = page.getByText(EMAIL).first();
  await expect(mailRow).toBeVisible();
  session.markReady();

  // Step 1/4: the first tab's passcode mail
  await session.beginStep(1, TOTAL_STEPS, 'First tab: passcode mail sent (Mailpit)');
  await highlightLocator(page, mailRow);
  await session.finishStep({
    screenshotFile: '01-first-passcode-mail.png',
    assertion: `Login flow A (another tab, through the API) reached passcode_confirmation; Mailpit holds its passcode mail to ${EMAIL}`,
  });

  // Step 2/4: this tab starts a second login inside the limit
  await page.goto('/');
  const emailInput = page.getByLabel('Email');
  await expect(emailInput).toBeVisible();
  await session.beginStep(2, TOTAL_STEPS, 'Second login, same email: rate limited');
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
  await session.beginStep(3, TOTAL_STEPS, 'Code from the first mail: "not correct", no error page');
  for (let i = 0; i < 6; i++) await humanType(page, page.getByLabel(`passcode-digit-${i + 1}`), code[i]);
  await highlightAndClick(page, page.getByRole('button', { name: 'Continue' }));
  const invalid = page.getByText('The passcode provided was not correct.');
  await expect(invalid).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Enter passcode' })).toBeVisible();
  await expect(page.getByText('A technical error has occurred.')).toHaveCount(0);
  await highlightLocator(page, invalid);
  await session.finishStep({
    screenshotFile: '03-passcode-not-correct.png',
    assertion: 'Flow B stays on "Enter passcode" with "The passcode provided was not correct." (before the fix: error page, HTTP 500 technical_error)',
  });

  // Step 4/4: the first flow signs in with its code; still only one mail
  const verifiedA = await apiVerifyPasscode(request, flowA.flow, code);
  expect(verifiedA.status).toBe(200);
  expect(verifiedA.flow.name).toBe('success');
  expect(await mailCount(request)).toBe(1);
  await page.goto(`${MOCK_URL}/`);
  await expect(page.getByText(EMAIL).first()).toBeVisible();
  await session.beginStep(4, TOTAL_STEPS, 'First tab signs in with its code; one mail in total');
  await highlightLocator(page, page.getByText(EMAIL).first());
  await session.finishStep({
    screenshotFile: '04-first-flow-signed-in.png',
    assertion: 'Flow A verified its code: HTTP 200, state success. Mailpit still holds exactly 1 passcode mail (no second code was sent)',
    holdEndMs: 2200,
  });

  await session.saveMetadata();
});
