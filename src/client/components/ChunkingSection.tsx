import type { ReactNode } from 'react'
import { updateConfigSection } from '../helpers.js'
import { useSettings } from '../settings-context.js'
import { NUMBER_FIELDS } from '../units.js'
import { NumberField, Section, SwitchRow } from './Field.js'

export function ChunkingSection(): ReactNode {
  const { settings, t } = useSettings()
  const { chunking } = settings.state.draft
  return (
    <Section name="chunking" title={t('section.chunking')} hint={t('section.chunking.hint')}>
      <SwitchRow
        id="mineru-chunking-enabled"
        label={t('field.chunkingEnabled')}
        hint={t('field.chunkingEnabled.hint')}
        checked={chunking.enabled}
        onChange={enabled => { settings.edit(config => updateConfigSection(config, 'chunking', { enabled })) }}
      />
      <SwitchRow
        id="mineru-chunking-cache-chunks"
        label={t('field.chunkingCacheChunks')}
        hint={t('field.chunkingCacheChunks.hint')}
        checked={chunking.cacheChunks}
        onChange={cacheChunks => { settings.edit(config => updateConfigSection(config, 'chunking', { cacheChunks })) }}
      />
      <NumberField spec={NUMBER_FIELDS.maxPagesPerRequest} />
    </Section>
  )
}
