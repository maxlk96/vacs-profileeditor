import { useState, useCallback, useRef, useEffect } from 'react'
import type {
  TabbedProfile,
  DirectAccessKey,
  DirectAccessPage,
  MixedViewWidthMode,
  ViewMode,
  GeoProfile,
} from './types'
import {
  createDefaultProfile,
  createDefaultGeoProfile,
  DEFAULT_MIXED_VIEW_PHONE_COLUMNS,
  DEFAULT_MIXED_VIEW_RADIO_COLUMNS,
  DEFAULT_VIEW_MODE,
  MIXED_VIEW_COLUMNS_MAX,
  MIXED_VIEW_COLUMNS_MIN,
  isMixedView,
  isTabbedProfile,
  isGeoProfile,
} from './types'
import { validateProfile, normalizeProfile } from './lib/validation'
import { serializeProfile } from './lib/serializeProfile'
import {
  expandKeysForMoreRows,
  remapKeyIndexForRowChange,
  removedRowsAreBlank,
  shrinkKeysForFewerRows,
} from './lib/pageKeys'
import { useProfileHistory } from './hooks/useProfileHistory'
import { loadStations } from './lib/vacsStations'
import { fetchProfileJson, type ProfileRef } from './lib/vacsProfiles'
import Header from './components/Header'
import TabBar from './components/TabBar'
import KeyGrid from './components/KeyGrid'
import KeyEditor from './components/KeyEditor'
import GeoProfileEditor from './components/GeoProfileEditor'
import LoadFromDatasetModal from './components/LoadFromDatasetModal'
import { IconUndo, IconRedo } from './components/Icons'

/** Path into nested pages: [keyIndex, keyIndex, ...] to reach the current page. Empty = top-level tab page. */
export type SubpagePath = number[]

function getPageAtPath(profile: TabbedProfile, tabIndex: number, path: SubpagePath): DirectAccessPage | null {
  const tab = profile.tabs[tabIndex]
  if (!tab) return null
  let page: DirectAccessPage = tab.page
  for (const keyIndex of path) {
    const keys = page.keys ?? []
    const key = keys[keyIndex]
    if (!key?.page) return null
    page = key.page
  }
  return page
}

function getKeysAtPath(profile: TabbedProfile, tabIndex: number, path: SubpagePath): DirectAccessKey[] {
  const page = getPageAtPath(profile, tabIndex, path)
  if (page?.client_page != null) return []
  return page?.keys ?? []
}

function getRowsAtPath(profile: TabbedProfile, tabIndex: number, path: SubpagePath): number {
  const page = getPageAtPath(profile, tabIndex, path)
  return page?.rows ?? 4
}

export interface BreadcrumbItem {
  label: string
  path: SubpagePath
}

function getBreadcrumbItems(profile: TabbedProfile, tabIndex: number, path: SubpagePath): BreadcrumbItem[] {
  const items: BreadcrumbItem[] = []
  const tab = profile.tabs[tabIndex]
  if (!tab) return items
  items.push({ label: tab.label[0] || 'Tab', path: [] })
  let page = tab.page
  for (let i = 0; i < path.length; i++) {
    const keys = page.keys ?? []
    const key = keys[path[i]]
    if (!key) break
    const line0 = (key.label ?? [])[0] ?? ''
    const label = line0.trim() || `Key ${path[i] + 1}`
    items.push({ label, path: path.slice(0, i + 1) })
    if (!key.page) break
    page = key.page
  }
  return items
}

