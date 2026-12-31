import { setTimeout as delay } from 'node:timers/promises'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { rm } from 'node:fs/promises'
import { extname } from 'node:path'
import type { ProbeView } from '../contracts/probe.js'
import { PROVIDER_TRAITS, effectiveParseDefaults, providerById, type MinerUConfig, type ProviderConfig } from '../config/model.js'
import { computeCacheKey } from '../domain/cache-key.js'
import { MinerUError, failure, sanitizeDiagnostic, toMinerUFailure, type MinerUFailure } from '../domain/errors.js'
import type { CacheKey } from '../domain/ids.js'
import type { ArtifactKind, CanonicalParseRequest, CanonicalSourceFile, PreparedParseRequest, PreparedSourceFile } from '../domain/request.js'
import type { ArtifactRef, MinerUResultManifest, ResultChunking, ResultPageCount, ResultProducer } from '../domain/result.js'
import { emitDiagnostic, type MinerUDiagnosticEvent, type MinerUDiagnosticSink } from '../observability.js'
import {
  validateProviderCapabilities,
  type MinerUProvider,
  type ProviderCallContext,
  type ProviderCollectedFile,
  type ProviderJobSnapshot,
} from '../providers/contract.js'
import type { ProviderRetryEvent } from '../providers/http/retry.js'
import type { ProviderFactory } from '../providers/registry.js'
import { artifactsForProvider, assertSourcesUnchanged, canonicalParseRequest, prepareSource } from '../source/prepared-source.js'
import type { PdfPageCountProbe } from '../source/page-count-probe.js'
import type { StorageAccessGate } from '../storage/access-gate.js'
import type { ArtifactSink } from '../storage/artifact-port.js'
import type { ResultRepository, ResultTransaction } from '../storage/result-repository.js'
import { BoundedReadError, readFileBounded } from '../utils/bounded-read.js'
import {
  ImageNameRegistry,
  mergeChunkMarkdown,
  mergedImagesIndexJson,
  mergedModelIndexJson,
  planPageChunks,
  remapChunkContentList,
  remapChunkLayoutPages,
  rewriteMarkdownImageLinks,
  type ChunkImageMapping,
  type ChunkPageIndexMode,
  type PlannedChunk,
} from './chunk-merge.js'
import type { SharedOperation, SharedOperationRegistry, SharedOutcome } from './shared-operations.js'
import { TempChunkSink } from './temp-chunk-sink.js'

/** Matches ResultRepository's default JSON validation cap and the reader's content-list budget. */
const MAX_MERGED_JSON_BYTES = 64 * 1024 * 1024

function isPageLimitFailure(f: MinerUFailure): boolean {
  return f.code === 'PAGE_LIMIT_EXCEEDED' || f.providerCode === '-60006'
}

function failureDetails(f: MinerUFailure): Omit<MinerUFailure, 'code' | 'message' | 'retryable'> {
  return {
    ...(f.provider === undefined ? {} : { provider: f.provider }),
    ...(f.providerCode === undefined ? {} : { providerCode: f.providerCode }),
    ...(f.traceId === undefined ? {} : { traceId: f.traceId }),
    ...(f.fileId === undefined ? {} : { fileId: f.fileId }),
  }
}

function pageLimitGuidanceMessage(config: MinerUConfig, reason: string): string {
  const cap = String(config.chunking.maxPagesPerRequest)
  return sanitizeDiagnostic(
    `Upstream MinerU rejected this request because it exceeds the per-request page limit (${reason}). `
    + 'Note: read_pdf pages only filters already-parsed results and cannot bypass an upstream page cap. '
    + `Options: (1) for PDFs, use automatic splitting (chunking.enabled=true, chunking.maxPagesPerRequest<=${cap}); `
    + '(2) for PDF files, inspect specific original pages immediately with read_pdf using view: "page" and exactly one pages value (local render, no Provider upload); '
    + `(3) for files that cannot be auto-split, split the document externally into smaller PDF files of at most ${cap} pages each and call read_pdf or async_parse_pdf on each part's file_path `
    + '(this page-limit failure is an explicit report that this plugin cannot read the whole file, so that fallback is permitted).',
  )
}

function withChunkFailureContext(
  error: unknown,
  plan: PlannedChunk,
  total: number,
  stagingDir: string,
): MinerUError {
  const normalized = toMinerUFailure(error)
  if (normalized.code === 'CANCELLED') return new MinerUError(normalized, { cause: error })
  const safeMessage = normalized.message.split(stagingDir).join('[staging]')
  const chunkPages = plan.end - plan.start + 1
  const extra = normalized.code === 'PAGE_LIMIT_EXCEEDED'
    ? `. This chunk requested ${String(chunkPages)} pages; lower chunking.maxPagesPerRequest below ${String(chunkPages)} pages`
      + ' (or enable chunking.cacheChunks so already completed chunks are reused on retry).'
    : ''
  return new MinerUError(
    failure(normalized.code, `Chunk ${String(plan.index)}/${String(total)} (pages ${plan.range}): ${safeMessage}${extra}`, normalized.retryable, {
      ...(normalized.provider === undefined ? {} : { provider: normalized.provider }),
      ...(normalized.providerCode === undefined ? {} : { providerCode: normalized.providerCode }),
      ...(normalized.traceId === undefined ? {} : { traceId: normalized.traceId }),
      ...(normalized.fileId === undefined ? {} : { fileId: normalized.fileId }),
    }),
    { cause: error },
  )
}

