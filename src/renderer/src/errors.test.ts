import { describe, expect, it } from 'vitest'
import { errorText } from './errors'

describe('errorText', () => {
  it('shows main`s message without the prefix Electron puts before it', () => {
    const fromMain = new Error(
      "Error invoking remote method 'book:writeChapter': Error: The chapter changed on disk."
    )
    expect(errorText(fromMain)).toBe('The chapter changed on disk.')
    expect(errorText(new Error('Disk full'))).toBe('Disk full')
    expect(errorText('plain text')).toBe('plain text')
  })
})
