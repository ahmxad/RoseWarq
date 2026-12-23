// The corkboard: the chapters as index cards, their synopsis and status, and moving them, in the
// real app. Order, plans and text are checked on disk, where they last.
import type { Locator, Page } from '@playwright/test'
import { readFile, writeFile } from 'fs/promises'
import { join } from 'path'
import { chapterFile, createTestBook, english } from '../tests/support/factories'
import { editor, expect, type Launched, savedChapter, test } from './fixtures'

const mac = process.platform === 'darwin'

const board = (page: Page): Locator => page.getByRole('region', { name: /Corkboard|کارک بورڈ/ })
const cards = (page: Page): Locator => board(page).locator('li[data-card]')
// The manuscript's rows: the navigator's first tree, in either language.
const binderRows = (page: Page): Locator =>
  page.locator('.binder [role="tree"]').first().getByRole('treeitem')

async function book(work: string, titles = ['One', 'Two', 'Three']): Promise<void> {
  await createTestBook(work, {
    lang: 'en',
    chapters: titles.map((title) => ({ title, body: english }))
  })
}

const order = async (work: string): Promise<number[]> =>
  JSON.parse(await readFile(join(work, 'book.json'), 'utf8')).chapters

const planning = async (work: string): Promise<Record<string, unknown>> =>
  JSON.parse(await readFile(join(work, '.rosewarq', 'planning.json'), 'utf8').catch(() => '{}'))
    .chapters ?? {}

// Once the book is open (its text is shown, in either interface language).
async function openBoard(page: Page): Promise<void> {
  await expect(page.locator('.ProseMirror').first()).toBeVisible()
  await page.keyboard.press('ControlOrMeta+2')
  await expect(board(page)).toBeVisible()
}

// Drags card `from` by the mouse to x, y given as fractions of card `to`'s box.
async function dragCard(page: Page, from: number, to: number, fx: number): Promise<void> {
  const a = (await cards(page).nth(from).boundingBox())!
  const b = (await cards(page).nth(to).boundingBox())!
  await page.mouse.move(a.x + a.width / 2, a.y + 20)
  await page.mouse.down()
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + 30, { steps: 3 })
  await page.mouse.move(b.x + b.width * fx, b.y + b.height / 2, { steps: 10 })
  await expect(board(page).locator('[data-drop]')).toHaveCount(1)
  await page.mouse.up()
}

// The card's menu, drawn by the page (Windows and Linux), or recorded in main (macOS).
async function cardMenu({ app, page }: Launched, card: Locator, item: string): Promise<void> {
  if (mac) {
    await app.evaluate(({ Menu }) => {
      Menu.prototype.popup = function (this: Electron.Menu) {
        ;(globalThis as { popup?: Electron.Menu }).popup = this
      }
    })
  }
  await card.hover()
  await card.getByRole('button', { name: /^Actions for/ }).click()
  if (!mac) {
    return page
      .locator('.menu-item')
      .filter({ has: page.locator('.menu-label').getByText(item, { exact: true }) })
      .click()
  }
  await app.evaluate((_, item) => {
    const popup = (globalThis as { popup?: Electron.Menu }).popup!
    popup.items.find((i) => i.label === item)!.click()
  }, item)
}

test('Given a book, the corkboard shows each chapter once, keeps unsaved text and opens chapters @smoke', async ({
  launch,
  work
}) => {
  await book(work)
  const { page } = await launch(`--book=${work}`)
  await editor(page).click()
  await page.keyboard.type(' Unsaved words.')
  await openBoard(page)
  await expect(cards(page)).toHaveCount(3)
  await expect(cards(page).getByRole('button', { name: /^Chapter \d: / })).toHaveText([
    'One',
    'Two',
    'Three'
  ])
  await expect(cards(page).first()).toContainText('Add a synopsis…')
  // Back to the same text, still being saved.
  await page.keyboard.press('ControlOrMeta+1')
  await expect(editor(page)).toBeFocused()
  await savedChapter(work, 1, 'Unsaved words.')

  // Double-click opens a chapter; Enter on a card's title opens it too.
  await page.getByRole('button', { name: 'Show corkboard' }).click()
  await cards(page).nth(1).locator('.card-number').dblclick()
  await expect(editor(page)).toBeVisible()
  await expect(binderRows(page).nth(1)).toHaveAttribute('aria-selected', 'true')
  await openBoard(page)
  await expect(
    cards(page)
      .nth(1)
      .getByRole('button', { name: /^Chapter 2/ })
  ).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('banner')).toContainText('Three')
  await expect(editor(page)).toBeVisible()
})

