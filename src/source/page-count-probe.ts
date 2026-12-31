/** Leaf contract for local PDF page-count probing, injected into service orchestration. */

export interface PdfPageCountProbeInput {
  readonly file_path: string
  readonly maxFileBytes: number
  readonly signal: AbortSignal
}

export interface PdfPageCountProbeResult {
  readonly page_count: number
  readonly source: 'pdfinfo' | 'pdfjs'
}

/** Returns undefined when local tools cannot determine page count; never throws for document-level unreadability. */
export type PdfPageCountProbe = (input: PdfPageCountProbeInput) => Promise<PdfPageCountProbeResult | undefined>
