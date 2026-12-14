import { createTestBook, mixed } from '../tests/support/factories'
import { editor, expect, test } from './fixtures'

// Screenshots are attached for people to look at, not compared: fonts render differently per OS.
const sizes = [
  [1280, 720],
  [1366, 768],
  [1920, 1080],
  [1024, 700],
  [900, 650],
  [760, 600],
  [720, 600]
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

test('Given the inspector open on each tab, no window size scrolls sideways and the page keeps room to write', async ({
  launch,
  work
}, testInfo) => {
  await createTestBook(work, { chapters: [{ body: `# عنوان\n\n${mixed}` }, { title: 'دوسرا' }] })
  const { app, page } = await launch(`--book=${work}`)
  await expect(editor(page)).toBeVisible()
  await page.keyboard.press('ControlOrMeta+Alt+I')
  const inspector = page.getByRole('complementary', { name: 'Inspector' })
  await page.keyboard.press('ControlOrMeta+F')
  for (const [width, height] of sizes) {
    await app.evaluate(
      ({ BrowserWindow }, [width, height]) =>
        BrowserWindow.getAllWindows()[0].setContentSize(width, height),
      [width, height]
    )
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width)
    for (const tab of ['Notes', 'Outline', 'Statistics', 'Search', 'Snapshots']) {
      await inspector.getByRole('tab', { name: tab }).click()
      // Nothing wider than the window, and nothing scrolled sideways to show it.
      const sideways = await page.evaluate(() => [
        document.documentElement.scrollWidth - window.innerWidth,
        ...[...document.querySelectorAll('body *')].map((e) => e.scrollLeft)
      ])
      expect(Math.max(...sideways), `${width}×${height}, ${tab}`).toBeLessThanOrEqual(0)
    }
    // From 1100 px the inspector sits beside the page, and the text keeps at least 400 px.
    if (width >= 1100) {
      const text = (await editor(page).boundingBox())!
      expect(text.width, `${width}×${height}`).toBeGreaterThanOrEqual(400)
    }
    await testInfo.attach(`inspector-${width}x${height}`, {
      body: await page.screenshot(),
      contentType: 'image/png'
    })
  }
})