test('Given cards, a synopsis and a status are saved beside the book and survive a restart', async ({
  launch,
  work
}) => {
  await book(work)
  const chapters = await Promise.all([1, 2, 3].map((id) => readFile(join(work, chapterFile(id)))))
  let launched = await launch(`--book=${work}`)
  let { page } = launched
  await openBoard(page)
  await cards(page).first().getByRole('button', { name: 'Add a synopsis…' }).click()
  const synopsis = cards(page).first().getByRole('textbox', { name: 'Synopsis of One' })
  await expect(synopsis).toBeFocused()
  await page.keyboard.type('Rahim walks to the river.')
  await page.keyboard.press('Enter')
  await page.keyboard.type('دریا کے کنارے ملاقات۔')
  await page.keyboard.press('Escape')
  await expect(synopsis).toBeHidden()
  await cards(page).nth(1).getByLabel('Status of Two').selectOption('Revising')
  await expect
    .poll(() => planning(work))
    .toEqual({
      1: { synopsis: 'Rahim walks to the river.\nدریا کے کنارے ملاقات۔' },
      2: { status: 'revising' }
    })
  // Planning is not manuscript: the chapter files are as they were.
  for (const [index, id] of [1, 2, 3].entries()) {
    expect(await readFile(join(work, chapterFile(id)))).toEqual(chapters[index])
  }
  await launched.app.close()

  launched = await launch(`--book=${work}`)
  page = launched.page
  await openBoard(page)
  await expect(cards(page).first()).toContainText('Rahim walks to the river.')
  // Each line takes its own direction.
  await expect(cards(page).first().locator('.card-synopsis > span')).toHaveCSS(
    'unicode-bidi',
    'plaintext'
  )
  await expect(cards(page).nth(1).getByLabel('Status of Two')).toHaveValue('revising')
  await expect(cards(page).nth(2).getByLabel('Status of Three')).toHaveValue('')
  // The synopsis is not counted as words of the chapter.
  await expect(cards(page).first()).toContainText('12 words')
  // The manuscript does not show it.
  await page.keyboard.press('ControlOrMeta+1')
  await expect(editor(page)).not.toContainText('Rahim walks')
})

test('Given cards, dragging one moves the chapter in book.json and the binder, left to right and in Urdu', async ({
  launch,
  work,
  profile
}) => {
  await book(work)
  let launched = await launch(`--book=${work}`)
  let { page } = launched
  await openBoard(page)
  // Onto the second half of the third card: after it.
  await dragCard(page, 0, 2, 0.75)
  await expect.poll(() => order(work)).toEqual([2, 3, 1])
  await expect(binderRows(page)).toHaveText([/Two/, /Three/, /One/])
  await expect(cards(page).locator('.card-title')).toHaveText(['Two', 'Three', 'One'])
  // A drop where the card already is shows no mark and changes nothing.
  const last = (await cards(page).nth(2).boundingBox())!
  await page.mouse.move(last.x + 30, last.y + 20)
  await page.mouse.down()
  await page.mouse.move(last.x + 60, last.y + 60, { steps: 5 })
  await expect(board(page).locator('.card-dragging')).toHaveCount(1)
  await expect(board(page).locator('[data-drop]')).toHaveCount(0)
  await page.mouse.up()
  await expect(board(page).locator('.card-dragging')).toHaveCount(0)
  expect(await order(work)).toEqual([2, 3, 1])
  await launched.app.close()

  await writeFile(join(profile, 'settings.json'), JSON.stringify({ uiLang: 'ur' }))
  launched = await launch(`--book=${work}`)
  page = launched.page
  await openBoard(page)
  // Right to left: the first card is at the right, and its first half is its right half.
  const [first, second] = [
    (await cards(page).nth(0).boundingBox())!,
    (await cards(page).nth(1).boundingBox())!
  ]
  expect(first.x).toBeGreaterThan(second.x)
  // Onto the left (second) half of the second card: after it.
  await dragCard(page, 0, 1, 0.2)
  await expect.poll(() => order(work)).toEqual([3, 2, 1])
  // Onto the right (first) half of the first card: to the beginning.
  await dragCard(page, 2, 0, 0.8)
  await expect.poll(() => order(work)).toEqual([1, 3, 2])
  await expect(binderRows(page)).toHaveText([/One/, /Three/, /Two/])
})

