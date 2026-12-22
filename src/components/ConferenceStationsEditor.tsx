import { CONFERENCE_MAX_STATIONS, CONFERENCE_MIN_STATIONS } from '../types'
import type { StationEntry } from '../lib/vacsStations'
import StationIdInput from './StationIdInput'
import { IconPlus, IconTrash } from './Icons'

interface ConferenceStationsEditorProps {
  stationIds: string[]
  onChange: (ids: string[]) => void
  stations?: StationEntry[] | null
  disabled?: boolean
  idPrefix: string
}

export default function ConferenceStationsEditor({
  stationIds,
  onChange,
  stations = null,
  disabled = false,
  idPrefix,
}: ConferenceStationsEditorProps) {
  const filled = stationIds.map((id) => id.trim()).filter((id) => id !== '')
  const uniqueFilled = new Set(filled)
  const hasDuplicate = uniqueFilled.size !== filled.length
  const unknownIds =
    stations != null && stations.length > 0
      ? filled.filter((id) => !stations.some((s) => s.id === id))
      : []

  const setAt = (index: number, value: string) => {
    const next = [...stationIds]
    next[index] = value
    onChange(next)
  }

  return (
    <div className="conference-stations">
      <p className="conference-stations-help">
        Conference key: calls {CONFERENCE_MIN_STATIONS}–{CONFERENCE_MAX_STATIONS} stations together.
      </p>
      {stationIds.map((id, index) => {
        const trimmed = id.trim()
        const duplicate = trimmed !== '' && stationIds.filter((other) => other.trim() === trimmed).length > 1
        return (
          <div key={`${idPrefix}-${index}`} className="conference-station-row">
            <StationIdInput
              value={id}
              onChange={(value) => setAt(index, value)}
              stations={stations}
              disabled={disabled}
              suggestionsId={`${idPrefix}-suggestions-${index}`}
              ariaLabel={`Conference station ${index + 1}`}
            />
            <button
              type="button"
              className="conference-station-remove"
              onClick={() => onChange(stationIds.filter((_, i) => i !== index))}
              disabled={disabled || stationIds.length <= CONFERENCE_MIN_STATIONS}
              title="Remove station"
              aria-label={`Remove conference station ${index + 1}`}
            >
              <IconTrash />
            </button>
            {duplicate && (
              <p className="station-id-unknown" role="status">
                Duplicate station ID
              </p>
            )}
          </div>
        )
      })}
      <button
        type="button"
        className="key-editor-btn"
        onClick={() => onChange([...stationIds, ''])}
        disabled={disabled || stationIds.length >= CONFERENCE_MAX_STATIONS}
        title="Add station"
      >
        <IconPlus />
        <span>Add station</span>
      </button>
      {filled.length < CONFERENCE_MIN_STATIONS && (
        <p className="station-id-unknown" role="status">
          Add at least {CONFERENCE_MIN_STATIONS} stations
        </p>
      )}
      {hasDuplicate && filled.length >= CONFERENCE_MIN_STATIONS && (
        <p className="station-id-unknown" role="status">
          Each station can only be listed once
        </p>
      )}
      {unknownIds.length > 0 && (
        <p className="station-id-unknown" role="status">
          Not in VACS dataset: {unknownIds.join(', ')}
        </p>
      )}
    </div>
  )
}
