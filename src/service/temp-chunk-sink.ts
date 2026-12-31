import { MinerUError, failure } from '../domain/errors.js'
import type { MinerUFileId } from '../domain/ids.js'
import type { ArtifactKind } from '../domain/request.js'
import type { ArtifactRef } from '../domain/result.js'
import { assertSafeArtifactRelativePath } from '../domain/schemas.js'
import type { ArtifactInput, ArtifactSink, ArtifactWriteOptions, TemporaryArtifact } from '../storage/artifact-port.js'

interface TemporaryWriteHost {
  writeTemporary(name: string, input: ArtifactInput, maxBytes: number): Promise<TemporaryArtifact>
}

/**
 * Per-chunk ArtifactSink that stores bytes only in the parent transaction's temporary directory
 * (`staging/<op>/temp/`). It never writes final `files/...` paths, so chunks can be collected
 * sequentially without colliding on full.md/layout.json/index.json or accumulating in published cache.
 */
export class TempChunkSink implements ArtifactSink {
  private readonly usedRelativePaths = new Set<string>()
  private readonly absolutePaths = new Map<string, string>()
  private fileCounter = 0
  private defaultCounter = 0

  constructor(
    private readonly host: TemporaryWriteHost,
    private readonly chunkIndex: number,
    private readonly defaultMaxBytes: number,
    private readonly onTempFile: (path: string) => void,
  ) {}

  pathOf(artifact: ArtifactRef): string {
    const path = this.absolutePaths.get(artifact.relativePath)
    if (path === undefined) throw new Error('TempChunkSink artifact path missing')
    return path
  }

  async writeArtifact(
    fileId: MinerUFileId,
    kind: ArtifactKind,
    input: ArtifactInput,
    options: ArtifactWriteOptions,
  ): Promise<ArtifactRef> {
    let subPath: string
    if (options.relativeName !== undefined && options.relativeName.trim() !== '') {
      subPath = options.relativeName
    } else {
      const index = this.defaultCounter++
      switch (kind) {
        case 'markdown': subPath = 'full.md'; break
        case 'layout': subPath = 'layout.json'; break
        case 'model-output': subPath = 'model.json'; break
        case 'content-list': subPath = 'content_list.json'; break
        case 'images': subPath = `images/img_${String(index)}.png`; break
      }
    }
    const relativePath = assertSafeArtifactRelativePath(`files/${fileId}/${subPath}`)
    if (this.usedRelativePaths.has(relativePath)) {
      throw new MinerUError(failure('RESULT_ARCHIVE_INVALID', 'Chunk produced duplicate artifact paths'))
    }
    this.usedRelativePaths.add(relativePath)

    const tempName = `c${String(this.chunkIndex)}-${String(this.fileCounter++)}.tmp`
    const temporary = await this.host.writeTemporary(tempName, input, options.maxBytes ?? this.defaultMaxBytes)
    this.onTempFile(temporary.path)
    this.absolutePaths.set(relativePath, temporary.path)

    return {
      kind,
      relativePath,
      mediaType: options.mediaType,
      bytes: temporary.bytes,
      sha256: temporary.sha256,
    }
  }

  async writeTemporary(name: string, input: ArtifactInput, maxBytes: number): Promise<TemporaryArtifact> {
    const temporary = await this.host.writeTemporary(name, input, maxBytes)
    this.onTempFile(temporary.path)
    return temporary
  }
}
