import { describe, expect, it } from 'vitest'
import { normalizePageRanges } from '../src/domain/selection.js'
import { parseParseSemantics } from '../src/domain/schemas.js'
import {
  ImageNameRegistry,
  MAX_CHUNK_COUNT,
  matchChunkImage,
  mergeChunkMarkdown,
  mergedImagesIndexJson,
  mergedModelIndexJson,
  planPageChunks,
  remapChunkContentList,
  remapChunkLayoutPages,
  rewriteMarkdownImageLinks,
  type PlannedChunk,
} from '../src/service/chunk-merge.js'

describe('planPageChunks', () => {
  it('keeps a document at the cap in one contiguous chunk and splits over-cap documents', () => {
    expect(planPageChunks(200, 200)).toEqual([
      { index: 1, start: 1, end: 200, range: '1-200', pages: Array.from({ length: 200 }, (_, i) => i + 1) },
    ])
    const chunks = planPageChunks(401, 200)
    expect(chunks.map(chunk => chunk.range)).toEqual(['1-200', '201-400', '401'])
    expect(chunks.map(chunk => chunk.pages.length)).toEqual([200, 200, 1])
    expect(chunks.flatMap(chunk => chunk.pages)).toEqual(Array.from({ length: 401 }, (_, i) => i + 1))
  })

  it('produces canonical ranges accepted by ParseSemantics and all three providers', () => {
    for (const chunk of planPageChunks(999, 137)) {
      expect(normalizePageRanges(chunk.range)).toBe(chunk.range)
      expect(() => parseParseSemantics({
        model: 'pipeline', ocr: false, parseMethod: 'auto', language: 'ch', formula: false, table: false, pages: chunk.range,
      })).not.toThrow()
    }
  })

  it('rejects unsafe chunk counts, oversized page totals and invalid chunk caps', () => {
    expect(() => planPageChunks(10_000, 10)).toThrow(RangeError) // 1000 chunks > MAX_CHUNK_COUNT
    expect(MAX_CHUNK_COUNT).toBe(500)
    expect(() => planPageChunks(100_000, 200)).toThrow(RangeError)
    expect(() => planPageChunks(300, 0)).toThrow(RangeError)
    expect(() => planPageChunks(0, 200)).toThrow(RangeError)
  })
})

describe('remapChunkContentList', () => {
  it('maps subset page_idx back to original 0-based pages for later chunks', () => {
    const chunk = planPageChunks(450, 200)[1]! // 201-400
    const { blocks, droppedPageIndices } = remapChunkContentList([
      { type: 'text', text: 'first block of chunk', page_idx: 0 },
      { type: 'text', text: 'last block of chunk', page_idx: 199 },
      { type: 'text', text: 'no page coordinate' },
      { type: 'text', text: 'out of range', page_idx: 200 },
      { type: 'text', text: 'bad type', page_idx: '3' },
    ], chunk, 'subset', [])

    expect(blocks.map(block => block['page_idx'])).toEqual([200, 399, undefined, undefined, undefined])
    expect(droppedPageIndices).toBe(2)
  })

  it('supports non-contiguous requested page lists without inventing offsets', () => {
    const sparse: PlannedChunk = { index: 1, start: 1, end: 9, range: '1,5,9', pages: [1, 5, 9] }
    const { blocks } = remapChunkContentList({ list: [{ page_idx: 0 }, { page_idx: 1 }, { page_idx: 2 }] }, sparse, 'subset', [])
    expect(blocks.map(block => block['page_idx'])).toEqual([0, 4, 8])
  })

  it('preserves already-original source page_idx in source mode and drops foreign indices', () => {
    const chunk = planPageChunks(450, 200)[1]! // 201-400
    const { blocks, droppedPageIndices } = remapChunkContentList({
      content_list: [
        { text: 'page 201', page_idx: 200 },
        { text: 'page 400', page_idx: 399 },
        { text: 'unexpected page 1', page_idx: 0 },
      ],
    }, chunk, 'source', [])
    expect(blocks.map(block => block['page_idx'])).toEqual([200, 399, undefined])
    expect(droppedPageIndices).toBe(1)
  })

  it('rejects malformed content-list containers or entries', () => {
    const chunk = planPageChunks(10, 10)[0]!
    expect(() => remapChunkContentList({ bad: [] }, chunk, 'subset', [])).toThrow()
    expect(() => remapChunkContentList([null], chunk, 'subset', [])).toThrow()
  })
})

