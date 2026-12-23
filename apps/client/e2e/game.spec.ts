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
    await p.getByRole('button', { name: 'ปิด', exact: true }).click();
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
  await expect(p.locator('.res')).toBeHidden(); await expect(p.locator('.advisor .say')).toBeHidden(); await expect(p.locator('.nav button')).toHaveCount(1); await expect(p.locator('.speed button')).toHaveCount(2); await noOverflow(p);
  const { width: w, height: h } = p.viewportSize()!; expect(await canSee(w / 2, h / 2)).toBe('CANVAS'); expect(await canSee(w / 2, h * 0.7)).toBe('CANVAS');
  // กดเมนูแล้วแผงต้องขยายให้เอง
  await p.getByRole('button', { name: 'ขยายเมนู' }).click(); await p.getByRole('navigation').getByRole('button', { name: 'การค้า' }).click(); await expect(p.locator('.panel .body')).toBeVisible();
  await p.getByRole('button', { name: 'ปิด', exact: true }).click(); await p.getByRole('button', { name: 'ย่อเมนู' }).click();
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
type Ask = { headers: Record<string, string>; body: any };
/** API จำลอง: ตอบตามฟังก์ชันที่ให้มา ไม่มีคำขอใดออกไปถึงผู้ให้บริการจริง */
const mockKing = async (p: Page, answer: (a: Ask, n: number) => { status?: number; json: unknown }) => {
  const asks: Ask[] = [], cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await p.context().route('https://api.anthropic.com/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cors });
    const a = { headers: await r.request().allHeaders(), body: r.request().postDataJSON() }; asks.push(a);
    const x = answer(a, asks.length); await r.fulfill({ status: x.status ?? 200, headers: cors, json: x.json });
  });
  return asks;
};
const says = (d: object, stop = 'end_turn') => ({ json: { id: 'msg_1', type: 'message', role: 'assistant', model: 'test', stop_reason: stop, stop_sequence: null, usage: { input_tokens: 5000, output_tokens: 500 }, content: [{ type: 'text', text: JSON.stringify({ stance: 'balanced', targets: [], hold: [], diplomacy: [], answers: [], letters: [], plan: '', ...d }) }] } });
const addKey = async (p: Page) => { await p.getByRole('navigation').getByRole('button', { name: 'ตั้งค่า' }).click(); await p.getByLabel('คีย์ API').fill('sk-test-only'); await p.getByRole('radio', { name: /Sonnet/ }).check(); await p.getByRole('button', { name: 'เปิดใช้', exact: true }).click(); };
const write = async (p: Page, to: string, text: string) => { if (!(await p.getByRole('tab', { name: 'จดหมายทูต' }).isVisible())) await p.getByRole('navigation').getByRole('button', { name: 'ข่าว' }).click(); await p.getByRole('tab', { name: 'จดหมายทูต' }).click(); await p.getByLabel('ผู้รับ').selectOption({ label: to }); await p.getByLabel('ข้อความ').fill(text); await p.getByRole('button', { name: 'ส่ง', exact: true }).click(); };

