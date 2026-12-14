// Anonymous usage counts for the site owner, against the Firebase emulators and the real security rules:
// asked once after the tour, sent only with consent, writable only within limits, readable only by owners.
import { test, expect, openApp, useAccounts, newEmail, signUp, EMULATORS } from './helpers.mjs';

const DOCS = `http://${EMULATORS.firestore}/v1/projects/${EMULATORS.project}/databases/(default)/documents`;
const ADMIN = { Authorization: 'Bearer owner' };
const localDay = (page) => page.evaluate(() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
async function counts(request, day) {
  const r = await request.get(`${DOCS}/stats/${day}`, { headers: ADMIN });
  if (r.status() === 404) return {};
  const f = (await r.json()).fields || {};
  return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, +v.integerValue]));
}

test.describe('first visit with accounts on', () => {
  test.use({ firstVisit: true });

  test('the question comes once, after the tour, and can be changed from the bookcase', async ({ page }) => {
    await useAccounts(page);
    await page.goto('./');
    await page.click('.tour-skip');                                  // 以后再说
    const ask = page.locator('.consent');
    await expect(ask).toContainText('帮这个网站变得更好');
    await expect(ask).toContainText('不会发送你是谁');
    await ask.locator('[data-u="no"]').click();
    await expect(ask).toHaveCount(0);
    expect(await page.evaluate(() => PTL.usage.consent())).toBe('no');
    await expect(page.locator('.home-note [data-usage]')).toHaveText('匿名统计：未允许');

    await page.reload();
    await expect(page.locator('#newbtn')).toBeVisible();
    await page.waitForTimeout(1500);
    await expect(ask).toHaveCount(0);                                // answered: not asked again

    await page.click('.home-note [data-usage]');
    await expect(ask).toContainText('现在：未允许');
    await ask.locator('[data-u="yes"]').click();
    await expect(page.locator('.home-note [data-usage]')).toHaveText('匿名统计：已允许');
    expect(await page.evaluate(() => PTL.usage.consent())).toBe('yes');
  });
});

test('with consent, counts reach the day\'s record; the rules refuse anything else; only owners read them', async ({ page, request }) => {
  page.allowErrors(/status of 403|@firebase\/firestore/);           // the refused writes below, logged by the browser
  await useAccounts(page);
  await page.addInitScript(() => localStorage.setItem('ptl:usage', 'yes'));
  await openApp(page);
  const day = await localDay(page);
  const before = await counts(request, day);
  await page.evaluate(() => { PTL.usage.bump('lookups', 3); PTL.usage.bump('not_a_counter'); return PTL.usage.flush(); });
  await expect.poll(async () => (await counts(request, day)).lookups || 0).toBe((before.lookups || 0) + 3);
  const after = await counts(request, day);
  expect(after.visits).toBeGreaterThanOrEqual((before.visits || 0) + 1);
  expect(Object.keys(after).every((k) => k !== 'not_a_counter')).toBe(true);

  // straight to the database, past the app: what a visitor's browser may and may not do
  const tries = await page.evaluate(async (d) => {
    const fb = await import(new URL('vendor/firebase.mjs', document.baseURI).href);
    const fs = fb.getFirestore();
    const run = (p) => p.then(() => 'ok', (e) => e.code);
    return {
      add: await run(fb.setDoc(fb.doc(fs, 'stats', d), { tts: fb.increment(1) }, { merge: true })),
      unknown: await run(fb.setDoc(fb.doc(fs, 'stats', d), { email: 'x' }, { merge: true })),
      tooMany: await run(fb.setDoc(fb.doc(fs, 'stats', d), { visits: fb.increment(5000) }, { merge: true })),
      lower: await run(fb.setDoc(fb.doc(fs, 'stats', d), { visits: fb.increment(-1) }, { merge: true })),
      oldDay: await run(fb.setDoc(fb.doc(fs, 'stats', '2020-01-01'), { visits: fb.increment(1) }, { merge: true })),
      read: await run(fb.getDocs(fb.collection(fs, 'stats'))),
    };
  }, day);
  expect(tries).toEqual({ add: 'ok', unknown: 'permission-denied', tooMany: 'permission-denied', lower: 'permission-denied', oldDay: 'permission-denied', read: 'permission-denied' });

  // a signed-in account that is not an owner: no 站长统计
  const email = newEmail();
  await signUp(page, email);
  await page.waitForTimeout(1000);
  await expect(page.locator('.tool-item[data-tool="view:owner"]')).toHaveCount(0);

  // with an owners/<uid> record (which only the Firebase console can write): the page appears and shows the counts
  const uid = await page.evaluate(() => PTL.user().uid);
  const w = await request.patch(`${DOCS}/owners/${uid}`, { headers: ADMIN, data: { fields: { note: { stringValue: 'site owner' } } } });
  expect(w.ok()).toBe(true);
  await page.reload();
  await expect(page.locator('.tool-item[data-tool="view:owner"]')).toBeVisible({ timeout: 20_000 });
  await page.click('.tool-item[data-tool="view:owner"]');
  await expect(page.locator('#viewpane .dt')).toHaveText('站长统计');
  await expect(page.locator('.ins-tile').first()).toContainText('访问');
  await expect(page.locator('#own-daily svg .ch-bar').first()).toBeVisible();
  await expect(page.locator('.ins-list').first()).toContainText('查词');

  // an owner record cannot be written from a browser, even one's own
  expect(await page.evaluate(async (id) => {
    const fb = await import(new URL('vendor/firebase.mjs', document.baseURI).href);
    return fb.setDoc(fb.doc(fb.getFirestore(), 'owners', id + 'x'), { note: 'me too' }).then(() => 'ok', (e) => e.code);
  }, uid)).toBe('permission-denied');
});
