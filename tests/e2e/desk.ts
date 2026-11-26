import type { Page } from '@playwright/test';
import { todayInNewYork } from './fixtures';
import { ULTRAWIDE_MIN, ULTRAWIDE_ONLY } from '../../content/deskLayout';

/** Shared helpers for the still-desk specs. */
export const path = (page: Page) => new URL(page.url()).pathname;
export const historyLength = (page: Page) => page.evaluate(() => history.length);
export const panelTitle = (page: Page) => page.locator('#panel-title');
export const desk = (page: Page) => page.locator('.desk-still');
export const layer = (page: Page) => page.locator('.desk-still__layer');
export const hotspot = (page: Page, item: string) => page.locator(`.hotspot[data-item="${item}"]`);
export const drawerButton = (page: Page, label: string) =>
  page
    .getByRole('navigation', { name: 'Sections' })
    .getByRole('button', { name: label, exact: true });
/** The lamp's keyboard path: the Sections list's last button (shown when focused). */
export const drawerLamp = (page: Page) => drawerButton(page, 'Lamp');

/** 23:00 in New York today: night all year, so the lamp starts on (the lamp render shows). */
export const NIGHT = todayInNewYork(23);

/** Make the next load happen at night (before `goto`). */
export const atNight = (page: Page) => page.context().clock.setFixedTime(NIGHT);

/** Make the next load have the lamp switched off this visit (before `goto`). */
export const lampOff = (page: Page) =>
  page.addInitScript(() => {
    try {
      sessionStorage.setItem('desk-lamp', 'off');
    } catch {}
  });

/** The desk's pan (−1…1) from its horizontal scroll; 0 when it can't scroll (wide windows). */
export const panOf = (page: Page) =>
  desk(page).evaluate((el) => {
    const max = el.scrollWidth - el.clientWidth;
    return max > 0 ? (el.scrollLeft / max) * 2 - 1 : 0;
  });

/** Load a desk route and wait until React has hydrated (listeners attached). */
export async function gotoDesk(page: Page, url: string) {
  const res = await page.goto(url);
  await page.waitForFunction(() => document.documentElement.dataset.deskReady === 'true');
  return res;
}

/**
 * Click bare desk: a point in the window on the still but on no object and outside the panel
 * (the top corners first, where the wall is). Uses the mouse so nothing scrolls first.
 */
export async function clickFelt(page: Page) {
  const pt = await page.evaluate(() => {
    const [W, H] = [innerWidth, innerHeight];
    for (const [x, y] of [
      [8, 10],
      [W - 8, 10],
      [W / 2, 10],
      [8, H * 0.4],
    ] as const) {
      const el = document.elementFromPoint(x, y);
      if (el?.closest('.desk-still__layer') && !el.closest('button.hotspot')) return [x, y];
    }
    return null;
  });
  if (!pt) throw new Error('no bare desk in view');
  await page.mouse.click(pt[0]!, pt[1]!);
}

/**
 * Whether the whole of an object is on screen in a W×H window, so its centre can be clicked: the
 * ultrawide-only ones (the ball) only from ULTRAWIDE_MIN. Narrower, room.spec clicks
 * the part that shows.
 */
export const onScreen = (id: string, W: number, H: number) =>
  !(ULTRAWIDE_ONLY as readonly string[]).includes(id) ||
  W / H >= ULTRAWIDE_MIN[0] / ULTRAWIDE_MIN[1];

/** The mean brightness of a square of the page around a point, from a screenshot. */
export async function brightness(page: Page, x: number, y: number, size = 12) {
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
