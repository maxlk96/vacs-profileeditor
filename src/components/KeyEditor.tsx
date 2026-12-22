import { type RefObject } from 'react'
import {
  CONFERENCE_MIN_STATIONS,
  CUSTOM_BUTTON_COLORS,
  CUSTOM_BUTTON_COLOR_HEX,
  type DirectAccessKey,
} from '../types'
import type { StationEntry } from '../lib/vacsStations'
import { IconPlus, IconTrash, IconClear, IconChevronRightSmall } from './Icons'
import StationIdInput from './StationIdInput'
import ConferenceStationsEditor from './ConferenceStationsEditor'

interface KeyEditorProps {
  keyData: DirectAccessKey | null
  keyIndex: number | null
  selectedCount?: number
  stationIdInputRef?: RefObject<HTMLInputElement | null>
  stations?: StationEntry[] | null
  stationIdsLoadError?: string | null
  stationIdsLoading?: boolean
  onLoadStations?: () => void
  onUpdateKey: (updater: (k: DirectAccessKey) => DirectAccessKey) => void
  onClearKeys: () => void
  onRemoveKey: () => void
  onGoToSubpage?: () => void
  onRemoveSubpage?: () => void
  hasSubpage: boolean
}

type CallMode = 'station' | 'conference'

function conferenceSlots(ids: string[] | undefined, seed?: string): string[] {
  const next = [...(ids ?? [])]
  if (seed != null && seed.trim() !== '' && !next.includes(seed)) next.unshift(seed)
  while (next.length < CONFERENCE_MIN_STATIONS) next.push('')
  return next
}