export default function App() {
  const { profile, mutateProfile, replaceProfile, undo, redo, canUndo, canRedo } = useProfileHistory(createDefaultGeoProfile())
  const [selectedTabIndex, setSelectedTabIndex] = useState(0)
  const [selectedKeyIndices, setSelectedKeyIndices] = useState<number[]>([])
  const [subpagePath, setSubpagePath] = useState<SubpagePath>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [showNewProfileConfirm, setShowNewProfileConfirm] = useState(false)
  const [newProfileType, setNewProfileType] = useState<'Tabbed' | 'Geo'>('Geo')
  const [pendingTypeSwitch, setPendingTypeSwitch] = useState<'Tabbed' | 'Geo' | null>(null)
  const [showLoadFromDataset, setShowLoadFromDataset] = useState(false)
  const [datasetLoadError, setDatasetLoadError] = useState<string | null>(null)
  const [datasetLoading, setDatasetLoading] = useState(false)
  const [stations, setStations] = useState<{ id: string; fir: string }[] | null>(null)
  const [stationIdsLoadError, setStationIdsLoadError] = useState<string | null>(null)
  const [stationIdsLoading, setStationIdsLoading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const stationIdInputRef = useRef<HTMLInputElement>(null)
  const keyClipboardRef = useRef<{ keys: DirectAccessKey[]; cut: boolean } | null>(null)

  const mutateTabbed = useCallback(
    (updater: (p: TabbedProfile) => TabbedProfile) => {
      mutateProfile((p) => (isTabbedProfile(p) ? updater(p) : p))
    },
    [mutateProfile]
  )

  const mutateGeo = useCallback(
    (updater: (p: GeoProfile) => GeoProfile) => {
      mutateProfile((p) => (isGeoProfile(p) ? updater(p) : p))
    },
    [mutateProfile]
  )

  const tabbedProfile = isTabbedProfile(profile) ? profile : null
  const geoProfile = isGeoProfile(profile) ? profile : null

  const loadStationsFromGitHub = useCallback(() => {
    if (stationIdsLoading) return
    setStationIdsLoadError(null)
    setStationIdsLoading(true)
    loadStations()
      .then(setStations)
      .catch((err) => setStationIdsLoadError(err instanceof Error ? err.message : String(err)))
      .finally(() => setStationIdsLoading(false))
  }, [stationIdsLoading])

  useEffect(() => {
    setStationIdsLoadError(null)
    setStationIdsLoading(true)
    loadStations()
      .then(setStations)
      .catch((err) => setStationIdsLoadError(err instanceof Error ? err.message : String(err)))
      .finally(() => setStationIdsLoading(false))
  }, [])

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('button') || target.closest('.key-cell')) {
        e.preventDefault()
      }
    }
    document.addEventListener('mousedown', handler, true)
    return () => document.removeEventListener('mousedown', handler, true)
  }, [])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as Node
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return
      if (e.ctrlKey && e.key === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if (e.ctrlKey && e.key === 'y') {
        e.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [undo, redo])

  useEffect(() => {
    if (tabbedProfile && tabbedProfile.tabs.length > 0 && selectedTabIndex >= tabbedProfile.tabs.length) {
      setSelectedTabIndex(tabbedProfile.tabs.length - 1)
    }
  }, [tabbedProfile, selectedTabIndex])

  useEffect(() => {
    if (!tabbedProfile) return
    const keys = getKeysAtPath(tabbedProfile, selectedTabIndex, subpagePath)
    setSelectedKeyIndices((prev) => prev.filter((i) => i < keys.length))
  }, [tabbedProfile, selectedTabIndex, subpagePath])

  const currentPage = tabbedProfile
    ? getPageAtPath(tabbedProfile, selectedTabIndex, subpagePath)
    : null
  const currentKeys = tabbedProfile
    ? getKeysAtPath(tabbedProfile, selectedTabIndex, subpagePath)
    : []
  const currentRows = tabbedProfile
    ? getRowsAtPath(tabbedProfile, selectedTabIndex, subpagePath)
    : 4
  const isClientPage = currentPage?.client_page != null

  const setProfileId = useCallback((id: string) => {
    mutateProfile((p) => ({ ...p, id: id.trim() }))
  }, [mutateProfile])

  const setProfileView = useCallback((view: ViewMode) => {
    mutateTabbed((p) => {
      const next: TabbedProfile = { ...p }
      if (view === DEFAULT_VIEW_MODE) {
        delete next.view
      } else {
        next.view = view
      }
      if (!isMixedView(view === DEFAULT_VIEW_MODE ? undefined : view)) {
        delete next.mixed_view_phone_columns
        delete next.mixed_view_radio_columns
      }
      return next
    })
  }, [mutateTabbed])

  const setMixedViewWidth = useCallback((mode: MixedViewWidthMode, columns?: number) => {
    mutateTabbed((p) => {
      const next: TabbedProfile = { ...p }
      delete next.mixed_view_phone_columns
      delete next.mixed_view_radio_columns
      if (mode === 'default' || !isMixedView(p.view)) return next
      const fallback = mode === 'phone' ? DEFAULT_MIXED_VIEW_PHONE_COLUMNS : DEFAULT_MIXED_VIEW_RADIO_COLUMNS
      const raw = columns ?? fallback
      const clamped = Math.min(MIXED_VIEW_COLUMNS_MAX, Math.max(MIXED_VIEW_COLUMNS_MIN, Math.floor(raw)))
      if (mode === 'phone') next.mixed_view_phone_columns = clamped
      else next.mixed_view_radio_columns = clamped
      return next
    })
  }, [mutateTabbed])

  const requestProfileTypeChange = useCallback(
    (type: 'Tabbed' | 'Geo') => {
      if (type === profile.type) return
      setPendingTypeSwitch(type)
    },
    [profile.type]
  )

  const confirmProfileTypeSwitch = useCallback(() => {
    if (pendingTypeSwitch == null) return
    const id = profile.id
    if (pendingTypeSwitch === 'Geo') {
      replaceProfile({ ...createDefaultGeoProfile(), id })
    } else {
      replaceProfile({ ...createDefaultProfile(), id })
    }
    setSelectedTabIndex(0)
    setSelectedKeyIndices([])
    setSubpagePath([])
    setPendingTypeSwitch(null)
  }, [pendingTypeSwitch, profile.id, replaceProfile])

  const setTabLabelLine = useCallback(
    (tabIndex: number, lineIndex: number, value: string) => {
      mutateTabbed((p) => ({
        ...p,
        tabs: p.tabs.map((t, i) => {
          if (i !== tabIndex) return t
          const newLabel = [...t.label]
          while (newLabel.length <= lineIndex) newLabel.push('')
          newLabel[lineIndex] = value
          return { ...t, label: newLabel.slice(0, 3) }
        }),
      }))
    },
    [mutateTabbed]
  )

  const updateKeyAtPath = useCallback(
    (path: SubpagePath, keyIndex: number, updater: (k: DirectAccessKey) => DirectAccessKey) => {
      mutateTabbed((p) => {
        const tab = p.tabs[selectedTabIndex]
        if (!tab) return p
        const apply = (page: DirectAccessPage, pathIdx: number): DirectAccessPage => {
          const keys = page.keys ?? []
          if (pathIdx === path.length) {
            const nextKeys = [...keys]
            if (keyIndex >= 0 && keyIndex < nextKeys.length) {
              nextKeys[keyIndex] = updater(nextKeys[keyIndex])
            }
            return { ...page, keys: nextKeys }
          }
          const ki = path[pathIdx]
          const nextKeys = [...keys]
          if (ki >= 0 && ki < nextKeys.length && nextKeys[ki].page) {
            nextKeys[ki] = { ...nextKeys[ki], page: apply(nextKeys[ki].page!, pathIdx + 1) }
          }
          return { ...page, keys: nextKeys }
        }
        return {
          ...p,
          tabs: p.tabs.map((t, i) =>
            i === selectedTabIndex ? { ...t, page: apply(t.page, 0) } : t
          ),
        }
      })
    },
    [selectedTabIndex, mutateTabbed]
  )

  const mutatePageAtPath = useCallback(
    (path: SubpagePath, mutate: (page: DirectAccessPage) => DirectAccessPage) => {
      mutateTabbed((p) => {
        const tab = p.tabs[selectedTabIndex]
        if (!tab) return p
        const apply = (page: DirectAccessPage, pathIdx: number): DirectAccessPage => {
          const keys = page.keys ?? []
          if (pathIdx === path.length) return mutate(page)
          const ki = path[pathIdx]
          const nextKeys = [...keys]
          if (ki >= 0 && ki < nextKeys.length && nextKeys[ki].page) {
            nextKeys[ki] = { ...nextKeys[ki], page: apply(nextKeys[ki].page!, pathIdx + 1) }
          }
          return { ...page, keys: nextKeys }
        }
        return {
          ...p,
          tabs: p.tabs.map((t, i) =>
            i === selectedTabIndex ? { ...t, page: apply(t.page, 0) } : t
          ),
        }
      })
    },
    [selectedTabIndex, mutateTabbed]
  )

  /** Set rows on the current page (at subpagePath). Use this for the Rows input so it affects the visible grid. */
  const setCurrentPageRows = useCallback(
    (rows: number) => {
      const n = Math.max(1, Math.floor(rows))
      const oldRows = currentRows
      mutatePageAtPath(subpagePath, (page) => {
        const fromRows = Math.max(1, page.rows ?? 4)
        if (page.client_page != null || n === fromRows) {
          return { ...page, rows: n }
        }
        const keys = page.keys ?? []
        if (n > fromRows) {
          return { ...page, rows: n, keys: expandKeysForMoreRows(keys, fromRows, n) }
        }
        if (removedRowsAreBlank(keys, fromRows, n)) {
          return { ...page, rows: n, keys: shrinkKeysForFewerRows(keys, fromRows, n) }
        }
        return { ...page, rows: n }
      })
      if (n !== oldRows) {
        const keys = currentKeys
        const shouldRemap =
          n > oldRows || removedRowsAreBlank(keys, oldRows, n)
        if (shouldRemap) {
          setSelectedKeyIndices((prev) =>
            prev
              .map((i) => remapKeyIndexForRowChange(i, oldRows, n))
              .filter((i): i is number => i != null)
          )
        }
      }
    },
    [mutatePageAtPath, subpagePath, currentRows, currentKeys]
  )

  const addTab = useCallback(() => {
    if (!tabbedProfile) return
    mutateTabbed((p) => ({
      ...p,
      tabs: [...p.tabs, { label: [`Tab ${p.tabs.length + 1}`], page: { rows: 4, keys: [] } }],
    }))
    setSelectedTabIndex(tabbedProfile.tabs.length)
    setSelectedKeyIndices([])
    setSubpagePath([])
  }, [mutateTabbed, tabbedProfile])

  const duplicateTab = useCallback(() => {
    if (!tabbedProfile) return
    const tab = tabbedProfile.tabs[selectedTabIndex]
    if (!tab) return
    const dup = JSON.parse(JSON.stringify(tab)) as typeof tab
    mutateTabbed((p) => {
      const tabs = [...p.tabs]
      tabs.splice(selectedTabIndex + 1, 0, dup)
      return { ...p, tabs }
    })
    setSelectedTabIndex(selectedTabIndex + 1)
    setSelectedKeyIndices([])
    setSubpagePath([])
  }, [mutateTabbed, tabbedProfile, selectedTabIndex])

  const removeTab = useCallback(() => {
    if (!tabbedProfile || tabbedProfile.tabs.length <= 1) return
    mutateTabbed((p) => ({ ...p, tabs: p.tabs.filter((_, i) => i !== selectedTabIndex) }))
    setSelectedTabIndex(Math.max(0, selectedTabIndex - 1))
    setSelectedKeyIndices([])
    setSubpagePath([])
  }, [mutateTabbed, tabbedProfile, selectedTabIndex])

  const moveTab = useCallback((from: number, to: number) => {
    if (!tabbedProfile || to < 0 || to >= tabbedProfile.tabs.length) return
    mutateTabbed((p) => {
      const tabs = [...p.tabs]
      const [removed] = tabs.splice(from, 1)
      tabs.splice(to, 0, removed)
      return { ...p, tabs }
    })
    setSelectedTabIndex(to)
  }, [mutateTabbed, tabbedProfile])

  const reorderTabs = useCallback((from: number, to: number) => {
    moveTab(from, to)
  }, [moveTab])

  const addKey = useCallback(() => {
    mutatePageAtPath(subpagePath, (page) => ({
      ...page,
      keys: [...(page.keys ?? []), { label: [] }],
    }))
    setSelectedKeyIndices([currentKeys.length])
  }, [mutatePageAtPath, subpagePath, currentKeys.length])

  const removeKey = useCallback(() => {
    if (selectedKeyIndices.length === 0) return
    mutatePageAtPath(subpagePath, (page) => ({
      ...page,
      keys: (page.keys ?? []).filter((_, i) => !selectedKeyIndices.includes(i)),
    }))
    setSelectedKeyIndices([])
  }, [mutatePageAtPath, subpagePath, selectedKeyIndices])

  const clearKeys = useCallback(() => {
    if (selectedKeyIndices.length === 0) return
    const selSet = new Set(selectedKeyIndices)
    mutatePageAtPath(subpagePath, (page) => ({
      ...page,
      keys: (page.keys ?? []).map((k, i) =>
        selSet.has(i)
          ? {
              ...k,
              label: [],
              color: undefined,
              station_id: undefined,
              station_ids: undefined,
            }
          : k
      ),
    }))
  }, [mutatePageAtPath, subpagePath, selectedKeyIndices])

  const moveKey = useCallback(
    (from: number, to: number, swap = false) => {
      if (to < 0 || (swap ? to >= currentKeys.length : to > currentKeys.length)) return
      mutatePageAtPath(subpagePath, (page) => {
        const keys = page.keys ?? []
        const nextKeys = [...keys]
        if (swap) {
          ;[nextKeys[from], nextKeys[to]] = [nextKeys[to], nextKeys[from]]
        } else {
          const [removed] = nextKeys.splice(from, 1)
          nextKeys.splice(to, 0, removed)
        }
        return { ...page, keys: nextKeys }
      })
      setSelectedKeyIndices([to])
    },
    [mutatePageAtPath, subpagePath, currentKeys.length]
  )

  const swapSelectedKeys = useCallback(() => {
    if (selectedKeyIndices.length !== 2) return
    const [a, b] = [...selectedKeyIndices].sort((x, y) => x - y)
    mutatePageAtPath(subpagePath, (page) => {
      const keys = [...(page.keys ?? [])]
      ;[keys[a], keys[b]] = [keys[b], keys[a]]
      return { ...page, keys }
    })
  }, [selectedKeyIndices, mutatePageAtPath, subpagePath])

  const moveSelectedKeys = useCallback(
    (direction: 'up' | 'down' | 'left' | 'right') => {
      const sorted = [...selectedKeyIndices].sort((a, b) => a - b)
      if (sorted.length === 0) return
      if (direction === 'left' || direction === 'right') {
        const rows = currentRows
        if (direction === 'left') {
          if (Math.min(...sorted) < rows) return
          if (sorted.length === 1) {
            moveKey(sorted[0], sorted[0] - rows, true)
          } else {
            const keys = [...currentKeys]
            for (const i of sorted) {
              ;[keys[i], keys[i - rows]] = [keys[i - rows], keys[i]]
            }
            mutatePageAtPath(subpagePath, (page) => ({ ...page, keys }))
            setSelectedKeyIndices(sorted.map((i) => i - rows))
          }
        } else {
          if (Math.max(...sorted) + rows >= currentKeys.length) return
          if (sorted.length === 1) {
            moveKey(sorted[0], sorted[0] + rows, true)
          } else {
            const keys = [...currentKeys]
            for (const i of [...sorted].sort((a, b) => b - a)) {
              ;[keys[i], keys[i + rows]] = [keys[i + rows], keys[i]]
            }
            mutatePageAtPath(subpagePath, (page) => ({ ...page, keys }))
            setSelectedKeyIndices(sorted.map((i) => i + rows))
          }
        }
        return
      }
      if (sorted.length === 1) {
        if (direction === 'up' && sorted[0] > 0) moveKey(sorted[0], sorted[0] - 1)
        else if (direction === 'down' && sorted[0] < currentKeys.length - 1) moveKey(sorted[0], sorted[0] + 1)
        return
      }
      const keys = currentKeys
      const min = sorted[0]!
      const max = sorted[sorted.length - 1]!
      if (direction === 'up' && min > 0) {
        const nextKeys = [...keys]
        for (const i of sorted) {
          ;[nextKeys[i - 1], nextKeys[i]] = [nextKeys[i], nextKeys[i - 1]]
        }
        mutatePageAtPath(subpagePath, (page) => ({ ...page, keys: nextKeys }))
        setSelectedKeyIndices(sorted.map((i) => i - 1))
      } else if (direction === 'down' && max < keys.length - 1) {
        const nextKeys = [...keys]
        for (const i of [...sorted].sort((a, b) => b - a)) {
          ;[nextKeys[i], nextKeys[i + 1]] = [nextKeys[i + 1], nextKeys[i]]
        }
        mutatePageAtPath(subpagePath, (page) => ({ ...page, keys: nextKeys }))
        setSelectedKeyIndices(sorted.map((i) => i + 1))
      }
    },
    [selectedKeyIndices, currentKeys, currentRows, mutatePageAtPath, subpagePath, moveKey]
  )

  const copyKeys = useCallback(() => {
    if (selectedKeyIndices.length === 0) return
    const keys = selectedKeyIndices
      .sort((a, b) => a - b)
      .map((i) => currentKeys[i])
      .filter(Boolean)
    if (keys.length > 0) keyClipboardRef.current = { keys: JSON.parse(JSON.stringify(keys)), cut: false }
  }, [selectedKeyIndices, currentKeys])

  const cutKeys = useCallback(() => {
    if (selectedKeyIndices.length === 0) return
    const keys = selectedKeyIndices
      .sort((a, b) => a - b)
      .map((i) => currentKeys[i])
      .filter(Boolean)
    if (keys.length > 0) {
      keyClipboardRef.current = { keys: JSON.parse(JSON.stringify(keys)), cut: true }
      mutatePageAtPath(subpagePath, (page) => ({
        ...page,
        keys: (page.keys ?? []).filter((_, i) => !selectedKeyIndices.includes(i)),
      }))
      setSelectedKeyIndices([])
    }
  }, [selectedKeyIndices, currentKeys, mutatePageAtPath, subpagePath])

  const pasteKeys = useCallback(() => {
    const clip = keyClipboardRef.current
    if (!clip || clip.keys.length === 0) return
    const insertAt = selectedKeyIndices.length > 0 ? Math.max(...selectedKeyIndices) + 1 : currentKeys.length
    mutatePageAtPath(subpagePath, (page) => {
      const keys = page.keys ?? []
      const nextKeys = [...keys.slice(0, insertAt), ...clip.keys, ...keys.slice(insertAt)]
      return { ...page, keys: nextKeys }
    })
    setSelectedKeyIndices(clip.keys.map((_, i) => insertAt + i))
    if (clip.cut) keyClipboardRef.current = null
  }, [selectedKeyIndices, currentKeys.length, mutatePageAtPath, subpagePath])

  const reorderKeys = useCallback(
    (from: number, to: number) => {
      moveKey(from, to)
    },
    [moveKey]
  )

  const applyLoadedProfile = useCallback(
    (data: unknown) => {
      const result = validateProfile(data)
      if (result.ok) {
        replaceProfile(normalizeProfile(result.profile))
        setSelectedTabIndex(0)
        setSelectedKeyIndices([])
        setSubpagePath([])
        setLoadError(null)
        return true
      }
      setLoadError(result.errors.map((err) => `${err.path}: ${err.message}`).join('; '))
      return false
    },
    [replaceProfile]
  )

  const handleLoad = useCallback(() => {
    fileInputRef.current?.click()
  }, [])

  const handleLoadFromDataset = useCallback(() => {
    setDatasetLoadError(null)
    setShowLoadFromDataset(true)
  }, [])

  const handleDatasetProfileLoad = useCallback(
    async (ref: ProfileRef) => {
      if (datasetLoading) return
      setDatasetLoadError(null)
      setDatasetLoading(true)
      try {
        const data = await fetchProfileJson(ref)
        if (applyLoadedProfile(data)) {
          setShowLoadFromDataset(false)
        } else {
          setDatasetLoadError('Profile failed validation (see error above).')
        }
      } catch (err) {
        setDatasetLoadError(err instanceof Error ? err.message : String(err))
      } finally {
        setDatasetLoading(false)
      }
    },
    [applyLoadedProfile, datasetLoading]
  )

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      e.target.value = ''
      if (!file) return
      setLoadError(null)
      const reader = new FileReader()
      reader.onload = () => {
        try {
          const text = reader.result as string
          const data = JSON.parse(text) as unknown
          applyLoadedProfile(data)
        } catch (err) {
          setLoadError(err instanceof Error ? err.message : 'Invalid JSON')
        }
      }
      reader.readAsText(file)
    },
    [applyLoadedProfile]
  )

  const downloadProfile = useCallback(
    async (filename: string) => {
      const json = await serializeProfile(profile)
      const blob = new Blob([json], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename.endsWith('.json') ? filename : `${filename}.json`
      a.click()
      URL.revokeObjectURL(url)
    },
    [profile]
  )

  const handleSaveAs = useCallback(() => {
    const name = window.prompt('Filename', `${profile.id}.json`)?.trim()
    if (name) void downloadProfile(name)
  }, [downloadProfile, profile.id])

  const applyNewProfile = useCallback(() => {
    replaceProfile(newProfileType === 'Geo' ? createDefaultGeoProfile() : createDefaultProfile())
    setSelectedTabIndex(0)
    setSelectedKeyIndices([])
    setSubpagePath([])
    setLoadError(null)
    setShowNewProfileConfirm(false)
  }, [newProfileType, replaceProfile])

  const newProfile = useCallback(() => {
    setNewProfileType(profile.type)
    setShowNewProfileConfirm(true)
  }, [profile.type])

  const handleNewProfileSaveAndNew = useCallback(async () => {
    setShowNewProfileConfirm(false)
    await downloadProfile(`${profile.id}.json`)
    applyNewProfile()
  }, [downloadProfile, profile.id, applyNewProfile])

  const handleNewProfileDiscard = useCallback(() => {
    setShowNewProfileConfirm(false)
    applyNewProfile()
  }, [applyNewProfile])

  const goBackToPath = useCallback((path: SubpagePath) => {
    setSubpagePath(path)
    setSelectedKeyIndices([])
  }, [])

  const goToSubpage = useCallback((keyIndex: number) => {
    setSubpagePath((path) => [...path, keyIndex])
    setSelectedKeyIndices([])
  }, [])

  useEffect(() => {
    if (!tabbedProfile) return
    const handler = (e: KeyboardEvent) => {
      const target = e.target as Node
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return
      if (selectedKeyIndices.length === 0 || isClientPage) return
      if (e.ctrlKey && e.key === 'c') {
        e.preventDefault()
        copyKeys()
      } else if (e.ctrlKey && e.key === 'x') {
        e.preventDefault()
        cutKeys()
      } else if (e.ctrlKey && e.key === 'v') {
        e.preventDefault()
        pasteKeys()
      } else if (e.key === 'Enter') {
        const primary = selectedKeyIndices[0]
        if (primary != null) {
          const key = currentKeys[primary]
          if (key?.page != null) {
            e.preventDefault()
            goToSubpage(primary)
          }
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        moveSelectedKeys('up')
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        moveSelectedKeys('down')
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        if (selectedKeyIndices.length > 0 && Math.min(...selectedKeyIndices) >= currentRows) {
          moveSelectedKeys('left')
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        if (selectedKeyIndices.length > 0 && Math.max(...selectedKeyIndices) + currentRows < currentKeys.length) {
          moveSelectedKeys('right')
        }
      } else if (e.key === 'c' || e.key === 'C') {
        if (!e.ctrlKey) {
          e.preventDefault()
          clearKeys()
        }
      } else if (e.key === 'Delete') {
        e.preventDefault()
        removeKey()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [tabbedProfile, selectedKeyIndices, currentKeys, currentRows, isClientPage, moveKey, moveSelectedKeys, goToSubpage, removeKey, clearKeys, copyKeys, cutKeys, pasteKeys])

  const handleSelectKey = useCallback((index: number, addToSelection: boolean, rangeSelect: boolean) => {
    if (rangeSelect && selectedKeyIndices.length > 0) {
      const anchor = selectedKeyIndices[0]!
      const start = Math.min(anchor, index)
      const end = Math.max(anchor, index)
      const indices = Array.from({ length: end - start + 1 }, (_, i) => start + i)
      setSelectedKeyIndices(indices)
    } else if (addToSelection) {
      setSelectedKeyIndices((prev) =>
        prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index].sort((a, b) => a - b)
      )
    } else {
      setSelectedKeyIndices([index])
    }
  }, [selectedKeyIndices])

  const handleDoubleClickKey = useCallback(
    (index: number) => {
      const key = currentKeys[index]
      if (key?.page != null) {
        goToSubpage(index)
      } else {
        setSelectedKeyIndices([index])
        setTimeout(() => stationIdInputRef.current?.focus(), 50)
      }
    },
    [currentKeys, goToSubpage]
  )

  const primaryKeyIndex = selectedKeyIndices.length > 0 ? selectedKeyIndices[0]! : null
  const selectedKey = primaryKeyIndex != null ? currentKeys[primaryKeyIndex] ?? null : null

  return (
    <div className="app">
      <Header
        profileId={profile.id}
        onProfileIdChange={setProfileId}
        profileType={profile.type}
        onProfileTypeChange={requestProfileTypeChange}
        view={tabbedProfile?.view ?? DEFAULT_VIEW_MODE}
        onViewChange={setProfileView}
        mixedViewWidthMode={
          tabbedProfile?.mixed_view_phone_columns != null
            ? 'phone'
            : tabbedProfile?.mixed_view_radio_columns != null
              ? 'radio'
              : 'default'
        }
        mixedViewColumns={
          tabbedProfile?.mixed_view_phone_columns ??
          tabbedProfile?.mixed_view_radio_columns ??
          DEFAULT_MIXED_VIEW_PHONE_COLUMNS
        }
        onMixedViewWidthChange={setMixedViewWidth}
        onNew={newProfile}
        onLoad={handleLoad}
        onLoadFromDataset={handleLoadFromDataset}
        onSaveAs={handleSaveAs}
        fileInputRef={fileInputRef}
        onFileChange={handleFileChange}
      />
      {loadError && (
        <div className="load-error" role="alert">
          {loadError}
        </div>
      )}
      {showLoadFromDataset && (
        <LoadFromDatasetModal
          onLoad={handleDatasetProfileLoad}
          onCancel={() => {
            if (datasetLoading) return
            setShowLoadFromDataset(false)
            setDatasetLoadError(null)
          }}
          loading={datasetLoading}
          error={datasetLoadError}
        />
      )}
      {showNewProfileConfirm && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="new-profile-dialog-title">
          <div className="modal">
            <h2 id="new-profile-dialog-title">Create new profile?</h2>
            <p>Save the current profile first or discard changes?</p>
            <label>
              New profile type
              <select
                value={newProfileType}
                onChange={(e) => setNewProfileType(e.target.value as 'Tabbed' | 'Geo')}
              >
                <option value="Geo">Geo</option>
                <option value="Tabbed">Tabbed</option>
              </select>
            </label>
            <div className="modal-actions">
              <button type="button" onClick={handleNewProfileSaveAndNew}>
                Save & new
              </button>
              <button type="button" onClick={handleNewProfileDiscard}>
                New (discard)
              </button>
              <button type="button" onClick={() => setShowNewProfileConfirm(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      {pendingTypeSwitch != null && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="type-switch-title">
          <div className="modal">
            <h2 id="type-switch-title">Switch to {pendingTypeSwitch} profile?</h2>
            <p>
              Changing type replaces the current layout with a blank {pendingTypeSwitch} profile
              (profile ID is kept). This cannot be undone as a conversion.
            </p>
            <div className="modal-actions">
              <button type="button" onClick={confirmProfileTypeSwitch}>
                Switch
              </button>
              <button type="button" onClick={() => setPendingTypeSwitch(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      {geoProfile != null ? (
        <GeoProfileEditor
          profile={geoProfile}
          mutateProfile={mutateGeo}
          undo={undo}
          redo={redo}
          canUndo={canUndo}
          canRedo={canRedo}
          stations={stations}
          stationIdsLoadError={stationIdsLoadError}
          stationIdsLoading={stationIdsLoading}
          onLoadStations={loadStationsFromGitHub}
        />
      ) : tabbedProfile != null ? (
      <main className="main-content">
        <section className="tab-editor">
          <h3>Tab</h3>
          <label>
            Label line 1
            <input
              type="text"
              value={tabbedProfile.tabs[selectedTabIndex]?.label[0] ?? ''}
              onChange={(e) => setTabLabelLine(selectedTabIndex, 0, e.target.value)}
              placeholder="First line"
            />
          </label>
          <label>
            Label line 2
            <input
              type="text"
              value={tabbedProfile.tabs[selectedTabIndex]?.label[1] ?? ''}
              onChange={(e) => setTabLabelLine(selectedTabIndex, 1, e.target.value)}
              placeholder="Second line (optional)"
            />
          </label>
          <label>
            Label line 3
            <input
              type="text"
              value={tabbedProfile.tabs[selectedTabIndex]?.label[2] ?? ''}
              onChange={(e) => setTabLabelLine(selectedTabIndex, 2, e.target.value)}
              placeholder="Third line (optional)"
            />
          </label>
          <label>
            Rows
            <input
              type="number"
              min={1}
              value={currentRows}
              onChange={(e) => setCurrentPageRows(parseInt(e.target.value, 10) || 1)}
            />
          </label>
        </section>
        <section className="grid-area">
          <KeyGrid
            keys={currentKeys}
            rows={currentRows}
            selectedKeyIndices={selectedKeyIndices}
            onSelectKey={handleSelectKey}
            onDoubleClickKey={handleDoubleClickKey}
            onReorderKeys={reorderKeys}
            onMoveSelectedKeys={moveSelectedKeys}
            onAddKey={addKey}
            onRemoveKey={removeKey}
            onSwapKeys={selectedKeyIndices.length === 2 ? swapSelectedKeys : undefined}
            onCopyKeys={copyKeys}
            onCutKeys={cutKeys}
            onPasteKeys={pasteKeys}
            breadcrumbItems={getBreadcrumbItems(tabbedProfile, selectedTabIndex, subpagePath)}
            onBackToPath={goBackToPath}
            isClientPage={isClientPage}
            stations={stations}
            tabBarSlot={
              <TabBar
                tabs={tabbedProfile.tabs}
                selectedIndex={selectedTabIndex}
                onSelectTab={setSelectedTabIndex}
                onReorderTabs={reorderTabs}
                onAddTab={addTab}
                onDuplicateTab={duplicateTab}
                onRemoveTab={removeTab}
              />
            }
          />
        </section>
        <aside className="main-sidebar">
          <div className="undo-redo-bar">
            <button type="button" onClick={undo} disabled={!canUndo} className="undo-redo-btn" title="Undo (Ctrl+Z)" aria-label="Undo">
              <IconUndo />
            </button>
            <button type="button" onClick={redo} disabled={!canRedo} className="undo-redo-btn" title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
              <IconRedo />
            </button>
          </div>
          <div className="key-editor-wrap">
            <KeyEditor
              keyData={selectedKey}
              keyIndex={primaryKeyIndex}
              selectedCount={selectedKeyIndices.length}
              stationIdInputRef={stationIdInputRef}
              stations={stations}
              stationIdsLoadError={stationIdsLoadError}
              stationIdsLoading={stationIdsLoading}
              onLoadStations={loadStationsFromGitHub}
              onUpdateKey={(updater) => {
                if (primaryKeyIndex == null) return
                updateKeyAtPath(subpagePath, primaryKeyIndex, updater)
              }}
              onClearKeys={clearKeys}
              onRemoveKey={removeKey}
              onGoToSubpage={primaryKeyIndex != null ? () => goToSubpage(primaryKeyIndex) : undefined}
              onRemoveSubpage={
                selectedKey?.page != null
                  ? () => {
                      if (primaryKeyIndex == null) return
                      updateKeyAtPath(subpagePath, primaryKeyIndex, (k) => ({ ...k, page: undefined }))
                      setSelectedKeyIndices([])
                    }
                  : undefined
              }
              hasSubpage={selectedKey?.page != null}
            />
          </div>
        </aside>
      </main>
      ) : null}
    </div>
  )
}
