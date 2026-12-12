import { createTestBook, mixed } from '../tests/support/factories'
import { editor, expect, test } from './fixtures'

// Screenshots are attached for people to look at, not compared: fonts render differently per OS.
const sizes = [
  [1280, 720],
  [1366, 768],
  [1920, 1080],
  [1024, 700],
  [760, 600]
] as const

test('Given each common window size, the manuscript fits without sideways scrolling', async ({
  launch,
  work
}, testInfo) => {
  await createTestBook(work, { chapters: [{ body: mixed }, { title: 'دوسرا' }] })
  const { app, page } = await launch(`--book=${work}`)
  await expect(editor(page)).toBeVisible()
  for (const [width, height] of sizes) {
    await app.evaluate(
      ({ BrowserWindow }, [width, height]) =>
        BrowserWindow.getAllWindows()[0].setContentSize(width, height),
      [width, height]
    )
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width)
    await expect(editor(page)).toBeVisible()
    await expect(page.getByRole('status')).toBeVisible()
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    )
    expect(overflow, `${width}×${height}`).toBeLessThanOrEqual(0)
    await testInfo.attach(`${width}x${height}`, {
      body: await page.screenshot(),
      contentType: 'image/png'
    })
  }
})
