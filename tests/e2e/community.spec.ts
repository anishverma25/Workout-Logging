import { expect, test, type Browser, type Page } from '@playwright/test';
import { ageAccount, signInAgain, signUpFresh } from './session';

/**
 * Community (November 2026, migration 0040) with two real accounts: the rules and a username
 * before the first post, asking anonymously, nothing in another member's page naming the
 * author, Macrotrophy Verified by email from the owner's SQL, Helpful and Best Answer, report
 * and block, and Home and More linking to Leaderboards & Community.
 */

const FAKE = 'http://localhost:54329';

// One switch is global (posting paused), so these run one after another.
test.describe.configure({ mode: 'serial' });

async function owner(fn: string, args: unknown[]) {
  const res = await fetch(`${FAKE}/__test/community-owner`, {
    method: 'POST',
    body: JSON.stringify({ fn, args }),
  });
  return (await res.json()) as { result?: unknown; error?: string };
}

async function secondPerson(browser: Browser) {
  const context = await browser.newContext(test.info().project.use);
  return { context, page: await context.newPage() };
}

/** Opens Ask, picks a username and accepts the rules on the way. */
async function joinCommunity(page: Page, username: string) {
  await page.goto('/community/new?kind=question');
  const form = page.locator('[data-pick-username]');
  await expect(form).toBeVisible();
  await form.getByLabel('Username').fill(username);
  await expect(form.getByText(`@${username} is free.`)).toBeVisible();
  await form.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('[data-rules]')).toBeVisible();
  // An explicit yes to the rules and the Terms comes first (app store rules, December 2026).
  await expect(page.locator('[data-zero-tolerance]')).toContainText('zero tolerance');
  await expect(page.locator('[data-accept-rules]')).toBeDisabled();
  await page.locator('[data-rules-agree] input').check();
  await page.locator('[data-accept-rules]').click();
  await expect(page.locator('[data-composer]')).toBeVisible();
}

const name = (tag: string) =>
  `${tag}${Date.now().toString(36).slice(-5)}${Math.floor(Math.random() * 90 + 10)}`;

test('ask anonymously, answer as a verified creator, best answer, block and report', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  // The asker.
  const askerEmail = await signUpFresh(page, { tag: 'asker' });
  // Anonymous posts need an account over 7 days old (December 2026).
  await ageAccount(askerEmail);
  await signInAgain(page, askerEmail);
  const askerName = name('asker');
  await joinCommunity(page, askerName);
  const title = `Protein on a veg diet ${Date.now()}`;
  await page.getByRole('radio', { name: 'Nutrition' }).click();
  await page.locator('[data-title]').fill(title);
  await page.locator('[data-body]').fill('I am at 70 g a day without whey. What do you eat?');
  await page.getByRole('switch', { name: 'Post anonymously' }).click();
  await expect(page.locator('[data-identity-preview]')).toContainText('Anonymous Lifter');
  await page.locator('[data-post-submit]').click();
  await expect(page).toHaveURL(/\/community\/p\//);
  const postUrl = page.url();
  await expect(page.locator('[data-post-title]')).toHaveText(title);
  await expect(page.locator('[data-post-page] [data-author-anon]').first()).toContainText(
    'Anonymous Lifter',
  );

  // The creator, verified by the owner by email.
  const other = await secondPerson(browser);
  const creatorEmail = await signUpFresh(other.page, { tag: 'creator' });
  const creatorName = name('coach');
  await joinCommunity(other.page, creatorName);
  expect((await owner('community_owner_verify', [creatorEmail])).result).toBe(
    `Verified: @${creatorName}`,
  );

  // The creator sees the question with no trace of who asked.
  await other.page.goto(postUrl);
  await expect(other.page.locator('[data-post-title]')).toHaveText(title);
  const html = await other.page.content();
  expect(html).not.toContain(askerName);
  await expect(other.page.locator('[data-post-page] header').first()).toContainText(
    'Anonymous Lifter',
  );

  // Answers with the username: the badge shows.
  await other.page
    .locator('[data-reply-body]')
    .fill('Soya chunks: about 52 g protein per 100 g dry. A katori at lunch adds 25 g.');
  await other.page.locator('[data-send-reply]').click();
  const reply = other.page.locator('[data-reply]').filter({ hasText: 'Soya chunks' });
  await expect(reply).toBeVisible();
  await expect(reply.locator('[data-verified]')).toBeVisible();

  // The asker marks it helpful and the best answer, and sees the activity.
  await page.goto('/community/activity');
  await expect(page.locator('[data-activity="reply"]').first()).toContainText(`@${creatorName}`);
  await page.goto(postUrl);
  const answer = page.locator('[data-reply]').filter({ hasText: 'Soya chunks' });
  await answer.locator('[data-helpful]').click();
  await expect(answer.locator('[data-helpful]')).toHaveAttribute('aria-pressed', 'true');
  await answer.locator('[data-mark-best]').click();
  await expect(page.locator('[data-best]')).toBeVisible();

  // The owner removes the badge: it goes, nothing else changes.
  expect((await owner('community_owner_unverify', [creatorEmail])).result).toBe(
    `No longer verified: @${creatorName}`,
  );
  await page.reload();
  await expect(
    page.locator('[data-reply]').filter({ hasText: 'Soya chunks' }).locator('[data-verified]'),
  ).toHaveCount(0);

  // The creator reports and blocks the anonymous asker, without ever seeing who it is.
  await other.page.goto(postUrl);
  await other.page.locator('[data-post-menu]').click();
  await other.page.getByRole('menuitem', { name: 'Report' }).click();
  await other.page.locator('[data-reason="spam"]').click();
  await other.page.locator('[data-send-report]').click();
  await expect(other.page.getByText('Thanks. We will check it.')).toBeVisible();
  await other.page.locator('[data-post-menu]').click();
  await other.page.getByRole('menuitem', { name: 'Block this anonymous author' }).click();
  await other.page.getByRole('button', { name: 'Block', exact: true }).click();
  await expect(other.page).toHaveURL(/\/community$/);
  await other.page.goto('/community/mine');
  await expect(other.page.getByText('Blocked')).toBeVisible();
  expect(await other.page.content()).not.toContain(askerName);
  await other.page.goto(postUrl);
  await expect(other.page.getByText('This post is not available')).toBeVisible();
  await other.context.close();
});

