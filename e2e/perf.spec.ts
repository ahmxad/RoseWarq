// Timings of the real app on the 50,000-word test book. Reported, not judged, until repeated
// runs give a baseline worth a threshold. `npm run test:performance`.
import { execFileSync } from 'child_process'
import { readFile, writeFile } from 'fs/promises'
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
  const rows = page
    .getByRole('complementary', { name: 'Book Navigator' })
    .getByRole('tree', { name: 'Manuscript' })
    .getByRole('treeitem')
  await time('10 chapter switches', async () => {
    for (let i = 1; i <= 10; i++) {
      await rows.nth(i).click()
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

  // The corkboard counts every chapter from disk once, then from the cache.
  const cards = page.locator('li[data-card]')
  await time('corkboard, every card with its count', async () => {
    await page.keyboard.press('ControlOrMeta+2')
    await expect(cards).toHaveCount(20)
    await expect(page.locator('.card-footer').filter({ hasText: '…' })).toHaveCount(0)
  })
  await time('corkboard, move a card by keyboard', async () => {
    await page.keyboard.press('Alt+ArrowRight')
    await expect(page.getByText('Moved to position')).toHaveCount(1)
  })
  await page.keyboard.press('ControlOrMeta+1')
  await time('corkboard again, from the cache', async () => {
    await page.keyboard.press('ControlOrMeta+2')
    await expect(page.locator('.card-footer').filter({ hasText: '…' })).toHaveCount(0)
  })
  await page.keyboard.press('ControlOrMeta+1')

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

  await page.keyboard.press('Escape')

  // The Compile Studio lays out every page of the book; a frame change reuses the flowed text.
  const count = page.getByText(/^\d+ of \d+$/)
  const laidOut = async (): Promise<void> => {
    await expect(page.getByText('Laying out pages…')).toHaveCount(0, { timeout: 120_000 })
    await expect(count).toBeVisible()
  }
  await time('compile studio, every page laid out', async () => {
    await page.keyboard.press('ControlOrMeta+3')
    await laidOut()
  })
  timings['compile studio, pages'] = Number(/of (\d+)/.exec((await count.textContent())!)![1])
  await page.getByRole('tab', { name: 'Headers & numbers' }).click()
  await time('compile studio, page number moved', async () => {
    await page.getByLabel('Page number', { exact: true }).selectOption('top-outside')
    await laidOut()
  })
  await page.getByRole('tab', { name: 'Page setup' }).click()
  await time('compile studio, page size changed', async () => {
    await page.getByLabel('Page size').selectOption('A5')
    await laidOut()
  })

  console.table(timings)
  await testInfo.attach('timings.json', {
    body: JSON.stringify(timings, null, 2),
    contentType: 'application/json'
  })
})

test('timings of the corkboard on a 300-chapter book', async ({ launch, work }, testInfo) => {
  const book = join(work, 'book')
  execFileSync(process.execPath, ['scripts/make-test-book.mjs', book, '150000', '300'])
  const timings: Record<string, number> = {}
  const time = async (name: string, run: () => Promise<unknown>): Promise<void> => {
    const start = performance.now()
    await run()
    timings[name] = Math.round(performance.now() - start)
  }
  const { page } = await launch(`--book=${book}`)
  await expect(editor(page)).toBeVisible()
  const cards = page.locator('li[data-card]')
  const counting = page.locator('.card-footer').filter({ hasText: '…' })
  await time('300 cards shown', async () => {
    await page.keyboard.press('ControlOrMeta+2')
    await expect(cards).toHaveCount(300)
  })
  await time('300 cards counted', () => expect(counting).toHaveCount(0))
  await time('10 cards moved by keyboard', async () => {
    for (let i = 1; i <= 10; i++) {
      await page.keyboard.press('Alt+ArrowRight')
      await expect(page.getByText(`Moved to position ${i + 1}`)).toHaveCount(1)
    }
  })
  await time('a status changed', async () => {
    await cards.nth(5).locator('select').selectOption('done')
    await expect(page.locator('.corkboard-bar [role=status]')).toHaveText('')
  })
  await page.keyboard.press('ControlOrMeta+1')
  await time('300 cards again, from the cache', async () => {
    await page.keyboard.press('ControlOrMeta+2')
    await expect(cards).toHaveCount(300)
    await expect(counting).toHaveCount(0)
  })
  console.table(timings)
  await testInfo.attach('corkboard-timings.json', {
    body: JSON.stringify(timings, null, 2),
    contentType: 'application/json'
  })
})

test('timings of the navigator on a 200-chapter book with 8 scenes each', async ({
  launch,
  work
}, testInfo) => {
  const book = join(work, 'book')
  execFileSync(process.execPath, ['scripts/make-test-book.mjs', book, '160000', '200', '8'])
  const timings: Record<string, number> = {}
  const time = async (name: string, run: () => Promise<unknown>): Promise<void> => {
    const start = performance.now()
    await run()
    timings[name] = Math.round(performance.now() - start)
  }
  let launched!: Awaited<ReturnType<typeof launch>>
  await time('start with the book to its first chapter', async () => {
    launched = await launch(`--book=${book}`)
    await expect(editor(launched.page)).toBeVisible()
  })
  const { page } = launched
  const tree = page
    .getByRole('complementary', { name: 'Book Navigator' })
    .getByRole('tree', { name: 'Manuscript' })
  const rows = tree.getByRole('treeitem')
  // The open chapter shows its 8 scenes.
  await expect(rows).toHaveCount(208)
  await time('50 chapters opened in the tree by keyboard', async () => {
    for (let i = 2; i <= 51; i++) {
      await tree.getByRole('treeitem', { name: `باب ${i}`, exact: true }).press('ArrowRight')
    }
    await expect(rows).toHaveCount(608)
  })
  await time('100 rows down by keyboard', async () => {
    await rows.first().focus()
    for (let i = 0; i < 100; i++) await page.keyboard.press('ArrowDown')
    await expect(rows.nth(100)).toBeFocused()
  })
  await time('a scene of chapter 40 opened', async () => {
    await tree.getByRole('treeitem', { name: 'منظر 6' }).nth(39).click()
    await expect(page.getByRole('banner')).toContainText('باب 40 › منظر 6')
  })
  await time('type 200 characters in a chapter with scenes', () =>
    editor(page).pressSequentially('ا'.repeat(200))
  )
  await time('new scene added and named', async () => {
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+Shift+P')
    await page.keyboard.type('New Scene')
    await page.keyboard.press('Enter')
    await page.keyboard.type('آخری')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('banner')).toContainText('باب 40 › آخری')
  })
  console.table(timings)
  await testInfo.attach('navigator-timings.json', {
    body: JSON.stringify(timings, null, 2),
    contentType: 'application/json'
  })
})