test('Given cards, the keyboard selects and moves them, mirrored in Urdu, and the card menu acts on its card', async ({
  launch,
  work,
  profile
}) => {
  await book(work)
  let launched = await launch(`--book=${work}`)
  let { page } = launched
  await openBoard(page)
  const title = (n: number): Locator => cards(page).nth(n).locator('.card-title')
  await expect(title(0)).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(title(1)).toBeFocused()
  await page.keyboard.press('Alt+ArrowRight')
  await expect.poll(() => order(work)).toEqual([1, 3, 2])
  await expect(page.getByText('Moved to position 3')).toHaveCount(1)
  // The moved card keeps the focus, so it can go on moving.
  await expect(title(2)).toBeFocused()
  await page.keyboard.press('Alt+ArrowUp')
  await expect.poll(() => order(work)).toEqual([1, 2, 3])

  await cardMenu(launched, cards(page).nth(2), 'Move Chapter Earlier')
  await expect.poll(() => order(work)).toEqual([1, 3, 2])
  await cardMenu(launched, cards(page).nth(0), 'Edit Synopsis')
  await expect(page.getByRole('textbox', { name: 'Synopsis of One' })).toBeFocused()
  await page.keyboard.press('Escape')
  await launched.app.close()

  await writeFile(join(profile, 'settings.json'), JSON.stringify({ uiLang: 'ur' }))
  launched = await launch(`--book=${work}`)
  page = launched.page
  await openBoard(page)
  await expect(title(0)).toBeFocused()
  // In Urdu the next card is to the left, and Alt+← moves a chapter later.
  await page.keyboard.press('ArrowLeft')
  await expect(title(1)).toBeFocused()
  await page.keyboard.press('Alt+ArrowLeft')
  await expect.poll(() => order(work)).toEqual([1, 2, 3])
  await page.keyboard.press('Alt+ArrowRight')
  await expect.poll(() => order(work)).toEqual([1, 3, 2])
})

test('Given the corkboard, New Chapter adds a card at the end, and F2 renames it on the card', async ({
  launch,
  work
}) => {
  await book(work)
  const { page } = await launch(`--book=${work}`)
  await openBoard(page)
  await board(page).getByRole('button', { name: 'New chapter' }).click()
  await expect(cards(page)).toHaveCount(4)
  await expect.poll(() => order(work)).toEqual([1, 2, 3, 4])
  await expect(cards(page).nth(3).locator('.card-title')).toBeFocused()
  await expect(board(page)).toBeVisible()
  await page.keyboard.press('F2')
  const field = cards(page).nth(3).getByRole('textbox', { name: 'Chapter 4 title' })
  await expect(field).toBeFocused()
  await field.fill('Four')
  await page.keyboard.press('Enter')
  await expect(cards(page).nth(3).locator('.card-title')).toHaveText('Four')
  await expect(binderRows(page).nth(3)).toContainText('Four')
  await savedChapter(work, 4, 'title: "Four"')
  // Renaming a card that is not the open chapter writes only its title.
  await cards(page).nth(1).locator('.card-number').click()
  await page.keyboard.press('F2')
  await cards(page).nth(1).getByRole('textbox').fill('Second')
  await page.keyboard.press('Enter')
  await savedChapter(work, 2, 'title: "Second"')
  await savedChapter(work, 2, english)
})

test('Given another program changed book.json, a move is refused, the order shown goes back, and nothing is overwritten', async ({
  launch,
  work
}) => {
  await book(work)
  const { page } = await launch(`--book=${work}`)
  await openBoard(page)
  const theirs = JSON.stringify({
    ...JSON.parse(await readFile(join(work, 'book.json'), 'utf8')),
    chapters: [3, 1, 2]
  })
  await writeFile(join(work, 'book.json'), theirs)
  await page.keyboard.press('Alt+ArrowRight')
  await expect(page.getByRole('alert')).toContainText('Another program changed the chapter order')
  await expect(cards(page).locator('.card-title')).toHaveText(['One', 'Two', 'Three'])
  expect(await readFile(join(work, 'book.json'), 'utf8')).toBe(theirs)
})

