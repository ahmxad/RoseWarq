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

  console.table(timings)
  await testInfo.attach('timings.json', {
    body: JSON.stringify(timings, null, 2),
    contentType: 'application/json'
  })
})