interface ChunkBundle {
  readonly plan: PlannedChunk
  readonly artifacts: readonly ArtifactRef[]
  pathOf(artifact: ArtifactRef): string
  cleanup?(): Promise<void>
}

/** Invocation-local progress only; never carries provider refs, paths or credentials. */
export type ParseProgress = 'preparing' | 'waiting-for-parse' | 'reading-result' | 'summarizing'
export type ParseProgressListener = (phase: ParseProgress) => void

export function reportProgress(listener: ParseProgressListener | undefined, phase: ParseProgress): void {
  try { listener?.(phase) } catch { /* Observation must not change parse or cancellation outcomes. */ }
}

export type CredentialResolver = (reference: string, signal: AbortSignal) => Promise<string | undefined>

export interface ParseServiceOptions {
  readonly createProvider: ProviderFactory
  readonly results: ResultRepository
  readonly operations: SharedOperationRegistry
  readonly accessGate: Pick<StorageAccessGate, 'runShared'>
  readonly resolveCredential: CredentialResolver
  /** Local PDF page-count probe (injected by composition root; absent means page count is unknown locally). */
  readonly probePdfPageCount?: PdfPageCountProbe
  readonly diagnostics?: MinerUDiagnosticSink
}

/** A verified published result; reading it never needs the Provider again. */
export interface PublishedResult {
  readonly cacheKey: CacheKey
  readonly manifest: MinerUResultManifest
  readonly source: 'cache' | 'shared-operation' | 'provider'
  /** The current local source; its name may differ from the file that first produced the result. */
  readonly sourceFile: CanonicalSourceFile
}

export interface EnsurePublishedOptions {
  /** Continuations read the cache only and never start a Provider. */
  readonly cacheOnly?: boolean
  /** Synchronous wait bound: omitted uses polling.pollTimeoutMs, null waits for the shared outcome. */
  readonly waitTimeoutMs?: number | null
  readonly onProgress?: ParseProgressListener
}

interface ActiveProvider {
  readonly config: ProviderConfig
  readonly provider: MinerUProvider
}

type Pending =
  | { readonly kind: 'published'; readonly result: PublishedResult }
  | { readonly kind: 'operation'; readonly source: 'provider' | 'shared-operation'; readonly operation: SharedOperation; readonly prepared: PreparedParseRequest; readonly cacheKey: CacheKey }

/** Parse orchestration: one cache key per source, same-process coalescing, and verified publication. */
export class ParseService {
  constructor(private readonly options: ParseServiceOptions) {}

  private diagnostic(event: MinerUDiagnosticEvent): void {
    emitDiagnostic(this.options.diagnostics, event)
  }

  private active(config: MinerUConfig): ActiveProvider {
    const provider = providerById(config, config.activeProvider)!
    return { config: provider, provider: this.options.createProvider(provider) }
  }

  private async callContext(
    provider: ProviderConfig,
    config: MinerUConfig,
    signal: AbortSignal,
    operationId?: string,
    allowMissingCredential = false,
  ): Promise<ProviderCallContext> {
    signal.throwIfAborted()
    const reference = provider.apiKeyEnv
    const credential = reference === undefined ? undefined : await this.options.resolveCredential(reference, signal)
    signal.throwIfAborted()
    if (PROVIDER_TRAITS[provider.type].requiresCredential && credential === undefined && !allowMissingCredential) {
      throw new MinerUError(failure('CREDENTIAL_MISSING', `Credential ${provider.apiKeyEnv} is not configured`))
    }
    return {
      signal,
      ...(credential === undefined ? {} : { credential }),
      timeoutMs: config.polling.requestTimeoutMs,
      retry: {
        maxRetries: config.retry.maxAttempts - 1,
        initialDelayMs: config.retry.baseDelayMs,
        maxDelayMs: config.retry.maxDelayMs,
        onRetry: (event: ProviderRetryEvent) => {
          this.diagnostic({
            level: 'warn', phase: 'provider-retry', provider: event.provider,
            ...(operationId === undefined ? {} : { operationId }),
            providerOperation: event.operation, attempt: event.attempt, maxAttempts: event.maxRetries + 1,
            delayMs: event.delayMs, reason: event.reason, ...(event.status === undefined ? {} : { status: event.status }),
          })
        },
      },
      limits: {
        maxApiResponseBytes: config.limits.maxApiResponseBytes,
        maxZipDownloadBytes: config.limits.maxZipDownloadBytes,
        maxZipEntries: config.limits.maxZipEntries,
        maxZipEntryBytes: config.limits.maxZipEntryBytes,
        maxZipTotalBytes: config.limits.maxZipTotalBytes,
        maxZipCompressionRatio: config.limits.maxZipCompressionRatio,
      },
    }
  }

