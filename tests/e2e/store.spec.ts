import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { FAKE_SUPABASE, PASSWORD, signUpFresh, uniqueEmail } from './session';
import { answerQuestions, reachSavePage } from './onboardingSteps';

/**
 * The App Store and Play Store apps' web files (`pnpm build:store`, docs/store-apps.md), served
 * the way Capacitor serves them on the phone (tests/store/serve.mjs). They must open straight
 * into the app, with no website home page, no service worker and no install or reload prompts,
 * and keep working from the phone's own copy when the server cannot be reached.
 */

test('a first open goes straight into the app, with no home page or service worker', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/(start|welcome)/);
  await expect(page.locator('#landing')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.hasAttribute('data-landing'))).toBe(
    false,
  );
  // The start-up mark has faded out (or is already gone).
  await expect(page.locator('#boot:not(.out)')).toHaveCount(0);
  expect(await page.locator('link[rel="manifest"]').count()).toBe(0);
  const workers = await page.evaluate(async () =>
    'serviceWorker' in navigator ? (await navigator.serviceWorker.getRegistrations()).length : 0,
  );
  expect(workers).toBe(0);
});

test('sign up, open pages directly, and keep working when the server is unreachable', async ({
  page,
}) => {
  const email = await signUpFresh(page);

  // A path typed or restored on the phone opens the app at that page (Capacitor serves the app).
  await page.goto('/food');
  await expect(page).toHaveURL(/\/food/);
  await expect(page.locator('main h1').first()).toBeVisible();

  // Website-only prompts are gone: no install card, no "reload the app" note.
  await page.goto('/settings');
  await expect(page.locator('main h1').first()).toBeVisible();
  await expect(page.getByText('Install the app')).toHaveCount(0);
  await page.goto('/more');
  await expect(page.locator('main h1').first()).toBeVisible();
  await expect(page.locator('[data-reload-note]')).toHaveCount(0);

  // The phone keeps its own copy of the files and the account's data: with the server cut off,
  // the app still opens signed in.
  await page.route(`${FAKE_SUPABASE}/**`, (route) => route.abort('internetdisconnected'));
  await page.goto('/');
  await expect(page).not.toHaveURL(/sign-in|start|welcome/);
  await expect(page.locator('main h1').first()).toBeVisible({ timeout: 20_000 });
  await page.unroute(`${FAKE_SUPABASE}/**`);

  // And signing in again works from the store build.
  await page.goto('/account');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL(/\/sign-in/);
  const button = page.locator('[data-continue-email]');
  if (await button.isVisible()) await button.click();
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).not.toHaveURL(/sign-in/);
});

test('the policies have their own Back, since the apps have no browser buttons', async ({
  page,
}) => {
  await signUpFresh(page);
  await page.goto('/more');
  await page.getByRole('navigation', { name: 'Legal' }).getByRole('link').first().click();
  await expect(page).not.toHaveURL(/\/more/);
  await expect(page.getByText('Open the app')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/more/);
});

/**
 * The iPhone back swipe (ios/App/App/MainViewController.swift) asks the page whether it may go
 * back with this script. Read from the Swift file itself, so the two can never drift apart.
 */
const backSwipeCheck = (() => {
  const swift = readFileSync('ios/App/App/MainViewController.swift', 'utf8');
  const m = /checkScript = """\n([\s\S]*?)\n\s*"""/.exec(swift);
  if (!m?.[1]) throw new Error('checkScript not found in MainViewController.swift');
  return m[1];
})();

test('the back swipe goes back only inside the app, and never under an open sheet', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/(start|welcome)/);
  // The first page the app opens on: nowhere to go back to.
  expect(await page.evaluate(backSwipeCheck)).toBe(false);

  await signUpFresh(page);
  await page.locator('[data-tab="/food"]:visible').first().click();
  await expect(page).toHaveURL(/\/food/);
  expect(await page.evaluate(backSwipeCheck)).toBe(true);

  // With a sheet open the swipe does nothing (the sheet has its own close button).
  await page.locator('[data-add-food]').first().click();
  await expect(page.locator('dialog[open]').first()).toBeVisible();
  expect(await page.evaluate(backSwipeCheck)).toBe(false);
});

/** What the native app puts on the page (window.Capacitor), faked for one platform. */
const fakePlatform = (platform: string) => {
  const w = window as unknown as { Capacitor: unknown; CapacitorCustomPlatform: unknown };
  w.Capacitor = { getPlatform: () => platform };
  // Once @capacitor/core loads (haptics), it rebuilds window.Capacitor and asks this instead.
  w.CapacitorCustomPlatform = { name: platform };
};