export default function KeyEditor({
  keyData,
  keyIndex,
  selectedCount = 1,
  stationIdInputRef,
  stations = null,
  stationIdsLoadError = null,
  stationIdsLoading = false,
  onLoadStations,
  onUpdateKey,
  onClearKeys,
  onRemoveKey,
  onGoToSubpage,
  onRemoveSubpage,
  hasSubpage,
}: KeyEditorProps) {
  if (keyData == null || keyIndex == null) {
    return (
      <section className="key-editor">
        <p className="key-editor-placeholder">Select a key (Ctrl+click for multiple)</p>
      </section>
    )
  }

  const label = keyData.label ?? []
  const selectedColor = keyData.color
  const selectedColorHex = selectedColor != null ? CUSTOM_BUTTON_COLOR_HEX[selectedColor] : undefined
  const line0 = label[0] ?? ''
  const line1 = label[1] ?? ''
  const line2 = label[2] ?? ''
  const labelHasText = [line0, line1, line2].some((line) => line.trim() !== '')
  const stationId = keyData.station_id ?? ''
  const callMode: CallMode = keyData.station_ids != null ? 'conference' : 'station'
  const conferenceIds = conferenceSlots(keyData.station_ids)

  const setLabelLine = (index: number, value: string) => {
    const next = [...label]
    while (next.length <= index) next.push('')
    next[index] = value
    onUpdateKey((k) => ({ ...k, label: next.slice(0, 3) }))
  }

  const hasStations = stations != null && stations.length > 0
  const exactMatch = hasStations && stations.some((s) => s.id === stationId)
  const stationExists = stationId === '' || exactMatch

  const setCallMode = (mode: CallMode) => {
    onUpdateKey((k) => {
      const next: DirectAccessKey = { ...k, page: undefined }
      if (mode === 'conference') {
        next.station_ids = conferenceSlots(k.station_ids, k.station_id)
        delete next.station_id
        delete next.page
      } else {
        const first = (k.station_ids ?? []).map((id) => id.trim()).find((id) => id !== '')
        delete next.station_ids
        delete next.page
        if (first != null) next.station_id = first
        else delete next.station_id
      }
      return next
    })
  }

  return (
    <section className="key-editor">
      <h3>Key{selectedCount > 1 ? ` (${selectedCount} selected)` : ''}</h3>
      <label>
        Label line 1
        <input
          type="text"
          value={line0}
          onChange={(e) => setLabelLine(0, e.target.value)}
          placeholder="First line"
        />
      </label>
      <label>
        Label line 2
        <input
          type="text"
          value={line1}
          onChange={(e) => setLabelLine(1, e.target.value)}
          placeholder="Second line (optional)"
        />
      </label>
      <label>
        Label line 3
        <input
          type="text"
          value={line2}
          onChange={(e) => setLabelLine(2, e.target.value)}
          placeholder="Third line (optional)"
        />
      </label>
      <label>
        Button color
        <select
          value={keyData.color ?? ''}
          style={
            selectedColorHex != null
              ? {
                  background: selectedColorHex,
                  color: '#1a1a2e',
                  borderColor: '#64748b',
                }
              : undefined
          }
          onChange={(e) =>
            onUpdateKey((k) => ({
              ...k,
              color: e.target.value === '' ? undefined : (e.target.value as DirectAccessKey['color']),
            }))
          }
        >
          <option value="" style={{ background: '#0f172a', color: '#e2e8f0' }}>
            Default
          </option>
          {CUSTOM_BUTTON_COLORS.map((color) => (
            <option
              key={color}
              value={color}
              style={{
                background: CUSTOM_BUTTON_COLOR_HEX[color],
                color: '#1a1a2e',
              }}
            >
              {`■ ${color}`}
            </option>
          ))}
        </select>
      </label>
      <div className="station-id-field">
        <label className="station-id-label">
          Call
          <button
            type="button"
            className="station-id-load-btn"
            onClick={onLoadStations}
            disabled={stationIdsLoading}
            title="Reload station list from GitHub dataset"
            aria-label="Reload GitHub Dataset"
          >
            {stationIdsLoading ? 'Loading…' : 'Reload GitHub Dataset'}
          </button>
        </label>
        {stationIdsLoadError != null && (
          <p className="station-id-load-error" role="alert">
            {stationIdsLoadError}
          </p>
        )}
        <label>
          Action
          <select
            value={hasSubpage ? 'page' : callMode}
            disabled={hasSubpage}
            onChange={(e) => setCallMode(e.target.value as CallMode)}
          >
            <option value="station">Single station</option>
            <option value="conference">Conference</option>
            {hasSubpage && <option value="page">Subpage</option>}
          </select>
        </label>
        {!hasSubpage && callMode === 'station' && (
          <>
            <StationIdInput
              value={stationId}
              onChange={(value) =>
                onUpdateKey((k) => {
                  const next: DirectAccessKey = { ...k }
                  delete next.station_ids
                  delete next.page
                  if (value === '') delete next.station_id
                  else next.station_id = value
                  return next
                })
              }
              stations={stations}
              inputRef={stationIdInputRef}
              suggestionsId="station-id-suggestions"
              ariaLabel="Station ID"
            />
            {labelHasText && stationId.length > 0 && stations != null && stations.length > 0 && !stationExists && (
              <p className="station-id-unknown" role="status">
                Station ID not found in VACS dataset
              </p>
            )}
          </>
        )}
        {!hasSubpage && callMode === 'conference' && (
          <ConferenceStationsEditor
            stationIds={conferenceIds}
            onChange={(ids) =>
              onUpdateKey((k) => {
                const next: DirectAccessKey = { ...k, station_ids: ids }
                delete next.station_id
                delete next.page
                return next
              })
            }
            stations={stations}
            idPrefix={`key-${keyIndex}-conference`}
          />
        )}
      </div>
      {hasSubpage ? (
        <div className="key-editor-subpage-actions">
          <button type="button" onClick={onGoToSubpage} className="key-editor-btn" title="Edit subpage" aria-label="Edit subpage">
            <IconChevronRightSmall />
            <span>Edit subpage</span>
          </button>
          <button type="button" onClick={onRemoveSubpage} className="key-editor-btn" title="Remove subpage" aria-label="Remove subpage">
            <IconTrash />
            <span>Remove subpage</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() =>
            onUpdateKey((k) => {
              const next: DirectAccessKey = { ...k, page: { rows: 4, keys: [] } }
              delete next.station_id
              delete next.station_ids
              return next
            })
          }
          className="key-editor-btn"
          title="Add subpage"
          aria-label="Add subpage"
        >
          <IconPlus />
          <span>Add subpage</span>
        </button>
      )}
      <button type="button" onClick={onClearKeys} className="key-editor-btn" title={selectedCount > 1 ? `Clear ${selectedCount} keys` : 'Clear key'} aria-label={selectedCount > 1 ? `Clear ${selectedCount} keys` : 'Clear key'}>
        <IconClear />
        <span>{selectedCount > 1 ? `Clear ${selectedCount} keys` : 'Clear key'}</span>
      </button>
      <button type="button" onClick={onRemoveKey} className="key-editor-btn" title="Remove key" aria-label="Remove key">
        <IconTrash />
        <span>Remove key</span>
      </button>
    </section>
  )
}