test('Home and More lead to Leaderboards & Community, one switch between them', async ({
  page,
}) => {
  await signUpFresh(page, { tag: 'hub' });
  await expect(page.getByRole('heading', { name: 'Leaderboards & Community' })).toBeVisible();
  await page.locator('[data-home-community]').click();
  await expect(page).toHaveURL(/\/community$/);
  await expect(page.getByRole('link', { name: 'Back to Home' })).toBeVisible();
  await page.getByRole('radio', { name: 'Leaderboards' }).click();
  await expect(page).toHaveURL(/\/groups$/);
  await expect(page.getByRole('heading', { name: 'Leaderboards', level: 1 })).toBeVisible();
  await page.getByRole('radio', { name: 'Community' }).click();
  await expect(page).toHaveURL(/\/community$/);
  await page.goto('/more');
  await page
    .getByRole('navigation', { name: 'More' })
    .getByRole('link', { name: /Leaderboards & Community/ })
    .click();
  await expect(page).toHaveURL(/\/community$/);
});

test('posting can be paused by the owner without breaking reading', async ({ page }) => {
  await signUpFresh(page, { tag: 'paused' });
  await joinCommunity(page, name('pause'));
  expect(
    (await owner('community_owner_switch', ['community_posting', false])).error,
  ).toBeUndefined();
  try {
    await page.goto('/community/new?kind=journey');
    await expect(page.locator('[data-write-blocked="paused"]')).toBeVisible();
    await page.goto('/community');
    await expect(page.locator('[data-community-page]')).toBeVisible();
  } finally {
    await owner('community_owner_switch', ['community_posting', true]);
  }
});

/** A small solid-colour PNG, drawn by the browser so no file ships with the tests. */
async function pngFile(page: Page, colour: string, name: string) {
  const base64 = await page.evaluate((c) => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 640, 480);
    return canvas.toDataURL('image/png').split(',')[1]!;
  }, colour);
  return { name, mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') };
}