  /** Discover the active (or an unsaved draft) provider without creating parse state. */
  async probe(config: MinerUConfig, signal: AbortSignal, draft?: ProviderConfig): Promise<ProbeView> {
    const resolved = draft === undefined ? this.active(config) : { config: draft, provider: this.options.createProvider(draft) }
    const result = await resolved.provider.probe(await this.callContext(resolved.config, config, signal, undefined, true))
    return {
      available: result.available,
      provider: result.provider,
      authentication: result.authentication,
      protocol_version: result.protocolVersion,
      ...(result.serverVersion === undefined ? {} : { server_version: result.serverVersion }),
      ...(result.availableTiers === undefined ? {} : { available_tiers: result.availableTiers }),
      ...(result.outputFormats === undefined ? {} : { output_formats: result.outputFormats }),
      ...(result.sourceTypes === undefined ? {} : { source_types: result.sourceTypes }),
      ...(result.queue === undefined ? {} : {
        queue: {
          ...(result.queue.queued === undefined ? {} : { queued: result.queue.queued }),
          ...(result.queue.processing === undefined ? {} : { processing: result.queue.processing }),
          ...(result.queue.completed === undefined ? {} : { completed: result.queue.completed }),
          ...(result.queue.failed === undefined ? {} : { failed: result.queue.failed }),
          ...(result.queue.maxConcurrent === undefined ? {} : { max_concurrent: result.queue.maxConcurrent }),
        },
      }),
      ...(result.diagnostics === undefined ? {} : { diagnostics: result.diagnostics }),
    }
  }

  /**
   * Return the verified published result for one absolute source path, joining or
   * starting the shared producer. A timed-out wait leaves the producer running.
   */
  async ensurePublished(sourcePath: string, config: MinerUConfig, signal: AbortSignal, options: EnsurePublishedOptions = {}): Promise<PublishedResult> {
    signal.throwIfAborted()
    reportProgress(options.onProgress, 'preparing')
    const pending = await this.prepare(sourcePath, config, signal, options.cacheOnly === true)
    if (pending.kind === 'published') {
      reportProgress(options.onProgress, 'reading-result')
      return pending.result
    }
    const wait = waitSignal(signal, options.waitTimeoutMs === null ? undefined : options.waitTimeoutMs ?? config.polling.pollTimeoutMs)
    let outcome: SharedOutcome
    try {
      reportProgress(options.onProgress, 'waiting-for-parse')
      outcome = await pending.operation.waitForOutcome(wait.signal)
    } catch (error) {
      if (signal.aborted) throw signal.reason ?? error
      if (wait.timedOut()) {
        throw new MinerUError(failure('POLL_TIMEOUT', 'Synchronous MinerU wait timed out; retry the same request to rejoin the shared operation', true))
      }
      throw error
    } finally {
      wait.dispose()
    }
    if (outcome.state === 'failed' || outcome.resultId === undefined) {
      throw new MinerUError(outcome.failure ?? failure('REMOTE_PARSE_FAILED', 'Remote parse failed'))
    }
    reportProgress(options.onProgress, 'reading-result')
    const manifest = await this.options.results.get(pending.cacheKey, pending.prepared.request.requiredArtifacts, signal)
    if (manifest === undefined || manifest.id !== outcome.resultId) {
      throw new MinerUError(failure('CACHE_EVICTED', 'Published MinerU result is missing or corrupt'))
    }
    return { cacheKey: pending.cacheKey, manifest, source: pending.source, sourceFile: pending.prepared.request.files[0]! }
  }

  private async prepare(sourcePath: string, config: MinerUConfig, signal: AbortSignal, cacheOnly: boolean): Promise<Pending> {
    const resolved = this.active(config)
    const source = await prepareSource(sourcePath, Math.min(config.limits.maxFileBytes, resolved.provider.capabilities.maxFileBytes ?? config.limits.maxFileBytes), signal)
    const prepared: PreparedParseRequest = { request: canonicalParseRequest(effectiveParseDefaults(config.defaults, resolved.config), source, artifactsForProvider(resolved.config.type)), sources: [source] }
    const file = prepared.request.files[0]!
    validateProviderCapabilities(prepared.request, resolved.provider.capabilities)
    const compatibility = resolved.provider.compatibilityKey(prepared.request)
    const cacheKey = computeCacheKey(prepared.request, file, compatibility)
    const published = (manifest: MinerUResultManifest): Pending => ({ kind: 'published', result: { cacheKey, manifest, source: 'cache', sourceFile: file } })

    const hit = config.storage.cacheEnabled || cacheOnly
      ? await this.options.results.get(cacheKey, prepared.request.requiredArtifacts, signal)
      : undefined
    if (hit !== undefined) {
      this.diagnostic({ level: 'info', phase: 'cache-hit', provider: resolved.provider.id, bytes: file.bytes, cacheHit: true })
      return published(hit)
    }
    if (cacheOnly) throw new MinerUError(failure('CACHE_EVICTED', 'Cursor result is missing or corrupt; restart without a cursor. Continuation never starts a new Provider parse.'))

    const reservation = this.options.operations.reserve(cacheKey, resolved.config.id, config.polling.operationTimeoutMs)
    if (!reservation.created) return { kind: 'operation', source: 'shared-operation', operation: reservation.operation, prepared, cacheKey }
    try {
      const cached = config.storage.cacheEnabled
        ? await this.options.results.get(cacheKey, prepared.request.requiredArtifacts, signal)
        : undefined
      if (cached !== undefined) {
        this.options.operations.start(reservation.operation, async () => ({ state: 'completed', resultId: cached.id }))
        return published(cached)
      }
      this.options.operations.start(reservation.operation, operation => this.options.accessGate.runShared(
        () => this.produce(operation, prepared, resolved, compatibility, config), operation.controller.signal,
      ))
    } catch (error) {
      this.options.operations.release(reservation.operation, error)
      throw error
    }
    return { kind: 'operation', source: 'provider', operation: reservation.operation, prepared, cacheKey }
  }

