import { expect, test, type Page } from "@playwright/test";

const clip = (page: Page, name: string) => page.locator(".clip", { hasText: name });
const box = async (page: Page, name: string) => (await clip(page, name).first().boundingBox())!;

/** The mean colour of a part of the preview, 0 to 255. */
const colour = (page: Page, x = 0, y = 0, w = 1, h = 1) =>
  page.locator(".screen canvas").evaluate(
    (canvas: HTMLCanvasElement, [x, y, w, h]) => {
      const small = new OffscreenCanvas(16, 9);
      const context = small.getContext("2d")!;
      const { width, height } = canvas;
      context.drawImage(canvas, x * width, y * height, w * width, h * height, 0, 0, 16, 9);
      const { data } = context.getImageData(0, 0, 16, 9);
      const sum = [0, 0, 0];
      for (let i = 0; i < data.length; i += 4) sum.forEach((_, k) => (sum[k] += data[i + k]));
      return sum.map((value) => value / (16 * 9));
    },
    [x, y, w, h],
  );

async function drag(page: Page, from: [number, number], to: [number, number]) {
  await page.mouse.move(...from);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(
      from[0] + ((to[0] - from[0]) * i) / 6,
      from[1] + ((to[1] - from[1]) * i) / 6,
    );
  }
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  // The demo is ready when the first picture has some light in it.
  await expect.poll(async () => (await colour(page))[0], { timeout: 60_000 }).toBeGreaterThan(40);
});

test("cuts, moves, takes out and undoes", async ({ page }) => {
  await expect(page.locator(".clip")).toHaveCount(9);
  await clip(page, "Morning").click();
  await page.keyboard.press("s");
  await expect(clip(page, "Morning")).toHaveCount(2);

  // The second clip goes in front of everything.
  const going = await box(page, "Going up");
  const first = await box(page, "Morning");
  await drag(page, [going.x + 60, going.y + 25], [first.x + 62, first.y + 25]);
  expect((await box(page, "Going up")).x).toBeLessThan((await box(page, "Morning")).x);

  await page.keyboard.press("Delete");
  await expect(clip(page, "Going up")).toHaveCount(0);
  for (let i = 0; i < 3; i++) await page.keyboard.press("Control+z");
  await expect(clip(page, "Going up")).toHaveCount(1);
  await expect(clip(page, "Morning")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
});

test("trims an edge no further than the file goes", async ({ page }) => {
  const before = await box(page, "Night");
  await clip(page, "Night").click();
  await drag(
    page,
    [before.x + before.width - 2, before.y + 20],
    [before.x + before.width + 300, before.y + 20],
  );
  const after = await box(page, "Night");
  // Five seconds are used, half a second is left.
  expect(after.width / before.width).toBeCloseTo(5.5 / 5, 1);
});

test("changes the colour of a clip", async ({ page }) => {
  await clip(page, "Morning").click();
  await page.getByRole("button", { name: "Silver" }).click();
  await expect
    .poll(async () => {
      const [red, green, blue] = await colour(page, 0.7, 0.05, 0.25, 0.2);
      return Math.max(red, green, blue) - Math.min(red, green, blue);
    })
    .toBeLessThan(3);
  const [dark] = await colour(page, 0.7, 0.05, 0.25, 0.2);
  const exposure = page.getByRole("textbox", { name: "Exposure, number" });
  await exposure.fill("1");
  await exposure.press("Enter");
  await expect
    .poll(async () => (await colour(page, 0.7, 0.05, 0.25, 0.2))[0])
    .toBeGreaterThan(dark + 15);
});

test("writes a title in Urdu", async ({ page }) => {
  await page.getByRole("tab", { name: "Titles" }).click();
  await page.getByRole("button", { name: "Headline" }).click();
  await page.getByLabel("Text of the title").fill("میری فلم");
  await expect(clip(page, "میری فلم")).toHaveCount(1);
});

test("plays, and the picture follows", async ({ page }) => {
  await page.getByRole("button", { name: "To the start (Home)" }).click();
  const code = page.locator(".timecode output");
  await expect(code).toHaveText("00:00:00");
  await page.keyboard.press("Space");
  await expect.poll(() => code.textContent()).toMatch(/00:0[2-9]/);
  await page.keyboard.press("Space");
  const stopped = await code.textContent();
  await page.waitForTimeout(500);
  expect(await code.textContent()).toBe(stopped);
});

test("keeps the film after a reload", async ({ page }) => {
  await clip(page, "Balcony").click();
  await page.keyboard.press("Shift+Delete");
  await expect(clip(page, "Balcony")).toHaveCount(0);
  await page.waitForTimeout(900);
  await page.reload();
  await expect(page.locator(".clip")).toHaveCount(8);
  await expect(clip(page, "Balcony")).toHaveCount(0);
});

test("saves an MP4 with picture and sound, and opens it again", async ({ page }) => {
  // Three seconds are enough.
  await page.keyboard.press("Home");
  for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("]");
  await page.keyboard.press("Escape");
  for (const name of ["Going up", "Flat 2101", "Balcony", "Night", "21st floor", "افق"]) {
    await clip(page, name).click();
    await page.keyboard.press("Delete");
  }
  await expect(page.locator(".timecode span")).toHaveText("00:03:00");

  await page.getByRole("button", { name: "Save MP4" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "720p" }).check();
  await dialog.getByRole("button", { name: "Save MP4" }).click();
  const link = dialog.getByRole("link", { name: "Download" });
  await expect(link).toBeVisible({ timeout: 180_000 });
  const [file] = await Promise.all([page.waitForEvent("download"), link.click()]);
  expect(file.suggestedFilename()).toBe("Ufuq, a day by the sea.mp4");
  const path = await file.path();
  await page.keyboard.press("Escape");

  // Our own file goes back into the editor. It has to look and sound like the film.
  await page.locator("input[type=file]").setInputFiles({
    name: "Again.mp4",
    mimeType: "video/mp4",
    buffer: await (await import("node:fs/promises")).readFile(path),
  });
  const card = page.locator(".file", { hasText: "Again.mp4" });
  await expect(card.locator(".length")).toHaveText("0:03");
  await page.keyboard.press("Home");
  for (let i = 0; i < 2; i++) await page.keyboard.press("Shift+ArrowRight");
  await page.waitForTimeout(1500);
  const original = await colour(page);
  await card.getByRole("button").first().click();
  await page.keyboard.press("Home");
  for (let i = 0; i < 5; i++) await page.keyboard.press("Shift+ArrowRight");
  await page.waitForTimeout(1500);
  const copy = await colour(page);
  copy.forEach((value, i) => expect(Math.abs(value - original[i])).toBeLessThan(6));
  await page.locator(".clip", { hasText: "Again" }).click();
  await expect(page.getByText("Volume")).toBeVisible();
});
