import { spawn } from 'child_process'
import electron from 'electron'
import { readdir } from 'fs/promises'
import { join } from 'path'
import { answerFolder, expect, test } from './fixtures'

test.describe('First launch @smoke', () => {
  test('Given a new profile, when the app starts, then the welcome screen shows with no recent books', async ({
    launch,
    errors
  }) => {
    const { page } = await launch()
    await expect(page).toHaveTitle('RoseWarq')
    await expect(page.getByRole('heading', { name: 'New book' })).toBeVisible()
    await expect(page.getByText('Books you create or open will be listed here.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Create book…' })).toBeEnabled()
    await expect(page.getByRole('button', { name: 'Open book…' })).toBeEnabled()
    expect(errors).toEqual([])
  })

  test('Given no title, when the writer clicks Create book, then the form asks for one and nothing is created', async ({
    launch,
    work
  }) => {
    const { app, page } = await launch()
    await answerFolder(app, work)
    await page.getByRole('button', { name: 'Create book…' }).click()
    await expect(page.getByLabel('Title')).toBeFocused()
    expect(
      await page
        .getByLabel('Title')
        .evaluate((input: HTMLInputElement) => input.validity.valueMissing)
    ).toBe(true)
    await expect(page.getByRole('heading', { name: 'New book' })).toBeVisible()
    expect(await readdir(work)).toEqual([])
  })
})

test('Given the app is open, when it is started again, then the second copy quits and the first stays', async ({
  launch,
  profile
}) => {
  const { app } = await launch()
  const signalled = app.evaluate(
    ({ app }) => new Promise<boolean>((done) => app.once('second-instance', () => done(true)))
  )
  // The same command a desktop shortcut runs, with the same profile.
  const second = spawn(
    electron as unknown as string,
    [join(__dirname, '../out/main/index.js'), `--user-data-dir=${profile}`],
    { env: { ...process.env, ELECTRON_RENDERER_URL: '' }, stdio: 'ignore' }
  )
  const exitCode = await new Promise<number | null>((done) => second.on('exit', done))
  expect(exitCode).toBe(0)
  expect(await signalled).toBe(true)
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
})
