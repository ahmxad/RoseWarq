import { readFile } from 'fs/promises'
import { join } from 'path'
import { createTestBook } from '../tests/support/factories'
import { editor, expect, test } from './fixtures'

test('Given a chapter nested deeper than the limit, when the writer opens it, then a message explains and the file is unchanged', async ({
  launch,
  work
}) => {
  await createTestBook(work, {
    chapters: [{ title: 'پہلا' }, { title: 'گہرا', body: '- '.repeat(101) + 'x' }]
  })
  const file = join(work, 'chapters', '0002.md')
  const before = await readFile(file)
  const { app, page } = await launch(`--book=${work}`)
  await expect(editor(page)).toBeVisible()
  await page.getByRole('complementary', { name: 'Book Navigator' }).getByText('گہرا').click()
  await expect(page.getByRole('alert')).toContainText('nests lists or quotes 101 levels deep')
  await expect(page.getByRole('alert')).toContainText('The file was not changed')
  await app.close()
  expect(await readFile(file)).toEqual(before)
})
