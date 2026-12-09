import { expect, test, type Page } from '@playwright/test';
import { expireTrial, signUpFresh, startWithDemo } from './session';

/**
 * Food logging for Indian meals: the Food tab, a thali built by tapping foods, katori portions
 * and oil levels, edits with undo, family recipes, and what Pro adds (AI food logging, protein
 * help, the Food section on Progress).
 */

async function openFood(page: Page) {
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Food' })
    .first()
    .click();
  await expect(page.locator('[data-food-page]')).toBeVisible();
}

/** Searches, opens the food's profile and adds it at its usual portion. */
async function addFromSearch(page: Page, query: string) {
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('searchbox').fill(query);
  await sheet.locator('[data-food-results] [data-food-row]').first().click();
  await expect(sheet.locator('[data-food-profile]')).toBeVisible();
  await sheet.locator('[data-profile-action]').click();
}

test('a new account logs a thali by the katori, edits it and undoes a delete', async ({ page }) => {
  await signUpFresh(page, { tag: 'food-free' });
  await page.goto('/food');
  await expect(page.locator('[data-food-page]')).toBeVisible();

  await page.locator('[data-add-food]').click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('radio', { name: 'Lunch' }).click();
  await addFromSearch(page, 'daal');
  await addFromSearch(page, 'chapati');
  const plate = sheet.locator('[data-plate]');
  await expect(plate).toContainText('1 katori dal tadka');
  await expect(plate).toContainText('2 rotis');
  // 1 katori of dal tadka (139 kcal) and 2 rotis (204 kcal).
  await expect(plate).toContainText('343 kcal');
  await sheet.locator('[data-log-plate]').click();

  const lunch = page.locator('[data-meal="lunch"]');
  await expect(lunch).toContainText('Dal tadka');
  await expect(lunch).toContainText('Roti');
  await expect(page.locator('[data-day-totals]')).toContainText('343');

  // Rich oil adds fat only.
  await lunch.getByRole('button', { name: /Dal tadka/ }).click();
  const edit = page.getByRole('dialog');
  await edit.getByRole('radio', { name: 'Rich' }).click();
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(lunch).toContainText('rich oil');

  // Delete, then undo.
  await lunch.getByRole('button', { name: /Roti/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(lunch.getByRole('button', { name: /Roti/ })).toHaveCount(0);
  await page
    .locator('[aria-live="polite"] > div')
    .filter({ hasText: 'Removed Roti' })
    .getByRole('button', { name: 'Undo' })
    .click();
  await expect(lunch.getByRole('button', { name: /Roti/ })).toBeVisible();
});

test('a family recipe is made once and each person logs a share', async ({ page }) => {
  await signUpFresh(page, { tag: 'food-recipe' });
  await page.goto('/food');
  await page.locator('[data-add-food]').click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Create your own', exact: true })
    .click();
  const form = page.getByRole('dialog', { name: 'Add your own' });
  await form.getByRole('radio', { name: 'Family recipe' }).click();
  await form.getByLabel('Name').fill('Mum rajma');
  // Recipes are built on their own page, which keeps the name typed here.
  await form.getByRole('button', { name: /Open the recipe builder/ }).click();
  await expect(page.locator('[data-recipe-builder]')).toBeVisible();
  await expect(
    page.locator('[data-recipe-name] input, input[data-recipe-name]').first(),
  ).toHaveValue('Mum rajma');
  for (const [query, grams] of [
    ['kidney beans', '200'],
    ['onion', '100'],
    ['cooking oil', '30'],
  ] as const) {
    await page.locator('[data-recipe-add]').click();
    await page.getByRole('searchbox').fill(query);
    // Wait for this search's results, not the starter list shown before it.
    await page
      .locator('[data-recipe-results] [data-recipe-food]')
      .filter({ hasText: new RegExp(query.split(' ')[0]!, 'i') })
      .first()
      .click();
    // Wait for this food's amount panel before asking whether it has a grams choice: count()
    // does not wait, and a plain food (Onion) offers pieces first (December 2026).
    await expect(
      page.locator('[data-recipe-amount-input] input, input[data-recipe-amount-input]').first(),
    ).toBeVisible();
    const g = page.getByRole('radio', { name: 'grams', exact: true });
    if (await g.count()) {
      await g.click();
      await expect(g).toBeChecked();
    }
    // Switching to grams redraws the amount box; on a busy machine an amount typed during the
    // redraw is lost and Add stays disabled. Type again until the amount has stuck.
    const amount = page
      .locator('[data-recipe-amount-input] input, input[data-recipe-amount-input]')
      .first();
    const done = page.locator('[data-recipe-amount-done]');
    await expect(async () => {
      await amount.fill(grams);
      await expect(done).toBeEnabled({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    await done.click();
  }
  await expect(page.locator('[data-recipe-line]')).toHaveCount(3);
  await page.locator('[data-recipe-cooked] input, input[data-recipe-cooked]').first().fill('1000');
  // Feeds 4 by default: a 1 kg pot is 250 g each.
  await expect(page.locator('[data-recipe-basis]')).toContainText('One share, about 250 g');
  await page.locator('[data-save-recipe]').click();
  await expect(page).toHaveURL(/\/food$/);

  await page.locator('[data-add-food]').click();
  await addFromSearch(page, 'mum rajma');
  await expect(page.getByRole('dialog').locator('[data-plate]')).toContainText('1 share');
  await page.getByRole('dialog').locator('[data-log-plate]').click();
  await expect(page.locator('[data-food-page]')).toContainText('Mum rajma');

  // Owner, 9 Dec: Your own foods in Add food logs her own foods straight away.
  await page.locator('[data-add-food]').click();
  const add = page.getByRole('dialog');
  await add.locator('[data-own-foods]').click();
  const own = add.locator('[data-food-list="own-foods"]');
  await expect(own).toContainText('Mum rajma');
  await expect(add.locator('[data-food-list="starter-foods"]')).toHaveCount(0);
  if (process.env.SHOTS_DIR)
    await page.screenshot({ path: `${process.env.SHOTS_DIR}/addfood-own.png` });
  await add.locator('[data-own-foods]').click();
  await expect(own).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Owner, 9 Dec: the recipe builder has Your foods and Edit a recipe at the top.
  await page.goto('/food/recipe/new');
  if (process.env.SHOTS_DIR) {
    await expect(page.locator('[data-recipe-your-foods]')).toBeVisible();
    await page.screenshot({ path: `${process.env.SHOTS_DIR}/recipe-top.png` });
  }
  await page.locator('[data-recipe-your-foods]').click();
  const yours = page.getByRole('dialog', { name: 'Your foods' });
  await expect(yours.locator('[data-own-food]')).toContainText(['Mum rajma']);
  if (process.env.SHOTS_DIR)
    await page.screenshot({ path: `${process.env.SHOTS_DIR}/recipe-your-foods.png` });
  await page.keyboard.press('Escape');
  await page.locator('[data-recipe-edit-existing]').click();
  const pick = page.getByRole('dialog', { name: 'Edit a recipe' });
  await pick.locator('[data-own-food]').filter({ hasText: 'Mum rajma' }).click();
  await expect(page).toHaveURL(/\/food\/recipe\/[0-9a-f-]{36}$/);
  await expect(
    page.locator('[data-recipe-name] input, input[data-recipe-name]').first(),
  ).toHaveValue('Mum rajma');
  await expect(page.locator('[data-recipe-line]')).toHaveCount(3);
});

test('free accounts see what Pro adds to food', async ({ page }) => {
  const email = await signUpFresh(page, { tag: 'food-locked' });
  await expireTrial(email);
  await page.goto('/food');
  await page.locator('[data-add-food]').click();
  await expect(
    page.getByRole('dialog').locator('[data-type-meal]').getByLabel('Pro'),
  ).toBeVisible();
});

test('Pro tells Macrotrophy AI a meal and sees food on Progress', async ({ page }) => {
  await startWithDemo(page, { tag: 'food-pro' });
  await openFood(page);

  // The demo athlete's usual breakfast is one tap.
  await page.locator('[data-usual="breakfast"]').click();
  await expect(page.locator('[data-meal="breakfast"]')).toContainText('Poha');

  await page.locator('[data-add-food]').click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('radio', { name: 'Dinner' }).click();
  await sheet.locator('[data-type-meal]').click();
  // Asked once per phone before anything is sent.
  await sheet.getByRole('button', { name: 'Turn on' }).click();
  await sheet.locator('#ai-food').fill('3 roti, 1 katori rajma aur Domino pizza #food-down');
  await sheet.getByRole('button', { name: 'Work it out' }).click();
  // The AI is down: the library fills what it knows.
  await expect(sheet.locator('[data-ai-result]')).toContainText('could not be reached');
  await expect(sheet.locator('[data-ai-result]')).toContainText('Not in the library');
  await sheet.locator('#ai-food').fill('3 roti, 1 katori rajma aur Domino pizza');
  await sheet.getByRole('button', { name: 'Ask again' }).click();
  const result = sheet.locator('[data-ai-result]');
  await expect(result).toContainText('Domino pizza');
  await expect(result).toContainText('Estimated');
  await expect(result).toContainText('Library');
  await sheet.getByRole('button', { name: 'Put on my plate' }).click();
  await expect(sheet.locator('[data-plate]')).toContainText('3 rotis');
  await sheet.locator('[data-log-plate]').click();
  const dinner = page.locator('[data-meal="dinner"]');
  await expect(dinner).toContainText('Roti');
  await expect(dinner).toContainText('Domino pizza');

  await page.goto('/progress?view=food');
  const section = page.locator('#nutrition');
  await section.scrollIntoViewIfNeeded();
  await expect(section.locator('[data-nutrition-section]')).toBeVisible();
  await expect(section).toContainText('Your maintenance');
});

test('Home shows food today and the coach brief includes food', async ({ page }) => {
  await startWithDemo(page, { tag: 'food-home' });
  await expect(page.locator('[data-food-card]')).toContainText(/kcal (left|over|today)/);
  await page.goto('/body');
  await expect(page.locator('[data-food-log-block]')).toContainText('From your food log');
});

test('Pro snaps a plate: foods from the photo, library values where known, then logged', async ({
  page,
}) => {
  await signUpFresh(page, { tag: 'food-photo' });
  await page.goto('/food');
  await page.locator('[data-add-food]').click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('radio', { name: 'Lunch' }).click();
  await sheet.locator('[data-photo-meal]').click();
  await sheet.getByRole('button', { name: 'Turn on' }).click();
  // A small real image; the stand-in AI answers the same for every photo.
  await sheet.locator('[data-photo-input]').setInputFiles({
    name: 'thali.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGM4UaGBFTEMLQkAUtVaAV8W4QQAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await expect(sheet.getByRole('img', { name: 'Your food' })).toBeVisible();
  await sheet.getByRole('textbox').fill('home made');
  await sheet.getByRole('button', { name: 'Work it out' }).click();
  const result = sheet.locator('[data-ai-result]');
  await expect(result).toContainText('Roti');
  await expect(result).toContainText('Library');
  await expect(result).toContainText('Mango pickle');
  await expect(result).toContainText('From the photo');
  await expect(result.locator('[data-confidence="low"]')).toContainText('Not sure about this one');
  // A new account is in its trial: 4 plate photos a day (migration 0048), one used.
  await expect(sheet.locator('[data-photos-left]')).toContainText('3 photos left today');
  await sheet.getByRole('button', { name: 'Put on my plate' }).click();
  await expect(sheet.locator('[data-plate]')).toContainText('2 rotis');
  await sheet.locator('[data-log-plate]').click();
  const lunch = page.locator('[data-meal="lunch"]');
  await expect(lunch).toContainText('Roti');
  await expect(lunch).toContainText('Mango pickle');
});

test('free accounts: usual meals in one tap and body measurements are Pro', async ({ page }) => {
  const email = await startWithDemo(page, { tag: 'usual-free' });
  await expireTrial(email);
  await page.goto('/food');
  // The usual breakfast is still named, and leads to Pro instead of logging.
  const usual = page.locator('[data-usual-locked="breakfast"]');
  await expect(usual).toContainText('Poha');
  await expect(page.locator('[data-usual]')).toHaveCount(0);
  await usual.click();
  await expect(page).toHaveURL(/\/pro$/);
  // Measurements already saved stay visible; measuring again is Pro.
  await page.goto('/body');
  await expect(page.locator('[data-measure-locked]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add measurements' })).toHaveCount(0);
});

test('free accounts see photo logging as part of Pro', async ({ page }) => {
  const email = await signUpFresh(page, { tag: 'food-photo-free' });
  await expireTrial(email);
  await page.goto('/food');
  await page.locator('[data-add-food]').click();
  // The slim AI row: Ask AI and AI snap lead to Pro, with the Pro mark on each.
  const snap = page.getByRole('dialog').locator('[data-snap-locked]');
  await expect(snap).toContainText('AI snap');
  await expect(snap.getByLabel('Pro')).toBeVisible();
  await expect(page.getByRole('dialog').locator('[data-photo-meal]')).toHaveCount(0);
});

test('tapping a food opens its profile: nutrients, then the amount, then the plate', async ({
  page,
}) => {
  await signUpFresh(page, { tag: 'food-profile' });
  await page.goto('/food');
  await page.locator('[data-add-food]').click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('searchbox').fill('chapati');
  await sheet.locator('[data-food-results] [data-food-row]').first().click();
  const profile = sheet.locator('[data-food-profile]');
  await expect(profile.locator('[data-nutrition-panel]')).toContainText('Protein');
  await expect(profile.locator('[data-nutrition-panel]')).toContainText('Per 100 g');
  // 2 rotis are 204 kcal; a third makes 306.
  await expect(profile.locator('[data-portion-kcal]')).toHaveText('204');
  await profile.getByRole('button', { name: /^Increase/ }).click();
  await expect(profile.locator('[data-portion-kcal]')).toHaveText('306');
  await sheet.locator('[data-profile-action]').click();
  await expect(sheet.locator('[data-plate]')).toContainText('3 rotis');
  // The plus button still adds in one tap.
  await sheet.getByRole('searchbox').fill('daal');
  await sheet.locator('[data-food-results] [data-quick-add]').first().click();
  await expect(sheet.locator('[data-plate]')).toContainText('dal tadka');
});

test("a meal's + logs to that meal only, in a steady sheet that holds the page still", async ({
  page,
}) => {
  await signUpFresh(page, { tag: 'food-meal-lock' });
  await page.goto('/food');
  await page.getByRole('button', { name: 'Add food to breakfast' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'Add to breakfast' })).toBeVisible();
  await expect(sheet.getByRole('radio', { name: 'Lunch' })).toHaveCount(0);
  // The page behind does not scroll while the sheet is open.
  expect(await page.evaluate(() => document.body.style.position)).toBe('fixed');
  // Typing does not change the sheet's size.
  // Layout height (offsetHeight ignores the opening scale animation).
  const height = () => sheet.evaluate((el) => (el as HTMLElement).offsetHeight);
  const before = await height();
  await sheet.getByRole('searchbox').fill('poha');
  await expect(sheet.locator('[data-food-results]')).toBeVisible();
  expect(await height()).toBe(before);
  await sheet.locator('[data-food-results] [data-quick-add]').first().click();
  await sheet.locator('[data-log-plate]').click();
  await expect(page.locator('[data-meal="breakfast"]')).toContainText('Poha');
  expect(await page.evaluate(() => document.body.style.position)).toBe('');
});

test('Pro gets the day analysed against published ranges', async ({ page }) => {
  await startWithDemo(page, { tag: 'food-analysis' });
  await openFood(page);
  await page.locator('[data-usual="breakfast"]').click();
  const card = page.locator('[data-day-analysis]');
  await expect(card).toContainText('Day analysis');
  await expect(card).toContainText('Today so far');
  await expect(card).toContainText('Where the energy comes from');
  await expect(card).toContainText('Fibre');
  await card.getByRole('link', { name: 'About the day analysis' }).click();
  await expect(page).toHaveURL(/\/science#day-analysis$/);
});

test('typed numbers win, and every AI food can be corrected before logging', async ({ page }) => {
  await startWithDemo(page, { tag: 'food-typed' });
  await openFood(page);
  await page.locator('[data-add-food]').click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('radio', { name: 'Dinner' }).click();
  await sheet.locator('[data-type-meal]').click();
  await sheet.getByRole('button', { name: 'Turn on' }).click();
  await sheet.locator('#ai-food').fill('200 g paneer bhurji, 30 g protein and 2 roti');
  await sheet.getByRole('button', { name: 'Work it out' }).click();
  const result = sheet.locator('[data-ai-result]');
  // The paneer keeps the person's numbers (the stand-in AI says 150 g and 12 g protein).
  const paneer = result.locator('li', { hasText: 'paneer bhurji' });
  await expect(paneer).toContainText('Your numbers');
  await expect(paneer).toContainText('30 g');
  await expect(paneer).toContainText('320'); // 240 kcal for 150 g, scaled to 200 g

  // Correct the other food by hand.
  const roti = result.locator('li', { hasText: /roti/i }).first();
  await roti.locator('[data-edit-ai-item]').click();
  const editor = roti.locator('[data-ai-item-editor]');
  await editor.getByLabel('Calories').fill('220');
  await editor.getByLabel('Protein').fill('7');
  await editor.locator('[data-save-ai-item]').click();
  await expect(roti).toContainText('220');
  await expect(roti).toContainText('Your numbers');

  await sheet.getByRole('button', { name: 'Put on my plate' }).click();
  await sheet.locator('[data-log-plate]').click();
  await expect(
    page.locator('[aria-live]').filter({ hasText: 'Logged 2 foods to dinner' }),
  ).toHaveCount(1);
  const dinner = page.locator('[data-meal="dinner"]');
  await expect(dinner).toContainText('paneer bhurji', { ignoreCase: true, timeout: 10_000 });
});

test('a pack: typed from the label, the amount in grams, the numbers worked out', async ({
  page,
}) => {
  await startWithDemo(page, { tag: 'food-pack' });
  await openFood(page);
  await page.locator('[data-add-food]').click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('radio', { name: 'Snacks' }).click();
  await sheet.locator('[data-pack-food]').click();
  await sheet.locator('[data-label-manual]').click();
  const form = sheet.locator('[data-label-form]');
  await form.getByLabel('Product').fill('Rolled oats');
  await form.getByLabel('Calories').fill('389');
  await form.getByLabel('Protein').fill('13');
  await form.getByLabel('Carbs').fill('66');
  await form.getByLabel('Fat').fill('7');
  await form.getByLabel('Fibre').fill('10');
  await form.getByLabel('Amount').fill('40');
  await expect(form.locator('[data-label-result]')).toContainText('156 kcal · 5.2 g protein');
  await form.locator('[data-label-add]').click();
  await sheet.locator('[data-log-plate]').click();
  await expect(page.locator('[data-meal="snacks"]')).toContainText('Rolled oats', {
    timeout: 10_000,
  });
});

test('Pro photographs a label: only the printed numbers, then servings', async ({ page }) => {
  await signUpFresh(page, { tag: 'food-label' });
  await page.goto('/food');
  await page.locator('[data-add-food]').click();
  const sheet = page.getByRole('dialog');
  await sheet.locator('[data-pack-food]').click();
  await sheet.getByRole('button', { name: 'Turn on' }).click();
  await sheet.locator('[data-label-input]').setInputFiles({
    name: 'label.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGM4UaGBFTEMLQkAUtVaAV8W4QQAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  const form = sheet.locator('[data-label-form]');
  await expect(form.locator('[data-label-read]')).toContainText('could not be read');
  await expect(form.getByLabel('Product')).toHaveValue('TestFit Whey protein');
  await expect(form.getByLabel('Protein')).toHaveValue('80');
  // Fibre was not readable: left empty, never guessed.
  await expect(form.getByLabel('Fibre')).toHaveValue('');
  // One scoop by default, from the printed serving size.
  await expect(form.locator('[data-label-result]')).toContainText('132 kcal · 26.4 g protein');
  await form.getByLabel('Amount').fill('2');
  await expect(form.locator('[data-label-result]')).toContainText('264 kcal');
  await form.locator('[data-label-add]').click();
  await expect(sheet.locator('[data-plate]')).toContainText('TestFit Whey protein', {
    ignoreCase: true,
  });
});

test('foods come in the measures they are eaten in: a plate of biryani, ml of milk', async ({
  page,
}) => {
  await signUpFresh(page, { tag: 'food-measures' });
  await page.goto('/food');
  await page.locator('[data-add-food]').click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('searchbox').fill('chicken biryani');
  await sheet.locator('[data-food-results] [data-food-row]').first().click();
  const profile = sheet.locator('[data-food-profile]');
  await profile.getByRole('button', { name: 'Plate', exact: true }).click();
  await expect(profile.locator('[data-amount]')).toContainText('plate · 350 g');
  // "Half plate" typed the way it is ordered.
  await profile.getByPlaceholder(/Or type it/).fill('half plate');
  await profile.getByPlaceholder(/Or type it/).press('Enter');
  await expect(profile.locator('[data-amount]')).toContainText('175 g');
  await sheet.locator('[data-profile-action]').click();
  await expect(sheet.locator('[data-plate]')).toContainText('½ plate');

  await sheet.getByRole('searchbox').fill('milk');
  await sheet.locator('[data-food-results] [data-food-row]').first().click();
  await profile.getByRole('button', { name: 'ml', exact: true }).click();
  await profile.getByRole('textbox', { name: 'How many ml' }).fill('300');
  await sheet.locator('[data-profile-action]').click();
  await expect(sheet.locator('[data-plate]')).toContainText('300 ml');
});
