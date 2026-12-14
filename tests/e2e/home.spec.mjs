// 首页 (the bookcase), the first-visit tour with its sample book, and 学习数据.
import { test, expect, openApp } from './helpers.mjs';

const today = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

test.describe('a first visit', () => {
  test.use({ firstVisit: true });

  test('the tour walks through the page, puts the sample book on the shelf and opens it', async ({ page }) => {
    // accounts off, so the statistics question (which would go to Firebase) is never asked
    await page.route('**/config.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: 'window.PTL_CONFIG={firebase:null};' }));
    await page.goto('./');
    const card = page.locator('.tour-card');
    await expect(card).toContainText('欢迎来到中英对照阅读库');
    await expect(page.locator('.tour-next')).toBeFocused();
    await page.click('.tour-next');
    await expect(card).toContainText('你的书柜');
    await expect(page.locator('.tour-n')).toHaveText('1 / 10');
    await page.keyboard.press('ArrowRight');
    await expect(card).toContainText('添加读物');
    await page.click('.tour-next');
    await expect(card).toContainText('一本示例书');
    await expect(page.locator('.case .book')).toHaveCount(1);
    await expect(page.locator('.tour-next')).toHaveText('打开它');
    await page.click('.tour-next');
    await expect(card).toContainText('换一种读法');
    await expect(page.locator('#userdoc .dt')).toHaveText('Of Studies');
    await expect(page.locator('#userdoc p.en').first()).toContainText('Studies serve for delight');
    await expect(page.locator('#userdoc p.zh').first()).toContainText('求学有三种用处');
    await expect(page.locator('#userdoc .chip').first()).toHaveText('示例书');
    for (const t of ['查词和标注', '听书', '阅读设置', '搜索与跳转', '账号与 AI 服务', '学习数据']) {
      await page.click('.tour-next');
      await expect(card).toContainText(t);
    }
    await expect(page.locator('.tour-next')).toHaveText('完成');
    await page.click('.tour-next');
    await expect(page.locator('.tour')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('ptl:tour-done'))).toBe('1');

    // seen once: a reload goes straight to the page; the bookcase can start it again, and Esc ends it
    await page.reload();
    await expect(page.locator('#newbtn')).toBeVisible();
    await page.click('.tool-item:has-text("首页")');
    await expect(page.locator('.case .book')).toHaveCount(1);
    await page.waitForTimeout(900);
    await expect(page.locator('.tour')).toHaveCount(0);
    await page.click('.home-note [data-tour]');
    await expect(card).toContainText('欢迎');
    await page.keyboard.press('Escape');
    await expect(page.locator('.tour')).toHaveCount(0);
    await expect(page.locator('.consent')).toHaveCount(0);
  });

  test('以后再说 ends the tour for good and adds nothing', async ({ page }) => {
    await page.route('**/config.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: 'window.PTL_CONFIG={firebase:null};' }));
    await page.goto('./');
    await page.click('.tour-skip');
    await expect(page.locator('.tour')).toHaveCount(0);
    await expect(page.locator('.case .book')).toHaveCount(0);
    await expect(page.locator('.home-act [data-sample]')).toBeVisible();
  });
});

test('the bookcase: sample book, shelves, the card, dragging between shelves, opening a book', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('#viewpane .dt')).toHaveText('我的书柜');
  await expect(page.locator('.case .book')).toHaveCount(0);
  await page.click('.home-act [data-sample]');
  await expect(page.locator('.case .book')).toHaveCount(1);
  await expect(page.locator('.home-act [data-sample]')).toHaveCount(0);
  await expect(page.locator('#viewpane .dz')).toContainText('1 本读物');

  // a second shelf, then drag the book onto it
  await page.click('.case [data-newshelf]');
  await expect(page.locator('#modal .mtitle')).toHaveText('新建文件夹');
  await page.locator('#modal .finput').first().fill('HIST 7B');
  await page.locator('#modal .btn.primary').click();
  await expect(page.locator('.case .shelf')).toHaveCount(2);
  await expect(page.locator('.case .shelf').nth(1)).toContainText('HIST 7B');
  await expect(page.locator('#nav')).toContainText('HIST 7B');
  await page.waitForTimeout(300);                                    // the folder's database echo redraws the shelf once more
  await page.locator('.case .book').dragTo(page.locator('.case .shelf-row').nth(1));
  await expect(page.locator('.case .shelf').nth(1).locator('.book')).toHaveCount(1);
  await expect(page.locator('.case .shelf').nth(0).locator('.book')).toHaveCount(0);

  // the card says what the book is; a click opens it
  await page.locator('.case .book').hover();
  await expect(page.locator('.bk-card')).toContainText('Of Studies');
  await expect(page.locator('.bk-card')).toContainText('Francis Bacon');
  await expect(page.locator('.bk-card')).toContainText('示例书');
  await page.locator('.case .book').click();
  await expect(page.locator('#userdoc .dt')).toHaveText('Of Studies');
  await expect(page.locator('.bk-card')).toBeHidden();

  // back home: the book can be deleted like any other
  await page.click('.tool-item:has-text("首页")');
  await page.locator('.case .book').click({ button: 'right' });
  await page.locator('.pop-item', { hasText: '删除' }).click();
  await page.locator('#modal .btn.primary, #modal .btn.danger').first().click();
  await expect(page.locator('.case .book')).toHaveCount(0);
});

test('学习数据 shows reading time, a chart with a table view, and an empty state before any reading', async ({ page }) => {
  await openApp(page);
  await page.click('.tool-item:has-text("学习数据")');
  await expect(page.locator('.ins-empty')).toContainText('还没有阅读记录');

  const d = today();
  await page.evaluate((day) => {
    localStorage.setItem('ptl:read-log', JSON.stringify({ [day]: { 'some-doc': 1500 } }));
    localStorage.setItem('ptl:learn-stats', JSON.stringify({ days: { [day]: { r: 12, m: 10, a: 7 } }, win: { e: 0, r: 0 } }));
  }, d);
  await page.reload();
  await page.click('.tool-item:has-text("学习数据")');
  await expect(page.locator('.ins-tile').first()).toContainText('25 分');
  await expect(page.locator('.ins-tile').nth(1)).toContainText('12');
  await expect(page.locator('.ins-tile').nth(2)).toContainText('70%');
  await expect(page.locator('#ins-daily svg .ch-bar')).toHaveCount(1);
  await page.click('.ins-range [data-r="90"]');
  await expect(page.locator('.ins-range [data-r="90"]')).toHaveAttribute('aria-pressed', 'true');
  await page.click('#viewpane [data-table]');
  await expect(page.locator('#ins-daily-table tbody tr')).toHaveCount(1);
  await expect(page.locator('#ins-daily-table')).toContainText('25 分');
});
