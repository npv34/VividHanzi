import { describe, expect, it } from 'vitest'
import { MAX_PDF_BYTES, readPdf } from './readPdf.ts'

describe('readPdf', () => {
  it('refuses a file over 50 MB before reading it', async () => {
    const file = { name: 'big.pdf', size: MAX_PDF_BYTES + 1, arrayBuffer: () => Promise.reject(new Error('read')) } as unknown as File
    await expect(readPdf(file)).rejects.toThrow('pdf_too_large')
  })
})