test('photos and fonts: remove before posting, a font on the post, then X, Escape and the back gesture close the viewer and stay on the post', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signUpFresh(page, { tag: 'photos' });
  await joinCommunity(page, name('pics'));
  await page.goto('/community/new?kind=journey');
  await expect(page.locator('[data-composer]')).toBeVisible();
  await page.locator('[data-title]').fill(`Leg day progress ${Date.now()}`);
  await page.locator('[data-body]').fill('Twelve weeks of squats, three photos from the gym.');
  await page
    .locator('[data-photo-input]')
    .setInputFiles([
      await pngFile(page, '#884422', 'a.png'),
      await pngFile(page, '#224488', 'b.png'),
      await pngFile(page, '#228844', 'c.png'),
    ]);
  await expect(page.locator('[data-photo-draft]')).toHaveCount(3);
  // Remove works on the first tap and leaves the others.
  await page.locator('[data-photo-draft]').nth(2).locator('[data-remove-photo]').click();
  await expect(page.locator('[data-photo-draft]')).toHaveCount(2);
  // A font, chosen in the composer, shows on the post.
  await page.locator('[data-font-choice="marker"]').click();
  await expect(page.locator('[data-font-choice="marker"]')).toHaveAttribute('aria-checked', 'true');
  await page.locator('[data-post-submit]').click();
  await expect(page).toHaveURL(/\/community\/p\//);
  const postUrl = page.url();
  await expect(page.locator('[data-post-title]')).toHaveAttribute('data-font', 'marker');
  await expect(page.locator('[data-photos] button')).toHaveCount(2);
  // A new account's photos wait for review: the author sees them marked, others do not.
  await expect(page.locator('[data-photos]')).toContainText('Under review');

  // X closes, even with two photos (the next-photo area used to sit on top of it).
  await page.locator('[data-photos] button').first().click();
  const viewer = page.locator('[data-lightbox]');
  await expect(viewer).toBeVisible();
  await page.locator('[data-lightbox-close]').click();
  await expect(viewer).toHaveCount(0);
  expect(page.url().split('#')[0]).toBe(postUrl.split('#')[0]);

  // Back closes the photo, not the post.
  await page.locator('[data-photos] button').first().click();
  await expect(viewer).toBeVisible();
  await page.goBack();
  await expect(viewer).toHaveCount(0);
  await expect(page.locator('[data-post-title]')).toBeVisible();
  expect(page.url().split('#')[0]).toBe(postUrl.split('#')[0]);

  // Escape closes too, and Back after that leaves the post as usual.
  await page.locator('[data-photos] button').nth(1).click();
  await expect(viewer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await expect(page.locator('[data-post-title]')).toBeVisible();
});

test('tag someone with @: pick them from the list, they get it in Activity, the name links to them', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  // The person who will be tagged.
  const other = await secondPerson(browser);
  await signUpFresh(other.page, { tag: 'tagged' });
  const taggedName = name('tagd');
  await joinCommunity(other.page, taggedName);

  // The writer asks a question, then tags them in a reply from the list.
  await signUpFresh(page, { tag: 'tagger' });
  await joinCommunity(page, name('tagr'));
  await page.getByRole('radio', { name: 'Training' }).click();
  await page.locator('[data-title]').fill(`Who knows good shoulder work ${Date.now()}`);
  await page.locator('[data-body]').fill('Looking for a simple routine for my shoulders.');
  await page.locator('[data-post-submit]').click();
  await expect(page).toHaveURL(/\/community\/p\//);
  const postUrl = page.url();

  const box = page.locator('[data-reply-body]');
  await box.click();
  await box.pressSequentially(`Asking @${taggedName.slice(0, 5)}`);
  const option = page.locator(`[data-mention-option="${taggedName}"]`);
  await expect(option).toBeVisible();
  await option.click();
  await expect(box).toHaveValue(`Asking @${taggedName} `);
  await expect(box).toBeFocused();
  await box.pressSequentially('what do you think?');
  await page.locator('[data-send-reply]').click();
  const sent = page.locator('[data-reply]').filter({ hasText: 'what do you think?' });
  await expect(sent.locator(`[data-mention-link="${taggedName}"]`)).toBeVisible();
  await sent.locator(`[data-mention-link="${taggedName}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/community/u/${taggedName}$`));

  // They are told once, and the activity opens the thread.
  await other.page.goto('/community/activity');
  const row = other.page.locator('[data-activity="mention"]');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('mentioned you');
  await row.click();
  await expect(other.page).toHaveURL(postUrl);
  await other.context.close();
});
