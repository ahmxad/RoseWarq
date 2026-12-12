// Timings of the real app on the 50,000-word test book. Reported, not judged, until repeated
// runs give a baseline worth a threshold. `npm run test:performance`.
import { execFileSync } from 'child_process'
import { join } from 'path'
import { editor, expect, test } from './fixtures'

test('timings on a 50,000-word book', async ({ launch, work }, testInfo) => {
  const book = join(work, 'book')
  execFileSync(process.execPath, ['scripts/make-test-book.mjs', book])
  const timings: Record<string, number> = {}
  const time = async (name: string, run: () => Promise<unknown>): Promise<void> => {
    const start = performance.now()
    await run()
    timings[name] = Math.round(performance.now() - start)
  }

  await time('start to welcome screen', async () => {
    const { page, app } = await launch()
    await expect(page.getByRole('heading', { name: 'New book' })).toBeVisible()
    await app.close()
  })

  let launched!: Awaited<ReturnType<typeof launch>>
  await time('start with the book to its first chapter', async () => {
    launched = await launch(`--book=${book}`)
    await expect(editor(launched.page)).toContainText('گاؤں')
  })
  const { page } = launched
  const rows = page.getByRole('complementary', { name: 'Chapters' }).getByRole('listitem')
  await time('10 chapter switches', async () => {
    for (let i = 1; i <= 10; i++) {
      await rows.nth(i).getByRole('button').first().click()
      await expect(page.getByRole('banner')).toContainText(`باب ${i + 1}`)
    }
  })
  await time('type 200 characters', () => editor(page).pressSequentially('ا'.repeat(200)))
  await page.keyboard.press('ControlOrMeta+Shift+H')
  const results = page.getByRole('list', { name: 'Search' }).getByRole('listitem')
  await time('search, first results', async () => {
    await page.getByLabel('Search the book').fill('village')
    await expect(results).toHaveCount(20)
  })

  const inspector = page.getByRole('complementary', { name: 'Inspector' })
  await time('statistics, whole book counted', async () => {
    await inspector.getByRole('tab', { name: 'Statistics' }).click()
    await expect(inspector.getByRole('table')).toBeVisible()
  })
  await time('statistics again, from the cache', async () => {
    await inspector.getByRole('tab', { name: 'Outline' }).click()
    await inspector.getByRole('tab', { name: 'Statistics' }).click()
    await expect(inspector.getByRole('table')).toBeVisible()
  })
  await time('type 200 characters with statistics open', () =>
    editor(page).pressSequentially('ا'.repeat(200))
  )
  await inspector.getByRole('tab', { name: 'Search' }).click()
  await inspector.getByRole('button', { name: 'Replace in book' }).click()
  await inspector.getByLabel('Replace with').fill('hamlet')
  await time('replace in book, preview', async () => {
    await inspector.getByRole('button', { name: 'Preview replacements' }).click()
    await expect(inspector.getByRole('region', { name: 'Preview replacements' })).toBeVisible()
  })
  await time('find in chapter, all matches', async () => {
    await page.keyboard.press('ControlOrMeta+F')
    await page.getByRole('search').getByRole('searchbox').fill('ا')
    await expect(page.getByRole('search').getByRole('status')).toHaveText(/ of /)
  })

  console.table(timings)
  await testInfo.attach('timings.json', {
    body: JSON.stringify(timings, null, 2),
    contentType: 'application/json'
  })
})
