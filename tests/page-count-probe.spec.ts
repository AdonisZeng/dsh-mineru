import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { onTestFinished, describe, expect, it } from 'vitest'
import { createPdfPageCountProbe } from '../src/reader/page/page-renderer.js'
import type { PdfPageProcessRequest, PdfPageProcessResult } from '../src/reader/page/page-renderer.js'

async function fixture(): Promise<{ root: string; source: string; work: string }> {
  const root = await mkdtemp(join(tmpdir(), 'mineru-count-probe-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  const source = join(root, 'book.pdf')
  const work = join(root, 'work')
  await writeFile(source, '%PDF-1.7\nfixture\n%%EOF\n')
  await mkdir(work)
  return { root, source, work }
}

const okPdfinfo = (pages: number): PdfPageProcessResult => ({
  exitCode: 0, signal: null, stdout: Buffer.from(`Title: t\nPages: ${String(pages)}\n`), stderr: Buffer.alloc(0),
})

describe('createPdfPageCountProbe', () => {
  it('uses pdfinfo without invoking pdfjs and cleans up its private snapshot directory', async () => {
    const { source, work } = await fixture()
    const calls: PdfPageProcessRequest[] = []
    const probe = createPdfPageCountProbe({
      temporaryRoot: work,
      runProcess: async request => { calls.push(request); return okPdfinfo(450) },
    })

    await expect(probe({ file_path: source, maxFileBytes: 1024 * 1024, signal: new AbortController().signal }))
      .resolves.toEqual({ page_count: 450, source: 'pdfinfo' })
    expect(calls).toHaveLength(1)
    expect(calls[0]?.command).toBe('pdfinfo')
    expect(await readdir(work)).toEqual([])
  })

  it('falls back to PDF.js count-only mode when pdfinfo is unavailable, without expecting a PNG', async () => {
    const { source, work } = await fixture()
    const calls: PdfPageProcessRequest[] = []
    const probe = createPdfPageCountProbe({
      temporaryRoot: work,
      runProcess: async request => {
        calls.push(request)
        if (request.command === 'pdfinfo') throw Object.assign(new Error('spawn pdfinfo ENOENT'), { code: 'ENOENT' })
        expect(request.args).toContain('count')
        return { exitCode: 0, signal: null, stdout: Buffer.from('{"page_count":320}'), stderr: Buffer.alloc(0) }
      },
    })

    await expect(probe({ file_path: source, maxFileBytes: 1024 * 1024, signal: new AbortController().signal }))
      .resolves.toEqual({ page_count: 320, source: 'pdfjs' })
    expect(calls.map(call => call.command)).toEqual(['pdfinfo', 'pdfjs'])
    expect(await readdir(work)).toEqual([])
  })

  it('returns undefined on document-level pdfinfo failure without switching to pdfjs', async () => {
    const { source, work } = await fixture()
    const commands: string[] = []
    const probe = createPdfPageCountProbe({
      temporaryRoot: work,
      runProcess: async request => {
        commands.push(request.command)
        return { exitCode: 1, signal: null, stdout: Buffer.alloc(0), stderr: Buffer.from('Syntax Error') }
      },
    })
    await expect(probe({ file_path: source, maxFileBytes: 1024 * 1024, signal: new AbortController().signal }))
      .resolves.toBeUndefined()
    expect(commands).toEqual(['pdfinfo'])
    expect(await readdir(work)).toEqual([])
  })

  it('returns undefined when pdfjs reports an invalid/encrypted PDF (exit 21)', async () => {
    const { source, work } = await fixture()
    const probe = createPdfPageCountProbe({
      temporaryRoot: work,
      runProcess: async request => request.command === 'pdfinfo'
        ? Promise.reject(Object.assign(new Error('missing'), { code: 'ENOENT' }))
        : { exitCode: 21, signal: null, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0) },
    })
    await expect(probe({ file_path: source, maxFileBytes: 1024 * 1024, signal: new AbortController().signal }))
      .resolves.toBeUndefined()
    expect(await readdir(work)).toEqual([])
  })

  it('propagates caller cancellation reason instead of returning unknown', async () => {
    const { source, work } = await fixture()
    const controller = new AbortController()
    const reason = new Error('caller cancelled')
    const probe = createPdfPageCountProbe({
      temporaryRoot: work,
      runProcess: async () => {
        controller.abort(reason)
        throw new Error('process killed')
      },
    })
    await expect(probe({ file_path: source, maxFileBytes: 1024 * 1024, signal: controller.signal }))
      .rejects.toBe(reason)
    expect(await readdir(work)).toEqual([])
  })

  it('throws FILE_NOT_FOUND for a missing source before spawning any process', async () => {
    const { root, work } = await fixture()
    let called = false
    const probe = createPdfPageCountProbe({
      temporaryRoot: work,
      runProcess: async () => { called = true; return okPdfinfo(10) },
    })
    await expect(probe({ file_path: join(root, 'missing.pdf'), maxFileBytes: 1024, signal: new AbortController().signal }))
      .rejects.toMatchObject({ failure: { code: 'FILE_NOT_FOUND' } })
    expect(called).toBe(false)
  })
})
