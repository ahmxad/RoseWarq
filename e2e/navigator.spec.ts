// The book navigator: chapters with their scenes, references, and Final Preview. Screenshots are
// attached and saved in the test's output folder for people to look at, not compared.
import { mkdir, readdir, readFile, utimes, writeFile } from 'fs/promises'
import { join } from 'path'
import AxeBuilder from '@axe-core/playwright'
import type { Page, TestInfo } from '@playwright/test'
import { createTestBook, english, mixed, urdu } from '../tests/support/factories'
import { editor, expect, keys, savedChapter, test } from './fixtures'

const navigator = (page: Page): ReturnType<Page['getByRole']> =>
  page.getByRole('complementary', { name: 'Book Navigator' })

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const path = testInfo.outputPath(`${name}.png`)
  await page.screenshot({ path })
  await testInfo.attach(name, { path, contentType: 'image/png' })
}

test('Given an existing book, the writer splits a chapter into scenes, names, moves, deletes and undoes them', async ({
  launch,
  work
}, testInfo) => {
  await createTestBook(work, {
    lang: 'en',
    title: 'Scenes',
    chapters: [
      { title: 'The Village', body: english, lang: 'en', dir: 'ltr' },
      { title: 'دریا کے کنارے', body: mixed, lang: 'ur', dir: 'rtl' },
      { title: 'A very long chapter title that will never fit in the navigator row', body: urdu }
    ]
  })
  const before = await readFile(join(work, 'chapters', '0001.md'), 'utf8')
  const { page } = await launch(`--book=${work}`)
  const nav = navigator(page)
  const rows = nav.getByRole('tree', { name: 'Manuscript' }).getByRole('treeitem')
  await expect(rows).toHaveText(['The Village', 'دریا کے کنارے', /A very long/])
  // A long title is cut short in its row, and the tree does not scroll sideways.
  expect(
    await rows
      .nth(2)
      .locator('span.truncate')
      .evaluate((el) => el.scrollWidth > el.clientWidth)
  ).toBe(true)
  const tree = nav.getByRole('tree', { name: 'Manuscript' })
  expect(await tree.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
  // Opening an old book writes nothing.
  expect(await readFile(join(work, 'chapters', '0001.md'), 'utf8')).toBe(before)
  expect(JSON.parse(await readFile(join(work, 'book.json'), 'utf8')).formatVersion).toBe(1)

  // New Scene: the old text becomes Scene 1, the new scene is named, and the caret goes into it.
  await rows.first().hover()
  await rows.first().getByTitle('New scene').click()
  await nav.getByLabel('Scene 2 title').fill('Arrival')
  await page.keyboard.press('Enter')
  await expect(rows).toHaveText(['The Village', 'Scene 1', 'Arrival', 'دریا کے کنارے', /A very/])
  await page.keyboard.type('The train came in late.')
  const saved = await savedChapter(work, 1, 'The train came in late.')
  expect(saved).toContain(`<!-- rw scene id=`)
  expect(saved).toContain(english)
  expect(saved).toMatch(/title="Arrival" -->\n\nThe train came in late\.\n$/)
  expect(JSON.parse(await readFile(join(work, 'book.json'), 'utf8')).formatVersion).toBe(2)
  await expect(rows.nth(2)).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('banner')).toContainText('The Village › Arrival')
  await expect(page.locator('.statusbar')).toContainText('Arrival: 5 words')
  await expect(editor(page).locator('.scene-divider')).toHaveText(['', 'Arrival'])
  await shot(page, testInfo, '02-expanded-scenes')

  // Clicking a scene puts the caret in it; Alt+↑ moves it before Scene 1, with its text.
  await rows.nth(1).click()
  await expect(rows.nth(1)).toHaveAttribute('aria-selected', 'true')
  // The click focuses the editor a frame later; focusing the row before that loses the key.
  await expect(editor(page)).toBeFocused()
  await rows.nth(2).focus()
  await page.keyboard.press('Alt+ArrowUp')
  await expect(rows).toHaveText(['The Village', 'Arrival', 'Scene 2', 'دریا کے کنارے', /A very/])
  await expect
    .poll(() => readFile(join(work, 'chapters', '0001.md'), 'utf8'))
    .toMatch(
      /title="Arrival" -->\n\nThe train came in late\.\n\n<!-- rw scene id=\w+ title="" -->\n\nThe village/
    )

  // Arrow keys move and collapse; the chapter keeps its scenes while folded.
  await rows.first().focus()
  await page.keyboard.press('ArrowLeft')
  await expect(rows).toHaveCount(3)
  await page.keyboard.press('ArrowRight')
  await expect(rows).toHaveCount(5)
  await page.keyboard.press('ArrowDown')
  await expect(rows.nth(1)).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(rows.first()).toBeFocused()

  // F2 renames a scene; the text never changes.
  await rows.nth(2).focus()
  await page.keyboard.press('F2')
  await nav.getByLabel('Scene 2 title').fill('گاؤں میں صبح')
  await page.keyboard.press('Enter')
  await expect(rows.nth(2)).toHaveText('گاؤں میں صبح')
  await savedChapter(work, 1, 'title="گاؤں میں صبح"')

  // Delete asks first, then Undo brings the scene and its text back.
  await rows.nth(1).click()
  await page.keyboard.press('ControlOrMeta+Shift+P')
  await page.keyboard.type('Delete Scene')
  await page.keyboard.press('Enter')
  await page
    .getByRole('dialog', { name: 'Delete scene?' })
    .getByRole('button', { name: 'Delete', exact: true })
    .click()
  await expect(rows).toHaveText(['The Village', 'گاؤں میں صبح', 'دریا کے کنارے', /A very/])
  await expect
    .poll(() => readFile(join(work, 'chapters', '0001.md'), 'utf8'))
    .not.toContain('The train came in late.')
  await editor(page).click()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(rows).toHaveText([
    'The Village',
    'Arrival',
    'گاؤں میں صبح',
    'دریا کے کنارے',
    /A very/
  ])
  await savedChapter(work, 1, 'The train came in late.')

  // Text around the dividers can be selected and deleted; the dividers stay.
  await rows.nth(1).click()
  await shot(page, testInfo, '03-selected-scene')
  await editor(page).click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('Delete')
  await expect(editor(page).locator('.scene-divider')).toHaveCount(2)
  await expect(editor(page)).not.toContainText('The train')
  await expect
    .poll(() => readFile(join(work, 'chapters', '0001.md'), 'utf8'))
    .not.toContain('The train')
  await page.keyboard.press('ControlOrMeta+z')
  await expect(editor(page)).toContainText('The train came in late.')
  await savedChapter(work, 1, 'The train came in late.')
  // Typing over the selection, and cutting it, keep the dividers too.
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('New start')
  await expect(editor(page).locator('.scene-divider')).toHaveCount(2)
  await expect(editor(page)).toContainText('New start')
  await expect(editor(page)).not.toContainText('The train')
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('ControlOrMeta+x')
  await expect(editor(page)).not.toContainText('New start')
  await expect(editor(page).locator('.scene-divider')).toHaveCount(2)
})

