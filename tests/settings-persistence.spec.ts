import type { Context } from '@deepseek-ai/cordis'
import { expect, it, vi } from 'vitest'
import { Config } from '../src/config/schema.js'
import type { MinerUConfig } from '../src/config/model.js'
import { defaultMinerUConfig } from '../src/config/parse.js'
import { createSettingsPersistence, readRuntimeConfig } from '../src/plugin/settings-persistence.js'
import type { SettingsForms } from '@deepseek-ai/dsh-settings'

/** Boundary-only fake: the integration suite covers actual Cordis publication and Settings writes. */
function runtime(effectiveConfig: unknown) {
  const resolveConfig = vi.fn(() => { throw new Error('runtime reads must not resolve candidates') })
  const raw = vi.fn(() => { throw new Error('runtime reads must not inspect raw candidates') })
  const ctx = { fiber: { effectiveConfig, get config() { return raw() }, get rawConfig() { return raw() }, resolveConfig } } as unknown as Context
  return { ctx, raw, resolveConfig }
}

it('unwraps nested volatile values from the effective config into independent validated snapshots', () => {
  const base = defaultMinerUConfig()
  const effective = Config(base)
  const host = runtime(effective)
  const first = readRuntimeConfig(host.ctx)
  expect(first).toEqual(base)
  Object.assign(first.providers[0]!, { apiKeyEnv: 'SNAPSHOT_ONLY' })
  Object.assign(first.storage, { cacheEnabled: false })
  expect(readRuntimeConfig(host.ctx)).toEqual(base)
  expect(host.raw).not.toHaveBeenCalled()
  expect(host.resolveConfig).not.toHaveBeenCalled()
})

it.each([undefined, null])('does not fall back to raw input when effectiveConfig is %s', value => {
  const host = runtime(value)
  expect(readRuntimeConfig(host.ctx)).toEqual(defaultMinerUConfig())
  expect(host.raw).not.toHaveBeenCalled()
  expect(host.resolveConfig).not.toHaveBeenCalled()
})

it('retains complete domain validation rather than trusting malformed effective values', () => {
  const base = defaultMinerUConfig()
  const host = runtime({ ...base, output: { ...base.output, maxInlineImages: 101 } })
  expect(() => readRuntimeConfig(host.ctx)).toThrow(/output.maxInlineImages/)
  expect(host.raw).not.toHaveBeenCalled()
  expect(host.resolveConfig).not.toHaveBeenCalled()
})

it('persists the chunking section through volatile settings.replace and survives restart reads', async () => {
  const initial = defaultMinerUConfig()
  let published: MinerUConfig = initial
  const effectiveRef = { current: Config(initial) }
  const replace = vi.fn(async (_ns: string, live: Record<string, unknown>) => {
    expect(live).toHaveProperty('chunking')
    published = { ...published, ...live, chunking: live['chunking'] as MinerUConfig['chunking'] }
    effectiveRef.current = Config(published)
  })
  const ctx = {
    fiber: {
      effectiveConfig: effectiveRef.current,
      entry: { options: { id: 'entry_mineru', config: initial } },
      get config() { throw new Error('no raw reads') },
    },
  } as unknown as Context
  Object.defineProperty(ctx.fiber, 'effectiveConfig', { get: () => effectiveRef.current })

  const settings = {
    replace,
    describe: () => [{ ns: 'entry_mineru', revision: 3 }],
  } as unknown as SettingsForms
  const persistence = createSettingsPersistence(ctx, settings, () => readRuntimeConfig(ctx), {
    storage: initial.storage,
    limits: { ...initial.limits },
  })

  const saved = await persistence.save({
    ...initial,
    chunking: { enabled: true, maxPagesPerRequest: 120, cacheChunks: true },
  }, 3)
  expect(replace).toHaveBeenCalledTimes(1)
  expect(saved.config.chunking).toEqual({ enabled: true, maxPagesPerRequest: 120, cacheChunks: true })
  expect(persistence.current().config.chunking.cacheChunks).toBe(true)
})
