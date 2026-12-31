import { MAX_CHUNK_PAGES_PER_REQUEST } from '../config/model.js'
import { MinerUError, failure } from '../domain/errors.js'

/** Pure planning and merge helpers for page-range chunked parsing. No I/O, no reader or provider imports. */

export const MAX_CHUNK_COUNT = 500 as const
export const MAX_PLANNED_PAGES = 99_999 as const

export type ChunkPageIndexMode = 'subset' | 'source'

export interface PlannedChunk {
  /** 1-based chunk ordinal in page order. */
  readonly index: number
  /** 1-based inclusive first page. */
  readonly start: number
  /** 1-based inclusive last page. */
  readonly end: number
  /** Canonical positive upstream range string ("a-b" or "a"). */
  readonly range: string
  /** Ascending 1-based original page numbers selected by this chunk. */
  readonly pages: readonly number[]
}

export interface ChunkImageMapping {
  /** Chunk artifact relativePath (files/<fileId>/images/...). */
  readonly relativePath: string
  /** Final subpath relative to files/<fileId>/ in the merged result (e.g. images/c2_a.png). */
  readonly targetSubPath: string
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

function nonNegativeSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function formatChunkRange(start: number, end: number): string {
  return start === end ? String(start) : `${String(start)}-${String(end)}`
}

/** Split 1..totalPages into consecutive chunks of at most maxPagesPerRequest pages. */
export function planPageChunks(totalPages: number, maxPagesPerRequest: number): PlannedChunk[] {
  if (!Number.isSafeInteger(totalPages) || totalPages < 1 || totalPages > MAX_PLANNED_PAGES) {
    throw new RangeError(`totalPages must be an integer from 1 to ${String(MAX_PLANNED_PAGES)}`)
  }
  if (!Number.isSafeInteger(maxPagesPerRequest) || maxPagesPerRequest < 1 || maxPagesPerRequest > MAX_CHUNK_PAGES_PER_REQUEST) {
    throw new RangeError(`maxPagesPerRequest must be an integer from 1 to ${String(MAX_CHUNK_PAGES_PER_REQUEST)}`)
  }
  const count = Math.ceil(totalPages / maxPagesPerRequest)
  if (count > MAX_CHUNK_COUNT) {
    throw new RangeError(`Would require ${String(count)} chunks, above the ${String(MAX_CHUNK_COUNT)} chunk limit; increase maxPagesPerRequest`)
  }

  const chunks: PlannedChunk[] = []
  for (let start = 1, index = 1; start <= totalPages; start += maxPagesPerRequest, index++) {
    const end = Math.min(totalPages, start + maxPagesPerRequest - 1)
    const pages: number[] = []
    for (let page = start; page <= end; page++) pages.push(page)
    chunks.push({ index, start, end, range: formatChunkRange(start, end), pages })
  }
  return chunks
}

function protocolRelative(ref: string): boolean {
  return /^[A-Za-z][A-Za-z0-9+.-]*:/.test(ref) || ref.startsWith('//')
}

function normalizeRef(raw: string): string {
  let value = raw.replaceAll('\\', '/')
  while (value.startsWith('./')) value = value.slice(2)
  return value.replace(/^\/+/, '')
}

/** Mirrors projection.ts matchImageArtifact: unique exact suffix first, else unique basename. */
export function matchChunkImage(rawPath: unknown, images: readonly ChunkImageMapping[]): ChunkImageMapping | undefined {
  if (typeof rawPath !== 'string' || rawPath.trim() === '') return undefined
  const reference = normalizeRef(rawPath)
  if (reference === '' || protocolRelative(reference)) return undefined
  const exact = images.filter(image => {
    const candidate = image.relativePath.replaceAll('\\', '/')
    return candidate === reference || candidate.endsWith('/' + reference)
  })
  if (exact.length === 1) return exact[0]
  if (exact.length > 1) return undefined
  const base = basenameLower(reference)
  const byBase = images.filter(image => basenameLower(image.relativePath) === base)
  return byBase.length === 1 ? byBase[0] : undefined
}

function basenameLower(path: string): string {
  const normalized = path.replaceAll('\\', '/')
  const slash = normalized.lastIndexOf('/')
  return (slash >= 0 ? normalized.slice(slash + 1) : normalized).toLowerCase()
}

function rewriteImageUrl(ref: string, images: readonly ChunkImageMapping[]): string {
  return matchChunkImage(ref, images)?.targetSubPath ?? ref
}

/** Rewrites image URLs inside HTML <img src> and Markdown image links only; prose and code stay untouched. */
export function rewriteMarkdownImageLinks(markdown: string, images: readonly ChunkImageMapping[]): string {
  if (images.length === 0 || markdown.length === 0) return markdown
  const withHtml = markdown.replace(/(<img\b[^>]*?\bsrc\s*=\s*["'])([^"']+)(["'])/gi, (_all, prefix: string, url: string, quote: string) =>
    `${prefix}${rewriteImageUrl(url, images)}${quote}`)
  return withHtml.replace(/(!\[[^\]]*\]\(\s*)([^)\s]+)(\s*\))/g, (_all, prefix: string, url: string, suffix: string) =>
    `${prefix}${rewriteImageUrl(url, images)}${suffix}`)
}

