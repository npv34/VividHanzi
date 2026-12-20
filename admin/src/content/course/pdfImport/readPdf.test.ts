import { describe, expect, it, vi } from 'vitest'
import { MAX_PDF_BYTES, readPdf } from './readPdf.ts'

describe('readPdf', () => {
  it('refuses a file over 50 MB before reading it', async () => {
    const file = { name: 'big.pdf', size: MAX_PDF_BYTES + 1, arrayBuffer: () => Promise.reject(new Error('read')) } as unknown as File
    await expect(readPdf(file)).rejects.toThrow('pdf_too_large')
  })

  it('logs why a file could not be read, for the console', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const file = { name: 'x.pdf', size: 4, arrayBuffer: () => Promise.reject(new Error('disk gone')) } as unknown as File
    await expect(readPdf(file)).rejects.toThrow('unreadable_pdf')
    expect(logged).toHaveBeenCalledWith('Could not read the PDF', expect.objectContaining({ message: 'disk gone' }))
    logged.mockRestore()
  })
})