test('กษัตริย์ AI ตอบจดหมาย เสนอสงบศึก วางแผนเอง และคีย์อยู่ในเครื่องเท่านั้น', async ({ page: p }) => {
  const errs = watch(p), asks = await mockKing(p, (a) => says(/เพิ่งมีสาส์นจาก/.test(a.body.messages[0].content) ? { stance: 'defend', letters: [{ to: 'me', text: 'ข้าได้อ่านสาส์นของท่านแล้ว' }], diplomacy: [{ to: 'me', act: 'offerPassage', coin: 0 }], plan: 'รอดูท่าที' } : {}));
  await begin(p); await addKey(p); await expect(p.getByText(/เปิดใช้ Sonnet/)).toBeVisible(); await noOverflow(p);
  expect(await p.locator('.panel .body').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await p.screenshot({ path: test.info().outputPath('settings.png') });
  await write(p, 'หงสาวดี', 'มาเป็นมิตรกันเถิด');
  await expect(p.getByText('ข้าได้อ่านสาส์นของท่านแล้ว')).toBeVisible({ timeout: 15000 }); await noOverflow(p);
  await p.screenshot({ path: test.info().outputPath('chat.png') });
  await expect.poll(() => st<string[]>(p, 'Object.values(g.view.proposals).map(x => x.from + x.kind)')).toEqual(['ai-honpassage']);
  const a = asks[0]; expect(a.headers.authorization).toBe('Bearer sk-test-only'); expect(a.body.system[1].text).toContain('หงสาวดี'); expect(a.body.messages[0].content).toContain('มาเป็นมิตรกันเถิด'); expect(a.body.fallbacks).toBe('default');
  expect(await st<number>(p, 'g.brain.spent')).toBeCloseTo(0.015, 4);
  // เวลาเดินแล้วประชุมเองโดยไม่ต้องมีใครทัก
  const n = asks.length; await p.getByRole('button', { name: 'ปิด', exact: true }).click(); await p.evaluate(() => (window as unknown as W).game.getState().setSpeed(1));
  await expect.poll(() => asks.length, { timeout: 15000 }).toBeGreaterThan(n); expect(asks.at(-1)!.body.messages[0].content).toContain('ประชุมขุนนาง');
  // คีย์ไม่ติดไปกับไฟล์บันทึกเกม และลบได้
  await p.getByRole('navigation').getByRole('button', { name: 'ตั้งค่า' }).click(); await p.getByRole('button', { name: 'ลบคีย์' }).click();
  expect(await p.evaluate(() => JSON.stringify(localStorage))).not.toContain('sk-test-only'); expect(await st(p, 'JSON.stringify(g.view)')).not.toContain('sk-test-only');
  expect(errs).toEqual([]);
});
test('คีย์ผิด คำตอบพัง และใช้ครบงบ: บอกผู้เล่นและเกมเล่นต่อได้', async ({ page: p }) => {
  let mode = 'cut'; const asks = await mockKing(p, () => (mode === 'bad' ? { status: 401, json: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } } : mode === 'cut' ? ((mode = 'ok'), says({}, 'max_tokens')) : says({ letters: [{ to: 'me', text: 'ตอบได้ในครั้งที่สอง' }] })));
  await begin(p); await addKey(p); await write(p, 'ล้านนา', 'สวัสดี');
  await expect(p.getByText('ตอบได้ในครั้งที่สอง')).toBeVisible({ timeout: 20000 }); expect(asks).toHaveLength(2);
  await p.evaluate(() => { const g = (window as unknown as W).game.getState(); g.setBrain({ ...g.brain, cap: 0.5, spent: 0.49 }); });
  await write(p, 'ล้านนา', 'อีกครั้ง'); await expect(p.getByText(/ใช้ครบงบ/)).toBeVisible({ timeout: 15000 });
  const n = asks.length; await write(p, 'ล้านนา', 'ยังอยู่ไหม'); await p.waitForTimeout(1500); expect(asks).toHaveLength(n);
  mode = 'bad'; await p.evaluate(() => { const g = (window as unknown as W).game.getState(); g.setBrain({ ...g.brain, spent: 0 }); });
  await write(p, 'ล้านนา', 'ฮัลโหล'); await expect(p.getByText(/คีย์ใช้ไม่ได้/)).toBeVisible({ timeout: 15000 });
  await p.evaluate(() => (window as unknown as W).game.getState().setSpeed(3)); const t = await st<number>(p, 'g.view.time'); await expect.poll(() => st<number>(p, 'g.view.time'), { timeout: 20000 }).toBeGreaterThan(t + 120);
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
test('เสียงดังในเกม ปิดได้จากแถบบน ปรับแยกได้ และจำค่าไว้', async ({ page: p }, info) => {
  const errs = watch(p); await begin(p);
  // เสียงดังเป็นช่วง ๆ จึงวัดค่าดังสุดในหนึ่งวินาที
  const peak = () => p.evaluate(async () => { const m = await import('/src/sound.ts' as string); let n = 0; for (let i = 0; i < 25; i++) { n = Math.max(n, m.loudness()); await new Promise((r) => setTimeout(r, 40)); } return n as number; });
  await expect.poll(peak, { timeout: 10000 }).toBeGreaterThan(0.005);
  await p.getByRole('button', { name: 'ปิดเสียงทั้งหมด' }).click();
  await expect.poll(peak, { timeout: 10000 }).toBeLessThan(0.0005);
  await p.getByRole('button', { name: 'เปิดเสียง', exact: true }).click();
  await expect.poll(peak, { timeout: 10000 }).toBeGreaterThan(0.005);
  const gear = p.getByRole('navigation').getByRole('button', { name: 'ตั้งค่า' }); await gear.click();
  await p.getByRole('slider', { name: 'ดนตรี' }).fill('0'); await p.getByRole('slider', { name: 'เสียงธรรมชาติ' }).fill('0');
  await expect.poll(peak, { timeout: 15000 }).toBeLessThan(0.0005);
  await p.screenshot({ path: info.outputPath('sound.png') }); await noOverflow(p);
  const when = await p.locator('.season').boundingBox(), mute = await p.getByRole('button', { name: 'ปิดเสียงทั้งหมด' }).boundingBox();
  expect(when!.x + when!.width <= mute!.x).toBe(true);
  await p.evaluate(async () => (await import('/src/sound.ts' as string)).play('gong')); expect(await peak()).toBeGreaterThan(0.005);
  await p.reload(); await begin(p); await gear.click(); await expect(p.getByRole('slider', { name: 'ดนตรี' })).toHaveValue('0');
  expect(errs).toEqual([]);
});
test('สิ่งก่อสร้างแยกหมวด ลงเรือ ศึกทางน้ำ และปิดปากน้ำแสดงบนจอ', async ({ page: p }) => {
  const errs = watch(p); await p.goto('/'); await p.getByRole('radio', { name: 'ปัตตานี' }).click(); await p.getByRole('button', { name: /^เริ่ม/ }).click(); await expect(p.locator('canvas')).toBeVisible({ timeout: 20000 });
  await p.evaluate(() => { const g = (window as unknown as W).game.getState(); g.pickProvince(g.view.players.me.capital); });
  await p.getByRole('tab', { name: /ก่อสร้าง/ }).click();
  for (const n of ['ทำกิน', 'การทหาร', 'ป้องกันเมือง', 'ทางน้ำ']) await expect(p.getByRole('region', { name: n })).toBeVisible();
  await expect(p.getByRole('region', { name: 'ทางน้ำ' }).getByText('ป้อมปืนริมน้ำ')).toBeVisible(); await noOverflow(p);
  await p.getByRole('region', { name: 'ทางน้ำ' }).scrollIntoViewIfNeeded(); await p.screenshot({ path: test.info().outputPath('build.png') });
  // เรือที่จอดกับทัพบกในเมืองเดียวกันรวมเป็นทัพที่ลงเรือได้
  await p.evaluate(() => { const g = (window as unknown as W).game.getState(), v = g.view, a = Object.values<any>(v.armies).find((x) => x.owner === 'me' && x.at === v.players.me.capital && !x.groups.some((u: any) => u.key === 'warGalley')); g.pickArmies([a.id]); });
  await expect(p.getByText(/มีเรือจอดที่นี่/)).toBeVisible(); await p.getByRole('button', { name: /รวมกับอีก/ }).click(); await expect(p.getByText('บรรทุก', { exact: true })).toBeVisible();
  await p.screenshot({ path: test.info().outputPath('aboard.png') });
  // วาดศึกทางน้ำกับการปิดปากน้ำจากสถานะที่กำหนดเอง ตอนพักเวลา
  await p.evaluate(() => {
    const store = (window as unknown as W).game, g = store.getState(), v = structuredClone(g.view), cap = v.players.me.capital; g.pickArmies([]);
    v.provinces[cap].blockade = 'ai-nst'; const mine = Object.values<any>(v.armies).find((x) => x.owner === 'me' && x.groups.some((u: any) => u.key === 'warGalley')); const sea = v.visible.find((id: string) => id >= 'p183' && id <= 'p202');
    mine.at = sea; v.armies.foe = { ...structuredClone(mine), id: 'foe', owner: 'ai-nst', at: sea }; v.battles[sea] = { id: 'b', provinceId: sea, startedAt: v.time, rounds: 1, naval: true, defender: 'ai-nst', att: { owners: ['me'], start: { warGalley: 3 }, losses: {} }, def: { owners: ['ai-nst'], start: { warGalley: 3 }, losses: {} } };
    v.reports.push({ id: 'r', provinceId: sea, at: v.time, rounds: 5, naval: true, winner: 'att', att: { owners: ['me'], start: { warGalley: 3 }, losses: { warGalley: 1 } }, def: { owners: ['ai-nst'], start: { warGalley: 3 }, losses: { warGalley: 3 } } });
    v.notifications.push({ id: 'n', kind: 'fortFire', priority: 'normal', params: {}, provinceId: cap, createdAt: v.time, read: true }); g.set({ view: v }); g.foldAll(true); g.look(sea);
  });
  await p.waitForTimeout(1100); await p.screenshot({ path: test.info().outputPath('seabattle.png') });
  await p.evaluate(() => { const g = (window as unknown as W).game.getState(); g.foldAll(false); g.pickProvince(g.view.players.me.capital); });
  await expect(p.getByText(/ปิดปากน้ำอยู่/)).toBeVisible(); await noOverflow(p); await p.screenshot({ path: test.info().outputPath('blockade.png') });
  await p.evaluate(() => { const g = (window as unknown as W).game.getState(); g.set({ newsTab: 'battles' }); g.open('news'); }); await expect(p.locator('.issue .tag.wet')).toHaveText('ทางน้ำ');
  await p.evaluate(() => (window as unknown as W).game.getState().open('rank')); await expect(p.getByText(/คะแนนที่ต้องใช้จะลดลงทุกวัน/)).toBeVisible();
  expect(errs).toEqual([]);
});
test('เอฟเฟ็คศึกและเหตุการณ์ขึ้นบนแผนที่ ปิดภาพเคลื่อนไหวแล้วหายหมด', async ({ page: p }) => {
  const errs = watch(p); await begin(p);
  const put = (o: { kinds?: string[]; battle?: boolean }) => p.evaluate((x) => {
    const store = (window as unknown as W).game, g = store.getState(), v = structuredClone(g.view), cap = v.players.me.capital; g.foldAll(true);
    for (const [i, k] of (x.kinds ?? []).entries()) v.notifications.push({ id: `${k}${i}${Date.now()}`, playerId: 'me', kind: k, priority: 'normal', params: { building: 'ตลาด', level: 2, unit: 'ช้างศึก', count: 3 }, provinceId: cap, createdAt: v.time });
    if (x.battle) {
      const own = Object.values<any>(v.armies).filter((a) => a.owner === 'me')[0], at = Object.values<any>(v.provinces).find((q) => !q.owner && !q.hidden && !q.id.startsWith('p19') && Object.values<any>(v.armies).some((a) => a.at === q.id)).id;
      own.at = at; own.groups = ['archer', 'musketeer', 'cannon', 'cavalry', 'warElephant'].map((key) => ({ key, count: 2, hpPool: 40 })); const side = (o: string) => ({ owners: [o], start: { levy: 3 }, losses: {} });
      v.battles[at] = { id: 'b', provinceId: at, startedAt: v.time, rounds: 3, defender: 'neutral', att: side('me'), def: side('neutral') }; g.look(at);
    } else g.look(cap);
    store.setState({ view: v });
  }, o);
  const snap = async (n: string, ms: number) => { await p.waitForTimeout(ms); await p.screenshot({ path: test.info().outputPath(`${n}.png`) }); };
  await put({ battle: true }); await snap('melee', 1300);
  await put({ kinds: ['cityTaken', 'buildDone'] }); await snap('won', 900); await p.waitForTimeout(6000);
  await put({ kinds: ['cityLost', 'recruitDone'] }); await snap('lost', 700); await p.waitForTimeout(6000);
  await put({ kinds: ['researchDone', 'warDeclared'] }); await snap('lotus', 800);
  // ปิดกลางคัน คำลอยและไฟต้องหายไปทันที ภาพนิ่งสนิท
  await put({ kinds: ['cityTaken', 'cityLost'], battle: true }); await p.waitForTimeout(300); await p.evaluate(() => (window as unknown as W).game.getState().setMotion(false)); await p.waitForTimeout(5500);
  const a = await p.screenshot(); await p.waitForTimeout(600); expect(a.equals(await p.screenshot())).toBe(true); await noOverflow(p);
  expect(errs).toEqual([]);
});
test('เสียงเอฟเฟ็คทุกตัวได้ยินและไม่แตก', async ({ page: p }) => {
  await p.goto('/');
  // เสียงทุกตัวต้องได้ยินและไม่แตก เรนเดอร์แบบออฟไลน์
  const levels = await p.evaluate(async () => {
    const m = await import('/src/sound.ts' as string), names = Object.keys(m.createKit(new OfflineAudioContext(1, 100, 44100)).S), out: Record<string, number> = {};
    for (const n of names) { const c = new OfflineAudioContext(1, 44100 * 4, 44100); m.createKit(c).S[n](c.destination, 0.01); const d = (await c.startRendering()).getChannelData(0); let k = 0; for (const x of d) k = Math.max(k, Math.abs(x)); out[n] = Number(k.toFixed(3)); } return out;
  });
  for (const [k, x] of Object.entries(levels)) { expect(x, k).toBeGreaterThan(0.02); expect(x, k).toBeLessThan(1.6); }
});

const spot = async (p: Page) => { const s = p.locator('.spot'); await expect(s).toBeVisible(); await p.waitForTimeout(500); const r = (await s.boundingBox())!; await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2); };
const lesson = (p: Page, t: string | RegExp) => expect(p.locator('.advisor h3')).toHaveText(t, { timeout: 10000 });
const shut = (p: Page) => p.getByRole('button', { name: 'ปิด', exact: true }).click();
test('บทสอนพาทำตามกรอบทองจนเรียนตำรา', async ({ page: p }) => {
  const errs = watch(p); await begin(p);
  await lesson(p, 'เป้าหมายของคุณ'); await p.getByRole('button', { name: 'เข้าใจแล้ว' }).click();
  await lesson(p, /เมืองหลวงของคุณ/); expect(await st(p, 'g.mark === g.view.players.me.capital')).toBe(true);
  await p.evaluate(() => { const g = (window as unknown as W).game.getState(); g.pickProvince(g.view.players.me.capital); });
  await lesson(p, /^สร้างทำนบ/); await spot(p); await spot(p); await lesson(p, /^เกณฑ์/); await spot(p); await spot(p);
  await lesson(p, /^เรียนตำรา/); await shut(p); await spot(p); await spot(p); await lesson(p, /^แตะธงทัพ/); await shut(p); await noOverflow(p);
  expect(await p.evaluate(() => JSON.parse(localStorage.getItem('samo-guide')!).done)).toEqual(['goal', 'city', 'build', 'recruit', 'learn']); expect(errs).toEqual([]);
});
test('บทสอนทำต่อจากที่ค้าง บอกโอกาสชนะก่อนยกทัพ ข้ามและเริ่มใหม่ได้', async ({ page: p }) => {
  const errs = watch(p); await p.goto('/'); await p.evaluate(() => localStorage.setItem('samo-guide', JSON.stringify({ done: ['goal', 'city', 'build', 'recruit', 'learn'], seen: [], off: false })));
  await begin(p); await lesson(p, /^แตะธงทัพ/); await p.getByRole('button', { name: 'เลือกทัพนี้' }).click();
  await lesson(p, /เมืองอิสระข้างเคียง/); await p.evaluate(() => { const g = (window as unknown as W).game.getState(); g.setTarget(g.mark); });
  await expect(p.locator('.odds')).toContainText('ชนะ โอกาส'); await noOverflow(p); await spot(p); await lesson(p, 'กดให้เวลาเดิน'); await p.keyboard.press('Escape'); await spot(p); await lesson(p, /^(รอทัพ|กำลัง)/);
  await p.getByRole('button', { name: 'ข้ามทั้งหมด' }).click(); await expect(p.locator('.advisor.lesson')).toHaveCount(0); expect(await st(p, 'g.mark')).toBeUndefined();
  await p.getByRole('navigation').getByRole('button', { name: 'ตั้งค่า' }).click(); await p.getByRole('button', { name: 'เริ่มบทสอนใหม่' }).click(); await lesson(p, 'เป้าหมายของคุณ');
  await p.getByRole('navigation').getByRole('button', { name: 'ตั้งค่า' }).click(); await p.getByRole('checkbox', { name: /คำแนะนำจากที่ปรึกษา/ }).uncheck(); await shut(p); await expect(p.locator('.advisor')).toHaveCount(0);
  expect(errs).toEqual([]);
});
test('ที่ปรึกษาเตือนตามเหตุการณ์จริง พาไปแก้ และไม่เตือนซ้ำทันที', async ({ page: p }) => {
  const errs = watch(p); await begin(p); await p.getByRole('button', { name: 'ข้ามทั้งหมด' }).click();
  // แก้ภาพที่ผู้เล่นเห็นตอนเวลาหยุด เพื่อให้เกิดแต่ละเหตุการณ์
  const make = (f: string) => p.evaluate((x) => { const g = (window as unknown as W).game.getState(), v = structuredClone(g.view); new Function('v', 'me', 'own', x)(v, v.players.me, Object.values<any>(v.provinces).filter((q) => q.owner === 'me')); g.pickProvince(undefined); g.set({ view: v, snooze: {} }); }, f);
  const base = await p.evaluate(() => JSON.stringify((window as unknown as W).game.getState().view));
  const cases: [string, RegExp, RegExp?][] = [
    ['own[2].blockade = "ai-hon"', /^ปากน้ำ.*ถูกปิด$/], ['own[3].capture = { by: "ai-hon", at: v.time + 300, eventId: "x" }', /กำลังถูกยึด$/], ['v.battles[own[1].id] = { id: "b", provinceId: own[1].id, startedAt: v.time, rounds: 0, defender: "me", att: { owners: ["ai-hon"], start: {}, losses: {} }, def: { owners: ["me"], start: {}, losses: {} } }', /ถูกโจมตี$/],
    ['me.stock.rice = 0; for (const a of Object.values(v.armies)) if (a.owner === "me") a.groups[0].count += 60', /^ข้าวหมด/, /สร้างทำนบ/], ['own[2].morale = 12', /เสี่ยงเกิดกบฏ$/], ['v.time = 7 * 1440', /น้ำจะหลาก$/], ['me.stock.timber = 1e6', /^คลังไม้เต็ม$/],
  ];
  for (const [f, title, act] of cases) {
    await p.evaluate((b) => (window as unknown as W).game.getState().set({ view: JSON.parse(b) }), base); await make('me.researching = { key: "weirs", finishAt: 9e9, eventId: "x" }; me.stock.coin = 200;' + f);
    await lesson(p, title); await noOverflow(p); if (act) await expect(p.locator('.advisor .acts .main')).toHaveText(act);
    await p.locator('.advisor').getByRole('button', { name: 'เข้าใจแล้ว' }).click(); await expect(p.locator('.advisor h3', { hasText: title })).toHaveCount(0);
  }
  expect(errs).toEqual([]);
});
test('คู่มือเปิดได้จากปุ่มด้านบน ทุกหัวข้ออ่านได้และไม่ล้นจอ', async ({ page: p }) => {
  const errs = watch(p); await begin(p); await p.getByRole('button', { name: 'คู่มือ', exact: true }).click();
  const heads = p.locator('.book-list h3 button'), n = await heads.count(); expect(n).toBeGreaterThanOrEqual(13);
  for (let i = 0; i < n; i++) { await heads.nth(i).click(); await expect(p.locator('.topic')).toBeVisible(); const t = await p.locator('.topic').innerText(); expect(t.length).toBeGreaterThan(80); expect(t).not.toMatch(/undefined|NaN/); expect(await p.locator('.panel .body').evaluate((e) => e.scrollWidth - e.clientWidth), t.slice(0, 20)).toBeLessThanOrEqual(0); await noOverflow(p); }
  expect(errs).toEqual([]);
});
test('เหตุการณ์จริงหยุดเวลา ย่อดูแผนที่ได้ เลือกแล้วได้ผลและเดินเวลาต่อ', async ({ page: p }) => {
  const errs = watch(p); await begin(p); await p.getByRole('button', { name: 'ข้ามทั้งหมด' }).click(); await p.getByRole('button', { name: 'เร็ว', exact: true }).click();
  await p.evaluate(() => (window as unknown as W).game.getState().host.setRate(1));
  const card = p.getByRole('dialog', { name: 'เหตุการณ์', exact: true }); await expect(card).toBeVisible({ timeout: 30000 });
  await expect(card.locator('li button')).toHaveCount(3); await expect(card.locator('li').last().getByRole('button')).toBeEnabled(); expect(await st(p, 'g.speed')).toBe(0); await noOverflow(p);
  const b = (await card.boundingBox())!, h = p.viewportSize()!.height; expect(b.y).toBeGreaterThan(0); expect(b.y + b.height).toBeLessThanOrEqual(h); expect(await card.innerText()).not.toMatch(/undefined|NaN|\{/);
  await p.waitForTimeout(400); await p.screenshot({ path: test.info().outputPath('event.png') });
  await card.getByRole('button', { name: 'ย่อเหตุการณ์' }).click(); await expect(card).toHaveCount(0); await p.screenshot({ path: test.info().outputPath('chip.png') }); await p.locator('.event-chip').click(); await expect(card).toBeVisible(); expect(await st(p, 'g.speed')).toBe(0);
  await card.locator('li').last().getByRole('button').click(); await expect(card).toHaveCount(0); await expect.poll(() => st<number>(p, 'g.speed')).toBeGreaterThan(0);
  expect(await st(p, 'g.view.players.me.tally.events')).toBe(1); await expect(p.locator('.toasts').getByText(/^ผลที่เกิดขึ้น/)).toBeVisible(); expect(errs).toEqual([]);
});
test('แม่ทัพ เหรียญ และรูปสรุปแชร์ได้ตอนจบรอบ', async ({ page: p }) => {
  const errs = watch(p); await begin(p); await p.getByRole('button', { name: 'ข้ามทั้งหมด' }).click();
  await p.evaluate(() => { const g = (window as unknown as W).game.getState(), a = Object.values<any>(g.view.armies).find((x) => x.owner === 'me' && x.leader); g.pickArmies([a.id]); });
  await expect(p.getByRole('region', { name: 'แม่ทัพ' })).toContainText('ชนะ 0 ศึก'); await noOverflow(p); await p.screenshot({ path: test.info().outputPath('leader.png') });
  await p.evaluate(() => { const g = (window as unknown as W).game.getState(); g.set({ rankTab: 'feats' }); g.open('rank'); }); await expect(p.getByText('ภารกิจของกรุงศรีอยุธยา')).toBeVisible(); await expect(p.getByText('ได้แล้ว 0 จาก')).toBeVisible();
  expect(await p.locator('.panel .body').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0); await p.waitForTimeout(300); await p.screenshot({ path: test.info().outputPath('feats.png') }); await shut(p);
  // จบรอบด้วยชัยชนะที่กำหนดเอง
  await p.evaluate(() => {
    const g = (window as unknown as W).game.getState(), v = structuredClone(g.view); v.time = 40 * 1440; Object.values<any>(v.provinces).slice(0, 70).forEach((x) => { x.owner = 'me'; }); v.players.me.points = 612;
    v.players.me.tally = { won: 34, lost: 3, sea: 5, taken: 58, citiesLost: 2, felled: 2, events: 9, best: { name: 'พระสิงหบดี', level: 3, wins: 11 } }; v.result = { winners: ['me'], reason: 'solo', day: 41, ranking: [] }; g.pickArmies([]); g.set({ view: v });
  });
  await expect(p.locator('.end h1')).toHaveText('บ้านเมืองเป็นของคุณ'); const img = p.getByAltText('รูปสรุปผลรอบนี้'); await expect(img).toBeVisible({ timeout: 15000 }); await noOverflow(p);
  expect(await st(p, 'Object.keys(g.medals).length')).toBeGreaterThan(6); await p.waitForTimeout(900); await p.screenshot({ path: test.info().outputPath('end.png') });
  // เครื่องที่แชร์ไฟล์ได้ต้องได้รูปจริง เครื่องที่แชร์ไม่ได้ต้องได้ไฟล์
  await p.evaluate(() => { const n = navigator as any, w = window as any; n.canShare = () => true; n.share = async (d: any) => { w.sent = { n: d.files[0].size, type: d.files[0].type, text: d.text }; }; });
  await p.getByRole('button', { name: 'แชร์ผล' }).click(); const sent = await p.evaluate(() => (window as any).sent); expect(sent.type).toBe('image/png'); expect(sent.n).toBeGreaterThan(50000); expect(sent.text).toContain('กรุงศรีอยุธยาครองแผ่นดิน ใน 41 วัน');
  await p.evaluate(() => { (navigator as any).canShare = () => false; }); const [file] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'แชร์ผล' }).click()]); await file.saveAs(test.info().outputPath('result.png')); await expect(p.getByText(/บันทึกรูปลงเครื่องแล้ว/)).toBeVisible();
  await p.getByRole('button', { name: 'กลับหน้าแรก' }).click(); const open = p.getByRole('button', { name: /ภารกิจและเหรียญ \d+\// }); await expect(open).not.toContainText(' 0/'); await open.click();
  await expect(p.getByRole('dialog', { name: 'ภารกิจและเหรียญ' }).getByText(/^ได้แล้ว ด้วยกรุงศรีอยุธยา/).first()).toBeVisible(); await noOverflow(p); await p.screenshot({ path: test.info().outputPath('book.png') }); expect(errs).toEqual([]);
});
const signIn = async (p: Page, name: string, pass: string) => { await p.locator('.account').getByRole('button', { name: 'เข้าสู่ระบบ' }).click(); const d = p.locator('.accountbox'); await d.locator('[name=username]').fill(name); await d.locator('[name=password]').fill(pass); await d.locator('form .main').click(); };
test('บัญชี: สมัคร เล่นต่อข้ามเครื่อง เหรียญตามไป เลือกเมื่อเกมชนกัน และออกแล้วเครื่องสะอาด', async ({ page: p, browser }, info) => {
  test.setTimeout(90000); p.setDefaultTimeout(10000); const errs = watch(p), name = `ขุน${info.project.name}${Date.now() % 1e8}`, pass = 'รหัสลับยาวๆ', shot = (n: string) => p.screenshot({ path: info.outputPath(`${n}.png`) });
  await p.goto('/'); await expect(p.getByText('เล่นได้เลยโดยไม่ต้องมีบัญชี')).toBeVisible(); await shot('bar'); await p.locator('.account button').click(); await p.getByRole('button', { name: /สมัครเลย/ }).click(); const d = p.locator('.accountbox');
  await d.locator('[name=username]').fill(name); await d.locator('[name=password]').fill(pass); await noOverflow(p); await p.waitForTimeout(300); await shot('register'); await d.locator('form .main').click();
  await expect(d.locator('.code')).toHaveText(/^([A-Z0-9]{4}-){3}[A-Z0-9]{4}$/); const code = await d.locator('.code').innerText(); await p.keyboard.press('Escape'); await expect(d).toBeVisible(); await d.getByRole('checkbox', { name: 'เก็บรหัสไว้แล้ว' }).check(); await shot('code'); await d.getByRole('button', { name: 'เสร็จแล้ว' }).click(); await expect(p.locator('.account b')).toHaveText(name);
  const play = async (q: Page, k: string) => { await q.getByRole('radio', { name: k }).click(); await q.locator('.menu > .main.big').click(); await expect(q.locator('canvas')).toBeVisible({ timeout: 20000 }); };
  const home = (q: Page) => q.evaluate(() => (window as unknown as W).game.getState().leave()), saved = (q: Page) => expect(q.getByText('เกมและเหรียญบันทึกในบัญชีแล้ว')).toBeVisible({ timeout: 10000 });
  await play(p, 'ล้านนา'); await p.evaluate(() => (window as unknown as W).game.getState().award(['hero'])); await home(p); await saved(p);
  // เครื่องที่สอง: ว่างเปล่า เข้าแล้วได้เกมกับเหรียญทันที
  const c2 = await browser.newContext(), q = await c2.newPage(), errs2 = watch(q); q.setDefaultTimeout(10000); await q.goto('/'); await signIn(q, name, 'ผิดแน่นอน'); await expect(q.locator('.accountbox [role=alert]')).toHaveText('ชื่อหรือรหัสผ่านไม่ถูกต้อง'); await q.locator('.accountbox').locator('[name=password]').fill(pass); await q.locator('.accountbox form .main').click();
  await expect(q.locator('.resume')).toHaveText(/เล่นต่อล้านนา วันที่ 1/); await expect(q.getByRole('button', { name: /ภารกิจและเหรียญ 1\// })).toBeVisible(); await q.locator('.resume').click(); await expect(q.locator('canvas')).toBeVisible({ timeout: 20000 }); expect(await q.evaluate(() => { const v = (window as unknown as W).game.getState().view; return v.players.me.kingdom; })).toBe('lan'); await home(q); await saved(q);
  // เครื่องแรกเล่นเกมใหม่โดยไม่รู้ว่าเครื่องสองส่งขึ้นแล้ว: ไม่มีใครถูกทับเงียบ ๆ
  await p.route('**/api/**', (r) => r.abort()); await p.waitForTimeout(100); await play(p, 'ปัตตานี'); await home(p); await expect(p.getByText(/ติดต่อบัญชีไม่ได้/)).toBeVisible(); await p.unroute('**/api/**'); await p.reload();
  await expect(p.locator('.resume')).toHaveCount(2); await expect(p.getByRole('button', { name: /เล่นเกมในบัญชี/ })).toContainText('ล้านนา'); await expect(p.getByRole('button', { name: /เล่นเกมในเครื่องนี้/ })).toContainText('ปัตตานี'); await noOverflow(p); await shot('choose');
  await p.locator('.account button').click(); await d.getByRole('button', { name: 'ออกจากระบบ' }).click(); await expect(d.getByRole('alert')).toContainText('เลือกก่อน'); await d.getByRole('button', { name: 'ปิด', exact: true }).click();
  await p.getByRole('button', { name: /เล่นเกมในเครื่องนี้/ }).click(); await expect(p.locator('canvas')).toBeVisible({ timeout: 20000 }); await home(p); await saved(p); await q.reload(); await expect(q.locator('.resume')).toContainText('ปัตตานี');
  await p.locator('.account button').click(); await shot('me'); await d.getByRole('button', { name: 'ออกจากระบบ' }).click(); await expect(d).toHaveCount(0); await expect(p.locator('.resume')).toHaveCount(0); await expect(p.getByRole('button', { name: /ภารกิจและเหรียญ 0\// })).toBeVisible();
  // ลืมรหัสผ่าน แล้วเครื่องเดิมหลุดโดยข้อมูลในเครื่องยังอยู่ จากนั้นลบบัญชี
  await p.locator('.account button').click(); await p.getByRole('button', { name: 'ลืมรหัสผ่าน' }).click(); await d.locator('[name=username]').fill(name); await d.getByLabel('รหัสกู้คืน').fill(code); await d.locator('[name=password]').fill('รหัสใหม่ยาวๆ'); await d.locator('form .main').click(); await expect(d.locator('.code')).not.toHaveText(code); await d.getByRole('checkbox', { name: 'เก็บรหัสไว้แล้ว' }).check(); await d.getByRole('button', { name: 'เสร็จแล้ว' }).click(); await expect(p.locator('.resume')).toContainText('ปัตตานี');
  await q.reload(); await expect(q.getByText(/หมดเวลาเข้าสู่ระบบ/)).toBeVisible(); await expect(q.locator('.resume')).toContainText('ปัตตานี');
  await p.locator('.account button').click(); await d.getByRole('button', { name: 'ลบบัญชี' }).click(); await d.locator('[name=password]').fill('รหัสใหม่ยาวๆ'); await d.getByRole('button', { name: 'ลบบัญชีถาวร' }).click(); await expect(p.getByText('เล่นได้เลยโดยไม่ต้องมีบัญชี')).toBeVisible();
  const quiet = (e: string[]) => e.filter((x) => !/Failed to load resource|ERR_INTERNET/.test(x)); expect(quiet(errs)).toEqual([]); expect(quiet(errs2)).toEqual([]); await c2.close();
});
test('รอบสั้น: เลือกจากหน้าแรก เกณฑ์และคู่มือเปลี่ยนตาม และเล่นต่อได้หลังโหลดใหม่', async ({ page: p }, info) => {
  const errs = watch(p); await p.goto('/'); const seg = p.locator('.seg', { hasText: 'รอบสั้น' }); await expect(seg.getByRole('button', { name: 'รอบเต็ม' })).toHaveAttribute('aria-pressed', 'true'); await seg.getByRole('button', { name: 'รอบสั้น' }).click(); await expect(p.getByText(/จบภายใน 24 วันในเกม/)).toBeVisible();
  await seg.scrollIntoViewIfNeeded(); await noOverflow(p); await p.screenshot({ path: info.outputPath('short-home.png') }); await p.locator('.menu > .main.big').click(); await expect(p.locator('canvas')).toBeVisible({ timeout: 20000 });
  expect(await p.evaluate(() => (window as unknown as W).game.getState().view.pace)).toBe('short'); await p.evaluate(() => { const g = (window as unknown as W).game.getState(); g.setGuide({ off: true }); g.set({ panel: 'rank' }); }); await expect(p.getByText(/เมื่อจบวันที่ 24/)).toBeVisible(); await expect(p.getByText(/หลังวันที่ 7 คะแนน/)).toBeVisible(); await p.screenshot({ path: info.outputPath('short-rank.png') });
  await p.evaluate(() => (window as unknown as W).game.getState().leave()); await expect(p.locator('.resume')).toContainText('รอบสั้น'); await p.reload(); await p.locator('.resume').click(); await expect(p.locator('canvas')).toBeVisible({ timeout: 20000 }); expect(await p.evaluate(() => (window as unknown as W).game.getState().view.pace)).toBe('short'); expect(errs).toEqual([]);
});
test('แตะทรัพยากร: หน้าต่างห้อยลงมา บอกที่มาที่ใช้ สลับช่อง และปิดได้ทุกทาง', async ({ page: p }, info) => {
  const errs = watch(p); await begin(p); await p.evaluate(() => (window as unknown as W).game.getState().setGuide({ off: true }));
  const cell = p.locator('.res button'), box = p.locator('.purse'); await expect(cell).toHaveCount(9);
  for (let i = 0; i < 9; i++) {
    await cell.nth(i).click(); await expect(box).toHaveCount(1); await expect(cell.nth(i)).toHaveAttribute('aria-expanded', 'true'); await p.waitForTimeout(250); await noOverflow(p);
    const b = (await box.boundingBox())!, bar = (await p.locator('.top').boundingBox())!, view = p.viewportSize()!; expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(view.width); expect(b.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1); expect(b.y + b.height).toBeLessThanOrEqual(view.height);
    if ([0, 3, 6, 7, 8].includes(i)) await p.screenshot({ path: info.outputPath(`purse-${i}.png`) });
  }
  await cell.nth(0).click(); await expect(box.getByRole('heading', { name: /ได้ต่อวัน/ })).toBeVisible(); await expect(box.getByRole('heading', { name: /ใช้ต่อวัน/ })).toBeVisible(); await expect(box).toContainText('ไพร่');
  await cell.nth(0).click(); await expect(box).toHaveCount(0);
  await cell.nth(6).click(); await p.keyboard.press('Escape'); await expect(box).toHaveCount(0);
  await cell.nth(6).click(); await box.getByRole('button', { name: 'ปิดรายละเอียด' }).click(); await expect(box).toHaveCount(0);
  await cell.nth(6).click(); const c = (await p.locator('canvas').boundingBox())!; await p.mouse.click(c.x + 30, c.y + c.height * 0.8); await expect(box).toHaveCount(0); expect(errs).toEqual([]);
});

test('แผนที่ชมพูทวีป: เลือก เล่น เซฟ เล่นต่อ และกลับแผนที่เดิมได้', async ({ page: p }) => {
  test.setTimeout(120000);
  const errs = watch(p); await p.goto('/');
  await p.getByRole('button', { name: 'ชมพูทวีป' }).click();
  await expect(p.getByRole('radio', { name: 'โมกุล' })).toHaveAttribute('aria-checked', 'true'); await expect(p.getByRole('radio')).toHaveCount(8); await expect(p.getByRole('radio', { name: 'กรุงศรีอยุธยา' })).toHaveCount(0); await noOverflow(p);
  await p.getByRole('radio', { name: 'ลังกา' }).click(); await expect(p.locator('.perk')).toContainText('โกฏเฏ');
  await p.getByRole('button', { name: /^เริ่ม/ }).click(); await expect(p.locator('canvas')).toBeVisible({ timeout: 30000 });
  expect(await st(p, 'g.view.players.me.kingdom')).toBe('slk'); expect(await st(p, 'Object.keys(g.view.provinces).length')).toBeGreaterThan(200);
  for (const n of ['การทูต', 'การค้า', 'อันดับ']) { await p.getByRole('navigation').getByRole('button', { name: n }).click(); await expect(p.locator('.panel h2')).toBeVisible(); await noOverflow(p); await p.getByRole('button', { name: 'ปิด', exact: true }).click(); }
  await p.evaluate(() => { const g = (window as unknown as W).game.getState(); g.pickProvince(g.view.players.me.capital); });
  await expect(p.locator('.panel h2')).toContainText('โกฏเฏ'); await p.getByRole('button', { name: 'ปิด', exact: true }).click();
  await p.getByRole('button', { name: 'เร็ว', exact: true }).click(); await expect.poll(() => st<number>(p, 'g.view.time'), { timeout: 40000 }).toBeGreaterThan(1440);
  await p.evaluate(() => (window as unknown as W).game.getState().open('settings')); await p.getByRole('button', { name: /บันทึกแล้วกลับ/ }).click();
  await p.waitForTimeout(500); await p.reload();
  // หน้าแรกเปิดที่แผนที่เดิม แต่เซฟต้องพากลับไปชมพูทวีป
  await p.getByRole('button', { name: /เล่นต่อ.*ลังกา.*ชมพูทวีป/ }).click(); await expect(p.locator('canvas')).toBeVisible({ timeout: 30000 });
  expect(await st(p, 'g.view.players.me.kingdom')).toBe('slk'); await p.evaluate(() => { const g = (window as unknown as W).game.getState(); g.pickProvince(g.view.players.me.capital); }); await expect(p.locator('.panel h2')).toContainText('โกฏเฏ');
  await p.evaluate(() => (window as unknown as W).game.getState().open('settings')); await p.getByRole('button', { name: /บันทึกแล้วกลับ/ }).click();
  await p.getByRole('radio', { name: 'กรุงศรีอยุธยา' }).click(); await p.getByRole('button', { name: /^เริ่ม/ }).click(); await expect(p.locator('canvas')).toBeVisible({ timeout: 30000 });
  await p.evaluate(() => { const g = (window as unknown as W).game.getState(); g.pickProvince(g.view.players.me.capital); }); await expect(p.locator('.panel h2')).toContainText('อยุธยา');
  expect(errs).toEqual([]);
});
test('โหลดแผนที่ใหม่ไม่ได้: บอกผู้เล่น และแผนที่เดิมยังเล่นได้', async ({ page: p }) => {
  await p.route(/india\.json/, (r) => r.abort()); await p.goto('/');
  await p.getByRole('button', { name: 'ชมพูทวีป' }).click(); await expect(p.getByRole('alert')).toContainText('โหลดแผนที่ไม่สำเร็จ');
  await p.getByRole('button', { name: /^เริ่ม/ }).click(); await expect(p.locator('canvas')).toBeVisible({ timeout: 30000 }); expect(await st(p, 'g.view.players.me.kingdom')).toBe('ayu');
});
const openTale = async (p: Page, n = 1) => { await p.goto('/'); await p.getByRole('button', { name: 'เนื้อเรื่อง' }).click(); await p.locator('.chapters button').nth(n - 1).click(); await expect(p.locator('canvas')).toBeVisible({ timeout: 30000 }); };
test('เนื้อเรื่อง: ฉากพูดหยุดเวลา ดูเป้าหมาย เซฟแยกจากรอบปกติ และเล่นต่อได้', async ({ page: p }) => {
  test.setTimeout(120000);
  p.setDefaultTimeout(15000); const errs = watch(p); await begin(p); await p.waitForTimeout(600);
  await openTale(p); await expect(p.getByRole('dialog', { name: 'บทสนทนา' })).toBeVisible(); await noOverflow(p);
  await p.getByRole('button', { name: 'ต่อไป' }).click(); await expect(p.getByRole('dialog', { name: 'บทสนทนา' })).toContainText('จันทร์หอม');
  await p.getByRole('button', { name: 'ข้ามบทพูด' }).click(); await expect(p.getByRole('dialog', { name: 'บทสนทนา' })).toHaveCount(0);
  await p.getByRole('button', { name: /รักษากาญจนบุรี/ }).click(); await expect(p.locator('.goalbody')).toContainText('คำใบ้'); await noOverflow(p); await p.getByRole('button', { name: /รักษากาญจนบุรี/ }).click();
  expect(await st(p, 'g.view.tale.read')).toBe(1); expect(await st(p, 'g.view.tale.hero')).toBeTruthy();
  // ข้ามเวลาแล้วหยุดเองเมื่อมีฉากใหม่หรือเรื่องเกิดขึ้น
  await p.getByRole('button', { name: 'ข้าม', exact: true }).click(); await expect.poll(() => st(p, 'g.skip === undefined && g.view.time > 60'), { timeout: 20000 }).toBe(true); expect(await st(p, 'g.speed')).toBe(0);
  await p.waitForTimeout(400); while (await p.locator('.talk').count()) { await p.locator('.talk .main').click(); await p.waitForTimeout(150); } // ฉากใหม่อาจขึ้นมาพอดี
  await p.evaluate(() => (window as unknown as W).game.getState().open('settings')); await p.getByRole('button', { name: /บันทึกแล้วกลับ/ }).click(); await p.waitForTimeout(500); await p.reload();
  await expect(p.getByRole('button', { name: /เล่นต่อ.*กรุงศรีอยุธยา/ })).toBeVisible();
  await p.getByRole('button', { name: 'เนื้อเรื่อง' }).click(); await expect(p.locator('.chapters button:enabled')).toHaveCount(1); await noOverflow(p);
  await p.getByRole('button', { name: /เล่นต่อ.*ไฟเหนือลำน้ำแคว/ }).click(); await expect(p.locator('canvas')).toBeVisible({ timeout: 30000 }); expect(await st(p, 'g.view.tale.id')).toBe('tale1');
  expect(errs).toEqual([]);
});
test('เนื้อเรื่อง: แพ้แล้วลองใหม่ได้ ชนะแล้วได้ดาว เปิดด่านต่อไป และแม่ทัพตามไป', async ({ page: p }) => {
  test.setTimeout(180000);
  const errs = watch(p); await openTale(p);
  const finish = (win: boolean) => p.evaluate((w) => {
    const G = (window as unknown as { game: any }).game, g = G.getState(), v = structuredClone(g.view); g.setSpeed(0);
    v.tale.read = v.tale.told.length; v.time = 6 * 1440; v.result = { winners: [w ? 'me' : 'ai-hon'], reason: 'tale', day: 6, ranking: [] }; const a: any = Object.values(v.armies).find((x: any) => x.leader?.name === v.tale.hero); a.leader.xp = 5; g.host.test(v);
  }, win);
  await finish(false); await p.getByRole('button', { name: 'ข้ามบทพูด' }).click(); await expect(p.getByRole('heading', { name: 'ด่านนี้ยังไม่ผ่าน' })).toBeVisible(); await noOverflow(p);
  await p.getByRole('button', { name: 'เล่นด่านนี้อีกครั้ง' }).click(); await expect.poll(() => st(p, 'g.view && !g.view.result && g.view.tale.id'), { timeout: 30000 }).toBe('tale1');
  await finish(true); await p.getByRole('button', { name: 'ข้ามบทพูด' }).click(); await expect(p.getByRole('img', { name: '3 จาก 3 ดาว' })).toBeVisible(); await noOverflow(p);
  await expect.poll(() => st(p, 'Object.keys(g.medals).join()')).toBe('tale1');
  await p.getByRole('button', { name: /ไปด่าน 2/ }).click(); await expect.poll(() => st(p, 'g.view?.tale?.id'), { timeout: 30000 }).toBe('tale2');
  expect(await st(p, 'Object.values(g.view.armies).find((a) => a.leader?.name === g.view.tale.hero).leader.xp')).toBe(5);
  await p.reload(); await p.getByRole('button', { name: 'เนื้อเรื่อง' }).click(); await expect(p.locator('.chapters button:enabled')).toHaveCount(2); expect(errs).toEqual([]);
});
test('เป้าหมายเล็ก ๆ ขึ้นใต้แถบบน ข้ามเวลาได้ และฉลองตอนยึดเมืองหลวง', async ({ page: p }) => {
  test.setTimeout(120000);
  const errs = watch(p); await begin(p); await p.getByRole('button', { name: 'ข้ามทั้งหมด' }).click();
  for (let i = 0; i < 6 && !(await st(p, 'g.view.players.me.quest')); i++) { await p.getByRole('button', { name: 'ข้าม', exact: true }).click(); await expect.poll(() => st(p, 'g.skip === undefined'), { timeout: 20000 }).toBe(true); }
  await p.locator('.goal > button').click(); await expect(p.locator('.goalbody')).toContainText('ทำสำเร็จได้'); await noOverflow(p); await p.locator('.goal > button').click();
  await p.evaluate(() => { const g = (window as unknown as W).game.getState(), v = structuredClone(g.view); v.notifications.push({ id: 'nz', playerId: 'me', kind: 'cityTaken', priority: 'urgent', params: { province: 'พะโค' }, provinceId: 'p011', createdAt: v.time }); g.host.test(v); });
  await expect(p.locator('.cheer')).toContainText('ยึดพะโคได้แล้ว'); await noOverflow(p); await expect(p.locator('.cheer')).toHaveCount(0, { timeout: 9000 }); expect(errs).toEqual([]);
});
test('บัญชี: ดาวและแม่ทัพจากเนื้อเรื่องตามไปอีกเครื่อง ผลที่ดีกว่าไม่ถูกทับ และออกแล้วเครื่องสะอาด', async ({ page: p, browser }, info) => {
  test.setTimeout(90000); p.setDefaultTimeout(15000); const errs = watch(p), name = `ขุน${info.project.name}${(Date.now() + 5e7) % 1e8}`, pass = 'รหัสลับยาวๆ', d = p.locator('.accountbox');
  await p.goto('/'); await p.locator('.account button').click(); await p.getByRole('button', { name: /สมัครเลย/ }).click(); await d.locator('[name=username]').fill(name); await d.locator('[name=password]').fill(pass); await noOverflow(p); await d.locator('form .main').click(); await d.getByRole('checkbox', { name: 'เก็บรหัสไว้แล้ว' }).check(); await d.getByRole('button', { name: 'เสร็จแล้ว' }).click();
  await p.getByRole('button', { name: 'เนื้อเรื่อง' }).click(); await p.locator('.chapters button').first().click(); await expect(p.locator('canvas')).toBeVisible({ timeout: 30000 });
  const sent = p.waitForResponse((r) => r.url().endsWith('/account/tale') && r.ok());
  const hero = await p.evaluate(() => { const g = (window as unknown as { game: any }).game.getState(), v = structuredClone(g.view); g.setSpeed(0); v.tale.read = v.tale.told.length; v.time = 6 * 1440; v.result = { winners: ['me'], reason: 'tale', day: 6, ranking: [] }; const a: any = Object.values(v.armies).find((x: any) => x.leader?.name === v.tale.hero); a.leader.xp = 5; g.host.test(v); return v.tale.hero as string; });
  await sent;
  const c2 = await browser.newContext(), q = await c2.newPage(), errs2 = watch(q); q.setDefaultTimeout(15000); await q.goto('/');
  // เครื่องที่สองมีผลแย่กว่าอยู่ก่อน: เข้าแล้วต้องได้ผลที่ดีกว่าจากบัญชี
  await q.evaluate(() => localStorage.setItem('samo-tale', JSON.stringify({ tale1: { stars: 1, day: 6, lost: ['ใครสักคน'] } }))); await q.reload(); await signIn(q, name, pass); await expect(q.locator('.account b')).toHaveText(name); await q.getByRole('button', { name: 'เนื้อเรื่อง' }).click();
  await expect(q.getByRole('img', { name: '3 จาก 3 ดาว' })).toBeVisible(); await expect(q.locator('.chapters button').nth(1)).toContainText(hero); await noOverflow(q);
  await q.locator('.chapters button').nth(1).click(); await expect(q.locator('canvas')).toBeVisible({ timeout: 30000 }); expect(await st(q, 'Object.values(g.view.armies).find((a) => a.leader?.name === g.view.tale.hero).leader.xp')).toBe(5);
  await q.evaluate(() => (window as unknown as W).game.getState().leave()); await q.locator('.account button').click(); await q.locator('.accountbox').getByRole('button', { name: 'ออกจากระบบ' }).click(); await expect(q.locator('.accountbox')).toHaveCount(0); expect(await q.evaluate(() => localStorage.getItem('samo-tale'))).toBe('{}');
  expect(errs).toEqual([]); expect(errs2).toEqual([]); await c2.close();
});
test('บัญชี: ด่านที่เล่นค้างตามไปอีกเครื่อง ไม่ปนกับรอบปกติ ชนกันแล้วให้เลือก และเริ่มใหม่แล้วแทนที่ทุกเครื่อง', async ({ page: p, browser }, info) => {
  test.setTimeout(120000); p.setDefaultTimeout(15000); const errs = watch(p), name = `ด่าน${info.project.name}${(Date.now() + 2e7) % 1e8}`, pass = 'รหัสลับยาวๆ', d = p.locator('.accountbox');
  const story = (q: Page) => q.getByRole('button', { name: 'เนื้อเรื่อง' }).click(), home = (q: Page) => q.evaluate(() => (window as unknown as W).game.getState().leave()), up = (q: Page) => q.waitForResponse((r) => r.url().endsWith('/account/tale-save') && r.request().method() === 'POST' && r.ok());
  const until = async (q: Page, m: number) => { await expect(q.locator('canvas')).toBeVisible({ timeout: 30000 }); for (let i = 0; i < 9 && (await st(q, 'g.view.time')) < m; i++) { while (await q.locator('.talk').count()) { await q.locator('.talk .main').click(); await q.waitForTimeout(150); } await q.evaluate(() => (window as unknown as W).game.getState().skipAhead()); await expect.poll(() => st(q, `g.skip === undefined || g.view.time >= ${m}`), { timeout: 20000 }).toBe(true); } await q.evaluate(() => (window as unknown as W).game.getState().setSpeed(0)); return st(q, 'g.view.time'); };
  await p.goto('/'); await p.locator('.account button').click(); await p.getByRole('button', { name: /สมัครเลย/ }).click(); await d.locator('[name=username]').fill(name); await d.locator('[name=password]').fill(pass); await d.locator('form .main').click(); await d.getByRole('checkbox', { name: 'เก็บรหัสไว้แล้ว' }).check(); await d.getByRole('button', { name: 'เสร็จแล้ว' }).click();
  await story(p); await p.locator('.chapters button').first().click(); const t1 = await until(p, 200); let sent = up(p); await home(p); await sent;
  // เครื่องที่สองได้ด่านที่ค้าง ณ เวลาเดิม และไม่มีเกมรอบปกติโผล่มา
  const c2 = await browser.newContext(), q = await c2.newPage(), errs2 = watch(q); q.setDefaultTimeout(15000); await q.goto('/'); await signIn(q, name, pass); await expect(q.locator('.account b')).toHaveText(name); await expect(q.locator('.resume')).toHaveCount(0); await story(q); await noOverflow(q);
  await q.getByRole('button', { name: /เล่นต่อ.*ไฟเหนือลำน้ำแคว/ }).click(); await expect(q.locator('canvas')).toBeVisible({ timeout: 30000 }); expect(await st(q, 'g.view.time')).toBeGreaterThanOrEqual(t1 as number); expect(await st(q, 'g.view.time')).toBeLessThan((t1 as number) + 60);
  await until(q, 1500); sent = up(q); await home(q); await sent;
  // เครื่องแรกเล่นต่อแบบไม่มีเน็ต แล้วกลับมา: ต้องให้เลือก
  await p.route('**/api/**', (r) => r.abort()); await story(p); await p.getByRole('button', { name: /เล่นต่อ.*ไฟเหนือ/ }).click(); await until(p, 400); await home(p); await p.waitForTimeout(500); await p.unroute('**/api/**'); await p.reload(); await story(p);
  await expect(p.locator('.resume')).toHaveCount(2); await noOverflow(p); await p.screenshot({ path: info.outputPath('choose.png') });
  await p.locator('.account button').click(); await d.getByRole('button', { name: 'ออกจากระบบ' }).click(); await expect(d.getByRole('alert')).toContainText('เนื้อเรื่อง'); await d.getByRole('button', { name: 'ปิด', exact: true }).click();
  await p.getByRole('button', { name: /เล่นด่านในบัญชี.*วันที่ 2/ }).click(); await expect(p.locator('canvas')).toBeVisible({ timeout: 30000 }); expect(await st(p, 'g.view.time')).toBeGreaterThanOrEqual(1440);
  // เริ่มด่านใหม่แทนที่ของเดิมบนบัญชี แล้วอีกเครื่องเห็นตาม
  await home(p); await p.waitForTimeout(500); await story(p); await p.locator('.chapters button').first().click(); await expect(p.locator('canvas')).toBeVisible({ timeout: 30000 }); sent = up(p); await home(p); await sent; await q.reload(); await story(q); await expect(q.getByRole('button', { name: /เล่นต่อ.*วันที่ 1/ })).toBeVisible();
  const quiet = (e: string[]) => e.filter((x) => !/Failed to load resource|ERR_INTERNET|ERR_FAILED/.test(x)); expect(quiet(errs)).toEqual([]); expect(quiet(errs2)).toEqual([]); await c2.close();
});
