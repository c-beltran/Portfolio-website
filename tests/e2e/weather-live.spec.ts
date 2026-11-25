import { expect, test, type Page } from './fixtures';
import { atNight, gotoDesk, hotspot, lampOff } from './desk';

const canvas = (page: Page) => page.locator('.desk-still__live canvas');

async function waitLive(page: Page) {
  await expect(page.locator('.desk-still__live')).toHaveAttribute('data-ready', 'true', {
    timeout: 20_000,
  });
}

test.describe("the live desk's window and light", () => {
  test.skip(({ isMobile }) => isMobile, 'desktop preview');

  test("the visitor's weather comes into the live window", async ({ page }) => {
    await page.route('https://api.open-meteo.com/**', (route) =>
      route.fulfill({
        json: { current: { weather_code: 61, wind_speed_10m: 3, wind_direction_10m: 240 } },
      }),
    );
    await gotoDesk(page, '/?tier=2');
    await waitLive(page);
    await expect(canvas(page)).toHaveAttribute('data-weather-mix', '1.00', { timeout: 10_000 });
    expect(await page.evaluate(() => document.documentElement.dataset.sky)).toBe('rain');
    // the rain's tint, in full by day
    await expect(canvas(page)).toHaveAttribute('data-tint', '0.85', { timeout: 5000 });
  });

  test("once the live desk is up, the still's own window stops drawing", async ({ page }) => {
    await gotoDesk(page, '/?tier=2&weather=rain&time=day');
    await waitLive(page);
    await expect(canvas(page)).toHaveAttribute('data-weather-mix', '1.00', { timeout: 10_000 });
    await expect(page.locator('.weather-window canvas')).toHaveAttribute('data-still', 'true');
  });

  test('the weather stays in the window through a lean-in', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await gotoDesk(page, '/?tier=2&weather=snow&time=day');
    await waitLive(page);
    await expect(canvas(page)).toHaveAttribute('data-weather-mix', '1.00', { timeout: 10_000 });
    await hotspot(page, 'board').click();
    await expect(canvas(page)).toHaveAttribute('data-settled', 'board', { timeout: 10_000 });
    expect(await canvas(page).getAttribute('data-weather-mix')).toBe('1.00');
    expect(errors).toEqual([]);
  });

  test('at night with the lamp off the live room is moonlit', async ({ page }) => {
    await atNight(page);
    await lampOff(page);
    await gotoDesk(page, '/?tier=2&weather=clear');
    await waitLive(page);
    await expect(canvas(page)).toHaveAttribute('data-moon', '1.00', { timeout: 5000 });
    await expect(canvas(page)).toHaveAttribute('data-pool', '0.00');
  });

  test('by day the lamp lights its pool in the live room', async ({ page }) => {
    await gotoDesk(page, '/?tier=2&weather=clear&time=day');
    await waitLive(page);
    await expect(canvas(page)).toHaveAttribute('data-pool', '0.00');
    await hotspot(page, 'lightbar').click();
    await expect(canvas(page)).toHaveAttribute('data-pool', '1.00', { timeout: 5000 });
    await expect(canvas(page)).toHaveAttribute('data-moon', '0.00');
  });

  test("?tier=2: at night the car comes forward without a screen's light on it", async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width: 1920, height: 1080 });
    // the roof (in front of the monitor, from the seat) and the door below it, through the art box
    const ratio = async () => {
      await expect(canvas(page)).toHaveAttribute('data-settled', 'car', { timeout: 40_000 });
      await page.waitForTimeout(1000);
      const a = (await page.locator('.opened[data-id="car"] .opened__art').boundingBox())!;
      const at = (fx: number, fy: number) =>
        brightness(page, a.x + a.width * fx, a.y + a.height * fy);
      const [r, d] = [await at(0.54, 0.1), await at(0.54, 0.55)];
      return r / d;
    };
    await gotoDesk(page, '/cars?tier=2&weather=clear&time=day');
    await waitLive(page);
    const day = await ratio();
    await atNight(page);
    await lampOff(page);
    await gotoDesk(page, '/cars?tier=2&weather=clear');
    await waitLive(page);
    const night = await ratio();
    expect(Math.abs(night / day - 1)).toBeLessThan(0.2);
  });
});

/** The mean brightness of a square of the page around a point, from a screenshot. */
async function brightness(page: Page, x: number, y: number, size = 12) {
  const png = await page.screenshot({
    clip: { x: Math.round(x - size / 2), y: Math.round(y - size / 2), width: size, height: size },
  });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = new OffscreenCanvas(img.width, img.height);
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, img.width, img.height).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4)
      sum += 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
    return sum / (d.length / 4);
  }, png.toString('base64'));
}
