import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { onTestFinished, describe, expect, it } from 'vitest'
import { providerById, PROVIDER_TRAITS, type MinerUConfig, type ProviderConfig, type ChunkingConfig } from '../src/config/model.js'
import { defaultMinerUConfig } from '../src/config/parse.js'
import { MinerUError, failure } from '../src/domain/errors.js'
import type { MinerUProviderId } from '../src/domain/ids.js'
import type { CanonicalParseRequest, PreparedSourceFile } from '../src/domain/request.js'
import { normalizePageSelection } from '../src/domain/selection.js'
import type { PdfPageCountProbe, PdfPageCountProbeResult } from '../src/source/page-count-probe.js'
import { createProvider } from '../src/providers/registry.js'
import type {
  MinerUProvider, ProviderCallContext, ProviderCapabilities, ProviderCollection, ProviderJobRef,
  ProviderJobSnapshot, ProviderProbeResult, ProviderSubmission,
} from '../src/providers/contract.js'
import type { ArtifactSink } from '../src/storage/artifact-port.js'
import { StorageAccessGate } from '../src/storage/access-gate.js'
import { StoragePaths } from '../src/storage/paths.js'
import { ProcessLock } from '../src/storage/process-lock.js'
import { ResultRepository } from '../src/storage/result-repository.js'
import { SharedOperationRegistry } from '../src/service/shared-operations.js'
import { ParseService } from '../src/service/parse-service.js'
import { ReaderService } from '../src/reader/reader-service.js'
import { probePdfPageCount } from '../src/reader/page/page-renderer.js'
import { parseReadArguments } from '../src/tools/read-pdf.js'
import type { ContentQuery } from '../src/domain/selection.js'
import type { SavedImage } from '../src/reader/visuals.js'
import { testPng } from './fixtures/png.js'

const PROVIDER_LIST: readonly MinerUProviderId[] = ['official-v4', 'self-hosted-v1', 'self-hosted-legacy-v2']
const SHARED_LOGO = testPng(1, 1)

function pagesFromSpec(spec: string | undefined, fallbackCount: number): number[] {
  if (spec === undefined) return Array.from({ length: fallbackCount }, (_, i) => i + 1)
  return [...normalizePageSelection(spec)!].sort((a, b) => a - b)
}

interface ProviderHooks {
  /** Throw or return a failure at submit time for a given `semantics.pages` value. */
  readonly onSubmit?: (pages: string | undefined, attemptForRange: number) => MinerUFailureLike | void | Promise<MinerUFailureLike | void>
  /** Fail inside inspect (state: failed) on the given attempt for a range. */
  readonly failInInspect?: (pages: string | undefined, attemptForRange: number) => MinerUFailureLike | undefined
  readonly holdBeforeComplete?: () => Promise<void>
}

type MinerUFailureLike = ReturnType<typeof failure>

class ScriptedChunkProvider implements MinerUProvider {
  readonly id: MinerUProviderId
  readonly capabilities: ProviderCapabilities
  readonly submittedRanges: Array<string | undefined> = []
  readonly attemptsByRange = new Map<string | undefined, number>()
  private readonly real: MinerUProvider
  private readonly rangeByRef = new WeakMap<object, string | undefined>()
  private readonly failureByRef = new Map<string, MinerUFailureLike>()
  private sequence = 0
  constructor(profile: ProviderConfig, private readonly hooks: ProviderHooks = {}, private readonly unslicedPageCount = 450) {
    this.real = createProvider(profile)
    this.id = this.real.id
    this.capabilities = this.real.capabilities
  }

  probe(_context: ProviderCallContext): Promise<ProviderProbeResult> {
    return Promise.resolve({ available: true, provider: this.id, authentication: 'not-configured', protocolVersion: 'fake' })
  }

  compatibilityKey(request: CanonicalParseRequest): string {
    return this.real.compatibilityKey(request)
  }