  /** Full-document production wrapper: transparent page-range chunking with single-shot fallback. */
  private async produce(
    operation: SharedOperation,
    prepared: PreparedParseRequest,
    resolved: ActiveProvider,
    compatibility: string,
    config: MinerUConfig,
  ): Promise<SharedOutcome> {
    const signal = operation.controller.signal
    const source = prepared.sources[0]
    const parentRequest = prepared.request
    const isFullDocument = parentRequest.files.length === 1 && parentRequest.semantics.pages === undefined
    const isPdf = source !== undefined && extname(source.name).toLowerCase() === '.pdf'
    const canChunk = config.chunking.enabled
      && isFullDocument
      && isPdf
      && resolved.provider.capabilities.supportsPageRanges

    if (canChunk && this.options.probePdfPageCount !== undefined) {
      const probed = await this.probePageCountSafely(source.path, config, signal)
      if (probed !== undefined && probed.page_count > config.chunking.maxPagesPerRequest) {
        const planned = this.tryPlanChunks(probed.page_count, config.chunking.maxPagesPerRequest)
        if (planned === undefined) {
          return {
            state: 'failed',
            failure: failure(
              'PAGE_LIMIT_EXCEEDED',
              pageLimitGuidanceMessage(config, `the document has ${String(probed.page_count)} pages and needs more split chunks than the safety limit allows; raise chunking.maxPagesPerRequest`),
            ),
          }
        }
        return await this.produceChunked(operation, prepared, resolved, compatibility, config, planned, {
          total: probed.page_count,
          source: probed.source,
        })
      }
    }

    const single = await this.produceSingle(operation, prepared, resolved, compatibility, config)
    if (single.state !== 'failed' || single.failure === undefined || !isPageLimitFailure(single.failure)) {
      return single
    }

    if (!canChunk) {
      let reason = 'automatic page-range splitting could not handle this input'
      if (!config.chunking.enabled) reason = 'automatic PDF splitting is disabled by chunking.enabled=false in MinerU settings'
      else if (!isPdf) reason = 'automatic page-range splitting only plans .pdf sources, and this document is not a .pdf file'
      else if (!resolved.provider.capabilities.supportsPageRanges) reason = 'the active provider does not support page-range parsing'
      return { state: 'failed', failure: failure(single.failure.code, pageLimitGuidanceMessage(config, reason), false, failureDetails(single.failure)) }
    }

    // Reactive fallback: upstream rejected for page count; split using a locally verified page count.
    const probed = this.options.probePdfPageCount !== undefined
      ? await this.probePageCountSafely(source.path, config, signal)
      : undefined
    if (probed === undefined) {
      return {
        state: 'failed',
        failure: failure(single.failure.code, pageLimitGuidanceMessage(config, 'the local PDF page count could not be read, so safe page-range boundaries cannot be planned'), false, failureDetails(single.failure)),
      }
    }
    const effectiveCap = probed.page_count > config.chunking.maxPagesPerRequest
      ? config.chunking.maxPagesPerRequest
      : Math.max(1, Math.floor(probed.page_count / 2))
    const plans = probed.page_count >= 2 ? this.tryPlanChunks(probed.page_count, effectiveCap) : undefined
    if (plans === undefined || plans.length <= 1) {
      return {
        state: 'failed',
        failure: failure(single.failure.code, pageLimitGuidanceMessage(config, `upstream rejected a ${String(probed.page_count)}-page document even below the configured chunk cap; the server may have a lower page limit`), false, failureDetails(single.failure)),
      }
    }
    return await this.produceChunked(operation, prepared, resolved, compatibility, config, plans, {
      total: probed.page_count,
      source: probed.source,
    })
  }

  private tryPlanChunks(totalPages: number, maxPagesPerRequest: number): PlannedChunk[] | undefined {
    try {
      return planPageChunks(totalPages, maxPagesPerRequest)
    } catch {
      return undefined
    }
  }

  private async probePageCountSafely(
    sourcePath: string,
    config: MinerUConfig,
    signal: AbortSignal,
  ): Promise<{ readonly page_count: number; readonly source: 'pdfinfo' | 'pdfjs' } | undefined> {
    const probe = this.options.probePdfPageCount
    if (probe === undefined) return undefined
    try {
      const result = await probe({ file_path: sourcePath, maxFileBytes: config.limits.maxFileBytes, signal })
      if (result === undefined || !Number.isSafeInteger(result.page_count) || result.page_count < 1) return undefined
      return result
    } catch {
      signal.throwIfAborted()
      return undefined
    }
  }