test('Given planning another program changed or damaged, nothing of theirs is overwritten without the writer', async ({
  launch,
  work
}) => {
  await book(work)
  const launched = await launch(`--book=${work}`)
  let { page } = launched
  await openBoard(page)
  await cards(page).first().getByLabel('Status of One').selectOption('Done')
  await expect.poll(() => planning(work)).toEqual({ 1: { status: 'done' } })
  const file = join(work, '.rosewarq', 'planning.json')
  const theirs = '{"formatVersion":1,"chapters":{"1":{"synopsis":"theirs"},"2":{"status":"done"}}}'
  await writeFile(file, theirs)
  await cards(page).first().getByLabel('Status of One').selectOption('Writing')
  const notice = board(page).getByRole('status').filter({ hasText: 'Another program changed' })
  await expect(notice).toBeVisible()
  expect(await readFile(file, 'utf8')).toBe(theirs)
  // Keep mine writes the writer's chapter; the other program's other entries stay.
  await notice.getByRole('button', { name: 'Keep mine' }).click()
  await expect
    .poll(() => planning(work))
    .toEqual({ 1: { status: 'writing' }, 2: { status: 'done' } })
  await writeFile(file, theirs)
  await cards(page).nth(2).getByLabel('Status of Three').selectOption('Planned')
  await notice.getByRole('button', { name: 'Reload from disk' }).click()
  await expect(cards(page).first()).toContainText('theirs')
  await expect(cards(page).nth(2).getByLabel('Status of Three')).toHaveValue('')
  expect(await readFile(file, 'utf8')).toBe(theirs)

  // A damaged file: shown as such, never written; the cards and the order still work.
  await writeFile(file, '{"formatVersion":1,')
  await launched.app.close()
  page = (await launch(`--book=${work}`)).page
  await openBoard(page)
  await expect(board(page).getByRole('alert')).toContainText('cannot be shown or changed')
  await expect(cards(page).first().getByLabel('Status of One')).toBeDisabled()
  await page.keyboard.press('Alt+ArrowRight')
  await expect.poll(() => order(work)).toEqual([2, 1, 3])
  expect(await readFile(file, 'utf8')).toBe('{"formatVersion":1,')
})

test('Given a typed synopsis met a change by another program, Keep mine saves it and the app closes', async ({
  launch,
  work
}) => {
  await book(work)
  const { app, page } = await launch(`--book=${work}`)
  await openBoard(page)
  await cards(page).first().getByLabel('Status of One').selectOption('Done')
  await expect.poll(() => planning(work)).toEqual({ 1: { status: 'done' } })
  await writeFile(
    join(work, '.rosewarq', 'planning.json'),
    '{"formatVersion":1,"chapters":{"2":{"status":"done"}}}'
  )
  await cardMenu({ app, page }, cards(page).first(), 'Edit Synopsis')
  await page.getByRole('textbox', { name: 'Synopsis of One' }).fill('mine')
  const notice = board(page).getByRole('status').filter({ hasText: 'Another program changed' })
  await notice.getByRole('button', { name: 'Keep mine' }).click()
  await expect
    .poll(() => planning(work))
    .toEqual({ 1: { status: 'done', synopsis: 'mine' }, 2: { status: 'done' } })
  await expect(board(page).getByText('Not saved')).toBeHidden()
  await app.close()
})

test('Given the corkboard at each width down to the smallest window, cards fit without sideways scrolling', async ({
  launch,
  work
}, testInfo) => {
  await book(work, [
    'One',
    'A very long chapter title that has to wrap onto a second line and then stop',
    'Three',
    'Four',
    'Five'
  ])
  const { app, page } = await launch(`--book=${work}`)
  await openBoard(page)
  for (const width of [1920, 1366, 1024, 900, 760, 720]) {
    await app.evaluate(
      ({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0].setContentSize(width, 700),
      width
    )
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width)
    const overflow = await page.evaluate(() => [
      document.documentElement.scrollWidth - window.innerWidth,
      document.querySelector('.corkboard')!.scrollWidth -
        document.querySelector('.corkboard')!.clientWidth
    ])
    expect(overflow, `${width}`).toEqual([0, 0])
    // At least two cards side by side, each wide enough to read.
    const [a, b] = [
      (await cards(page).nth(0).boundingBox())!,
      (await cards(page).nth(1).boundingBox())!
    ]
    expect(a.y, `${width}`).toBe(b.y)
    expect(a.width, `${width}`).toBeGreaterThan(200)
    await testInfo.attach(`corkboard-${width}`, {
      body: await page.screenshot(),
      contentType: 'image/png'
    })
  }
})
