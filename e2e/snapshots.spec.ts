import { mkdir, readdir, readFile, writeFile } from 'fs/promises'
import { join } from 'path'
import { createTestBook, english, urdu } from '../tests/support/factories'
import { editor, expect, savedChapter, test } from './fixtures'

const chapter = (folder: string): Promise<string> =>
  readFile(join(folder, 'chapters', '0001.md'), 'utf8')

test('Given an Urdu chapter, the writer snapshots it, compares, restores and undoes the restore', async ({
  launch,
  work
}) => {
  await createTestBook(work, { chapters: [{ title: 'پہلا', body: urdu }, { body: english }] })
  const first = await launch(`--book=${work}`)
  const { page } = first
  await expect(editor(page)).toContainText('گاؤں')
  const original = await chapter(work)
  const words = page.locator('footer').getByText(/words$/)
  const counted = await words.textContent()

  await page.getByRole('button', { name: /^Show inspector/ }).click()
  const inspector = page.getByRole('complementary', { name: 'Inspector' })
  await inspector.getByRole('tab', { name: 'Snapshots' }).click()
  await expect(inspector).toContainText('never deleted automatically')
  await inspector.getByLabel('Snapshot title (optional)').fill('پہلا مسودہ')
  await inspector.getByRole('button', { name: 'Take snapshot' }).click()
  await expect(inspector.getByText('Snapshot taken.')).toBeVisible()
  // Not counted: the chapter has as many words as before.
  await expect(words).toHaveText(counted!)
  const list = inspector.getByRole('list', { name: 'Snapshots' })
  await expect(list.getByRole('listitem')).toHaveCount(1)
  await expect(list).toContainText('پہلا مسودہ')

  // A new paragraph, saved.
  await editor(page).click()
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('نیا جملہ')
  await savedChapter(work, 1, 'نیا جملہ')

  // The comparison shows exactly the added line.
  await list.getByRole('button', { name: /پہلا مسودہ/ }).click()
  await list.getByRole('button', { name: 'Compare' }).click()
  const dialog = page.getByRole('dialog', { name: /Snapshot and current text/ })
  const diff = dialog.getByRole('list', { name: 'Differences' })
  await expect(diff.getByRole('listitem')).toHaveCount(1)
  await expect(diff).toContainText('نیا جملہ')
  await expect(diff.getByRole('listitem').locator('[lang="ur"]')).toHaveText('نیا جملہ')
  await dialog.getByLabel('Only changed lines').uncheck()
  await expect(diff).toContainText('گاؤں')

  // Restore asks first, then puts the snapshot back and keeps the replaced text.
  await dialog.getByRole('button', { name: 'Restore…' }).click()
  await expect(dialog).toContainText('saved as a snapshot first')
  await dialog.getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(inspector.getByText(/^Restored\./)).toBeVisible()
  await expect(editor(page)).not.toContainText('نیا جملہ')
  expect(await chapter(work)).toBe(original)
  await expect(list.getByRole('listitem')).toHaveCount(2)
  await expect(list.getByRole('listitem').first()).toContainText('Before restoring “پہلا مسودہ”')

  // The restore itself can be undone from that snapshot.
  await list.getByRole('button', { name: /Before restoring/ }).click()
  await list.getByRole('button', { name: 'Restore…' }).click()
  await dialog.getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(editor(page)).toContainText('نیا جملہ')
  await expect(list.getByRole('listitem')).toHaveCount(3)

  // Snapshots never join the book: two chapters, and the English chapter has none.
  await expect(
    page
      .getByRole('complementary', { name: 'Book Navigator' })
      .getByRole('tree', { name: 'Manuscript' })
      .getByRole('treeitem')
  ).toHaveCount(2)
  await page.getByRole('complementary', { name: 'Book Navigator' }).getByText('باب 2').click()
  await expect(editor(page)).toContainText('village')
  await expect(inspector).toContainText('never deleted automatically')
  await first.app.close()

  // After a restart they are all there; deleting one leaves the others.
  const second = await launch(`--book=${work}`)
  const again = second.page.getByRole('complementary', { name: 'Inspector' })
  const snapshots = again.getByRole('list', { name: 'Snapshots' })
  await expect(snapshots.getByRole('listitem')).toHaveCount(3)
  await snapshots.getByRole('button', { name: /^پہلا مسودہ/ }).click()
  await snapshots.getByRole('button', { name: 'Delete…' }).click()
  await snapshots.getByRole('button', { name: 'Delete snapshot' }).click()
  await expect(snapshots.getByRole('listitem')).toHaveCount(2)
  await expect(snapshots).not.toContainText('پہلا مسودہ')
  expect(await readdir(join(work, '.rosewarq', 'snapshots', '0001'))).toHaveLength(4)
})

test('Given a snapshot of a chapter with scenes, restoring it after a scene was deleted shows the scene and its links again', async ({
  launch,
  work
}) => {
  const body = [
    '<!-- rw scene id=aaa title="Morning" -->',
    'The village woke.',
    '<!-- rw scene id=bbb title="River" -->',
    'Amina walked to the river.'
  ].join('\n\n')
  await createTestBook(work, {
    lang: 'en',
    chapters: [{ title: 'Opening', body, lang: 'en', dir: 'ltr' }]
  })
  await mkdir(join(work, 'notes'))
  await writeFile(
    join(work, 'notes', 'references.json'),
    JSON.stringify({
      formatVersion: 1,
      references: [
        {
          id: 'amina',
          kind: 'character',
          name: 'Amina',
          aliases: [],
          links: [{ chapter: 1, scene: 'bbb' }]
        }
      ]
    })
  )
  const { page } = await launch(`--book=${work}`)
  const rows = page
    .getByRole('complementary', { name: 'Book Navigator' })
    .getByRole('tree', { name: 'Manuscript' })
    .getByRole('treeitem')
  await expect(rows).toHaveText(['Opening', 'Morning', 'River'])
  await page.getByRole('button', { name: /^Show inspector/ }).click()
  const inspector = page.getByRole('complementary', { name: 'Inspector' })
  await inspector.getByRole('tab', { name: 'Snapshots' }).click()
  await inspector.getByRole('button', { name: 'Take snapshot' }).click()
  await expect(inspector.getByText('Snapshot taken.')).toBeVisible()

  await editor(page).getByText('Amina walked').click()
  await page.keyboard.press('ControlOrMeta+Shift+P')
  await page.keyboard.type('Delete Scene')
  await page.keyboard.press('Enter')
  await page
    .getByRole('dialog', { name: 'Delete scene?' })
    .getByRole('button', { name: 'Delete', exact: true })
    .click()
  await expect(rows).toHaveText(['Opening', 'Morning'])
  await savedChapter(work, 1, 'The village woke.\n')

  const list = inspector.getByRole('list', { name: 'Snapshots' })
  await list
    .getByRole('button', { name: /Snapshot|\d/ })
    .last()
    .click()
  await list.getByRole('button', { name: 'Restore…' }).click()
  const dialog = page.getByRole('dialog', { name: /Snapshot and current text|Restore/ })
  await dialog.getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(editor(page)).toContainText('Amina walked')
  // Before any key is typed: the navigator and the links follow the restored text.
  await expect(rows).toHaveText(['Opening', 'Morning', 'River'])
  await inspector.getByRole('tab', { name: 'References' }).click()
  await expect(inspector.getByRole('region', { name: 'Opening' }).getByRole('listitem')).toHaveText(
    [/Amina/]
  )
})