test('Given a selection across scene dividers, an input method composes over it in Urdu and English and the dividers stay', async ({
  launch,
  work
}) => {
  const body = [
    '<!-- rw scene id=aaa title="Morning" -->',
    'صبح ہوئی۔',
    '<!-- rw scene id=bbb title="River" -->',
    'Amina walked to the river.',
    '<!-- rw scene id=ccc title="Night" -->',
    'رات آئی۔'
  ].join('\n\n')
  await createTestBook(work, { title: 'IME', chapters: [{ title: 'Opening', body }] })
  const launched = await launch(`--book=${work}`)
  const { page } = launched
  const text = editor(page)
  const dividers = text.locator('.scene-divider')
  // Chromium's own input method path (as an IME drives it), not synthetic DOM events.
  const cdp = await page.context().newCDPSession(page)
  const compose = async (...steps: string[]): Promise<void> => {
    for (const step of steps) {
      await cdp.send('Input.imeSetComposition', {
        text: step,
        selectionStart: step.length,
        selectionEnd: step.length
      })
    }
  }
  const commit = (value: string): Promise<unknown> => cdp.send('Input.insertText', { text: value })
  // From inside the first scene's text to the end: two dividers inside the selection.
  const selectAcross = async (): Promise<void> => {
    await text.getByText('صبح ہوئی').click()
    await page.keyboard.press(keys.lineEnd)
    await page.keyboard.press(keys.selectToEnd)
  }
  const paragraphs = text.locator('p')

  await selectAcross()
  await compose('س', 'سل', 'سلا', 'سلام')
  await expect(dividers).toHaveText(['Morning', 'River', 'Night'])
  await commit('سلام')
  await expect(dividers).toHaveText(['Morning', 'River', 'Night'])
  await expect(paragraphs).toHaveText(['صبح ہوئی۔سلام', '', ''])
  let saved = await savedChapter(work, 1, 'سلام')
  expect(saved.match(/صبح ہوئی۔سلام/g)).toHaveLength(1)
  expect(saved).toMatch(/id=aaa[\s\S]*id=bbb[\s\S]*id=ccc/)
  expect(saved).not.toContain('Amina')

  // One Undo brings the selected text back, Redo the composed word.
  await page.keyboard.press('ControlOrMeta+z')
  await expect(paragraphs).toHaveText(['صبح ہوئی۔', 'Amina walked to the river.', 'رات آئی۔'])
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect(paragraphs).toHaveText(['صبح ہوئی۔سلام', '', ''])
  await page.keyboard.press('ControlOrMeta+z')
  await expect(paragraphs).toHaveText(['صبح ہوئی۔', 'Amina walked to the river.', 'رات آئی۔'])

  // English and mixed text, from the end of one scene's text over the next one's, by Shift+click.
  // (Not from a paragraph's start: composing into an empty paragraph through CDP doubles the first
  // letter in any chapter, with scenes or without; real input methods are checked by hand.)
  await text.getByText('Amina walked').click()
  await page.keyboard.press(keys.lineEnd)
  await text.getByText('رات آئی').click({ modifiers: ['Shift'] })
  await compose('h', 'he', 'hello')
  await commit('hello دنیا')
  await expect(dividers).toHaveText(['Morning', 'River', 'Night'])
  await expect(paragraphs).toHaveText(['صبح ہوئی۔', 'Amina walked to the river.hello دنیا', ''])
  await page.keyboard.press('ControlOrMeta+z')
  await expect(paragraphs).toHaveText(['صبح ہوئی۔', 'Amina walked to the river.', 'رات آئی۔'])

  // Cancelled: nothing is typed, the selected text goes as with Delete, and Undo brings it back.
  await selectAcross()
  await compose('س', 'سل')
  await compose('')
  await expect(dividers).toHaveText(['Morning', 'River', 'Night'])
  await expect(paragraphs).toHaveText(['صبح ہوئی۔', '', ''])
  await page.keyboard.press('ControlOrMeta+z')
  await expect(paragraphs).toHaveText(['صبح ہوئی۔', 'Amina walked to the river.', 'رات آئی۔'])

  // Right after a selection made by keyboard, before the editor has read it from the page, and
  // after a cancelled one (this failed about one time in three).
  for (let i = 0; i < 10; i++) {
    await selectAcross()
    await compose('ب')
    await commit('ب')
    await expect(paragraphs).toHaveText(['صبح ہوئی۔ب', '', ''])
    await page.keyboard.press('ControlOrMeta+z')
    await expect(paragraphs).toHaveText(['صبح ہوئی۔', 'Amina walked to the river.', 'رات آئی۔'])
  }

  // Kept across a restart.
  await selectAcross()
  await compose('شام')
  await commit('شام')
  saved = await savedChapter(work, 1, 'شام')
  await launched.app.close()
  const again = await launch(`--book=${work}`)
  // Each emptied scene still has a line to write in.
  await expect(editor(again.page).locator('p')).toHaveText(['صبح ہوئی۔شام', '', ''])
  await expect(editor(again.page).locator('.scene-divider')).toHaveText([
    'Morning',
    'River',
    'Night'
  ])
  expect(await readFile(join(work, 'chapters', '0001.md'), 'utf8')).toBe(saved)
})

