import { app, BrowserWindow, session } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { version } from '../../package.json'
import { registerBookHandlers } from './book'
import { registerExportHandlers } from './export'
import { registerMenuHandlers } from './menu'
import { registerSearchHandlers } from './search'
import { getSettings, registerSettingsHandlers } from './settings'
import type { Theme } from '../shared/settings'

// The page background of each theme (--canvas in main.css), painted before the page loads.
// The page also gets the theme in its URL, so its first frame already has the right colors.
const backgrounds: Record<Theme, string> = { light: '#ecebe5', dark: '#171b1a', sepia: '#e9e0d0' }

async function createWindow(): Promise<void> {
  const { theme } = await getSettings()
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 720,
    minHeight: 500,
    show: false,
    backgroundColor: backgrounds[theme],
    // Packaged Windows builds take the taskbar icon from the exe's icon.ico; in dev it is Electron's.
    ...(process.platform === 'linux' || (process.platform === 'win32' && is.dev) ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  // Offline single-window app: no popups, no leaving the page (reload is allowed).
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow.webContents.getURL()) event.preventDefault()
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(`${process.env['ELECTRON_RENDERER_URL']}?theme=${theme}`)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'), { query: { theme } })
  }
}

// KDE Plasma and other desktops with a global menu service take Electron's menu out of the
// window; without a global menu widget in the panel it is then nowhere. Keep it in the window.
// Read when a window is created.
if (process.platform === 'linux') process.env['ELECTRON_FORCE_WINDOW_MENU_BAR'] = '1'

// One copy of the app per profile: starting it again brings the open window forward instead, so
// two copies never edit the same book.
const primary = app.requestSingleInstanceLock()
if (!primary) app.quit()
app.on('second-instance', () => {
  const window = BrowserWindow.getAllWindows()[0]
  if (!window) return
  if (window.isMinimized()) window.restore()
  window.focus()
})

app.whenReady().then(() => {
  if (!primary) return
  electronApp.setAppUserModelId('org.rosewarq.app')
  // Help › About; without it Linux and Windows show an empty panel named after Electron.
  app.setAboutPanelOptions({
    applicationName: 'RoseWarq',
    // Not app.getVersion(): that is Electron's own when main is started by its path (the tests).
    applicationVersion: version,
    copyright: 'Apache-2.0 · RoseWarq contributors',
    website: 'https://github.com/ahmxad/RoseWarq',
    iconPath: icon
  })
  // Packaged macOS builds take the dock icon from icon.icns; in dev it would be Electron's.
  if (is.dev) app.dock?.setIcon(icon)

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Offline app: Chromium's spell checker would download dictionaries.
  session.defaultSession.setSpellCheckerEnabled(false)
  session.defaultSession.setSpellCheckerLanguages([])

  registerBookHandlers()
  registerExportHandlers()
  registerSettingsHandlers()
  registerSearchHandlers()
  registerMenuHandlers()
  void createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow()
  })
})

// A quit waits for the last save (beforeunload), then the window closes itself. On macOS the app
// must still quit then, not stay in the dock as it does when only the window is closed.
let quitting = false
app.on('before-quit', () => {
  quitting = true
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' || quitting) app.quit()
})