describe('image mapping and reference rewriting', () => {
  const images = [
    { relativePath: 'files/mf_1/images/logo.png', targetSubPath: 'images/logo.png' },
    { relativePath: 'files/mf_1/images/sub/diagram.png', targetSubPath: 'images/c2_diagram.png' },
  ]

  it('prefers unique exact suffix matches and refuses ambiguous basenames', () => {
    expect(matchChunkImage('images/logo.png', images)?.targetSubPath).toBe('images/logo.png')
    const ambiguous = [
      ...images,
      { relativePath: 'files/mf_1/images/logo.png.bak/images/other/logo.png', targetSubPath: 'images/other-logo.png' },
    ]
    expect(matchChunkImage('logo.png', ambiguous)).toBeUndefined()
    expect(matchChunkImage('https://example.invalid/images/logo.png', images)).toBeUndefined()
  })

  it('rewrites img_path and inline image HTML while leaving code and prose alone', () => {
    const chunk = planPageChunks(400, 200)[1]!
    const { blocks } = remapChunkContentList([
      { type: 'image', page_idx: 0, img_path: 'images/sub/diagram.png' },
      { type: 'table', page_idx: 0, table_body: '<table><tr><td><img src="images/logo.png"/></td></tr></table>' },
      { type: 'text', page_idx: 0, text: 'See images/logo.png on disk' },
      { type: 'code', page_idx: 0, code: '<img src="images/logo.png">' },
    ], chunk, 'subset', images)

    expect(blocks[0]?.['img_path']).toBe('images/c2_diagram.png')
    expect(blocks[1]?.['table_body']).toContain('<img src="images/logo.png"/>')
    expect(blocks[2]?.['text']).toBe('See images/logo.png on disk')
    expect(blocks[3]?.['code']).toBe('<img src="images/logo.png">')

    // Renamed suffix target matches its merged artifact path uniquely and unambiguously.
    const mergedImages = [
      { relativePath: 'files/mf_1/images/logo.png', targetSubPath: 'images/logo.png' },
      { relativePath: 'files/mf_1/images/c2_diagram.png', targetSubPath: 'images/c2_diagram.png' },
    ]
    expect(matchChunkImage(blocks[0]?.['img_path'], mergedImages)?.relativePath).toBe('files/mf_1/images/c2_diagram.png')
  })

  it('rewrites markdown image links to final paths and leaves external links untouched', () => {
    const md = '![a](images/sub/diagram.png)\n\n<img src="images/sub/diagram.png">\n\n![ext](https://cdn.invalid/x.png)'
    const out = rewriteMarkdownImageLinks(md, images)
    expect(out).toContain('![a](images/c2_diagram.png)')
    expect(out).toContain('<img src="images/c2_diagram.png">')
    expect(out).toContain('![ext](https://cdn.invalid/x.png)')
  })
})

describe('ImageNameRegistry and text/json merges', () => {
  it('dedupes identical images, renames same-name different-byte images and avoids generated-name collisions', () => {
    const reg = new ImageNameRegistry()
    expect(reg.allocate('images/a.png', 'sha-1', 1)).toBe('images/a.png')
    expect(reg.allocate('images/a.png', 'sha-1', 2)).toBe('images/a.png')
    expect(reg.allocate('images/a.png', 'sha-2', 2)).toBe('images/c2_a.png')
    // An incoming original name that collides with the generated name also gets remapped safely.
    const next = reg.allocate('images/c2_a.png', 'sha-3', 2)
    expect(next).not.toBe('images/c2_a.png')
    expect(next.startsWith('images/')).toBe(true)
  })

  it('remaps subset and source layout pages and skips out-of-scope pages', () => {
    const chunk = planPageChunks(450, 200)[1]!
    const subset = remapChunkLayoutPages({ pdf_info: [{ page_idx: 0, tag: 'a' }, { tag: 'b' }, { page_idx: 201, tag: 'foreign' }] }, chunk, 'subset')
    // subset layout [page_idx 0 -> page 201, index 1 -> page 202, page_idx 201 -> local index 201 out of 200-page chunk -> skipped]
    expect(subset.entries.map(entry => entry.pageIndex)).toEqual([200, 201])
    expect(subset.skipped).toBe(1)

    const source = remapChunkLayoutPages({ pages: [{ page_idx: 200 }, { page_idx: 0 }] }, chunk, 'source')
    expect(source.entries.map(entry => entry.pageIndex)).toEqual([200])
    expect(source.skipped).toBe(1)
  })

  it('concatenates markdown in chunk order with provenance comments and bounded json helpers', () => {
    const md = mergeChunkMarkdown([
      { index: 2, range: '201-300', markdown: 'second part  \n' },
      { index: 1, range: '1-200', markdown: 'first part\n' },
      { index: 3, range: '301', markdown: '' },
    ])
    expect(md.indexOf('<!-- chunk 1/3: pages 1-200 -->')).toBeLessThan(md.indexOf('first part'))
    expect(md.indexOf('first part')).toBeLessThan(md.indexOf('<!-- chunk 2/3: pages 201-300 -->'))
    expect(md).toContain('<!-- chunk 3/3: pages 301 -->')
    expect(md.endsWith('\n')).toBe(true)

    expect(JSON.parse(mergedModelIndexJson(['1-200', '201-300'])).chunks).toHaveLength(2)
    expect(JSON.parse(mergedImagesIndexJson(['images/a.png']))).toEqual({ images: ['images/a.png'] })
  })
})