const IMAGE_PATH_FIELDS = ['img_path', 'image_path', 'path'] as const
const IMAGE_HTML_FIELDS = ['table_body', 'text', 'content'] as const

function remapPageIndex(block: Record<string, unknown>, pages: readonly number[], pageSet: ReadonlySet<number>, mode: ChunkPageIndexMode): {
  readonly omitPageIndex: boolean
  readonly pageIndex?: number
  readonly dropped: boolean
} {
  const value = block['page_idx']
  if (value === undefined) return { omitPageIndex: false, dropped: false }
  if (!nonNegativeSafeInt(value)) return { omitPageIndex: true, dropped: true }

  if (mode === 'subset') {
    const page = pages[value]
    return page === undefined ? { omitPageIndex: true, dropped: true } : { omitPageIndex: false, pageIndex: page - 1, dropped: false }
  }
  return pageSet.has(value + 1) ? { omitPageIndex: false, pageIndex: value, dropped: false } : { omitPageIndex: true, dropped: true }
}

/** Maps chunk content-list page coordinates to original source page coordinates and resolves image references. */
export function remapChunkContentList(
  raw: unknown,
  chunk: PlannedChunk,
  mode: ChunkPageIndexMode,
  images: readonly ChunkImageMapping[],
): { readonly blocks: Record<string, unknown>[]; readonly droppedPageIndices: number } {
  const container = record(raw)
  const list: unknown = Array.isArray(raw) ? raw : container?.['list'] ?? container?.['content_list']
  if (!Array.isArray(list)) throw new MinerUError(failure('RESULT_ARCHIVE_INVALID', 'Chunk content-list artifact is not an array'))

  const pageSet = new Set(chunk.pages)
  let droppedPageIndices = 0
  const blocks = list.map(item => {
    const block = record(item)
    if (block === undefined) throw new MinerUError(failure('RESULT_ARCHIVE_INVALID', 'Chunk content-list contains a malformed block'))
    const mapped = remapPageIndex(block, chunk.pages, pageSet, mode)
    const out: Record<string, unknown> = { ...block }
    if (mapped.omitPageIndex) delete out['page_idx']
    else if (mapped.pageIndex !== undefined) out['page_idx'] = mapped.pageIndex
    if (mapped.dropped) droppedPageIndices++

    if (images.length > 0) {
      const blockType = typeof out['type'] === 'string' ? out['type'].toLowerCase() : ''
      const isImage = blockType === 'image' || blockType === 'chart' || blockType === 'figure' || blockType.startsWith('image_')
      for (const field of IMAGE_PATH_FIELDS) {
        if (field === 'path' && !isImage) continue // projection.ts only falls back to `path` on image blocks
        const rawPath = out[field]
        if (typeof rawPath !== 'string') continue
        const target = matchChunkImage(rawPath, images)?.targetSubPath
        if (target !== undefined) out[field] = target
      }
      for (const field of IMAGE_HTML_FIELDS) {
        const text = out[field]
        if (typeof text === 'string' && text.includes('<img')) out[field] = rewriteMarkdownImageLinks(text, images)
      }
    }
    return out
  })
  return { blocks, droppedPageIndices }
}