  private async collectChunkFromProvider(
    request: CanonicalParseRequest,
    sources: readonly PreparedSourceFile[],
    sink: ArtifactSink,
    resolved: ActiveProvider,
    config: MinerUConfig,
    operationId: string,
    signal: AbortSignal,
  ): Promise<{ readonly state: 'collected'; readonly file: ProviderCollectedFile } | { readonly state: 'failed'; readonly failure: MinerUFailure }> {
    await assertSourcesUnchanged(sources, signal)
    const call = () => this.callContext(resolved.config, config, signal, operationId)
    const submission = await resolved.provider.submit(request, sources, await call())
    let snapshot: ProviderJobSnapshot = submission
    while (snapshot.state !== 'completed' && snapshot.state !== 'partially-completed') {
      if (snapshot.state === 'failed') {
        return {
          state: 'failed',
          failure: snapshot.files.find(file => file.failure)?.failure ?? failure('REMOTE_PARSE_FAILED', 'Remote chunk parse failed'),
        }
      }
      await delay(config.polling.pollIntervalMs, undefined, { signal })
      snapshot = await resolved.provider.inspect(submission.ref, await call())
    }
    const collection = await resolved.provider.collect(submission.ref, request, sink, await call())
    const file = collection.files.find(candidate => candidate.fileId === request.files[0]!.fileId)
    if (file === undefined || file.failure !== undefined) {
      return { state: 'failed', failure: file?.failure ?? failure('REMOTE_PARSE_FAILED', 'Provider did not collect the chunk result') }
    }
    const present = new Set(file.artifacts.map(artifact => artifact.kind))
    const missing = request.requiredArtifacts.filter(kind => !present.has(kind))
    if (missing.length > 0) {
      return { state: 'failed', failure: failure('REMOTE_PARSE_FAILED', `Chunk result is missing required artifacts: ${missing.join(', ')}`) }
    }
    return { state: 'collected', file }
  }

  private async collectStagedChunkBundle(
    tx: ResultTransaction,
    plan: PlannedChunk,
    request: CanonicalParseRequest,
    prepared: PreparedParseRequest,
    resolved: ActiveProvider,
    config: MinerUConfig,
    operationId: string,
    signal: AbortSignal,
  ): Promise<ChunkBundle> {
    validateProviderCapabilities(request, resolved.provider.capabilities)
    const tempPaths: string[] = []
    const cleanup = async (): Promise<void> => {
      await Promise.allSettled([...new Set(tempPaths)].map(path => rm(path, { force: true })))
    }
    try {
      const sink = new TempChunkSink(tx, plan.index, config.limits.maxZipEntryBytes, path => { tempPaths.push(path) })
      const outcome = await this.collectChunkFromProvider(request, prepared.sources, sink, resolved, config, operationId, signal)
      if (outcome.state === 'failed') throw new MinerUError(outcome.failure)
      return {
        plan,
        artifacts: outcome.file.artifacts,
        pathOf: artifact => sink.pathOf(artifact),
        cleanup,
      }
    } catch (error) {
      await cleanup()
      throw error
    }
  }

  private async obtainCachedChunkBundle(
    plan: PlannedChunk,
    request: CanonicalParseRequest,
    prepared: PreparedParseRequest,
    resolved: ActiveProvider,
    config: MinerUConfig,
    signal: AbortSignal,
  ): Promise<ChunkBundle> {
    validateProviderCapabilities(request, resolved.provider.capabilities)
    const file = request.files[0]!
    const compatibility = resolved.provider.compatibilityKey(request)
    const cacheKey = computeCacheKey(request, file, compatibility)

    const bundleFromManifest = (manifest: MinerUResultManifest): ChunkBundle => ({
      plan,
      artifacts: manifest.files[0].artifacts,
      pathOf: artifact => this.options.results.resolveArtifactAbsolutePath(manifest.cacheKey, artifact.relativePath),
    })

    const cached = await this.options.results.get(cacheKey, request.requiredArtifacts, signal)
    if (cached !== undefined) return bundleFromManifest(cached)

    const reservation = this.options.operations.reserve(cacheKey, resolved.config.id, config.polling.operationTimeoutMs)
    let outcome: SharedOutcome
    const waitSignal = AbortSignal.any([signal])
    if (!reservation.created) {
      outcome = await reservation.operation.waitForOutcome(waitSignal)
    } else {
      try {
        const rechecked = await this.options.results.get(cacheKey, request.requiredArtifacts, signal)
        if (rechecked !== undefined) {
          this.options.operations.start(reservation.operation, async () => ({ state: 'completed', resultId: rechecked.id }))
          return bundleFromManifest(rechecked)
        }
        this.options.operations.start(reservation.operation, childOperation => this.options.accessGate.runShared(
          () => this.produceSingle(childOperation, { request, sources: prepared.sources }, resolved, compatibility, config),
          childOperation.controller.signal,
        ))
      } catch (error) {
        this.options.operations.release(reservation.operation, error)
        throw error
      }
      outcome = await reservation.operation.waitForOutcome(waitSignal)
    }

    if (outcome.state === 'failed' || outcome.resultId === undefined) {
      throw new MinerUError(outcome.failure ?? failure('REMOTE_PARSE_FAILED', 'Chunk parse failed'))
    }
    const manifest = await this.options.results.get(cacheKey, request.requiredArtifacts, signal)
    if (manifest === undefined || manifest.id !== outcome.resultId) {
      throw new MinerUError(failure('CACHE_EVICTED', 'Published chunk result is missing or corrupt'))
    }
    return bundleFromManifest(manifest)
  }

