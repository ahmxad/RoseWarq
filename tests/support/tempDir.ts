import { mkdtemp, realpath, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { onTestFinished } from 'vitest'

// A new empty folder for this test, removed when it ends, also when it fails. Call inside a test.
// The real path, because the app compares real paths (macOS's tmpdir is a symlink).
export async function tempDir(prefix = 'rw-test-'): Promise<string> {
  const dir = await realpath(await mkdtemp(join(tmpdir(), prefix)))
  onTestFinished(() =>
    rm(dir, { recursive: true, force: true }).catch((error: NodeJS.ErrnoException) => {
      // shortcut: Windows cannot delete a search index the module still holds open; the runner's
      // temp folder is thrown away. Add a close to search.ts if this ever matters outside tests.
      if (process.platform !== 'win32' || error.code !== 'EBUSY') throw error
    })
  )
  return dir
}
