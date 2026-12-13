import { createBook, editor, expect, test } from './fixtures'

test.describe('Electron security @security', () => {
  test('the window is sandboxed and isolated, without Node in the page', async ({ launch }) => {
    const { app, page } = await launch()
    const prefs = await app.evaluate(({ BrowserWindow }) => {
      // Undocumented in Electron's types but present; if it goes, this test fails, not passes.
      const contents = BrowserWindow.getAllWindows()[0].webContents as unknown as {
        getLastWebPreferences: () => Electron.WebPreferences
      }
      const p = contents.getLastWebPreferences()
      return {
        sandbox: p.sandbox,
        contextIsolation: p.contextIsolation,
        nodeIntegration: p.nodeIntegration,
        nodeIntegrationInWorker: p.nodeIntegrationInWorker,
        webviewTag: p.webviewTag
      }
    })
    expect(prefs).toEqual({
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      webviewTag: false
    })
    const globals = await page.evaluate(() => ({
      require: typeof (window as { require?: unknown }).require,
      process: typeof (window as { process?: unknown }).process,
      module: typeof (window as { module?: unknown }).module,
      electron: typeof (window as { electron?: unknown }).electron,
      api: Object.keys(window.api).sort()
    }))
    expect(globals).toEqual({
      require: 'undefined',
      process: 'undefined',
      module: 'undefined',
      electron: 'undefined',
      api: ['book', 'compile', 'export', 'import', 'menu', 'search', 'settings']
    })
    // The api is frozen by contextBridge: the page cannot swap a method.
    const replaced = await page.evaluate(() => {
      try {
        ;(window.api.book as { open: unknown }).open = () => 'hijacked'
      } catch {
        // Strict mode throws; either way the method must stay.
      }
      return String(window.api.book.open).includes('hijacked')
    })
    expect(replaced).toBe(false)
  })

  test('the page runs no inline script, opens no window and stays on the app', async ({
    launch
  }) => {
    const { app, page } = await launch()
    const start = page.url()
    expect(start.startsWith('file://')).toBe(true)
    const injected = await page.evaluate(() => {
      const script = document.createElement('script')
      script.textContent = 'window.__injected = true'
      document.head.append(script)
      return (window as { __injected?: boolean }).__injected ?? false
    })
    expect(injected).toBe(false)
    expect(await page.evaluate(() => window.open('https://example.com') === null)).toBe(true)
    await page.evaluate(() => (location.href = 'https://example.com/'))
    // Proving that nothing happens needs a moment; navigation would start within it.
    await page.waitForTimeout(500)
    expect(page.url()).toBe(start)
    expect(app.windows()).toHaveLength(1)
  })

  test('writing a book makes no network request', async ({ launch, work }) => {
    const launched = await launch()
    const requests: string[] = []
    launched.page.on('request', (request) => {
      if (!/^(file|data|blob|devtools):/.test(request.url())) requests.push(request.url())
    })
    await launched.page.reload()
    await createBook(launched, work, { lang: 'Urdu' })
    await editor(launched.page).click()
    await launched.page.keyboard.type('آف لائن')
    await launched.page.keyboard.press('ControlOrMeta+Shift+H')
    await launched.page.getByLabel('Search the book').fill('آف')
    await expect(launched.page.getByRole('status')).toHaveText('Saved')
    expect(requests).toEqual([])
  })
})