  private async produceChunked(
    operation: SharedOperation,
    prepared: PreparedParseRequest,
    resolved: ActiveProvider,
    compatibility: string,
    config: MinerUConfig,
    plans: readonly PlannedChunk[],
    pageCount: ResultPageCount,
  ): Promise<SharedOutcome> {
    const signal = operation.controller.signal
    const startedAt = Date.now()
    const providerId = resolved.provider.id
    const mode: ChunkPageIndexMode = PROVIDER_TRAITS[providerId].chunkPageIndexMode
    const parentRequest = prepared.request
    const file = parentRequest.files[0]!
    const requiredArtifacts = parentRequest.requiredArtifacts
    const filePrefix = `files/${file.fileId}/`
    const maxTextBytes = Math.min(config.limits.maxZipEntryBytes, MAX_MERGED_JSON_BYTES)
    const producer: ResultProducer = { providerId, providerConfigId: resolved.config.id, compatibilityKey: compatibility }
    const requestBytes = parentRequest.files.reduce((total, source) => total + source.bytes, 0)
    let transaction: ResultTransaction | undefined

    const blocks: Record<string, unknown>[] = []
    const layoutPages = new Map<number, Record<string, unknown>>()
    const markdownSegments: Array<{ readonly index: number; readonly range: string; readonly markdown: string }> = []
    const imageRefs: ArtifactRef[] = []
    const imageSubPaths: string[] = []
    const writtenImages = new Set<string>()
    const imageNames = new ImageNameRegistry()
    let contentBytes = 0
    let layoutBytes = 0
    let markdownBytes = 0

    const readChunkArtifact = async (bundle: ChunkBundle, kind: ArtifactKind, label: string): Promise<string> => {
      const artifact = bundle.artifacts.find(item => item.kind === kind)
      if (artifact === undefined) {
        throw new MinerUError(failure('REMOTE_PARSE_FAILED', `Chunk ${String(bundle.plan.index)} is missing required ${label} artifact`))
      }
      let bytes: Buffer
      try {
        bytes = await readFileBounded(bundle.pathOf(artifact), { maxBytes: maxTextBytes, expectedBytes: artifact.bytes }, signal)
      } catch (error) {
        signal.throwIfAborted()
        if (error instanceof BoundedReadError && error.reason === 'too-large') {
          throw new MinerUError(failure('RESULT_TOO_LARGE', `Merged ${label} exceeds the bounded reader limit`, false), { cause: error })
        }
        throw new MinerUError(
          failure(config.chunking.cacheChunks ? 'CACHE_CORRUPT' : 'RESULT_ARCHIVE_INVALID', `Chunk ${String(bundle.plan.index)} ${label} artifact could not be read intact`, false),
          { cause: error },
        )
      }
      if (createHash('sha256').update(bytes).digest('hex') !== artifact.sha256) {
        throw new MinerUError(failure('CACHE_CORRUPT', `Chunk ${String(bundle.plan.index)} ${label} artifact failed integrity verification`))
      }
      try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      } catch (error) {
        throw new MinerUError(failure('RESULT_ARCHIVE_INVALID', `Chunk ${label} artifact is not valid UTF-8`), { cause: error })
      }
    }

    const mergeBundle = async (bundle: ChunkBundle): Promise<void> => {
      const plan = bundle.plan
      const chunkImages: ChunkImageMapping[] = []
      const imageWrites: Array<{ artifact: ArtifactRef; targetSubPath: string }> = []
      for (const artifact of bundle.artifacts) {
        if (artifact.kind !== 'images') continue
        const subPath = artifact.relativePath.startsWith(filePrefix) ? artifact.relativePath.slice(filePrefix.length) : ''
        if (subPath === '' || subPath === 'images/index.json' || artifact.mediaType === 'application/json') continue
        const desiredSubPath = subPath.startsWith('images/') ? subPath : `images/${subPath.replaceAll('/', '_')}`
        const targetSubPath = imageNames.allocate(desiredSubPath, artifact.sha256, plan.index)
        chunkImages.push({ relativePath: artifact.relativePath, targetSubPath })
        imageWrites.push({ artifact, targetSubPath })
      }

      if (requiredArtifacts.includes('images')) {
        for (const { artifact, targetSubPath } of imageWrites) {
          if (writtenImages.has(targetSubPath)) continue
          const written = await transaction!.writeArtifact(
            file.fileId,
            'images',
            createReadStream(bundle.pathOf(artifact)),
            { relativeName: targetSubPath, mediaType: artifact.mediaType, maxBytes: artifact.bytes },
          )
          if (written.bytes !== artifact.bytes || written.sha256 !== artifact.sha256) {
            throw new MinerUError(failure('CACHE_CORRUPT', `Chunk ${String(plan.index)} image artifact failed integrity verification`))
          }
          writtenImages.add(targetSubPath)
          imageRefs.push(written)
          imageSubPaths.push(targetSubPath)
        }
      }

      if (requiredArtifacts.includes('content-list')) {
        const text = await readChunkArtifact(bundle, 'content-list', 'content-list')
        contentBytes += Buffer.byteLength(text, 'utf8')
        if (contentBytes > MAX_MERGED_JSON_BYTES) {
          throw new MinerUError(failure('RESULT_TOO_LARGE', 'Merged content-list exceeds the 64 MiB reader limit; parse narrower page ranges externally and read each part separately', false))
        }
        let parsed: unknown
        try { parsed = JSON.parse(text) } catch (error) { throw new MinerUError(failure('RESULT_ARCHIVE_INVALID', 'Chunk content-list is invalid JSON'), { cause: error }) }
        blocks.push(...remapChunkContentList(parsed, plan, mode, chunkImages).blocks)
      }

      if (requiredArtifacts.includes('layout')) {
        const text = await readChunkArtifact(bundle, 'layout', 'layout')
        layoutBytes += Buffer.byteLength(text, 'utf8')
        if (layoutBytes > MAX_MERGED_JSON_BYTES * 2) {
          throw new MinerUError(failure('RESULT_TOO_LARGE', 'Merged layout exceeds the bounded merge budget', false))
        }
        let parsed: unknown
        try { parsed = JSON.parse(text) } catch (error) { throw new MinerUError(failure('RESULT_ARCHIVE_INVALID', 'Chunk layout is invalid JSON'), { cause: error }) }
        for (const entry of remapChunkLayoutPages(parsed, plan, mode).entries) {
          if (!layoutPages.has(entry.pageIndex)) layoutPages.set(entry.pageIndex, entry.page)
        }
      }

      if (requiredArtifacts.includes('markdown')) {
        const markdown = await readChunkArtifact(bundle, 'markdown', 'markdown')
        markdownBytes += Buffer.byteLength(markdown, 'utf8')
        if (markdownBytes > maxTextBytes) {
          throw new MinerUError(failure('RESULT_TOO_LARGE', 'Merged Markdown exceeds the bounded reader limit', false))
        }
        markdownSegments.push({ index: plan.index, range: plan.range, markdown: rewriteMarkdownImageLinks(markdown, chunkImages) })
      }
    }

