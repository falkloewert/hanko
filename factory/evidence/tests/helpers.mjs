import { expect, MOCK_URL } from '../scripts/sandbox.mjs';

// Hanko public API as the browser in the sandbox sees it; Mailpit (MOCK_URL) catches every passcode mail.
export const HANKO_URL = 'http://hanko:8000';

const NO_WEBAUTHN = {
  webauthn_available: false,
  webauthn_conditional_mediation_available: false,
  webauthn_platform_authenticator_available: false,
};

async function act(request, flow, action, input) {
  const href = flow.actions?.[action]?.href;
  expect(href, `action ${action} in state ${flow.name}`).toBeTruthy();
  const res = await request.post(`${HANKO_URL}${href}`, { data: { input_data: input, csrf_token: flow.csrf_token } });
  return { status: res.status(), flow: await res.json() };
}

// A login flow through the API up to the passcode step (what a second tab or device does).
export async function apiLoginToPasscode(request, email) {
  let flow = await (await request.post(`${HANKO_URL}/login`, { data: {} })).json();
  ({ flow } = await act(request, flow, 'register_client_capabilities', NO_WEBAUTHN));
  return act(request, flow, 'continue_with_login_identifier', { email });
}

export const apiVerifyPasscode = (request, flow, code) => act(request, flow, 'verify_passcode', { code });

// The six-digit passcode of the newest mail to <email> in Mailpit.
export async function passcodeFor(request, email) {
  let id;
  await expect
    .poll(async () => {
      const { messages } = await (await request.get(`${MOCK_URL}/api/v1/messages`)).json();
      id = messages.find((m) => m.To.some((t) => t.Address === email))?.ID;
      return Boolean(id);
    }, { message: `passcode mail to ${email}` })
    .toBe(true);
  const { Text } = await (await request.get(`${MOCK_URL}/api/v1/message/${id}`)).json();
  return Text.match(/\b(\d{6})\b/)[1];
}

export const mailCount = async (request) => (await (await request.get(`${MOCK_URL}/api/v1/messages`)).json()).total;

// hanko-elements dispatches its initial state 500 ms after load and that can replace a flow that already
// moved on (upstream teamhanko/hanko#3138): wait it out before typing, or the page falls back to "Sign in".
export async function waitForElementsReady(page) {
  await page.getByLabel('Email').waitFor();
  await page.waitForTimeout(800);
}

// Fast UI steps for regression specs (the proof does them visibly).
export async function uiLoginToPasscode(page, email) {
  await page.goto('/');
  await waitForElementsReady(page);
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Enter passcode' })).toBeVisible();
}

// The sixth digit submits the code (no click on "Continue").
export async function uiEnterPasscode(page, code) {
  for (let i = 0; i < 6; i++) await page.getByLabel(`passcode-digit-${i + 1}`).fill(code[i]);
}
