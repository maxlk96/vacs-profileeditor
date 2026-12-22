import type { RefObject } from 'react'
import {
  DEFAULT_MIXED_VIEW_PHONE_COLUMNS,
  DEFAULT_MIXED_VIEW_RADIO_COLUMNS,
  MIXED_VIEW_COLUMNS_MAX,
  MIXED_VIEW_COLUMNS_MIN,
  VIEW_MODES,
  VIEW_MODE_LABELS,
  type MixedViewWidthMode,
  type ViewMode,
} from '../types'

interface HeaderProps {
  profileId: string
  onProfileIdChange: (id: string) => void
  profileType: 'Tabbed' | 'Geo'
  onProfileTypeChange: (type: 'Tabbed' | 'Geo') => void
  view: ViewMode
  onViewChange: (view: ViewMode) => void
  mixedViewWidthMode: MixedViewWidthMode
  mixedViewColumns: number
  onMixedViewWidthChange: (mode: MixedViewWidthMode, columns?: number) => void
  onNew: () => void
  onLoad: () => void
  onLoadFromDataset: () => void
  onSaveAs: () => void
  fileInputRef: RefObject<HTMLInputElement | null>
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void
}

const VIEW_MODE_HELP =
  'Page: Radio and Phone as full-size pages. Split: Phone tab, plus a Radio tab with the phone page beside it. Cycle: a Page button cycles radio, phone, and mixed views. Split and Cycle open mixed view (four key columns by default).'

const MIXED_VIEW_HELP =
  'Starting width of the mixed view. Phone columns sizes the key page; radio columns sizes the frequency page. Controllers can still drag the divider.'

const TYPE_HELP =
  'Tabbed: tabs with a key grid. Geo: flexible containers, buttons, and dividers.'

export default function Header({
  profileId,
  onProfileIdChange,
  profileType,
  onProfileTypeChange,
  view,
  onViewChange,
  mixedViewWidthMode,
  mixedViewColumns,
  onMixedViewWidthChange,
  onNew,
  onLoad,
  onLoadFromDataset,
  onSaveAs,
  fileInputRef,
  onFileChange,
}: HeaderProps) {
  const showMixedViewHint = profileType === 'Tabbed' && (view === 'split' || view === 'cycle')

  return (
    <header className="app-header">
      <label>
        Profile ID
        <input
          type="text"
          value={profileId}
          onChange={(e) => onProfileIdChange(e.target.value)}
          placeholder="e.g. LOWW"
        />
      </label>
      <label title={TYPE_HELP}>
        Type
        <select
          value={profileType}
          onChange={(e) => onProfileTypeChange(e.target.value as 'Tabbed' | 'Geo')}
        >
          <option value="Geo">Geo</option>
          <option value="Tabbed">Tabbed</option>
        </select>
      </label>
      {profileType === 'Tabbed' && (
        <label title={VIEW_MODE_HELP}>
          View
          <select
            value={view}
            onChange={(e) => onViewChange(e.target.value as ViewMode)}
            aria-describedby={showMixedViewHint ? 'view-mode-hint' : undefined}
          >
            {VIEW_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {VIEW_MODE_LABELS[mode]}
              </option>
            ))}
          </select>
        </label>
      )}
      {showMixedViewHint && (
        <>
          <label title={MIXED_VIEW_HELP}>
            Mixed view
            <select
              value={mixedViewWidthMode}
              onChange={(e) => onMixedViewWidthChange(e.target.value as MixedViewWidthMode)}
            >
              <option value="default">Default (4 phone columns)</option>
              <option value="phone">Phone columns</option>
              <option value="radio">Radio columns</option>
            </select>
          </label>
          {mixedViewWidthMode !== 'default' && (
            <label title={MIXED_VIEW_HELP}>
              Columns
              <input
                type="number"
                min={MIXED_VIEW_COLUMNS_MIN}
                max={MIXED_VIEW_COLUMNS_MAX}
                value={mixedViewColumns}
                onChange={(e) => {
                  const n = parseInt(e.target.value, 10)
                  onMixedViewWidthChange(
                    mixedViewWidthMode,
                    Number.isFinite(n) ? n : mixedViewWidthMode === 'phone'
                      ? DEFAULT_MIXED_VIEW_PHONE_COLUMNS
                      : DEFAULT_MIXED_VIEW_RADIO_COLUMNS
                  )
                }}
              />
            </label>
          )}
        </>
      )}
      <button type="button" onClick={onNew}>
        New profile
      </button>
      <button type="button" onClick={onLoad}>
        Load JSON
      </button>
      <button type="button" onClick={onLoadFromDataset}>
        Load from dataset
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        style={{ display: 'none' }}
        onChange={onFileChange}
        aria-hidden
      />
      <button type="button" onClick={onSaveAs}>
        Save as
      </button>
      {showMixedViewHint && (
        <p id="view-mode-hint" className="view-mode-hint">
          Mixed view starts at the configured width (four phone columns by default). Extra key columns scroll horizontally. Controllers can drag the divider.
        </p>
      )}
      {profileType === 'Geo' && (
        <p className="view-mode-hint">
          Geo layout: select nodes in the tree or preview. Double-click a button with a page to edit its keys.
        </p>
      )}
    </header>
  )
}