test('Given a book with scenes, Final Preview shows the finished pages with scene breaks and no scene titles', async ({
  launch,
  work
}, testInfo) => {
  const body = [
    '<!-- rw scene id=aaa title="Hidden Title" -->',
    'The first scene.',
    '<!-- rw scene id=bbb title="Another Hidden" -->',
    'The second scene.'
  ].join('\n\n')
  await createTestBook(work, {
    lang: 'en',
    title: 'Preview',
    chapters: [{ title: 'Opening', body, lang: 'en', dir: 'ltr' }]
  })
  const { page } = await launch(`--book=${work}`)
  await expect(editor(page).locator('.scene-divider')).toHaveText([
    'Hidden Title',
    'Another Hidden'
  ])

  await navigator(page).getByRole('button', { name: 'Final Preview' }).click()
  await expect(page.getByRole('tab', { name: 'Preview', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  )
  const pages = page.locator('.preview-page > .book-page')
  await expect(pages.first()).toContainText('The second scene.', { timeout: 20_000 })
  await expect(pages.locator('hr')).toHaveCount(1)
  await expect(pages.filter({ hasText: 'Hidden' })).toHaveCount(0)
  await shot(page, testInfo, '11-final-preview')

  // Already open on another tab, Final Preview goes back to Preview.
  await page.getByRole('tab', { name: 'Document', exact: true }).click()
  await page.keyboard.press('ControlOrMeta+Shift+P')
  await page.keyboard.type('Final Preview')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tab', { name: 'Preview', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  )
  await page.getByRole('button', { name: 'Back to writing' }).click()
  await expect(editor(page)).toContainText('The second scene.')

  // A chapter's card counts its scenes.
  await page.getByRole('button', { name: 'Show corkboard' }).click()
  await expect(page.locator('.card-footer')).toContainText('2 scenes')
  await shot(page, testInfo, '12-corkboard-scenes')
})

test('Given a book, the writer keeps characters, locations and notes with other names and notes', async ({
  launch,
  work
}, testInfo) => {
  await createTestBook(work, { title: 'کتاب' })
  const first = await launch(`--book=${work}`)
  const { page } = first
  const refs = navigator(page).getByRole('tree', { name: 'References' })
  await expect(refs.getByRole('treeitem')).toHaveText(['Characters', 'Locations', 'Notes'])

  // "+" on Characters makes one and opens it with its name selected.
  await refs.getByRole('treeitem', { name: 'Characters' }).hover()
  await refs.getByRole('treeitem', { name: 'Characters' }).getByTitle('New character').click()
  const name = page.getByLabel('Name', { exact: true })
  await expect(name).toBeFocused()
  await page.keyboard.type('آمنہ')
  await page.getByLabel('Other names').fill('Amina، اماں')
  await page.getByLabel('Notes about آمنہ').click()
  await page.keyboard.type('گاؤں کی سب سے بڑی بیٹی۔')
  await expect(refs.getByRole('treeitem')).toHaveText(['Characters', 'آمنہ', 'Locations', 'Notes'])
  await expect
    .poll(() => readFile(join(work, 'notes', 'references.json'), 'utf8').catch(() => ''))
    .toContain('"Amina"')
  const id = JSON.parse(await readFile(join(work, 'notes', 'references.json'), 'utf8'))
    .references[0].id as string
  await expect
    .poll(() => readFile(join(work, 'notes', 'references', `${id}.md`), 'utf8').catch(() => ''))
    .toContain('گاؤں کی سب سے بڑی بیٹی۔')
  await shot(page, testInfo, '07-character-profile')

  // A location, then the list filters by name and other names.
  await refs.getByRole('treeitem', { name: 'Locations' }).hover()
  await refs.getByRole('treeitem', { name: 'Locations' }).getByTitle('New location').click()
  await page.keyboard.type('The river')
  await refs.getByRole('treeitem', { name: 'Characters' }).click()
  await page.getByLabel('Filter by name or alias').fill('amina')
  await expect(page.getByRole('list', { name: 'Characters' }).getByRole('button')).toHaveCount(1)
  await page.getByLabel('Filter by name or alias').fill('nobody')
  await expect(page.getByText('Nothing matches.')).toBeVisible()

  // F2 renames in the navigator; the file follows.
  await refs.getByRole('treeitem', { name: 'آمنہ' }).focus()
  await page.keyboard.press('F2')
  await refs.getByLabel('Name').fill('آمنہ بی بی')
  await page.keyboard.press('Enter')
  await expect
    .poll(() => readFile(join(work, 'notes', 'references.json'), 'utf8'))
    .toContain('آمنہ بی بی')

  // Delete asks first and takes the notes file too, even one typed a moment before; the book is
  // never touched.
  await refs.getByRole('treeitem', { name: 'The river' }).click()
  const riverId = JSON.parse(await readFile(join(work, 'notes', 'references.json'), 'utf8'))
    .references[1].id as string
  await page.getByLabel('Notes about The river').click()
  await page.keyboard.type('Wide and slow.')
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Delete reference?' })
    .getByRole('button', { name: 'Delete', exact: true })
    .click()
  await expect(refs.getByRole('treeitem', { name: 'The river' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Locations' })).toBeVisible()
  await expect
    .poll(() => readFile(join(work, 'notes', 'references.json'), 'utf8'))
    .not.toContain(riverId)
  await page.keyboard.press('Escape')
  await expect(editor(page)).toBeVisible()
  expect(JSON.parse(await readFile(join(work, 'book.json'), 'utf8')).formatVersion).toBe(1)
  await first.app.close()
  // Every save has landed now: the deleted reference's note did not come back.
  expect(await readdir(join(work, 'notes', 'references'))).toEqual([`${id}.md`])

  const second = await launch(`--book=${work}`)
  const again = navigator(second.page).getByRole('tree', { name: 'References' })
  // References load before the chapter opens.
  await expect(editor(second.page)).toBeVisible()
  await again.getByRole('treeitem', { name: 'Characters' }).press('ArrowRight')
  await expect(again.getByRole('treeitem')).toHaveText([
    'Characters',
    'آمنہ بی بی',
    'Locations',
    'Notes'
  ])
})

test('Given references, the writer links them to a scene and a chapter, and the backlinks open the text', async ({
  launch,
  work
}, testInfo) => {
  const body = [
    '<!-- rw scene id=aaa title="Morning" -->',
    'The village woke.',
    '<!-- rw scene id=bbb title="River" -->',
    'Amina walked to the river.'
  ].join('\n\n')
  await createTestBook(work, {
    lang: 'en',
    title: 'Links',
    chapters: [{ title: 'Opening', body, lang: 'en', dir: 'ltr' }, { title: 'Later' }]
  })
  const references = {
    formatVersion: 1,
    references: [
      { id: 'amina', kind: 'character', name: 'Amina', aliases: ['آمنہ'], links: [] },
      { id: 'river', kind: 'location', name: 'The river', aliases: [], links: [] }
    ]
  }
  await mkdir(join(work, 'notes'))
  await writeFile(join(work, 'notes', 'references.json'), JSON.stringify(references))
  const { page } = await launch(`--book=${work}`)
  await editor(page).getByText('Amina walked').click()

  await page.keyboard.press('ControlOrMeta+Alt+I')
  const inspector = page.getByRole('complementary', { name: 'Inspector' })
  await inspector.getByRole('tab', { name: 'References' }).click()
  const scene = inspector.getByRole('region', { name: 'River' })
  const chapter = inspector.getByRole('region', { name: 'Opening' })
  await expect(scene).toContainText('No references linked.')

  // Typed by another name, chosen with the keyboard.
  await scene.getByRole('button', { name: 'Add reference' }).click()
  await page.keyboard.type('آمن')
  await expect(scene.getByRole('option')).toHaveText([/Amina/])
  await page.keyboard.press('Enter')
  await expect(scene.getByRole('listitem')).toHaveText([/Amina/])
  // Already linked here, so not offered again.
  await scene.getByRole('button', { name: 'Add reference' }).click()
  await expect(scene.getByRole('option')).toHaveText([/The river/])
  await scene.getByRole('option').click()
  await chapter.getByRole('button', { name: 'Add reference' }).click()
  await chapter.getByRole('option', { name: /The river/ }).click()
  // The chapter shows its scenes' references too, each once.
  await expect(chapter.getByRole('listitem')).toHaveText([/Amina/, /The river/])
  await expect
    .poll(async () => JSON.parse(await readFile(join(work, 'notes', 'references.json'), 'utf8')))
    .toMatchObject({
      references: [
        { id: 'amina', links: [{ chapter: 1, scene: 'bbb' }] },
        { id: 'river', links: [{ chapter: 1, scene: 'bbb' }, { chapter: 1 }] }
      ]
    })
  await shot(page, testInfo, '09-inspector-references')

  // The name opens the reference; its backlink opens the scene.
  await scene.getByRole('button', { name: 'Character Amina' }).click()
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Amina')
  await shot(page, testInfo, '08-backlinks')
  await page.getByRole('button', { name: 'Opening › River' }).click()
  await expect(editor(page)).toBeVisible()
  await expect(page.getByRole('banner')).toContainText('Opening › River')

  // Unlinking keeps the reference.
  await scene.getByRole('button', { name: 'Unlink The river' }).click()
  await expect(scene.getByRole('listitem')).toHaveText([/Amina/])
  await expect(chapter.getByRole('listitem')).toHaveText([/Amina/, /The river/])

  // From another chapter, a scene's row opens its chapter with the caret in that scene.
  const rows = navigator(page).getByRole('tree', { name: 'Manuscript' }).getByRole('treeitem')
  await rows.filter({ hasText: 'Later' }).click()
  await expect(page.getByRole('banner')).toContainText('Later')
  await rows.filter({ hasText: 'River' }).click()
  await expect(page.getByRole('banner')).toContainText('Opening › River')
  await page.keyboard.type('Then ')
  await expect(editor(page)).toContainText('Then Amina walked')

  // Statistics and search open the scene too, not only its chapter.
  await rows.filter({ hasText: 'Later' }).click()
  await inspector.getByRole('tab', { name: 'Statistics' }).click()
  await inspector.getByRole('button', { name: 'River' }).click()
  await expect(page.getByRole('banner')).toContainText('Opening › River')
  await rows.filter({ hasText: 'Later' }).click()
  // Commands do nothing while a chapter opens, so the key waits until it has.
  await expect(page.getByRole('banner')).toContainText('Later')
  await page.keyboard.press('ControlOrMeta+Shift+H')
  await page.getByLabel('Search the book').fill('walked')
  const result = page.getByRole('list', { name: 'Search' }).getByRole('listitem')
  await expect(result).toContainText('River')
  await result.getByRole('button').first().click()
  await expect(page.getByRole('banner')).toContainText('Opening › River')
})

test('Given a scene with links, deleting it hides its links at once and Undo, Redo and a restart keep them right', async ({
  launch,
  work
}) => {
  const body = [
    '<!-- rw scene id=aaa title="Morning" -->',
    'The village woke.',
    '<!-- rw scene id=bbb title="River" -->',
    'Amina walked to the river.',
    '<!-- rw scene id=ccc title="Night" -->',
    'Stars came out.'
  ].join('\n\n')
  await createTestBook(work, {
    lang: 'en',
    title: 'Links',
    chapters: [{ title: 'Opening', body, lang: 'en', dir: 'ltr' }]
  })
  const file = join(work, 'notes', 'references.json')
  const linksOf = async (): Promise<Record<string, object[]>> =>
    Object.fromEntries(
      JSON.parse(await readFile(file, 'utf8')).references.map(
        (r: { id: string; links: object[] }) => [r.id, r.links]
      )
    )
  await mkdir(join(work, 'notes'))
  await writeFile(
    file,
    JSON.stringify({
      formatVersion: 1,
      references: [
        {
          id: 'amina',
          kind: 'character',
          name: 'Amina',
          aliases: [],
          links: [{ chapter: 1, scene: 'bbb' }]
        },
        {
          id: 'river',
          kind: 'location',
          name: 'The river',
          aliases: [],
          links: [{ chapter: 1, scene: 'bbb' }, { chapter: 1 }]
        },
        { id: 'tea', kind: 'note', name: 'Tea', aliases: [], links: [] }
      ]
    })
  )
  const first = await launch(`--book=${work}`)
  let page = first.page
  const inspector = (): ReturnType<Page['getByRole']> =>
    page.getByRole('complementary', { name: 'Inspector' })
  const chapter = (): ReturnType<Page['getByRole']> =>
    inspector().getByRole('region', { name: 'Opening' })
  const rows = (): ReturnType<Page['getByRole']> =>
    navigator(page).getByRole('tree', { name: 'Manuscript' }).getByRole('treeitem')
  const characters = async (): Promise<string | null> => {
    await navigator(page).getByRole('treeitem', { name: 'Characters' }).click()
    const text = await page.getByRole('list', { name: 'Characters' }).textContent()
    await page.keyboard.press('Escape')
    return text
  }
  await editor(page).getByText('Amina walked').click()
  await page.keyboard.press('ControlOrMeta+Alt+I')
  await inspector().getByRole('tab', { name: 'References' }).click()
  await expect(inspector().getByRole('region', { name: 'River' }).getByRole('listitem')).toHaveText(
    [/Amina/, /The river/]
  )
  await expect(chapter().getByRole('listitem')).toHaveText([/Amina/, /The river/])

  // Deleted: its links leave the chapter's list and the counts at once.
  await page.keyboard.press('ControlOrMeta+Shift+P')
  await page.keyboard.type('Delete Scene')
  await page.keyboard.press('Enter')
  await page
    .getByRole('dialog', { name: 'Delete scene?' })
    .getByRole('button', { name: 'Delete', exact: true })
    .click()
  await expect(rows()).toHaveText(['Opening', 'Morning', 'Night'])
  await expect(chapter().getByRole('listitem')).toHaveText([/The river/])
  expect(await characters()).toContain('0 links')
  await savedChapter(work, 1, 'id=ccc')

  // Another change saves the references; the deleted scene's links stay in the file.
  await chapter().getByRole('button', { name: 'Add reference' }).click()
  await chapter().getByRole('option', { name: /Tea/ }).click()
  await expect.poll(linksOf).toEqual({
    amina: [{ chapter: 1, scene: 'bbb' }],
    river: [{ chapter: 1, scene: 'bbb' }, { chapter: 1 }],
    tea: [{ chapter: 1 }]
  })

  // Undo: the same scene, in its place, with every link.
  await editor(page).click()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(rows()).toHaveText(['Opening', 'Morning', 'River', 'Night'])
  await editor(page).getByText('Amina walked').click()
  await expect(inspector().getByRole('region', { name: 'River' }).getByRole('listitem')).toHaveText(
    [/Amina/, /The river/]
  )
  await expect(chapter().getByRole('listitem')).toHaveText([/Amina/, /The river/, /Tea/])
  expect(await characters()).toContain('1 link')
  const restored = await savedChapter(work, 1, 'Amina walked')
  expect(restored).toMatch(/id=aaa[\s\S]*id=bbb title="River" -->\n\nAmina walked[\s\S]*id=ccc/)

  // Redo deletes it again.
  await editor(page).click()
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect(rows()).toHaveText(['Opening', 'Morning', 'Night'])
  await expect(chapter().getByRole('listitem')).toHaveText([/The river/, /Tea/])

  // Another program changes the references while the links are dormant: Keep mine writes them
  // back, and Reload keeps them, dormant, from the other program's file.
  const otherProgram = async (name: string): Promise<void> => {
    const theirs = JSON.parse(await readFile(file, 'utf8'))
    theirs.references.push({ id: name, kind: 'note', name, aliases: [], links: [] })
    await writeFile(file, JSON.stringify(theirs))
    await utimes(file, new Date(), new Date(Date.now() + 5000))
  }
  const conflict = page.getByRole('alert').filter({ hasText: 'Another program changed' })
  const editAmina = async (alias: string): Promise<void> => {
    await navigator(page).getByRole('treeitem', { name: 'Characters' }).click()
    await page
      .getByRole('list', { name: 'Characters' })
      .getByRole('button', { name: /Amina/ })
      .click()
    await page.getByLabel('Other names').fill(alias)
    await expect(conflict).toBeVisible()
  }
  // Narrow, so the inspector lies over the page: the notice's buttons stay clear of it.
  await first.app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setContentSize(1000, 700)
  )
  await otherProgram('ink')
  await editAmina('Ami')
  await conflict.getByRole('button', { name: 'Keep mine' }).click()
  await expect(conflict).toBeHidden()
  // The notice goes before the write is done; "Not saved" goes after it.
  await expect(
    page.getByRole('region', { name: 'References', exact: true }).getByRole('status')
  ).toBeHidden()
  expect(await linksOf()).toMatchObject({ amina: [{ chapter: 1, scene: 'bbb' }] })
  await otherProgram('paper')
  await editAmina('Amu')
  await conflict.getByRole('button', { name: 'Reload from disk' }).click()
  await expect(conflict).toBeHidden()
  await expect(page.getByLabel('Other names')).toHaveValue('Ami')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')

  // Undo brings it back again, with its links in the Inspector and on the profile.
  await editor(page).click()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(rows()).toHaveText(['Opening', 'Morning', 'River', 'Night'])
  await savedChapter(work, 1, 'Amina walked')
  await editor(page).getByText('Amina walked').click()
  await expect(inspector().getByRole('region', { name: 'River' }).getByRole('listitem')).toHaveText(
    [/Amina/, /The river/]
  )
  await navigator(page).getByRole('treeitem', { name: 'Characters' }).click()
  await page
    .getByRole('list', { name: 'Characters' })
    .getByRole('button', { name: /Amina/ })
    .click()
  await expect(page.getByRole('main').getByRole('button', { name: /River/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  // Keep mine wrote over the other program's "ink"; Reload took its "paper".
  expect(Object.keys(await linksOf())).toEqual(['amina', 'river', 'tea', 'paper'])
  await first.app.close()

  // After a restart the scene and its links are there.
  const second = await launch(`--book=${work}`)
  page = second.page
  await editor(page).getByText('Amina walked').click()
  await expect(inspector().getByRole('region', { name: 'River' }).getByRole('listitem')).toHaveText(
    [/Amina/, /The river/]
  )

  // Deleted and the book reopened: Undo is gone, so the links are dropped at the next save.
  await page.keyboard.press('ControlOrMeta+Shift+P')
  await page.keyboard.type('Delete Scene')
  await page.keyboard.press('Enter')
  await page
    .getByRole('dialog', { name: 'Delete scene?' })
    .getByRole('button', { name: 'Delete', exact: true })
    .click()
  await expect(rows()).toHaveText(['Opening', 'Morning', 'Night'])
  await savedChapter(work, 1, 'id=ccc')
  expect(await linksOf()).toMatchObject({ amina: [{ chapter: 1, scene: 'bbb' }] })
  await second.app.close()
  page = (await launch(`--book=${work}`)).page
  await editor(page).getByText('Stars came out').click()
  await expect(chapter().getByRole('listitem')).toHaveText([/The river/, /Tea/])
  await chapter().getByRole('button', { name: 'Unlink Tea' }).click()
  await expect.poll(linksOf).toEqual({ amina: [], river: [{ chapter: 1 }], tea: [], paper: [] })
})

test('Given an Urdu scene name, the status bar shows the scene count after the name in either interface', async ({
  launch,
  profile,
  work
}) => {
  await storyBook(work)
  for (const uiLang of ['en', 'ur'] as const) {
    await writeFile(join(profile, 'settings.json'), JSON.stringify({ uiLang }))
    const { app, page } = await launch(`--book=${work}`)
    const scene = page.locator('.statusbar bdi', { hasText: 'صبح' })
    await expect(scene).toBeVisible()
    // The name, and the count after it: left of it in English, right of it in Urdu.
    const boxes = await scene.evaluate((name) => {
      const count = document.createRange()
      count.selectNodeContents(name.parentElement!)
      count.setStartAfter(name)
      const { left, right } = name.getBoundingClientRect()
      const after = count.getBoundingClientRect()
      return { name: [left, right], count: [after.left, after.right], text: count.toString() }
    })
    expect(boxes.text).toMatch(uiLang === 'en' ? /^: \d+ words$/ : /^: \S+ الفاظ$/)
    if (uiLang === 'en') expect(boxes.count[0]).toBeGreaterThanOrEqual(boxes.name[1] - 1)
    else expect(boxes.count[1]).toBeLessThanOrEqual(boxes.name[0] + 1)
    await app.close()
  }
})

test('Given a scene and a reference to delete, the app asks in its own dialog, Cancel is the default and only Delete deletes', async ({
  launch,
  profile,
  work
}, testInfo) => {
  await storyBook(work)
  const { app, page } = await launch(`--book=${work}`)
  const rows = page
    .getByRole('complementary', { name: 'Book Navigator' })
    .getByRole('tree', { name: 'Manuscript' })
    .getByRole('treeitem')
  const text = editor(page)
  await text.locator('p').first().click()
  const ask = async (): Promise<void> => {
    await page.keyboard.press('ControlOrMeta+Shift+P')
    await page.keyboard.type('Delete Scene')
    await page.keyboard.press('Enter')
  }
  const dialog = page.getByRole('dialog', { name: 'Delete scene?' })

  // What goes, and how it comes back; Cancel has the focus, so Enter keeps the scene.
  await ask()
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  // The scene, and its chapter.
  await expect(dialog.locator('bdi')).toHaveText(['صبح', 'گاؤں'])
  await expect(dialog).toContainText(
    /its \d+ words leave the chapter, with its links to 1 reference\./
  )
  await expect(dialog).toContainText('Edit › Undo brings it back')
  await expect(dialog.getByRole('button', { name: 'Delete', exact: true })).toHaveClass(
    /btn-danger/
  )
  await shot(page, testInfo, 'delete-scene-en')
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(text).toBeFocused()
  // Escape and a click outside keep it too.
  await ask()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await ask()
  await page.mouse.click(4, 300)
  await expect(dialog).toBeHidden()
  await expect(rows.filter({ hasText: 'صبح' })).toHaveCount(1)
  await ask()
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(rows.filter({ hasText: 'صبح' })).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+Z')
  await expect(rows.filter({ hasText: 'صبح' })).toHaveCount(1)
  await app.close()

  // In Urdu, a reference: right to left, and it cannot be undone.
  await writeFile(join(profile, 'settings.json'), JSON.stringify({ uiLang: 'ur' }))
  const urdu = (await launch(`--book=${work}`)).page
  // The text takes the focus once it opens; the tree is used after that.
  await expect(urdu.locator('.ProseMirror.editor').first()).toBeFocused()
  const characters = urdu.locator('.binder').getByRole('tree').nth(1)
  await characters.getByRole('treeitem', { name: 'کردار' }).press('ArrowLeft')
  await characters.getByRole('treeitem', { name: /Karim/ }).click()
  const remove = urdu.getByRole('button', { name: 'حذف کریں', exact: true })
  await remove.click()
  const sure = urdu.getByRole('dialog', { name: 'حوالہ حذف کریں؟' })
  await expect(sure.getByRole('button', { name: 'منسوخ' })).toBeFocused()
  await expect(sure.locator('bdi')).toHaveText(['Karim', 'کردار'])
  await expect(sure).toContainText('1 باب یا منظر سے الگ ہو جائے گا')
  await expect(sure).toContainText('یہ واپس نہیں ہو سکتا')
  expect(await sure.evaluate((el) => getComputedStyle(el).direction)).toBe('rtl')
  await shot(urdu, testInfo, 'delete-reference-ur')
  await urdu.keyboard.press('Escape')
  await expect(sure).toBeHidden()
  await expect(remove).toBeFocused()
  await remove.click()
  await sure.getByRole('button', { name: 'حذف کریں', exact: true }).click()
  await expect(urdu.locator('.binder').getByRole('treeitem', { name: /Karim/ })).toHaveCount(0)
  await expect
    .poll(() => readFile(join(work, 'notes', 'references.json'), 'utf8'))
    .not.toContain('karim')
})

// A book with scenes and references, for the screenshots and the automated accessibility checks.
async function storyBook(work: string): Promise<void> {
  const scenes = (...parts: [string, string, string][]): string =>
    parts
      .map(
        ([id, title, text]) =>
          `<!-- rw scene id=${id} title=${JSON.stringify(title)} -->\n\n${text}`
      )
      .join('\n\n')
  await createTestBook(work, {
    title: 'دریا کی کہانی',
    chapters: [
      { title: 'گاؤں', body: scenes(['s1', 'صبح', urdu], ['s2', 'بازار', urdu], ['s3', '', urdu]) },
      {
        title: 'The Journey',
        body: scenes(['s4', 'Departure', english], ['s5', 'دریا کے کنارے پر ایک لمبی شام', mixed]),
        lang: 'en',
        dir: 'ltr'
      },
      { title: 'واپسی', body: urdu }
    ]
  })
  const ref = (
    id: string,
    kind: string,
    name: string,
    aliases: string[],
    links: object[]
  ): object => ({ id, kind, name, aliases, links })
  await mkdir(join(work, 'notes', 'references'), { recursive: true })
  await writeFile(
    join(work, 'notes', 'references.json'),
    JSON.stringify({
      formatVersion: 1,
      references: [
        ref(
          'amina',
          'character',
          'آمنہ',
          ['Amina', 'اماں'],
          [{ chapter: 1, scene: 's1' }, { chapter: 2 }]
        ),
        ref('karim', 'character', 'Karim', ['کریم'], [{ chapter: 2, scene: 's5' }]),
        ref(
          'river',
          'location',
          'دریا',
          ['The river'],
          [{ chapter: 2, scene: 's5' }, { chapter: 3 }]
        ),
        ref('bazaar', 'location', 'The bazaar', [], [{ chapter: 1, scene: 's2' }]),
        ref('timeline', 'note', 'Timeline', [], [])
      ]
    })
  )
  await writeFile(join(work, 'notes', 'references', 'amina.md'), `${urdu}\n`)
}

async function violations(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .setLegacyMode()
    .analyze()
  return violations.map(
    (v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`
  )
}

test('Given a book with scenes and references, the navigator and its pages in English, Urdu, every theme and a narrow window @a11y', async ({
  launch,
  profile,
  work
}, testInfo) => {
  // Eight launches, each checked by axe.
  test.setTimeout(120_000)
  await storyBook(work)
  const looks = [
    ['light', 'en'],
    ['light', 'ur'],
    ['sepia', 'en'],
    ['sepia', 'ur'],
    ['dark', 'en'],
    ['dark', 'ur'],
    ['blush', 'en'],
    ['blush', 'ur']
  ] as const
  for (const [theme, uiLang] of looks) {
    await writeFile(join(profile, 'settings.json'), JSON.stringify({ theme, uiLang }))
    const { app, page } = await launch(`--book=${work}`)
    const at = `${theme}-${uiLang}`
    // The editor, by its class: its label is in the interface language.
    const text = page.locator('.ProseMirror.editor').first()
    await expect(text).toBeVisible()
    const trees = page.locator('.binder').getByRole('tree')
    await expect(trees.first().getByRole('treeitem')).toHaveCount(6)
    // Every kind open, so the whole navigator shows.
    const refRows = trees.nth(1).getByRole('treeitem')
    const closed = trees.nth(1).locator('[aria-expanded="false"]')
    for (const left of [2, 1, 0]) {
      await expect(closed).toHaveCount(left + 1)
      // Opening follows the reading direction: ← in Urdu.
      await closed.first().press(uiLang === 'ur' ? 'ArrowLeft' : 'ArrowRight')
      await expect(closed).toHaveCount(left)
    }
    await expect(refRows).toHaveCount(8)
    expect(await violations(page), at).toEqual([])
    await shot(page, testInfo, `navigator-${at}`)

    // Each kind's list, and a profile with its backlinks.
    for (const kind of [0, 3, 6]) {
      await refRows.nth(kind).click()
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(await violations(page), `${at} list ${kind}`).toEqual([])
      if (theme === 'light') await shot(page, testInfo, `list-${kind}-${uiLang}`)
    }
    await refRows.nth(4).click()
    expect(await violations(page), `${at} profile`).toEqual([])
    if (theme === 'light') await shot(page, testInfo, `location-profile-${uiLang}`)
    // Both delete dialogs; Escape keeps what they ask about.
    const del = uiLang === 'ur' ? 'حذف کریں' : 'Delete'
    await page.getByRole('button', { name: del, exact: true }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    expect(await violations(page), `${at} delete reference`).toEqual([])
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(text).toBeVisible()
    await text.locator('p').first().click()
    await page.keyboard.press('ControlOrMeta+Shift+P')
    await page.keyboard.type('Delete Scene')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toBeVisible()
    expect(await violations(page), `${at} delete scene`).toEqual([])
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()

    if (theme === 'light' && uiLang === 'en') {
      await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].setContentSize(760, 600)
      )
      await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(760)
      await expect(
        page.locator('.binder').getByRole('button', { name: 'Final Preview' })
      ).toBeVisible()
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      ).toBeLessThanOrEqual(0)
      await shot(page, testInfo, 'narrow-760')
    }
    await app.close()
  }
})

test('Given the navigator and the welcome screen, clickable rows show a pointer and text keeps the I-beam', async ({
  launch,
  work
}) => {
  await createTestBook(work, { lang: 'en', title: 'Cursors', chapters: [{ title: 'One' }] })
  const { page } = await launch(`--book=${work}`)
  const cursor = (locator: ReturnType<Page['locator']>): Promise<string> =>
    locator.evaluate((el) => getComputedStyle(el).cursor)
  const row = navigator(page).getByRole('treeitem').first()
  expect(await cursor(row)).toBe('pointer')
  expect(await cursor(row.locator('span.truncate'))).toBe('pointer')
  // Not selected by a drag across the rows.
  expect(await row.evaluate((el) => getComputedStyle(el).userSelect)).toBe('none')
  expect(await cursor(editor(page))).toBe('text')
  await page.getByRole('button', { name: 'Library' }).click()
  const recent = page.getByRole('listitem').first()
  expect(await cursor(recent.getByRole('button').first())).toBe('pointer')
  expect(await cursor(recent.getByRole('button', { name: /Actions for/ }))).toBe('pointer')
  expect(await cursor(page.getByLabel('Title'))).toBe('text')
})

for (const [uiLang, label] of [
  [
    'en',
    {
      page: 'References',
      text: 'Chapter text',
      kind: 'Characters',
      aliases: 'Other names',
      keep: 'Keep mine',
      reload: 'Reload from disk'
    }
  ],
  [
    'ur',
    {
      page: 'حوالہ جات',
      text: 'باب کا متن',
      kind: 'کردار',
      aliases: 'دوسرے نام',
      keep: 'میرا متن رکھیں',
      reload: 'ڈسک سے دوبارہ لائیں'
    }
  ]
] as const) {
  test(`Given a references conflict (${uiLang}), Keep mine and Reload leave the focus on the page, so Escape works at once`, async ({
    launch,
    profile,
    work
  }) => {
    await createTestBook(work, { lang: 'en', title: 'Links' })
    await mkdir(join(work, 'notes'))
    const file = join(work, 'notes', 'references.json')
    const amina = { id: 'amina', kind: 'character', name: 'Amina', aliases: [], links: [] }
    await writeFile(file, JSON.stringify({ formatVersion: 1, references: [amina] }))
    await writeFile(join(profile, 'settings.json'), JSON.stringify({ uiLang }))
    const { page } = await launch(`--book=${work}`)
    await expect(page.getByLabel(label.text)).toBeVisible()
    const references = page.getByRole('region', { name: label.page, exact: true })
    const kind = page.getByRole('treeitem', { name: label.kind, exact: true })
    for (const [choice, alias] of [
      [label.keep, 'Ami'],
      [label.reload, 'Amu']
    ]) {
      await kind.click()
      await page
        .getByRole('list', { name: label.kind })
        .getByRole('button', { name: /Amina/ })
        .click()
      // Another program writes the file, later than the page read it.
      await writeFile(file, JSON.stringify({ formatVersion: 1, references: [amina] }))
      await utimes(file, new Date(), new Date(Date.now() + 5000))
      await page.getByLabel(label.aliases, { exact: true }).fill(alias)
      const conflict = page
        .getByRole('alert')
        .filter({ has: page.getByRole('button', { name: choice }) })
      await conflict.getByRole('button', { name: choice }).click()
      await expect(conflict).toBeHidden()
      await expect(references).toBeFocused()
      // "Not saved" goes once the write is done, so the next change on disk comes after it.
      await expect(references.getByRole('status')).toBeHidden()
      // Escape goes back a page at once: to the list, then to the manuscript.
      await page.keyboard.press('Escape')
      await expect(page.getByLabel(label.aliases, { exact: true })).toBeHidden()
      await expect(page.getByRole('list', { name: label.kind })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByLabel(label.text)).toBeVisible()
    }
  })
}
