// Every privileged channel answers only the app's own window: its top frame, showing its page.
import { readdir } from 'fs/promises'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { registerBookHandlers } from '../../src/main/book'
import { registerExportHandlers } from '../../src/main/export'
import { registerSearchHandlers } from '../../src/main/search'
import { registerSettingsHandlers } from '../../src/main/settings'
import { appEvent, type FakeEvent } from '../support/electron'
import { tempDir } from '../support/tempDir'

const electron = await vi.hoisted(() => import('../support/electron').then((m) => m.fakeElectron()))
vi.mock('electron', () => electron.module)

beforeAll(() => {
  registerBookHandlers()
  registerExportHandlers()
  registerSearchHandlers()
  registerSettingsHandlers()
})

const app = appEvent()
const page = app.senderFrame!.url
const senders: [string, FakeEvent][] = [
  ['no frame (closed or navigated away)', { ...app, senderFrame: null }],
  ['an iframe', { ...app, senderFrame: { url: page, parent: {} } }],
  ['a web page', { ...app, senderFrame: { url: 'https://example.com/', parent: null } }],
  ['another local file', { ...app, senderFrame: { url: 'file:///tmp/evil.html', parent: null } }],
  [
    'a file next to the app page',
    { ...app, senderFrame: { url: page.replace('index.html', 'other.html'), parent: null } }
  ],
  ['a bad URL', { ...app, senderFrame: { url: 'not a url', parent: null } }],
  ['web contents of no window', { ...app, sender: { ...app.sender, window: false } }]
]

describe('IPC senders', () => {
  it('refuses every channel from an unexpected sender, before doing anything', async () => {
    electron.userData = await tempDir()
    expect(electron.handlers.size).toBe(31)
    for (const [name, event] of senders) {
      for (const channel of electron.handlers.keys()) {
        await expect(
          electron.invokeFrom(event, channel, 'x'),
          `${channel} from ${name}`
        ).rejects.toThrow(`Refused ${channel} from an unexpected sender`)
      }
    }
    expect(electron.openDialog).not.toHaveBeenCalled()
    expect(electron.saveDialog).not.toHaveBeenCalled()
    // Not even settings.json was written.
    expect(await readdir(electron.userData)).toEqual([])
  })

  it("answers the app's page whatever its query or hash", async () => {
    electron.userData = await tempDir()
    for (const url of [page, page.replace('?theme=light', ''), `${page}#x`]) {
      const event = { ...app, senderFrame: { url, parent: null } }
      await expect(electron.invokeFrom(event, 'settings:get'), url).resolves.toMatchObject({
        theme: 'light'
      })
    }
  })
})