    try {
      if (config.storage.cacheEnabled) {
        const concurrent = await this.options.results.get(operation.cacheKey, requiredArtifacts, signal)
        if (concurrent !== undefined) return { state: 'completed', resultId: concurrent.id }
      }
      this.diagnostic({
        level: 'info', phase: 'uploading', provider: providerId, operationId: operation.id,
        bytes: requestBytes, waiterCount: operation.waiterCount,
      })
      transaction = this.options.results.beginTransaction(operation.id, parentRequest, producer, signal)
      const parentTx = transaction
      for (const plan of plans) {
        signal.throwIfAborted()
        const request: CanonicalParseRequest = {
          ...parentRequest,
          semantics: { ...parentRequest.semantics, pages: plan.range },
        }
        let bundle: ChunkBundle | undefined
        try {
          bundle = config.chunking.cacheChunks
            ? await this.obtainCachedChunkBundle(plan, request, prepared, resolved, config, signal)
            : await this.collectStagedChunkBundle(parentTx, plan, request, prepared, resolved, config, operation.id, signal)
          await mergeBundle(bundle)
        } catch (error) {
          signal.throwIfAborted()
          throw withChunkFailureContext(error, plan, plans.length, parentTx.stagingDir)
        } finally {
          await bundle?.cleanup?.()
        }
      }

      const artifacts: ArtifactRef[] = []
      if (requiredArtifacts.includes('markdown')) {
        const mergedMarkdown = mergeChunkMarkdown(markdownSegments)
        if (Buffer.byteLength(mergedMarkdown, 'utf8') > maxTextBytes) {
          throw new MinerUError(failure('RESULT_TOO_LARGE', 'Merged Markdown exceeds the bounded reader limit'))
        }
        artifacts.push(await parentTx.writeArtifact(file.fileId, 'markdown', mergedMarkdown, {
          relativeName: 'full.md', mediaType: 'text/markdown; charset=utf-8', maxBytes: maxTextBytes,
        }))
      }
      if (requiredArtifacts.includes('layout')) {
        const orderedPages = [...layoutPages.entries()].sort((left, right) => left[0] - right[0]).map(([, page]) => page)
        const serialized = JSON.stringify({ pdf_info: orderedPages })
        if (Buffer.byteLength(serialized, 'utf8') > maxTextBytes) {
          throw new MinerUError(failure('RESULT_TOO_LARGE', 'Merged layout exceeds the bounded JSON artifact limit'))
        }
        artifacts.push(await parentTx.writeArtifact(file.fileId, 'layout', serialized, {
          relativeName: 'layout.json', mediaType: 'application/json', maxBytes: maxTextBytes,
        }))
      }
      if (requiredArtifacts.includes('content-list')) {
        const serialized = JSON.stringify(blocks)
        if (Buffer.byteLength(serialized, 'utf8') > maxTextBytes) {
          throw new MinerUError(failure('RESULT_TOO_LARGE', 'Merged content-list exceeds the bounded JSON artifact limit'))
        }
        artifacts.push(await parentTx.writeArtifact(file.fileId, 'content-list', serialized, {
          relativeName: 'content_list.json', mediaType: 'application/json', maxBytes: maxTextBytes,
        }))
      }
      if (requiredArtifacts.includes('model-output')) {
        artifacts.push(await parentTx.writeArtifact(file.fileId, 'model-output', mergedModelIndexJson(plans.map(p => p.range)), {
          relativeName: 'model.json', mediaType: 'application/json', maxBytes: maxTextBytes,
        }))
      }
      if (requiredArtifacts.includes('images')) {
        artifacts.push(...imageRefs)
        artifacts.push(await parentTx.writeArtifact(file.fileId, 'images', mergedImagesIndexJson(imageSubPaths), {
          relativeName: 'images/index.json', mediaType: 'application/json', maxBytes: maxTextBytes,
        }))
      }

      const chunking: ResultChunking = { chunkCount: plans.length, ranges: plans.map(plan => plan.range) }
      const manifest = parentTx.buildManifest(file, artifacts, { pageCount, chunking })
      const published = await this.options.results.commitTransaction(parentTx, manifest, signal)
      transaction = undefined
      this.diagnostic({
        level: 'info', phase: 'published', provider: providerId, operationId: operation.id,
        durationMs: Date.now() - startedAt, bytes: requestBytes, cacheHit: false, waiterCount: operation.waiterCount,
      })
      return { state: 'completed', resultId: published.resultId }
    } catch (error) {
      await transaction?.abort().catch(() => undefined)
      const normalized = toMinerUFailure(error)
      this.diagnostic({
        level: normalized.retryable ? 'warn' : 'error', phase: 'failed', provider: providerId,
        operationId: operation.id, durationMs: Date.now() - startedAt, errorCode: normalized.code, retryable: normalized.retryable,
      })
      return { state: 'failed', failure: normalized }
    }
  }

  private async produceSingle(
    operation: SharedOperation,
    prepared: PreparedParseRequest,
    resolved: ActiveProvider,
    compatibility: string,
    config: MinerUConfig,
  ): Promise<SharedOutcome> {
    let transaction: ResultTransaction | undefined
    const startedAt = Date.now()
    const signal = operation.controller.signal
    const requestBytes = prepared.request.files.reduce((total, source) => total + source.bytes, 0)
    const providerId = resolved.provider.id
    try {
      // A concurrent process may have published while this one waited for the producer lease.
      const cached = config.storage.cacheEnabled
        ? await this.options.results.get(operation.cacheKey, prepared.request.requiredArtifacts, signal)
        : undefined
      if (cached !== undefined) {
        this.diagnostic({
          level: 'info', phase: 'cache-hit', provider: providerId, operationId: operation.id,
          durationMs: Date.now() - startedAt, bytes: requestBytes, cacheHit: true, waiterCount: operation.waiterCount,
        })
        return { state: 'completed', resultId: cached.id }
      }

      await assertSourcesUnchanged(prepared.sources, signal)
      this.diagnostic({
        level: 'info', phase: 'uploading', provider: providerId, operationId: operation.id,
        bytes: requestBytes, waiterCount: operation.waiterCount,
      })
      const call = () => this.callContext(resolved.config, config, signal, operation.id)
      const submission = await resolved.provider.submit(prepared.request, prepared.sources, await call())
      let snapshot: ProviderJobSnapshot = submission
      this.diagnostic({
        level: snapshot.state === 'failed' ? 'warn' : 'info', phase: 'provider-accepted',
        provider: providerId, operationId: operation.id, bytes: requestBytes,
        waiterCount: operation.waiterCount,
      })
      while (snapshot.state !== 'completed' && snapshot.state !== 'partially-completed') {
        if (snapshot.state === 'failed') {
          return { state: 'failed', failure: snapshot.files.find(file => file.failure)?.failure ?? failure('REMOTE_PARSE_FAILED', 'Remote parse failed') }
        }
        await delay(config.polling.pollIntervalMs, undefined, { signal })
        snapshot = await resolved.provider.inspect(submission.ref, await call())
      }

      this.diagnostic({
        level: 'info', phase: 'collecting', provider: providerId, operationId: operation.id,
        durationMs: Date.now() - startedAt, bytes: requestBytes, waiterCount: operation.waiterCount,
      })
      transaction = this.options.results.beginTransaction(
        operation.id,
        prepared.request,
        { providerId, providerConfigId: resolved.config.id, compatibilityKey: compatibility },
        signal,
      )
      const collection = await resolved.provider.collect(submission.ref, prepared.request, transaction, await call())
      const file = prepared.request.files[0]!
      const collected = collection.files.find(candidate => candidate.fileId === file.fileId)
      if (collected === undefined || collected.failure !== undefined) {
        await transaction.abort()
        transaction = undefined
        return {
          state: 'failed',
          failure: collected?.failure ?? failure('REMOTE_PARSE_FAILED', 'Provider did not collect the requested file'),
        }
      }
      const manifest = transaction.buildManifest(file, collected.artifacts)
      const published = await this.options.results.commitTransaction(transaction, manifest, signal)
      transaction = undefined
      this.diagnostic({
        level: 'info', phase: 'published', provider: providerId, operationId: operation.id,
        durationMs: Date.now() - startedAt, bytes: requestBytes, cacheHit: false, waiterCount: operation.waiterCount,
      })
      return { state: 'completed', resultId: published.resultId }
    } catch (error) {
      await transaction?.abort().catch(() => undefined)
      const normalized = toMinerUFailure(error)
      this.diagnostic({
        level: normalized.retryable ? 'warn' : 'error', phase: 'failed', provider: providerId,
        operationId: operation.id, durationMs: Date.now() - startedAt, bytes: requestBytes,
        waiterCount: operation.waiterCount, errorCode: normalized.code, retryable: normalized.retryable,
      })
      return { state: 'failed', failure: normalized }
    }
  }
}

function waitSignal(signal: AbortSignal, timeoutMs: number | undefined): {
  readonly signal: AbortSignal
  readonly timedOut: () => boolean
  dispose(): void
} {
  const controller = new AbortController()
  let didTimeOut = false
  const onAbort = (): void => controller.abort(signal.reason)
  signal.addEventListener('abort', onAbort, { once: true })
  if (signal.aborted) controller.abort(signal.reason)
  const timer = timeoutMs === undefined ? undefined : setTimeout(() => {
    didTimeOut = true
    controller.abort(new MinerUError(failure('POLL_TIMEOUT', 'Synchronous MinerU wait timed out', true)))
  }, timeoutMs)
  timer?.unref?.()
  return {
    signal: controller.signal,
    timedOut: () => didTimeOut,
    dispose: () => {
      if (timer !== undefined) clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
    },
  }
}