test('Sign in with Apple shows on iPhone only, first, and never on Android', async ({ page }) => {
  await page.addInitScript(fakePlatform, 'ios');
  await page.goto('/sign-in');
  const apple = page.locator('[data-apple-sign-in] button');
  await expect(apple).toHaveText(/Continue with Apple/);
  await expect(page.locator('[data-continue-email]')).toBeVisible();
  // Apple comes before email (and before Google when the owner's switch shows it).
  const order = await page.evaluate(() => {
    const a = document.querySelector('[data-apple-sign-in]');
    const e = document.querySelector('[data-continue-email]');
    return !!(a && e && a.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(order).toBe(true);

  const android = await page.context().newPage();
  await android.addInitScript(fakePlatform, 'android');
  await android.goto('/sign-in');
  await expect(android.locator('[data-continue-email]')).toBeVisible();
  await expect(android.locator('[data-apple-sign-in]')).toHaveCount(0);
});

test('saving a plan on iPhone offers Apple and email as equal buttons; email opens the form', async ({
  page,
}) => {
  await page.addInitScript(fakePlatform, 'ios');
  await answerQuestions(page);
  await reachSavePage(page);
  await expect(page.locator('[data-apple-sign-in] button')).toBeVisible();
  const email = page.locator('[data-continue-email]');
  await expect(email).toBeVisible();
  await expect(page.locator('[data-save-plan]')).toHaveCount(0);
  await expect(page.getByText(/By saving your plan you agree/)).toBeVisible();

  await email.click();
  await expect(page.locator('[data-save-plan]')).toBeVisible();
  await expect(email).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Email' }).fill(uniqueEmail('store-save'));
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.locator('[data-save-submit]').click();
  await expect(page).not.toHaveURL(/\/start\/save/, { timeout: 20_000 });
});

/**
 * Stands in for the iPhone's StoreKit through Capacitor's own bridge: plugin calls go to
 * `nativePromise`, as they do on the phone. Calls are recorded in `window.__storeCalls`.
 */
const fakeStoreKit = () => {
  const w = window as unknown as Record<string, unknown>;
  // Kept in sessionStorage so calls made just before a reload can still be read after it.
  const read = (): [string, unknown][] => {
    try {
      return JSON.parse(sessionStorage.getItem('fake-storekit') ?? '[]') as [string, unknown][];
    } catch {
      return [];
    }
  };
  const calls = read();
  w.__storeCalls = calls;
  const product = (plan: string, price: number) => ({
    identifier: `in.macrotrophy.app.pro.${plan}`,
    price,
    priceString: `₹${price.toLocaleString('en-IN')}.00`,
    currencyCode: 'INR',
    currencySymbol: '₹',
    title: plan,
    description: '',
    isFamilyShareable: false,
    subscriptionGroupIdentifier: '1',
    discounts: [],
  });
  const answers: Record<string, (o: Record<string, unknown>) => unknown> = {
    configure: () => ({}),
    getUnfinishedTransactions: () => ({ transactions: [] }),
    getProducts: () => ({
      products: [product('monthly', 199), product('quarterly', 499), product('yearly', 1799)],
    }),
    purchaseProduct: (o) => ({
      transactionId: '2000000123456',
      productIdentifier: o.productIdentifier,
    }),
    finishTransaction: () => ({}),
    restorePurchases: () => ({}),
    getPurchases: () => ({ purchases: [] }),
    manageSubscriptions: () => ({}),
    presentOfferCodeRedeemSheet: () => ({}),
  };
  w.Capacitor = {
    getPlatform: () => 'ios',
    PluginHeaders: [
      {
        name: 'NativePurchases',
        methods: Object.keys(answers).map((name) => ({ name, rtype: 'promise' })),
      },
    ],
    nativePromise: (_plugin: string, method: string, options: Record<string, unknown>) => {
      calls.push([method, options]);
      sessionStorage.setItem('fake-storekit', JSON.stringify(calls));
      return Promise.resolve(answers[method]!(options ?? {}));
    },
  };
  w.CapacitorCustomPlatform = { name: 'ios' };
};

const storeCalls = (page: Page) =>
  page.evaluate(() => (window as unknown as { __storeCalls: [string, unknown][] }).__storeCalls);

test('Pro in the iPhone app is sold by the App Store, with its prices, terms and Restore', async ({
  page,
}) => {
  await page.addInitScript(fakeStoreKit);
  await signUpFresh(page);
  await page.goto('/pro');
  const plans = page.locator('[data-store-plans]');
  await expect(plans).toBeVisible();
  await expect(plans.getByRole('radio')).toHaveCount(3);
  await expect(plans).toContainText('₹1,799.00');
  await expect(plans).toContainText('Save 24%');
  await expect(page.locator('[data-store-terms]')).toContainText('renews automatically');
  await expect(
    page.locator('[data-store-terms]').getByRole('link', { name: 'Terms of use' }),
  ).toBeVisible();
  await expect(page.locator('[data-restore-purchases]')).toBeVisible();
  // No website checkout anywhere: no Razorpay, codes or pay once.
  await expect(page.getByText(/Razorpay/)).toHaveCount(0);
  await expect(page.getByText('Have a code?')).toHaveCount(0);
  await expect(page.getByText('Pay once')).toHaveCount(0);
  expect(await page.evaluate(() => 'Razorpay' in window)).toBe(false);

  // Buying: the app asks our server, and finishes the purchase only after the server confirmed.
  let verifyBody: unknown = null;
  await page.route('**/functions/v1/billing/store-verify', async (route) => {
    verifyBody = route.request().postDataJSON();
    await route.fulfill({ status: 503, json: { error: 'Not now', reason: 'not_ready' } });
  });
  await page.locator('[data-buy-pro]').click();
  await expect(page.locator('[data-store-message]')).toContainText('Pro turns on as soon as');
  expect(verifyBody).toEqual({ store: 'app_store', transactionId: '2000000123456' });
  let calls = await storeCalls(page);
  const buy = calls.find(([m]) => m === 'purchaseProduct')![1] as Record<string, unknown>;
  expect(buy.productIdentifier).toBe('in.macrotrophy.app.pro.yearly');
  expect(buy.appAccountToken).toMatch(/^[0-9a-f-]{36}$/);
  expect(calls.some(([m]) => m === 'finishTransaction')).toBe(false);

  await page.unroute('**/functions/v1/billing/store-verify');
  await page.route('**/functions/v1/billing/store-verify', (route) =>
    route.fulfill({ status: 200, json: { active: true, pro_expires_at: null } }),
  );
  const reloaded = page.waitForEvent('load');
  await page.locator('[data-buy-pro]').click();
  // A confirmed purchase is finished with the store, then the app reloads with Pro.
  await reloaded;
  await expect
    .poll(async () => (await storeCalls(page)).filter(([m]) => m === 'finishTransaction'))
    .toEqual([['finishTransaction', { transactionId: '2000000123456' }]]);
  calls = await storeCalls(page);
  expect(calls.filter(([m]) => m === 'purchaseProduct')).toHaveLength(2);

  // Restore with nothing to restore says so plainly.
  await page.goto('/pro');
  await page.locator('[data-restore-purchases]').click();
  await expect(page.locator('[data-store-message]')).toContainText('No active Pro purchase');
});

test('the plan screen after onboarding sells with App Store prices in the iPhone app', async ({
  page,
}) => {
  await page.addInitScript(fakeStoreKit);
  await answerQuestions(page);
  await reachSavePage(page);
  await page.locator('[data-continue-email]').click();
  await page.getByRole('textbox', { name: 'Email' }).fill(uniqueEmail('store-paywall'));
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.locator('[data-save-submit]').click();
  await expect(page.locator('[data-plan-ready]')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-store-plans]')).toBeVisible();
  await expect(page.locator('[data-buy-pro]')).toContainText('₹1,799.00 a year');
  await expect(page.getByText(/Razorpay/)).toHaveCount(0);
  await expect(page.locator('[data-store-terms]')).toContainText('Apple ID');
  await page.locator('[data-continue-free]').click();
  await expect(page).not.toHaveURL(/plan-ready/);
});

test('deleting in the iPhone app says the App Store subscription must be cancelled there', async ({
  page,
}) => {
  await page.addInitScript(fakePlatform, 'ios');
  await signUpFresh(page);
  await page.goto('/account');
  await expect(page.locator('[data-store-cancel-note]')).toContainText(
    'does not cancel a subscription bought in the App Store',
  );
});

/** A set-up person (setup done, Home shows today's food and activity). */
async function newPerson(page: Page, tag: string) {
  test.setTimeout(120_000);
  await signUpFresh(page, { at: '/setup?next=/', tag });
  await page.getByRole('textbox', { name: 'Your name' }).fill('Meera Shah');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('radio', { name: /^Hypertrophy/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('radio', { name: /^Beginner/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('radio', { name: '5', exact: true }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('radio', { name: /Full gym/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('radio', { name: 'Female', exact: true }).click();
  await page.getByRole('textbox', { name: 'Birth date, day' }).click();
  await page.keyboard.type('14031996');
  await page.getByLabel('Height in centimetres').fill('163');
  await page.getByLabel(/^Weight/).fill('58');
  await page.getByLabel(/^Weight/).blur();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('radio', { name: /Mostly sitting/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  // How they eat (optional), then the plan is built.
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Create my routine' }).click();
  await page.locator('[data-trial-start]').click();
  // Women are invited once to Cycle and health; Not now goes on to the app.
  await expect(page.locator('[data-cycle-setup="invite"]')).toBeVisible();
  await page.locator('[data-cycle-not-now]').click();
  await expect(page).toHaveURL(/\/routines\/[\w-]+$/);
}

/** Stands in for Apple Health through Capacitor's bridge: a day of steps, calories and a weigh-in. */
const fakeHealthKit = () => {
  const w = window as unknown as Record<string, unknown>;
  const yesterday = new Date(Date.now() - 86_400_000);
  yesterday.setHours(7, 30, 0, 0);
  const answers: Record<string, (o: Record<string, unknown>) => unknown> = {
    isAvailable: () => ({ available: true, platform: 'ios' }),
    requestAuthorization: () => ({
      readAuthorized: [],
      readDenied: [],
      writeAuthorized: [],
      writeDenied: [],
    }),
    queryAggregated: (o) => ({
      samples: [
        {
          startDate: o.startDate,
          endDate: o.endDate,
          value: o.dataType === 'steps' ? 8214 : 410,
          values: { sum: o.dataType === 'steps' ? 8214 : 410 },
          unit: o.dataType === 'steps' ? 'count' : 'kilocalorie',
        },
      ],
    }),
    queryWorkouts: () => ({ workouts: [] }),
    readSamples: () => ({
      samples: [
        {
          dataType: 'weight',
          value: 80.4,
          unit: 'kilogram',
          startDate: yesterday.toISOString(),
          endDate: yesterday.toISOString(),
          platformId: 'hk-weight-1',
          sourceName: 'Scale',
        },
      ],
    }),
  };
  w.Capacitor = {
    getPlatform: () => 'ios',
    PluginHeaders: [
      { name: 'Health', methods: Object.keys(answers).map((name) => ({ name, rtype: 'promise' })) },
    ],
    nativePromise: (_plugin: string, method: string, options: Record<string, unknown>) =>
      Promise.resolve(answers[method]!(options ?? {})),
  };
  w.CapacitorCustomPlatform = { name: 'ios' };
};

test('Apple Health: connect, today burned is Health plus Macrotrophy, with where each number came from', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(fakeHealthKit);
  await newPerson(page, 'health');
  await page.goto('/activity');
  const card = page.locator('[data-health-card]');
  await expect(card).toBeVisible();
  await expect(page.locator('[data-pedometer-note]')).toHaveCount(0);
  await card.locator('[data-health-connect]').click();
  await expect(card.locator('[data-health-connected]')).toBeVisible();

  const total = async (locator: Locator) =>
    Number((await locator.innerText()).replace(/[^0-9]/g, ''));
  await expect(page.locator('[data-steps-count]')).toHaveText('8,214');
  if (process.env.SHOTS)
    await page.screenshot({ path: `${process.env.SHOTS}/activity.png`, fullPage: true });
  await expect(page.locator('[data-steps-card]')).toContainText('from Apple Health');
  await expect(page.locator('[data-add-steps]')).toHaveCount(0);
  // Health's 410 plus any Macrotrophy workout today: never less than Health alone.
  await expect.poll(() => total(page.locator('[data-burn-total]'))).toBeGreaterThanOrEqual(410);
  await page.locator('[data-burn-sources-open]').click();
  const sources = page.getByRole('dialog', { name: 'Where these numbers come from' });
  await expect(sources).toContainText('Apple Health');
  await expect(sources).toContainText('410 kcal');
  expect(await total(sources.locator('[data-burn-sources-total]'))).toBe(
    await total(page.locator('[data-burn-total]')),
  );
  await page.keyboard.press('Escape');

  // Home's today numbers use the same sources.
  await page.goto('/');
  const home = page.locator('[data-activity-card]');
  await expect(home.locator('[data-activity-steps]')).toHaveText('8,214');
  if (process.env.SHOTS) await home.screenshot({ path: `${process.env.SHOTS}/home-activity.png` });
  await expect(home.locator('[data-home-add-steps]')).toHaveCount(0);
  await home.locator('[data-burn-sources-open]').click();
  const today = page.getByRole('dialog', { name: "Where today's numbers come from" });
  await expect(today).toContainText('Apple Health');
  await expect(today).toContainText('410 kcal');
});

test('Apple Health weigh-ins fill days with none, once', async ({ page }) => {
  await page.addInitScript(fakeHealthKit);
  await signUpFresh(page);
  await page.goto('/activity');
  await page.locator('[data-health-connect]').click();
  await expect(page.getByText('1 weigh-in added from Apple Health')).toBeVisible();
  // Connecting again adds nothing new.
  await page.locator('[data-health-stop]').click();
  await page.locator('[data-health-connect]').click();
  await expect(page.locator('[data-health-connected]')).toBeVisible();
  await expect(page.getByText('weigh-ins added from Apple Health')).toHaveCount(0);
});

test('after the plan, the iPhone app offers Apple Health right after the import question', async ({
  page,
}) => {
  await page.addInitScript(fakeHealthKit);
  await answerQuestions(page);
  await reachSavePage(page);
  await page.locator('[data-continue-email]').click();
  await page.getByRole('textbox', { name: 'Email' }).fill(uniqueEmail('store-health-ob'));
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.locator('[data-save-submit]').click();
  await expect(page.locator('[data-plan-ready]')).toBeVisible({ timeout: 30_000 });
  await page.locator('[data-continue-free]').click();
  // Women are asked about the cycle first; whoever sees it says not now.
  const notNow = page.locator('[data-cycle-not-now]');
  if (await notNow.isVisible().catch(() => false)) await notNow.click();
  await page.getByRole('radio', { name: /starting here/ }).click();
  await page.locator('[data-ob-continue]').click();
  await expect(
    page.getByRole('heading', { name: 'Let your iPhone do the counting' }),
  ).toBeVisible();
  if (process.env.SHOTS) {
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${process.env.SHOTS}/health-onboarding.png` });
  }
  await page.locator('[data-ob-health-connect]').click();
  await expect(page).not.toHaveURL(/start\/import/, { timeout: 15_000 });
  // New members get the app guide next, which walks to its own pages: close it, as they would.
  await page
    .getByRole('dialog', { name: 'Log your workouts' })
    .getByRole('button', { name: 'Skip' })
    .click({ timeout: 15_000 });
  await page.goto('/activity');
  await expect(page.locator('[data-health-connected]')).toBeVisible();
});

test('members from before the app see a one-time Apple Health card on Home, closed with the X', async ({
  page,
}) => {
  await page.addInitScript(fakeHealthKit);
  await newPerson(page, 'health-home');
  await page.goto('/');
  const card = page.locator('[data-health-home-card]');
  await expect(card).toBeVisible();
  await expect(card.locator('img')).toBeVisible();
  // A clear gap to whatever comes next on Home: never touching or overlapping it.
  const gap = await card.evaluate((el) => {
    const next = el.nextElementSibling as HTMLElement | null;
    if (!next) return 100;
    return next.getBoundingClientRect().top - el.getBoundingClientRect().bottom;
  });
  expect(gap).toBeGreaterThanOrEqual(16);
  await card.locator('[data-health-home-close]').click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#today-title, [data-food-card]').first()).toBeVisible();
  await expect(page.locator('[data-health-home-card]')).toHaveCount(0);
});

/**
 * Stands in for Health Connect on Android. `mode`: 'allow' grants steps and weight, 'deny'
 * grants nothing, 'missing' says Health Connect is not installed. Calls kept in `__hc`.
 */
const fakeHealthConnect = (mode: string) => {
  const w = window as unknown as Record<string, unknown>;
  const calls: string[] = [];
  w.__hc = calls;
  const yesterday = new Date(Date.now() - 86_400_000);
  yesterday.setHours(7, 30, 0, 0);
  const answers: Record<string, (o: Record<string, unknown>) => unknown> = {
    isAvailable: () =>
      mode === 'missing'
        ? { available: false, platform: 'android', reason: 'Health Connect is unavailable on this device.' }
        : { available: true, platform: 'android' },
    requestAuthorization: () => ({
      readAuthorized: mode === 'allow' ? ['steps', 'weight'] : [],
      readDenied: mode === 'allow' ? ['calories', 'workouts'] : ['steps', 'calories', 'workouts', 'weight'],
      writeAuthorized: [],
      writeDenied: [],
    }),
    queryAggregated: (o) => ({
      samples: [
        {
          startDate: o.startDate,
          endDate: o.endDate,
          value: o.dataType === 'steps' ? 6120 : 300,
          values: { sum: o.dataType === 'steps' ? 6120 : 300 },
          unit: o.dataType === 'steps' ? 'count' : 'kilocalorie',
        },
      ],
    }),
    queryWorkouts: () => ({ workouts: [] }),
    readSamples: () => ({
      samples: [
        {
          dataType: 'weight',
          value: 72.2,
          unit: 'kilogram',
          startDate: yesterday.toISOString(),
          endDate: yesterday.toISOString(),
          platformId: 'hc-weight-1',
          sourceName: 'Scale',
        },
      ],
    }),
  };
  w.Capacitor = {
    getPlatform: () => 'android',
    PluginHeaders: [
      { name: 'Health', methods: Object.keys(answers).map((name) => ({ name, rtype: 'promise' })) },
    ],
    nativePromise: (_plugin: string, method: string, options: Record<string, unknown>) => {
      calls.push(method);
      return Promise.resolve(answers[method]!(options ?? {}));
    },
  };
  w.CapacitorCustomPlatform = { name: 'android' };
  const open = window.open.bind(window);
  window.open = ((url?: string | URL, target?: string) => {
    calls.push(`open:${String(url)}`);
    return target === '_system' ? null : open(url, target);
  }) as typeof window.open;
};

test('Android: Health Connect, never Apple Health, fills steps and brings weigh-ins once', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(fakeHealthConnect, 'allow');
  await newPerson(page, 'hc');
  await page.goto('/');
  const home = page.locator('[data-health-home-card]');
  await expect(home).toContainText('Health Connect is here');
  await expect(home.locator('[data-health-icon="android"]')).toBeVisible();
  await expect(page.locator('[data-apple-health-icon]')).toHaveCount(0);

  await page.goto('/activity');
  const card = page.locator('[data-health-card]');
  await expect(card).toContainText('Health Connect');
  await card.locator('[data-health-connect]').click();
  await expect(card.locator('[data-health-connected]')).toBeVisible();
  await expect(page.getByText('1 weigh-in added from Health Connect')).toBeVisible();
  await expect(page.locator('[data-steps-count]')).toHaveText('6,120');
  await expect(page.locator('[data-steps-card]')).toContainText('from Health Connect');
  await expect(page.locator('body')).not.toContainText('Apple Health');
});

test('Android: refusing every Health Connect permission leaves it off and says why', async ({
  page,
}) => {
  await page.addInitScript(fakeHealthConnect, 'deny');
  await signUpFresh(page);
  await page.goto('/activity');
  await page.locator('[data-health-connect]').click();
  await expect(page.getByText(/Nothing was allowed/)).toBeVisible();
  await expect(page.locator('[data-health-connected]')).toHaveCount(0);
});

test('Android: without Health Connect, Connect opens its Play Store page', async ({ page }) => {
  await page.addInitScript(fakeHealthConnect, 'missing');
  await signUpFresh(page);
  await page.goto('/activity');
  await page.locator('[data-health-connect]').click();
  await expect(page.getByText(/Install or update Health Connect/)).toBeVisible();
  const calls = await page.evaluate(() => (window as unknown as { __hc: string[] }).__hc);
  expect(calls).toContain(
    'open:https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata',
  );
  await expect(page.locator('[data-health-connected]')).toHaveCount(0);
});

/**
 * Android's Back (android/app/src/main/java/in/macrotrophy/app/MainActivity.java) runs this
 * script. Read from the Java file itself, so the two can never drift apart.
 */
const androidBack = (() => {
  const java = readFileSync('android/app/src/main/java/in/macrotrophy/app/MainActivity.java', 'utf8');
  const m = /BACK_SCRIPT =([\s\S]*?);\n/.exec(java);
  if (!m?.[1]) throw new Error('BACK_SCRIPT not found in MainActivity.java');
  return [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1]!.replace(/\\"/g, '"')).join('');
})();

test('Android Back closes a sheet first, then goes back a page, then leaves from the first page', async ({
  page,
}) => {
  await page.addInitScript(fakePlatform, 'android');
  await signUpFresh(page);
  await page.goto('/');
  await page.locator('[data-tab="/food"]:visible').first().click();
  await expect(page).toHaveURL(/\/food/);
  await page.locator('[data-add-food]').first().click();
  await expect(page.locator('dialog[open]').first()).toBeVisible();
  expect(await page.evaluate(androidBack)).toBe('closed');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page).toHaveURL(/\/food/);
  expect(await page.evaluate(androidBack)).toBe('back');
  await expect(page).not.toHaveURL(/\/food/);
  // A fresh start of the app: nothing behind it, so Back leaves to the home screen.
  const fresh = await page.context().newPage();
  await fresh.addInitScript(fakePlatform, 'android');
  await fresh.goto('/');
  await expect(fresh.locator('main').first()).toBeVisible();
  expect(await fresh.evaluate(androidBack)).toBe('exit');
});

/**
 * Stands in for the phone's notifications through Capacitor's bridge. Permission starts at
 * "prompt" (never asked); every call is kept in sessionStorage (`fake-notify`) so it survives a
 * reload, and `window.__tapReminder(route)` plays a tap on a delivered reminder.
 */
const fakeNotifications = () => {
  const w = window as unknown as Record<string, unknown>;
  const read = <T,>(key: string, fallback: T): T => {
    try {
      return JSON.parse(sessionStorage.getItem(key) ?? 'null') ?? fallback;
    } catch {
      return fallback;
    }
  };
  const calls = read<[string, unknown][]>('fake-notify', []);
  const save = () => sessionStorage.setItem('fake-notify', JSON.stringify(calls));
  const permission = () => read<string>('fake-notify-permission', 'prompt');
  const listeners: ((a: unknown) => void)[] = [];
  const answers: Record<string, (o: Record<string, unknown>) => unknown> = {
    checkPermissions: () => ({ display: permission() }),
    requestPermissions: () => {
      sessionStorage.setItem('fake-notify-permission', JSON.stringify('granted'));
      return { display: 'granted' };
    },
    schedule: (o) => ({ notifications: (o.notifications as { id: number }[]).map((n) => ({ id: n.id })) }),
    cancel: () => ({}),
    removeListener: () => ({}),
  };
  w.Capacitor = {
    getPlatform: () => 'ios',
    PluginHeaders: [
      {
        name: 'LocalNotifications',
        methods: [
          ...Object.keys(answers).map((name) => ({ name, rtype: 'promise' })),
          { name: 'addListener', rtype: 'callback' },
        ],
      },
    ],
    nativePromise: (_plugin: string, method: string, options: Record<string, unknown>) => {
      if (method !== 'checkPermissions') {
        calls.push([method, options]);
        save();
      }
      return Promise.resolve(answers[method]!(options ?? {}));
    },
    nativeCallback: (_plugin: string, _method: string, _o: unknown, cb: (a: unknown) => void) => {
      listeners.push(cb);
      return Promise.resolve(String(listeners.length));
    },
  };
  w.CapacitorCustomPlatform = { name: 'ios' };
  w.__tapReminder = (route: string) =>
    listeners.forEach((cb) => cb({ actionId: 'tap', notification: { id: 1000, extra: { route } } }));
};

interface Scheduled {
  id: number;
  title: string;
  body: string;
  schedule: { at: string };
  extra: { kind: string; route: string };
}
const notifyCalls = (page: Page) =>
  page.evaluate(
    () => JSON.parse(sessionStorage.getItem('fake-notify') ?? '[]') as [string, unknown][],
  );
/** The reminders the phone holds now: the last schedule after the last cancel. */
const scheduledNow = async (page: Page): Promise<Scheduled[]> => {
  const calls = await notifyCalls(page);
  const lastSchedule = calls.map((c) => c[0]).lastIndexOf('schedule');
  const lastCancel = calls.map((c) => c[0]).lastIndexOf('cancel');
  if (lastSchedule < lastCancel || lastSchedule < 0) return [];
  return (calls[lastSchedule]![1] as { notifications: Scheduled[] }).notifications;
};

test('the commitment screen sets a workout reminder; once allowed, the phone holds the plan', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.addInitScript(fakeNotifications);
  await answerQuestions(page);
  await page.locator('[data-ob-continue]').click();
  const pick = page.locator('[data-ob-reminder]');
  await expect(pick).toBeVisible();
  await pick.locator('[data-ob-reminder-time]').fill('07:15');
  await expect(pick.locator('[data-ob-reminder-line]')).toContainText(/7:15/);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/commit-reminder.png` });
  // Nothing is asked before they commit.
  expect((await notifyCalls(page)).map((c) => c[0])).not.toContain('requestPermissions');
  const ring = page.locator('[data-hold-commit]');
  const box = (await ring.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1400);
  await page.mouse.up();
  await expect.poll(async () => (await notifyCalls(page)).map((c) => c[0])).toContain(
    'requestPermissions',
  );
  await page.locator('[data-ob-continue]').click();
  await page.locator('[data-ob-continue]').click();
  await page.locator('[data-ob-continue]').click();
  await page.locator('[data-continue-email]').click();
  await page.getByRole('textbox', { name: 'Email' }).fill(uniqueEmail('store-remind'));
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.locator('[data-save-submit]').click();
  await expect(page.locator('[data-plan-ready]')).toBeVisible({ timeout: 30_000 });
  await page.locator('[data-continue-free]').click();
  const notNow = page.locator('[data-cycle-not-now]');
  if (await notNow.isVisible().catch(() => false)) await notNow.click();
  await page.getByRole('radio', { name: /starting here/ }).click();
  await page.locator('[data-ob-continue]').click();
  await page.locator('[data-ob-health-skip]').click();
  await expect(page).not.toHaveURL(/\/start/, { timeout: 15_000 });

  // The plan is on the phone: workout reminders at 7:15 on training days, nothing at night.
  await expect.poll(async () => (await scheduledNow(page)).length, { timeout: 20_000 }).toBeGreaterThan(0);
  const list = await scheduledNow(page);
  const workouts = list.filter((n) => n.extra.kind === 'workout');
  expect(workouts.length).toBeGreaterThan(0);
  for (const n of workouts) {
    const at = new Date(n.schedule.at);
    expect([at.getHours(), at.getMinutes()]).toEqual([7, 15]);
  }
  for (const n of list) {
    const h = new Date(n.schedule.at).getHours();
    expect(h >= 7 && h < 22).toBe(true);
    expect(`${n.title} ${n.body}`).not.toMatch(/undefined|null|NaN|—/);
    expect(new Date(n.schedule.at).getTime()).toBeGreaterThan(Date.now());
  }
  expect(new Set(list.map((n) => n.id)).size).toBe(list.length);
});

test('members from before the app: a Home card after the Health one, Settings, and taps open the right page', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.addInitScript(fakeNotifications);
  await newPerson(page, 'remind-home');
  await page.goto('/');
  // One card at a time: Apple Health first.
  await expect(page.locator('[data-health-home-card]')).toBeVisible();
  await expect(page.locator('[data-reminders-home-card]')).toHaveCount(0);
  await page.locator('[data-health-home-close]').click();
  await page.reload();
  const card = page.locator('[data-reminders-home-card]');
  await expect(card).toBeVisible();
  // No reminders chosen yet: nothing scheduled and no surprise permission prompt.
  expect((await notifyCalls(page)).map((c) => c[0])).not.toContain('requestPermissions');
  expect((await notifyCalls(page)).map((c) => c[0])).not.toContain('schedule');
  const gap = await card.evaluate((el) => {
    const next = el.nextElementSibling as HTMLElement | null;
    return next ? next.getBoundingClientRect().top - el.getBoundingClientRect().bottom : 100;
  });
  expect(gap).toBeGreaterThanOrEqual(16);
  if (process.env.SHOTS) await card.screenshot({ path: `${process.env.SHOTS}/reminders-home.png` });
  await card.locator('[data-reminders-home-time]').fill('19:45');
  await card.locator('[data-reminders-home-on]').click();
  await expect(page.getByText(/Reminders on, 7:45/)).toBeVisible();
  await expect(card).toHaveCount(0);
  await expect.poll(async () => (await scheduledNow(page)).length, { timeout: 20_000 }).toBeGreaterThan(0);

  // Settings shows the same choices; meals off removes meal reminders from the phone.
  await page.goto('/settings');
  const section = page.locator('[data-notifications]');
  await expect(section).toBeVisible();
  await expect(section.locator('[data-reminder-time]')).toHaveValue('19:45');
  if (process.env.SHOTS)
    await section.screenshot({ path: `${process.env.SHOTS}/settings-notifications.png` });
  await section.getByRole('switch', { name: 'Meal reminders' }).click();
  await expect(section.getByRole('switch', { name: 'Meal reminders' })).toHaveAttribute(
    'aria-checked',
    'false',
  );
  await expect
    .poll(async () => (await scheduledNow(page)).filter((n) => n.extra.kind === 'meal').length)
    .toBe(0);
  await expect
    .poll(async () => (await scheduledNow(page)).filter((n) => n.extra.kind === 'workout').length)
    .toBeGreaterThan(0);

  // A tap on a reminder opens its page.
  await page.evaluate(() => (window as unknown as { __tapReminder: (r: string) => void }).__tapReminder('/food'));
  await expect(page).toHaveURL(/\/food$/);

  // The card never comes back.
  await page.goto('/');
  await expect(page.locator('#today-title, [data-food-card]').first()).toBeVisible();
  await expect(page.locator('[data-reminders-home-card]')).toHaveCount(0);
});

/**
 * Stands in for the phone's speech recognition, file cache and share sheet. The first time
 * listening starts it "hears" a meal; every call is kept in `window.__nativeCalls`.
 */
const fakePhoneIo = () => {
  const w = window as unknown as Record<string, unknown>;
  const calls: [string, string, unknown][] = [];
  w.__nativeCalls = calls;
  const listeners: Record<string, ((d: unknown) => void)[]> = {};
  let starts = 0;
  const answers: Record<string, Record<string, (o: Record<string, unknown>) => unknown>> = {
    SpeechRecognition: {
      available: () => ({ available: true }),
      checkPermissions: () => ({ speechRecognition: 'granted' }),
      requestPermissions: () => ({ speechRecognition: 'granted' }),
      start: () => {
        starts += 1;
        const first = starts === 1;
        setTimeout(() => {
          if (first)
            for (const cb of listeners.partialResults ?? [])
              cb({ matches: ['2 roti and a katori of dal'] });
        }, 150);
        setTimeout(() => {
          for (const cb of listeners.listeningState ?? []) cb({ status: 'stopped' });
        }, 400);
        return {};
      },
      stop: () => {
        for (const cb of listeners.listeningState ?? []) cb({ status: 'stopped' });
        return {};
      },
      removeListener: () => ({}),
    },
    Filesystem: {
      writeFile: (o) => ({ uri: `file:///cache/${String(o.path)}` }),
    },
    Share: { share: () => ({}) },
  };
  w.Capacitor = {
    getPlatform: () => 'ios',
    PluginHeaders: Object.entries(answers).map(([name, m]) => ({
      name,
      methods: [
        ...Object.keys(m).map((n) => ({ name: n, rtype: 'promise' })),
        { name: 'addListener', rtype: 'callback' },
      ],
    })),
    nativePromise: (plugin: string, method: string, options: Record<string, unknown>) => {
      calls.push([plugin, method, options]);
      return Promise.resolve(answers[plugin]![method]!(options ?? {}));
    },
    nativeCallback: (
      _plugin: string,
      _method: string,
      o: { eventName: string },
      cb: (d: unknown) => void,
    ) => {
      (listeners[o.eventName] ??= []).push(cb);
      return Promise.resolve(String(Math.random()));
    },
  };
  w.CapacitorCustomPlatform = { name: 'ios' };
};

const nativeCalls = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __nativeCalls: [string, string, unknown][] }).__nativeCalls,
  );

test('voice logging uses the phone’s own speech recognition in the iPhone app', async ({
  page,
}) => {
  await page.addInitScript(fakePhoneIo);
  await signUpFresh(page);
  await page.goto('/food');
  await page.locator('[data-add-food]').click();
  const sheet = page.getByRole('dialog');
  await sheet.locator('[data-type-meal]').click();
  const on = sheet.getByRole('button', { name: 'Turn on' });
  if (await on.isVisible().catch(() => false)) await on.click();
  await sheet.locator('[data-voice]').click();
  await expect(sheet.getByRole('textbox').first()).toHaveValue(/2 roti and a katori of dal/, {
    timeout: 10_000,
  });
  const stop = sheet.getByRole('button', { name: 'Stop listening' });
  if (await stop.isVisible().catch(() => false)) await stop.click();
  await expect(sheet.locator('[data-voice-error]')).toHaveCount(0);
  const used = (await nativeCalls(page)).map(([p, m]) => `${p}.${m}`);
  expect(used).toContain('SpeechRecognition.start');
  // Heard once: the words are not repeated.
  await expect(sheet.getByRole('textbox').first()).not.toHaveValue(/dal.*2 roti/);
});

test('exports and cards go to the phone’s share sheet in the iPhone app (it cannot download)', async ({
  page,
}) => {
  await page.addInitScript(fakePhoneIo);
  await signUpFresh(page);
  await page.goto('/settings');
  await page.locator('[data-export-all]').click();
  await expect
    .poll(async () => (await nativeCalls(page)).map(([p, m]) => `${p}.${m}`))
    .toContain('Share.share');
  const calls = await nativeCalls(page);
  const write = calls.find(([p, m]) => p === 'Filesystem' && m === 'writeFile')!;
  expect((write[2] as { path: string }).path).toMatch(/^share\/macrotrophy-\d{4}-\d{2}-\d{2}\.json$/);
  expect((write[2] as { directory: string }).directory).toBe('CACHE');
  const share = calls.find(([p, m]) => p === 'Share' && m === 'share')!;
  expect((share[2] as { files: string[] }).files[0]).toMatch(/^file:\/\/\/cache\/share\//);
});

/** Notifications already allowed, with the push plugin: registering gives a device token. */
const fakePush = () => {
  const w = window as unknown as Record<string, unknown>;
  const listeners: Record<string, ((d: unknown) => void)[]> = {};
  const calls: string[] = [];
  w.__pushCalls = calls;
  const answers: Record<string, Record<string, () => unknown>> = {
    PushNotifications: {
      checkPermissions: () => ({ receive: 'granted' }),
      register: () => {
        setTimeout(() => {
          for (const cb of listeners.registration ?? [])
            cb({ value: 'f00dfeedf00dfeedf00dfeedf00dfeedf00dfeedf00dfeedf00dfeedf00dfeed' });
        }, 50);
        return {};
      },
      removeListener: () => ({}),
    },
    LocalNotifications: {
      checkPermissions: () => ({ display: 'granted' }),
      schedule: () => ({ notifications: [] }),
      cancel: () => ({}),
      removeListener: () => ({}),
    },
  };
  w.Capacitor = {
    getPlatform: () => 'ios',
    PluginHeaders: Object.entries(answers).map(([name, m]) => ({
      name,
      methods: [
        ...Object.keys(m).map((n) => ({ name: n, rtype: 'promise' })),
        { name: 'addListener', rtype: 'callback' },
      ],
    })),
    nativePromise: (plugin: string, method: string) => {
      calls.push(`${plugin}.${method}`);
      return Promise.resolve(answers[plugin]![method]!());
    },
    nativeCallback: (
      plugin: string,
      _m: string,
      o: { eventName: string },
      cb: (d: unknown) => void,
    ) => {
      (listeners[`${plugin === 'PushNotifications' ? '' : plugin + ':'}${o.eventName}`] ??= []).push(cb);
      return Promise.resolve(String(Math.random()));
    },
  };
  w.CapacitorCustomPlatform = { name: 'ios' };
  w.__tapPush = (route: string) =>
    listeners.pushNotificationActionPerformed?.forEach((cb) =>
      cb({ actionId: 'tap', notification: { data: { route } } }),
    );
};

test('pushes: the phone registers once allowed, the switches are kept, and a tap opens its page', async ({
  page,
}) => {
  await page.addInitScript(fakePush);
  await signUpFresh(page);
  await page.goto('/');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __pushCalls: string[] }).__pushCalls))
    .toContain('PushNotifications.register');
  // The server stored the token: Settings can read and change this account's push choices.
  await page.goto('/settings');
  const section = page.locator('[data-notifications]');
  const duels = section.getByRole('switch', { name: 'Duel notifications' });
  await expect(duels).toHaveAttribute('aria-checked', 'true');
  await duels.click();
  await expect(duels).toHaveAttribute('aria-checked', 'false');
  await page.reload();
  await expect(
    page.locator('[data-notifications]').getByRole('switch', { name: 'Duel notifications' }),
  ).toHaveAttribute('aria-checked', 'false');
  await page.evaluate(() => (window as unknown as { __tapPush: (r: string) => void }).__tapPush('/community'));
  await expect(page).toHaveURL(/\/community$/);
});
