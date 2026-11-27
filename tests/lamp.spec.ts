import { test, expect, type Page } from "@playwright/test";

// A small but real JPEG (a warm gradient) to upload as "room photo".
async function makeJpeg(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 900;
    c.height = 600;
    const x = c.getContext("2d")!;
    const g = x.createLinearGradient(0, 0, 0, 600);
    g.addColorStop(0, "#d9d4c8");
    g.addColorStop(0.6, "#bfb8aa");
    g.addColorStop(0.61, "#7a5c41");
    g.addColorStop(1, "#5c4431");
    x.fillStyle = g;
    x.fillRect(0, 0, 900, 600);
    return c.toDataURL("image/jpeg", 0.9);
  });
  return Buffer.from(dataUrl.split(",")[1], "base64");
}

const canvasHash = (page: Page) =>
  page.getByTestId("lamp-stage").locator("canvas").evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let h = 0;
    for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) | 0;
    return h;
  });

test("lamp page: 3D lamp, dragging, day/night, upload and photoreal request", async ({ page }) => {
  await page.goto("/lamp");
  await expect(page.getByRole("heading", { name: "Halo" })).toBeVisible();

  const canvas = page.getByTestId("lamp-stage").locator("canvas");
  await expect(canvas).toBeVisible();
  await expect(canvas).toHaveAttribute("data-mode", "3d");
  await expect(page.getByTestId("lamp-badge")).toHaveText("Voorbeeldkamer");

  // Dragging the lamp redraws the room.
  const before = await canvasHash(page);
  const box = (await canvas.boundingBox())!;
  const sx = box.x + box.width * 0.335;
  const sy = box.y + box.height * 0.84;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + 120, sy - 60, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => canvasHash(page)).not.toBe(before);

  // Day/night and the power switch.
  await page.getByRole("button", { name: "Dag" }).click();
  await expect(page.getByRole("button", { name: "Dag" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("switch", { name: /Lamp aan/ }).click();
  await expect(page.getByRole("switch", { name: /Lamp uit/ })).toHaveAttribute("aria-checked", "false");

  // Finish changes the price.
  await page.getByRole("radio", { name: "Messing" }).check({ force: true });
  await expect(page.getByTestId("lamp-price")).toContainText("279");

  // Uploading a photo replaces the sample room.
  await page.getByTestId("lamp-file").setInputFiles({ name: "kamer.jpg", mimeType: "image/jpeg", buffer: await makeJpeg(page) });
  await expect(page.getByTestId("lamp-badge")).toHaveText("Jouw foto");
  await expect(page.getByRole("button", { name: "Terug naar voorbeeldkamer" })).toBeVisible();

  // A non-image file is refused with a clear message.
  await page.getByTestId("lamp-file").setInputFiles({ name: "notitie.txt", mimeType: "text/plain", buffer: Buffer.from("hallo") });
  await expect(page.getByText("Dit bestand is geen foto")).toBeVisible();

  // "Maak fotorealistisch" posts the composite in refine mode.
  let body: { mode?: string; photo?: string; reference?: string; spec?: string } = {};
  await page.route("/api/mockup", async (route) => {
    body = route.request().postDataJSON();
    await route.fulfill({ json: { image: body.photo } });
  });
  await page.getByRole("button", { name: "Maak fotorealistisch" }).click();
  await expect(page.getByAltText("Fotorealistische versie van je kamer met de lamp")).toBeVisible();
  expect(body.mode).toBe("refine");
  expect(body.photo).toMatch(/^data:image\/jpeg;base64,/);
  expect(body.reference).toMatch(/^data:image\/jpeg;base64,/);
  expect(body.spec).toContain("brass");
  await page.getByRole("button", { name: "Terug naar verschuiven" }).click();
  await expect(page.getByAltText("Fotorealistische versie van je kamer met de lamp")).toHaveCount(0);
});