  async submit(request: CanonicalParseRequest, _sources: readonly PreparedSourceFile[], context: ProviderCallContext): Promise<ProviderSubmission> {
    context.signal.throwIfAborted()
    const range = request.semantics.pages
    this.submittedRanges.push(range)
    const attempt = (this.attemptsByRange.get(range) ?? 0) + 1
    this.attemptsByRange.set(range, attempt)
    const hooked = await this.hooks.onSubmit?.(range, attempt)
    if (hooked !== undefined) throw new MinerUError(hooked)

    this.sequence++
    const key = String(this.sequence)
    const files = request.files.map(file => ({ dataId: 'data_' + file.fileId, fileId: file.fileId, name: file.name }))
    const ref: ProviderJobRef = this.id === 'official-v4'
      ? { provider: 'official-v4', batchId: 'batch_' + key, files }
      : { provider: this.id, taskId: 'task_' + key, files }
    this.rangeByRef.set(ref, range)
    const inspectFailure = this.hooks.failInInspect?.(range, attempt)
    if (inspectFailure !== undefined) this.failureByRef.set(key, inspectFailure)
    return { ref, state: 'processing', files: files.map(file => ({ fileId: file.fileId, state: 'processing' })) }
  }

  async inspect(ref: ProviderJobRef, _context: ProviderCallContext): Promise<ProviderJobSnapshot> {
    if (this.hooks.holdBeforeComplete !== undefined) await this.hooks.holdBeforeComplete()
    const key = ref.provider === 'official-v4' ? ref.batchId.slice('batch_'.length) : ref.taskId.slice('task_'.length)
    const fileFailure = this.failureByRef.get(key)
    if (fileFailure !== undefined) {
      const file = ref.files[0]!
      return { state: 'failed', files: [{ fileId: file.fileId, state: 'failed', failure: fileFailure }] }
    }
    return { state: 'completed', files: ref.files.map(file => ({ fileId: file.fileId, state: 'completed' })) }
  }

  async collect(ref: ProviderJobRef, request: CanonicalParseRequest, sink: ArtifactSink, _context: ProviderCallContext): Promise<ProviderCollection> {
    const file = ref.files[0]!
    const range = this.rangeByRef.get(ref)
    const pages = pagesFromSpec(range, this.unslicedPageCount)
    const mode = PROVIDER_TRAITS[this.id].chunkPageIndexMode
    const label = range ?? 'all'

    const blocks: Record<string, unknown>[] = []
    const layoutPages: Record<string, unknown>[] = []
    pages.forEach((page, localIndex) => {
      const pageIdx = mode === 'subset' ? localIndex : page - 1
      layoutPages.push({ page_idx: pageIdx, markerPage: page })
      blocks.push({ type: 'text', page_idx: pageIdx, text: `Body content on original page ${String(page)} (chunk ${label})` })
      if (localIndex === 0) {
        blocks.push({ type: 'image', page_idx: pageIdx, img_path: 'images/diagram.png', image_caption: [`Diagram for page ${String(page)}`] })
      } else if (localIndex === pages.length - 1) {
        blocks.push({ type: 'image', page_idx: pageIdx, img_path: 'images/logo.png', image_caption: [`Logo on page ${String(page)}`] })
      }
    })

    const required = new Set(request.requiredArtifacts)
    const artifacts: ArtifactRefLike[] = []
    const write = async (kind: ArtifactKindName, content: string | Uint8Array, mediaType: string, relativeName: string): Promise<void> => {
      artifacts.push(await sink.writeArtifact(file.fileId, kind, content, { mediaType, relativeName }))
    }

    await write('markdown', `Full markdown section ${label}\n\n![figure](images/diagram.png)\n`, 'text/markdown; charset=utf-8', 'full.md')
    if (required.has('content-list')) await write('content-list', JSON.stringify(blocks), 'application/json', 'content_list.json')
    if (required.has('layout')) await write('layout', JSON.stringify({ pdf_info: layoutPages }), 'application/json', 'layout.json')
    if (required.has('model-output')) await write('model-output', JSON.stringify({ rawPages: layoutPages }), 'application/json', 'model.json')
    if (required.has('images')) {
      const diagram = testPng(10 + (this.sequence % 50), 4)
      await write('images', SHARED_LOGO, 'image/png', 'images/logo.png')
      await write('images', diagram, 'image/png', 'images/diagram.png')
      await write('images', JSON.stringify({ images: ['images/logo.png', 'images/diagram.png'] }), 'application/json', 'images/index.json')
    }
    return { files: [{ fileId: file.fileId, name: file.name, artifacts }] }
  }
}

