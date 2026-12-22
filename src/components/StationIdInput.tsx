import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import type { StationEntry } from '../lib/vacsStations'
import {
  getMatchTokens,
  normalizeStationIdForMatch,
  stationIdMatchesTokens,
} from '../lib/stationIdMatch'

const SUGGESTIONS_MAX = 40
const BLUR_DELAY_MS = 150

interface StationIdInputProps {
  value: string
  onChange: (value: string) => void
  stations?: StationEntry[] | null
  inputRef?: RefObject<HTMLInputElement | null>
  placeholder?: string
  disabled?: boolean
  suggestionsId: string
  ariaLabel?: string
}

/** Resolve effective controlled_by: own list + each parent's list appended (recursive), then stable deduplication. */
function getResolvedControlledBy(entry: StationEntry, byId: Map<string, StationEntry>): string[] {
  const seen = new Set<string>()
  const result: string[] = []

  function append(ids: string[]) {
    for (const id of ids) {
      if (!seen.has(id)) {
        seen.add(id)
        result.push(id)
      }
    }
  }

  function resolve(e: StationEntry, visited: Set<string>): void {
    append(e.controlled_by ?? [])
    if (e.parent_id && !visited.has(e.parent_id)) {
      visited.add(e.parent_id)
      const parent = byId.get(e.parent_id)
      if (parent) resolve(parent, visited)
    }
  }

  resolve(entry, new Set<string>())
  return result
}

export default function StationIdInput({
  value,
  onChange,
  stations = null,
  inputRef,
  placeholder = 'e.g. LOWW_TWR',
  disabled = false,
  suggestionsId,
  ariaLabel,
}: StationIdInputProps) {
  const [suggestionOpen, setSuggestionOpen] = useState(false)
  const [highlightIndex, setHighlightIndex] = useState(0)
  const suggestionListRef = useRef<HTMLUListElement>(null)
  const blurTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const matchTokens = getMatchTokens(value)
  const suggestions = (stations ?? [])
    .filter((s) => stationIdMatchesTokens(normalizeStationIdForMatch(s.id), matchTokens))
    .slice(0, SUGGESTIONS_MAX)
  const showSuggestions = !disabled && suggestionOpen && value.length > 0 && suggestions.length > 0
  const stationsById = useMemo(() => {
    const map = new Map<string, StationEntry>()
    for (const s of stations ?? []) map.set(s.id, s)
    return map
  }, [stations])

  const closeSuggestions = useCallback(() => {
    setSuggestionOpen(false)
    setHighlightIndex(0)
  }, [])

  const selectSuggestion = useCallback(
    (entry: StationEntry) => {
      onChange(entry.id)
      closeSuggestions()
    },
    [onChange, closeSuggestions]
  )

  useEffect(() => {
    if (!showSuggestions) setHighlightIndex(0)
    else setHighlightIndex((i) => Math.min(i, Math.max(suggestions.length - 1, 0)))
  }, [showSuggestions, suggestions.length])

  useEffect(() => {
    return () => {
      if (blurTimeoutRef.current != null) clearTimeout(blurTimeoutRef.current)
    }
  }, [])

  const onFocus = () => {
    if (blurTimeoutRef.current != null) {
      clearTimeout(blurTimeoutRef.current)
      blurTimeoutRef.current = null
    }
    if (value.length > 0 && (stations ?? []).length > 0) setSuggestionOpen(true)
  }
  const onBlur = () => {
    blurTimeoutRef.current = setTimeout(() => closeSuggestions(), BLUR_DELAY_MS)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (!showSuggestions) {
      if (e.key === 'ArrowDown' || e.key === 'Escape') setSuggestionOpen(false)
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      closeSuggestions()
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlightIndex((i) => (i + 1) % suggestions.length)
      suggestionListRef.current?.querySelector('[data-highlight="true"]')?.scrollIntoView({ block: 'nearest' })
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlightIndex((i) => (i - 1 + suggestions.length) % suggestions.length)
      suggestionListRef.current?.querySelector('[data-highlight="true"]')?.scrollIntoView({ block: 'nearest' })
      return
    }
    if (e.key === 'Enter' && suggestions[highlightIndex]) {
      e.preventDefault()
      selectSuggestion(suggestions[highlightIndex])
    }
  }

  return (
    <div className="station-id-input-wrap">
      <input
        ref={inputRef}
        type="text"
        value={value}
        disabled={disabled}
        onChange={(e) => {
          onChange(e.target.value)
          setSuggestionOpen(true)
          setHighlightIndex(0)
        }}
        onFocus={onFocus}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={showSuggestions}
        aria-controls={showSuggestions ? suggestionsId : undefined}
      />
      {showSuggestions && (
        <ul id={suggestionsId} ref={suggestionListRef} className="station-id-suggestions" role="listbox">
          {suggestions.map((entry, i) => (
            <li
              key={`${entry.fir}-${entry.id}`}
              role="option"
              data-highlight={i === highlightIndex}
              className={i === highlightIndex ? 'station-id-suggestion highlighted' : 'station-id-suggestion'}
              title={(() => {
                const resolved = getResolvedControlledBy(entry, stationsById)
                return resolved.length > 0 ? `Controlled by:\n${resolved.join('\n')}` : undefined
              })()}
              onMouseDown={(e) => {
                e.preventDefault()
                selectSuggestion(entry)
              }}
            >
              <span className="station-id-suggestion-id">{entry.id}</span>
              <span className="station-id-suggestion-fir">({entry.fir})</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