/** Remaps a chunk's layout pages onto original 0-based page indices (caller dedupes/sorts across chunks). */
export function remapChunkLayoutPages(
  raw: unknown,
  chunk: PlannedChunk,
  mode: ChunkPageIndexMode,
): { readonly entries: Array<{ readonly pageIndex: number; readonly page: Record<string, unknown> }>; readonly skipped: number } {
  const container = record(raw)
  const pages: unknown = Array.isArray(container?.['pdf_info']) ? container['pdf_info'] : container?.['pages']
  if (!Array.isArray(pages)) return { entries: [], skipped: 0 }

  const pageSet = new Set(chunk.pages)
  const entries: Array<{ readonly pageIndex: number; readonly page: Record<string, unknown> }> = []
  let skipped = 0
  pages.forEach((value, index) => {
    const entry = record(value)
    if (entry === undefined) { skipped++; return }
    const rawIdx = entry['page_idx']
    if (mode === 'subset') {
      const localIdx = nonNegativeSafeInt(rawIdx) ? rawIdx : index
      const original = chunk.pages[localIdx]
      if (original === undefined) { skipped++; return }
      entries.push({ pageIndex: original - 1, page: { ...entry, page_idx: original - 1 } })
    } else {
      if (!nonNegativeSafeInt(rawIdx) || !pageSet.has(rawIdx + 1)) { skipped++; return }
      entries.push({ pageIndex: rawIdx, page: { ...entry, page_idx: rawIdx } })
    }
  })
  return { entries, skipped }
}

/** Allocates unique final image subpaths, reusing identical (subPath, sha256) pairs and renaming collisions. */
export class ImageNameRegistry {
  private readonly bySource = new Map<string, string>()
  private readonly usedFinal = new Set<string>()

  allocate(subPath: string, sha256: string, chunkIndex: number): string {
    const key = `${sha256}:${subPath}`
    const existing = this.bySource.get(key)
    if (existing !== undefined) return existing

    let candidate = subPath
    if (this.usedFinal.has(candidate)) {
      const base = (subPath.startsWith('images/') ? subPath.slice('images/'.length) : subPath).replaceAll('/', '_')
      let attempt = 0
      do {
        const tag = attempt === 0 ? `c${String(chunkIndex)}_` : `c${String(chunkIndex)}_${String(attempt)}_`
        candidate = `images/${tag}${base}`
        attempt++
      } while (this.usedFinal.has(candidate))
    }
    this.usedFinal.add(candidate)
    this.bySource.set(key, candidate)
    return candidate
  }
}

/** Stitches chunk Markdown in chunk order with one provenance comment per chunk. */
export function mergeChunkMarkdown(segments: ReadonlyArray<{ readonly index: number; readonly range: string; readonly markdown: string }>): string {
  const ordered = [...segments].sort((a, b) => a.index - b.index)
  const total = ordered.length
  const parts: string[] = []
  for (const segment of ordered) {
    parts.push(`<!-- chunk ${String(segment.index)}/${String(total)}: pages ${segment.range} -->`)
    const body = segment.markdown.replace(/\s+$/, '')
    if (body !== '') parts.push(body)
  }
  return parts.join('\n\n') + '\n'
}

/** Explicit, bounded index placed in model.json when raw per-chunk model outputs are not retained. */
export function mergedModelIndexJson(ranges: readonly string[]): string {
  return JSON.stringify({
    type: 'dsh-mineru-chunked-model-index',
    note: 'Merged from page-range chunks; raw per-chunk model outputs are not retained in this artifact.',
    chunks: ranges.map(range => ({ range })),
  })
}

export function mergedImagesIndexJson(subPaths: readonly string[]): string {
  return JSON.stringify({ images: [...subPaths] })
}