type ArtifactKindName = 'markdown' | 'layout' | 'model-output' | 'content-list' | 'images'
type ArtifactRefLike = Awaited<ReturnType<ArtifactSink['writeArtifact']>>

interface ChunkHarnessOptions {
  readonly providerType: MinerUProviderId
  readonly chunking?: Partial<ChunkingConfig>
  readonly probe?: PdfPageCountProbe
  readonly localPageCount?: number
  readonly maxInlineChars?: number
  readonly sourceName?: string
  readonly hooks?: ProviderHooks
}

async function listPublishedManifestPaths(resultsDir: string): Promise<string[]> {
  const out: string[] = []
  const walk = async (dir: string): Promise<void> => {
    let entries
    try { entries = await readdir(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) await walk(full)
      else if (entry.isFile() && entry.name === 'manifest.json') out.push(full)
    }
  }
  await walk(resultsDir)
  return out.sort()
}

function makeMultiPagePdf(pageCount: number): Buffer {
  let body = '%PDF-1.7\n'
  const offsets: number[] = []
  const kids = Array.from({ length: pageCount }, (_, i) => `${String(i + 3)} 0 R`).join(' ')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${kids}] /Count ${String(pageCount)} >>`,
    ...Array.from({ length: pageCount }, () => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 120 160] >>'),
  ]
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(body))
    body += `${String(i + 1)} 0 obj\n${objects[i]}\nendobj\n`
  }
  const xrefOffset = Buffer.byteLength(body)
  body += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`
  for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`
  body += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xrefOffset)}\n%%EOF\n`
  return Buffer.from(body)
}

async function chunkHarness(options: ChunkHarnessOptions) {
  const root = await mkdtemp(join(tmpdir(), 'mineru-chunked-'))
  const sourceName = options.sourceName ?? 'book.pdf'
  const file = join(root, sourceName)
  await writeFile(file, '%PDF-1.4\n% minimal fixture for scripted provider\n%%EOF\n')

  const base = defaultMinerUConfig()
  const profile = base.providers.find(p => p.type === options.providerType)!
  const config: MinerUConfig = {
    ...base,
    activeProvider: profile.id,
    chunking: { ...base.chunking, ...options.chunking },
    polling: { ...base.polling, pollIntervalMs: 1, pollTimeoutMs: 10_000, operationTimeoutMs: 60_000 },
    output: { ...base.output, maxInlineChars: options.maxInlineChars ?? 20_000, maxInlineImages: 10 },
    storage: { ...base.storage, storageRoot: join(root, 'store') },
  }

  const paths = new StoragePaths(config.storage.storageRoot)
  const lock = new ProcessLock(paths)
  const accessGate = new StorageAccessGate({ paths, lock })
  const results = new ResultRepository(paths, { maxArtifactBytes: config.limits.maxZipEntryBytes }, lock)
  const operations = new SharedOperationRegistry()
  const provider = new ScriptedChunkProvider(providerById(config, profile.id)!, options.hooks, options.localPageCount ?? 450)
  const probe: PdfPageCountProbe = options.probe ?? (async () => ({ page_count: options.localPageCount ?? 450, source: 'pdfinfo' }))
  const parser = new ParseService({
    createProvider: () => provider,
    results,
    operations,
    accessGate,
    resolveCredential: async () => 'test-credential',
    probePdfPageCount: probe,
  })
  const reader = new ReaderService({ parser, results, accessGate })

  onTestFinished(async () => {
    await operations.shutdown()
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  })

  const savedImages: SavedImage[] = []
  const imageSink = async (image: { data: Uint8Array; mediaType: SavedImage['mediaType']; name: string }): Promise<SavedImage> => {
    const ref: SavedImage = {
      attachmentId: `sha256:${String(savedImages.length).padStart(64, '0')}`,
      mediaType: image.mediaType,
      bytes: image.data.byteLength,
      name: image.name,
    }
    savedImages.push(ref)
    return ref
  }

  const read = async (args: Record<string, unknown> = {}, readOptions: { signal?: AbortSignal; config?: MinerUConfig } = {}) => {
    const { query } = parseReadArguments({ file_path: 'book.pdf', ...args })
    if (query.kind === 'page') throw new Error('content read only')
    return await reader.readContent(file, query as ContentQuery, readOptions.config ?? config, imageSink, readOptions.signal ?? new AbortController().signal)
  }

  const stagingLeftovers = async (): Promise<string[]> => {
    try { return await readdir(paths.stagingDir()) } catch { return [] }
  }

  return { root, file, config, paths, results, operations, provider, parser, reader, read, stagingLeftovers, savedImages }
}