// The cost of scenes: three books of the same text (no scenes, a few, 8 in each of 200 chapters),
// started in turns after a warm-up round, with Playwright's tracing off. Each types in chapter 40,
// in a scene after its divider where there are scenes. PROFILE=1 saves a CPU profile of each
// typing run.
test('timings of editing with scenes against the same text without', async ({
  launch,
  work
}, testInfo) => {
  test.setTimeout(1_200_000)
  const books = { 'no scenes': '0', '3 scenes': '3', '8 scenes': '8' }
  for (const [name, scenes] of Object.entries(books)) {
    execFileSync(process.execPath, [
      'scripts/make-test-book.mjs',
      join(work, name),
      '160000',
      '200',
      scenes
    ])
  }
  const runs: Record<string, number[]> = {}
  for (let round = 0; round <= 5; round++) {
    for (const [kind, scenes] of Object.entries(books)) {
      const time = async (name: string, run: () => Promise<unknown>): Promise<void> => {
        const start = performance.now()
        await run()
        if (round > 0)
          (runs[`${name} (${kind})`] ??= []).push(Math.round(performance.now() - start))
      }
      const book = join(work, kind)
      const { app, page } = await launch(`--book=${book}`)
      await app.context().tracing.stop()
      const cdp = await page.context().newCDPSession(page)
      const profile = async (name: string, run: () => Promise<unknown>): Promise<void> => {
        if (!process.env.PROFILE) return void (await run())
        await cdp.send('Profiler.enable')
        await cdp.send('Profiler.start')
        await run()
        const { profile } = await cdp.send('Profiler.stop')
        await writeFile(testInfo.outputPath(`${name}.cpuprofile`), JSON.stringify(profile))
      }
      const tree = page
        .getByRole('complementary', { name: 'Book Navigator' })
        .getByRole('tree', { name: 'Manuscript' })
      const banner = page.getByRole('banner')
      const file = (): Promise<string> => readFile(join(book, 'chapters', '0040.md'), 'utf8')
      await expect(editor(page)).toBeVisible()
      await time('open chapter 40', async () => {
        await tree.getByRole('treeitem', { name: 'باب 40', exact: true }).click()
        await expect(banner).toContainText('باب 40')
      })
      if (scenes !== '0') {
        await time('open its last scene', async () => {
          await tree
            .getByRole('treeitem', { name: `منظر ${scenes}`, exact: true })
            .last()
            .click()
          await expect(banner).toContainText(`باب 40 › منظر ${scenes}`)
        })
      } else await editor(page).press('ControlOrMeta+Home')
      await profile(`type-${kind}-${round}`, () =>
        time('type 200 Urdu characters', () => editor(page).pressSequentially('ا'.repeat(200)))
      )
      await time('type 200 mixed characters', () =>
        editor(page).pressSequentially('ab ج '.repeat(40))
      )
      await time('one key, to the screen', async () => {
        await page.keyboard.press('KeyQ')
        await expect(editor(page)).toContainText('ab ج q')
      })
      const mark = `ثث${round}`
      await time('autosave, key to file', async () => {
        await page.keyboard.type(mark)
        await expect.poll(file, { intervals: [20] }).toContain(mark)
      })
      await time('undo 10 times', async () => {
        for (let i = 0; i < 10; i++) await page.keyboard.press('ControlOrMeta+z')
      })
      await time('redo 10 times', async () => {
        for (let i = 0; i < 10; i++) await page.keyboard.press('ControlOrMeta+Shift+z')
      })
      // Up over the divider before the caret's scene (only a line up without scenes).
      await time('type over a selection up 3 lines', async () => {
        await editor(page).press('Home')
        for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowUp')
        await page.keyboard.type('د')
        await expect(editor(page).locator('.scene-divider')).toHaveCount(Number(scenes))
      })
      await app.close()
    }
  }
  const median = (values: number[]): number =>
    [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
  const table = Object.fromEntries(
    Object.entries(runs).map(([name, values]) => [name, { median: median(values), values }])
  )
  console.table(Object.fromEntries(Object.entries(table).map(([k, v]) => [k, v.median])))
  await testInfo.attach('scene-timings.json', {
    body: JSON.stringify(table, null, 2),
    contentType: 'application/json'
  })
})
