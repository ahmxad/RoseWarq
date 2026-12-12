import { mkdtemp, realpath, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { onTestFinished } from 'vitest'

// Removes a test folder. shortcut: Windows cannot delete a search index the module still holds
// open; it stays in the runner's temp folder, which is thrown away. Add a close to search.ts if
// this ever matters outside tests.
export const removeDir = (dir: string): Promise<void> =>
  rm(dir, { recursive: true, force: true }).catch((error: NodeJS.ErrnoException) => {
    if (process.platform !== 'win32' || error.code !== 'EBUSY') throw error
  })

// A new empty folder for this test, removed when it ends, also when it fails. Call inside a test.
// The real path, because the app compares real paths (macOS's tmpdir is a symlink).
export async function tempDir(prefix = 'rw-test-'): Promise<string> {
  const dir = await realpath(await mkdtemp(join(tmpdir(), prefix)))
  onTestFinished(() => removeDir(dir))
  return dir
}
