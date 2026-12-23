/* eslint-disable @typescript-eslint/no-explicit-any -- อ่าน store ผ่าน window ซึ่งไม่มี type */
import { expect, test, type Page } from '@playwright/test';
type W = { game: { getState: () => any } };
const st = <T>(p: Page, f: string) => p.evaluate((x) => new Function('g', `return ${x}`)((window as unknown as W).game.getState()), f) as Promise<T>;
const watch = (p: Page) => { const e: string[] = []; p.on('pageerror', (x) => e.push(x.message)); p.on('console', (m) => { if (m.type() === 'error') e.push(m.text()); }); return e; };
const begin = async (p: Page) => { await p.goto('/'); await p.getByRole('radio', { name: 'กรุงศรีอยุธยา' }).click(); await p.getByRole('button', { name: /^เริ่ม/ }).click(); await expect(p.locator('canvas')).toBeVisible({ timeout: 20000 }); };
const noOverflow = async (p: Page) => expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

test('เล่นคนเดียว: เรียนตำรา สร้าง เกณฑ์ เดินทัพ เดินเวลา บันทึก และเล่นต่อ', async ({ page: p }) => {
  const errs = watch(p); await begin(p);
  await p.getByRole('navigation').getByRole('button', { name: 'ตำรา' }).click();
  await p.locator('.tree').getByRole('button', { name: 'เรียน', exact: true }).first().click();
  await expect(p.getByText('กำลังเรียน', { exact: true })).toBeVisible();
  await p.evaluate(() => { const g = (window as unknown as W).game.getState(); g.pickProvince(g.view.players.me.capital); });
  await p.getByRole('tab', { name: /ก่อสร้าง/ }).click();
  await p.locator('.cards').getByRole('button', { name: /^(สร้าง|ยกเป็น)/ }).first().click();
  await expect(p.getByRole('button', { name: /ยกเลิก คืนของ/ })).toBeVisible();
  await p.getByRole('tab', { name: /เกณฑ์ทัพ/ }).click();
  await p.locator('.cards').getByRole('button', { name: 'เกณฑ์', exact: true }).first().click();
  await expect(p.locator('.progress')).toBeVisible();
  await noOverflow(p);
  // เลือกทัพหลัก แล้วเลือกเมืองอิสระที่ติดกัน
  await p.evaluate(() => { const g = (window as unknown as W).game.getState(), v = g.view, a = Object.values<any>(v.armies).filter((x) => x.owner === 'me').sort((x, y) => y.groups.length - x.groups.length)[0]; g.pickArmies([a.id]); const t = Object.values<any>(v.provinces).find((x) => !x.owner && Object.values<any>(v.armies).some((y) => y.at === x.id && y.owner === 'neutral')); g.setTarget(t.id); });
  await p.getByRole('button', { name: 'ยกทัพ', exact: true }).click();
  await expect.poll(() => st(p, 'Object.values(g.view.armies).some(a => a.owner === "me" && a.leg)')).toBe(true);
  await p.keyboard.press('Escape');
  await p.getByRole('button', { name: 'เร็ว', exact: true }).click();
  await expect.poll(() => st<number>(p, 'g.view.time'), { timeout: 40000 }).toBeGreaterThan(1440);
  await p.evaluate(() => (window as unknown as W).game.getState().open('settings'));
  await p.getByRole('button', { name: /บันทึกแล้วกลับ/ }).click();
  await p.waitForTimeout(500); await p.reload();
  await p.getByRole('button', { name: /เล่นต่อ/ }).click();
  await expect(p.locator('canvas')).toBeVisible();
  expect(await st<number>(p, 'g.view.time')).toBeGreaterThan(1440);
  expect(errs).toEqual([]);
});
test('ทุกแผงเปิดได้ ไม่ล้นจอ และแตะเมืองบนแผนที่ได้', async ({ page: p }) => {
  const errs = watch(p); await begin(p);
  for (const n of ['ตำรา', 'การทูต', 'การค้า', 'จารชน', 'ข่าว', 'อันดับ', 'ตั้งค่า']) {
    await p.getByRole('navigation').getByRole('button', { name: n }).click(); await expect(p.locator('.panel h2')).toBeVisible(); await noOverflow(p);
    expect(await p.locator('.panel .body').evaluate((e) => e.scrollWidth - e.clientWidth), n).toBeLessThanOrEqual(0);
    await p.getByRole('button', { name: 'ปิด' }).click();
  }
  await p.waitForTimeout(1200);
  const box = (await p.locator('canvas').boundingBox())!;
  await p.mouse.click(box.x + box.width / 2 + 60, box.y + box.height / 2 - 90);
  await expect.poll(() => st(p, '!!g.province || g.armies.length > 0')).toBe(true);
  expect(errs).toEqual([]);
});
test('ย่อทุกส่วนได้ แผงที่ย่อจำแท็บไว้ และจำค่าหลังเปิดใหม่', async ({ page: p }) => {
  const errs = watch(p); await begin(p);
  const canSee = (x: number, y: number) => p.evaluate(([a, b]) => document.elementFromPoint(a, b)?.tagName, [x, y] as const);
  await p.evaluate(() => { const g = (window as unknown as W).game.getState(); g.pickProvince(g.view.players.me.capital); });
  await p.getByRole('tab', { name: /เกณฑ์ทัพ/ }).click();
  await p.getByRole('button', { name: 'ย่อแผง' }).click();
  await expect(p.locator('.panel .body')).toBeHidden(); await expect(p.locator('.panel h2')).toBeVisible();
  await p.getByRole('button', { name: 'ขยายแผง' }).click();
  await expect(p.getByRole('tab', { name: /เกณฑ์ทัพ/ })).toHaveAttribute('aria-selected', 'true');
  await p.getByRole('button', { name: 'ย่อทั้งหมด' }).click();
  await expect(p.locator('.res')).toBeHidden(); await expect(p.locator('.advisor ol')).toBeHidden(); await expect(p.locator('.nav button')).toHaveCount(1); await expect(p.locator('.speed button')).toHaveCount(2); await noOverflow(p);
  const { width: w, height: h } = p.viewportSize()!; expect(await canSee(w / 2, h / 2)).toBe('CANVAS'); expect(await canSee(w / 2, h * 0.7)).toBe('CANVAS');
  // กดเมนูแล้วแผงต้องขยายให้เอง
  await p.getByRole('button', { name: 'ขยายเมนู' }).click(); await p.getByRole('navigation').getByRole('button', { name: 'การค้า' }).click(); await expect(p.locator('.panel .body')).toBeVisible();
  await p.getByRole('button', { name: 'ปิด' }).click(); await p.getByRole('button', { name: 'ย่อเมนู' }).click();
  await p.reload(); await begin(p); await expect(p.locator('.res')).toBeHidden(); await expect(p.locator('.nav button')).toHaveCount(1);
  await p.getByRole('button', { name: 'แสดงทุกแถบ' }).click(); await expect(p.locator('.res')).toBeVisible();
  expect(errs).toEqual([]);
});
test('ภาพเคลื่อนไหวเล่นตอนพักเวลา และปิดได้ในตั้งค่า', async ({ page: p }) => {
  const errs = watch(p); await begin(p); await p.waitForTimeout(1500);
  const still = async () => { const a = await p.screenshot(); await p.waitForTimeout(700); return a.equals(await p.screenshot()); };
  expect(await still()).toBe(false);
  const off = p.getByRole('checkbox', { name: /ภาพเคลื่อนไหว/ });
  await p.getByRole('navigation').getByRole('button', { name: 'ตั้งค่า' }).click(); await off.uncheck(); await p.waitForTimeout(400);
  expect(await still()).toBe(true);
  await p.reload(); await begin(p); await p.getByRole('navigation').getByRole('button', { name: 'ตั้งค่า' }).click(); await expect(off).not.toBeChecked();
  expect(errs).toEqual([]);
});
test('ทัพทิ้งรอยเท้าไว้ข้างหลัง และปิดได้ในตั้งค่า', async ({ page: p }) => {
  const errs = watch(p); await begin(p);
  await p.evaluate(() => { const g = (window as unknown as W).game.getState(); g.setMotion(false); g.foldAll(true); const v = g.view, a = Object.values<any>(v.armies).find((x) => x.owner === 'me' && x.at !== v.players.me.capital); void g.send({ type: 'moveArmy', armyId: a.id, target: v.players.me.capital }); });
  await expect.poll(() => st(p, 'Object.values(g.view.armies).some(a => a.owner === "me" && a.leg)')).toBe(true);
  await p.evaluate(() => (window as unknown as W).game.getState().setSpeed(3));
  await expect.poll(() => st(p, 'Object.values(g.view.armies).some(a => a.owner === "me" && a.leg && a.leg.departAt > 0)'), { timeout: 40000 }).toBe(true);
  await p.evaluate(() => (window as unknown as W).game.getState().setSpeed(0)); await p.waitForTimeout(5500);
  const shot = async () => { await p.waitForTimeout(500); return p.screenshot({ path: test.info().outputPath('trail.png') }); };
  const on = await shot(); await p.evaluate(() => (window as unknown as W).game.getState().setTrails(false)); const off = await p.waitForTimeout(500).then(() => p.screenshot());
  expect(on.equals(off)).toBe(false);
  await p.evaluate(() => (window as unknown as W).game.getState().setTrails(true)); expect((await shot()).equals(on)).toBe(true);
  expect(errs).toEqual([]);
});
test('เล่นกับเพื่อน: สองคนอยู่ห้องเดียวกันและคุยกันได้', async ({ browser, isMobile }) => {
  test.skip(isMobile, 'ใช้เซิร์ฟเวอร์เดียวกัน ตรวจบนจอใหญ่พอ');
  const open = async (name: string, k: string) => { const p = await (await browser.newContext({ baseURL: 'http://localhost:5173' })).newPage(); await p.goto('/'); await p.getByRole('button', { name: 'เล่นกับเพื่อน' }).click(); await p.getByLabel('ชื่อที่ให้เพื่อนเห็น').fill(name); await p.getByRole('button', { name: 'เข้าเล่น' }).click(); await p.getByRole('radio', { name: k }).click(); return p; };
  const [a, b] = await Promise.all([open('สมชาย', 'กรุงศรีอยุธยา'), open('สมหญิง', 'หงสาวดี')]);
  await a.getByRole('button', { name: 'ตั้งห้อง', exact: true }).click();
  await expect(a.getByRole('button', { name: 'คัดลอกลิงก์ชวนเพื่อน' })).toBeVisible();
  await b.getByRole('button', { name: 'เข้าร่วม' }).first().click();
  await expect(a.getByText(/สมหญิง/)).toBeVisible({ timeout: 10000 });
  await a.getByRole('button', { name: /เริ่มเลย/ }).click();
  await a.getByRole('button', { name: 'เข้าห้อง' }).click(); await b.getByRole('button', { name: 'เข้าห้อง' }).click();
  await Promise.all([a, b].map((p) => expect(p.locator('canvas')).toBeVisible({ timeout: 20000 })));
  for (const p of [a, b]) { await p.getByRole('navigation').getByRole('button', { name: 'ข่าว' }).click(); await p.getByRole('tab', { name: 'จดหมายทูต' }).click(); }
  await a.getByLabel('ข้อความ').fill('สวัสดีหงสาวดี'); await a.getByRole('button', { name: 'ส่ง', exact: true }).click();
  await expect(b.getByText('สวัสดีหงสาวดี')).toBeVisible();
  const t0 = await st<number>(b, 'g.view.time'); await expect.poll(() => st<number>(b, 'g.view.time'), { timeout: 15000 }).toBeGreaterThan(t0);
});