describe.each(PROVIDER_LIST)('page-range chunking (%s)', providerType => {
  it('auto-splits an over-cap PDF, maps page indices correctly, and publishes one cacheable full-document result', async () => {
    const h = await chunkHarness({ providerType, localPageCount: 450, maxInlineChars: 120_000 })
    const first = await h.read({ inline_images: false })

    // Three consecutive page-range requests, never an unbounded full-document upload.
    expect(h.provider.submittedRanges).toEqual(['1-200', '201-400', '401-450'])
    // Whole-book unfiltered projection is delivered in bounded cursor chunks regardless of budget.
    expect(first.content_status).toBe('partial')
    expect(first.cursor).not.toBeNull()
    expect(first.summary).toMatchObject({ page_count: 450, page_count_source: 'pdfinfo' })
    expect(first.pages).toBeUndefined() // default full selection keeps pages omitted, identical to unchunked results
    expect(first.warnings?.some(w => w.includes('CHUNKED_PARSE_MERGED'))).toBe(true)
    expect(first.diagnostics?.some(d => d.code === 'CHUNKED_PARSE_MERGED' && d.scope === 'document')).toBe(true)
    expect(first.markdown_content).toContain('Body content on original page 1 ')

    // Post-parse physical pages selection: page 350 belongs to chunk 2 (page_idx 149 subset -> 349 original).
    const page350 = await h.read({ pages: 350, inline_images: false })
    expect(page350.markdown_content).toContain('Body content on original page 350')
    expect(page350.markdown_content).not.toContain('Body content on original page 150')
    expect(page350.summary?.page_count).toBe(450)
    expect(page350.content_status).toBe('complete')

    // Last chunk and out-of-range bounds use real physical total (450), not lower bound.
    const tail = await h.read({ pages: '401-402', focus: 'text', inline_images: false })
    expect(tail.markdown_content).toContain('Body content on original page 401')
    const lastPage = await h.read({ pages: 450, inline_images: false })
    expect(lastPage.markdown_content).toContain('Body content on original page 450')
    expect(lastPage.markdown_content).toContain('Page 450')
    expect(lastPage.content_status).toBe('complete')
    await expect(h.read({ pages: 451, inline_images: false })).rejects.toMatchObject({ failure: { code: 'INVALID_REQUEST' } })

    // Images from chunk 2 colliding on images/diagram.png resolve to distinct, available artifacts.
    const img1 = await h.read({ pages: 1, focus: 'image' })
    const img201 = await h.read({ pages: 201, focus: 'image' })
    expect(img1.ordered_images?.[0]).toMatchObject({ page: 1, status: 'available' })
    expect(img201.ordered_images?.[0]).toMatchObject({ page: 201, status: 'available' })
    expect(img201.ordered_images?.[0]?.path).not.toBe(img1.ordered_images?.[0]?.path)
    expect(img201.inlined_images?.[0]).toMatchObject({ page: 201 })

    // Only one parent manifest exists, with chunking + pageCount metadata, and no duplicate image files.
    const manifests = await listPublishedManifestPaths(h.paths.resultsDir())
    expect(manifests).toHaveLength(1)
    const publishedDir = join(manifests[0]!, '..')
    expect((await readdir(publishedDir)).sort()).toEqual(['files', 'manifest.json'])
    const manifestJson = JSON.parse(await readFile(manifests[0]!, 'utf8'))
    expect(manifestJson).toMatchObject({
      id: first.result_id,
      chunking: { chunkCount: 3, ranges: ['1-200', '201-400', '401-450'] },
      pageCount: { total: 450, source: 'pdfinfo' },
    })
    expect(manifestJson.request.semantics.pages).toBeUndefined()
    expect(manifestJson.files[0].fileId).toBeDefined()

    const fid = manifestJson.files[0].fileId as string
    const imageFiles = await readdir(join(publishedDir, 'files', fid, 'images'))
    // 1 shared logo (deduped by identical bytes) + 3 distinct diagrams (renamed on collision) + 1 index.json
    expect(imageFiles).toHaveLength(5)
    expect(imageFiles.filter(name => name.endsWith('diagram.png'))).toHaveLength(3)
    expect(imageFiles).toContain('logo.png')
    expect(imageFiles).toContain('index.json')

    // A later read hits the parent cache without any Provider call; staging has no leftovers.
    const submitsAfterFirst = h.provider.submittedRanges.length
    const cached = await h.read({ pages: 350, inline_images: false })
    expect(cached).toMatchObject({ source: 'cache', cache_hit: true, result_id: first.result_id })
    expect(h.provider.submittedRanges).toHaveLength(submitsAfterFirst)
    expect(await h.stagingLeftovers()).toEqual([])
  })

  it('supports cursor continuation and block/query lookups across merged chunks', async () => {
    const h = await chunkHarness({ providerType, localPageCount: 420, maxInlineChars: 2_000 })
    const first = await h.read({ inline_images: false })
    expect(first.content_status).toBe('partial')
    expect(typeof first.cursor).toBe('string')

    const submitsBeforeCursor = h.provider.submittedRanges.length
    let cursor: string | null = first.cursor
    let sawLatePage = first.markdown_content?.includes('original page 410') ?? false
    let guard = 0
    while (cursor !== null && guard++ < 200) {
      // Disable normal cache reads to prove continuation is still cache-only against the merged parent.
      const next = await h.read({ cursor, inline_images: false }, { config: { ...h.config, storage: { ...h.config.storage, cacheEnabled: false } } })
      if (next.markdown_content?.includes('original page 410')) sawLatePage = true
      cursor = next.cursor
    }
    expect(cursor).toBeNull()
    expect(sawLatePage).toBe(true)
    expect(h.provider.submittedRanges).toHaveLength(submitsBeforeCursor)

    // Literal query finds a late-chunk hit; block_id then reads that exact block on its original page.
    const found = await h.read({ query: 'original page 415', focus: 'text', inline_images: false })
    const blockId = found.markdown_content?.match(/(mr_[A-Za-z0-9_-]+:b[1-9][0-9]*)/)?.[1]
    expect(blockId).toBeDefined()
    const byBlock = await h.read({ block_id: blockId!, inline_images: false })
    expect(byBlock.markdown_content).toContain('original page 415')
    expect(byBlock.markdown_content).toContain('Page 415')
  })

  it('keeps cacheChunks=false chunks out of published cache and cacheChunks=true reuses published chunks across retries', async () => {
    const stagingOnly = await chunkHarness({ providerType, localPageCount: 250, chunking: { cacheChunks: false } })
    await stagingOnly.read({ pages: 220, inline_images: false })
    expect(await listPublishedManifestPaths(stagingOnly.paths.resultsDir())).toHaveLength(1)
    expect(await stagingOnly.stagingLeftovers()).toEqual([])

    // cacheChunks=true: chunk 2 fails on first run; retry reuses cached chunk 1 and only resubmits chunk 2.
    const cachedChunks = await chunkHarness({
      providerType,
      localPageCount: 250,
      chunking: { cacheChunks: true },
      hooks: {
        onSubmit: (pages, attempt) => {
          if (pages === '201-250' && attempt === 1) {
            return failure('REMOTE_PARSE_FAILED', 'Transient upstream failure for chunk 2')
          }
          return undefined
        },
      },
    })
    await expect(cachedChunks.read({ inline_images: false })).rejects.toMatchObject({ failure: { code: 'REMOTE_PARSE_FAILED' } })
    expect(await cachedChunks.stagingLeftovers()).toEqual([])

    const retry = await cachedChunks.read({ pages: 220, inline_images: false })
    expect(retry.markdown_content).toContain('original page 220')
    expect(cachedChunks.provider.attemptsByRange.get('1-200')).toBe(1) // not re-run!
    expect(cachedChunks.provider.attemptsByRange.get('201-250')).toBe(2) // retried from chunk cache

    const published = await listPublishedManifestPaths(cachedChunks.paths.resultsDir())
    expect(published).toHaveLength(3) // 2 chunk manifests + 1 merged parent manifest
    for (const manifestPath of published) {
      const key = JSON.parse(await readFile(manifestPath, 'utf8')).cacheKey as string
      await expect(cachedChunks.results.get(key)).resolves.toMatchObject({ cacheKey: key })
    }
  })

  it('falls back to page-range splitting when upstream rejects a full-file request with a page limit', async () => {
    let probeCalls = 0
    const h = await chunkHarness({
      providerType,
      probe: async () => {
        probeCalls++
        // First proactive attempt cannot read local count; retry after upstream -60006 succeeds.
        return probeCalls === 1 ? undefined : { page_count: 300, source: 'pdfinfo' }
      },
      hooks: {
        onSubmit: pages => {
          if (pages === undefined) {
            return failure('PAGE_LIMIT_EXCEEDED', 'Page limit exceeded (-60006): too many pages', false, {
              provider: providerType, providerCode: '-60006',
            })
          }
          return undefined
        },
      },
    })
    const view = await h.read({ pages: 250, inline_images: false })
    expect(view.markdown_content).toContain('original page 250')
    expect(h.provider.submittedRanges).toEqual([undefined, '1-200', '201-300'])
  })

  it('also reacts to page-limit failures reported at task/inspect stage', async () => {
    let probeCalls = 0
    const h = await chunkHarness({
      providerType,
      probe: async () => {
        probeCalls++
        return probeCalls === 1 ? undefined : { page_count: 300, source: 'pdfjs' }
      },
      hooks: {
        failInInspect: pages => pages === undefined
          ? failure('PAGE_LIMIT_EXCEEDED', 'Document exceeds page limit (-60006)', false, { provider: providerType, providerCode: '-60006' })
          : undefined,
      },
    })
    const view = await h.read({ pages: 205, inline_images: false })
    expect(view.markdown_content).toContain('original page 205')
    expect(h.provider.submittedRanges).toEqual([undefined, '1-200', '201-300'])
  })

  it('gives truthful, executable guidance when auto-splitting cannot handle the file', async () => {
    // Non-PDF source cannot be auto-split; guidance must never suggest read_pdf pages as an upstream range override.
    const docx = await chunkHarness({
      providerType,
      sourceName: 'report.docx',
      hooks: {
        onSubmit: () => failure('PAGE_LIMIT_EXCEEDED', 'Page limit exceeded (-60006)', false, { provider: providerType, providerCode: '-60006' }),
      },
    })
    let error: unknown
    try { await docx.read({ pages: '1-200' }) } catch (e: unknown) { error = e }
    expect(error).toBeInstanceOf(MinerUError)
    if (!(error instanceof MinerUError)) throw new Error('Expected MinerUError')
    expect(error.failure.code).toBe('PAGE_LIMIT_EXCEEDED')
    expect(error.failure.message).toContain('not a .pdf file')
    expect(error.failure.message).toContain('pages only filters already-parsed results')
    expect(error.failure.message).toContain('split the document externally')
    expect(docx.provider.submittedRanges).toEqual([undefined])

    // PDF whose local page count is unknown also gets an honest explanation instead of an unbounded loop.
    const noCount = await chunkHarness({
      providerType,
      probe: async () => undefined,
      hooks: {
        onSubmit: () => failure('PAGE_LIMIT_EXCEEDED', 'Page limit exceeded', false, { provider: providerType }),
      },
    })
    await expect(noCount.read()).rejects.toMatchObject({ failure: { code: 'PAGE_LIMIT_EXCEEDED', message: expect.stringContaining('local PDF page count could not be read') } })
    expect(noCount.provider.submittedRanges).toEqual([undefined])
  })

  it('respects chunking.enabled=false and leaves <=cap documents on the unchanged single-request path', async () => {
    const disabled = await chunkHarness({ providerType, localPageCount: 500, chunking: { enabled: false } })
    const view = await disabled.read({ pages: 499, inline_images: false })
    expect(view.markdown_content).toContain('original page 499')
    expect(disabled.provider.submittedRanges).toEqual([undefined])
    const manifestFiles = await listPublishedManifestPaths(disabled.paths.resultsDir())
    const manifest = JSON.parse(await readFile(manifestFiles[0]!, 'utf8'))
    expect(manifest.chunking).toBeUndefined()
    expect(manifest.pageCount).toBeUndefined()

    const shortDoc = await chunkHarness({ providerType, localPageCount: 200 })
    await shortDoc.read({ pages: 200, inline_images: false })
    expect(shortDoc.provider.submittedRanges).toEqual([undefined])
  })

  it('names the failing chunk and cleans parent staging on failure in staging mode', async () => {
    const h = await chunkHarness({
      providerType,
      localPageCount: 250,
      chunking: { cacheChunks: false },
      hooks: {
        onSubmit: pages => pages === '201-250' ? failure('REMOTE_PARSE_FAILED', 'upstream exploded on chunk 2') : undefined,
      },
    })
    await expect(h.read()).rejects.toMatchObject({
      failure: { code: 'REMOTE_PARSE_FAILED', message: expect.stringContaining('Chunk 2/2 (pages 201-250)') },
    })
    expect(await h.stagingLeftovers()).toEqual([])
    expect(await listPublishedManifestPaths(h.paths.resultsDir())).toHaveLength(0)
  })

  it('coalesces concurrent reads into one chunked producer', async () => {
    let release!: () => void
    let entered!: () => void
    const enteredPromise = new Promise<void>(resolve => { entered = resolve })
    const gate = new Promise<void>(resolve => { release = resolve })
    const h = await chunkHarness({
      providerType,
      localPageCount: 250,
      hooks: {
        onSubmit: async pages => {
          if (pages === '1-200') {
            entered()
            await gate
          }
          return undefined
        },
      },
    })
    const first = h.read({ pages: 201, inline_images: false })
    await enteredPromise
    const second = h.read({ pages: 150, inline_images: false })
    release()
    const [a, b] = await Promise.all([first, second])
    expect(a.result_id).toBe(b.result_id)
    expect(h.provider.submittedRanges).toEqual(['1-200', '201-250'])
  })
}, 20_000)

describe('local page-count probe on a real PDF', () => {
  it('counts a 450-page PDF through pdfinfo or the bundled PDF.js worker without rendering pages', async () => {
    const root = await mkdtemp(join(tmpdir(), 'mineru-real-pdf-count-'))
    onTestFinished(() => rm(root, { recursive: true, force: true }))
    const pdfPath = join(root, 'real-450.pdf')
    await writeFile(pdfPath, makeMultiPagePdf(450))
    const info = await stat(pdfPath)

    const result: PdfPageCountProbeResult | undefined = await probePdfPageCount({
      file_path: pdfPath,
      maxFileBytes: info.size + 1024,
      signal: new AbortController().signal,
    })
    expect(result?.page_count).toBe(450)
    expect(result?.source).toMatch(/^(pdfinfo|pdfjs)$/)
  }, 60_000)
})
