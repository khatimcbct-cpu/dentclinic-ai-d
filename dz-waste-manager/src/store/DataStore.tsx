import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DATA_VERSION, generateDemoData } from '../data/seed';
import type { Activity, CollectionKey, DemoState, ID, ItemOf, Settings } from '../types';

const STORAGE_KEY = 'dzwm-demo-data';

function loadState(): DemoState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoState;
      if (parsed.version === DATA_VERSION) return parsed;
    }
  } catch {
    /* corrupted storage → regenerate */
  }
  return generateDemoData();
}

export const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

type Patch<T> = Partial<T> | ((prev: T) => Partial<T>);

interface DataValue {
  state: DemoState;
  create: <K extends CollectionKey>(key: K, item: ItemOf<K>) => ItemOf<K>;
  update: <K extends CollectionKey>(key: K, id: ID, patch: Patch<ItemOf<K>>) => void;
  remove: <K extends CollectionKey>(key: K, id: ID) => void;
  /** Atomic multi-collection mutation (used by workflows) */
  mutate: (fn: (draft: DemoState) => DemoState) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  log: (a: Omit<Activity, 'id' | 'date'>) => void;
  resetDemo: () => void;
  lastSaved: Date | null;
}

const DataContext = createContext<DataValue | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DemoState>(loadState);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const timer = useRef<number | undefined>(undefined);

  // Persist to LocalStorage (debounced)
  useEffect(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        setLastSaved(new Date());
      } catch (e) {
        console.warn('LocalStorage indisponible ou plein', e);
      }
    }, 250);
    return () => window.clearTimeout(timer.current);
  }, [state]);

  const create = useCallback(<K extends CollectionKey>(key: K, item: ItemOf<K>) => {
    setState((s) => ({ ...s, [key]: [item, ...(s[key] as ItemOf<K>[])] }));
    return item;
  }, []);

  const update = useCallback(<K extends CollectionKey>(key: K, id: ID, patch: Patch<ItemOf<K>>) => {
    setState((s) => ({
      ...s,
      [key]: (s[key] as unknown as (ItemOf<K> & { id: ID })[]).map((it) => {
        if (it.id !== id) return it;
        const p = typeof patch === 'function' ? patch(it) : patch;
        return { ...(it as object), ...(p as object) };
      }),
    }));
  }, []);

  const remove = useCallback(<K extends CollectionKey>(key: K, id: ID) => {
    setState((s) => ({ ...s, [key]: (s[key] as unknown as (ItemOf<K> & { id: ID })[]).filter((it) => it.id !== id) }));
  }, []);

  const mutate = useCallback((fn: (draft: DemoState) => DemoState) => setState((s) => fn(s)), []);

  const updateSettings = useCallback((patch: Partial<Settings>) => setState((s) => ({ ...s, settings: { ...s.settings, ...patch } })), []);

  const log = useCallback((a: Omit<Activity, 'id' | 'date'>) => {
    setState((s) => ({ ...s, activities: [{ ...a, id: newId('act'), date: new Date().toISOString() }, ...s.activities].slice(0, 300) }));
  }, []);

  const resetDemo = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setState(generateDemoData());
  }, []);

  const value = useMemo(() => ({ state, create, update, remove, mutate, updateSettings, log, resetDemo, lastSaved }), [state, create, update, remove, mutate, updateSettings, log, resetDemo, lastSaved]);
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}

/** Id → entity lookup maps, memoized on the state */
export function useLookups() {
  const { state } = useData();
  return useMemo(() => {
    const map = <T extends { id: ID }>(arr: T[]) => new Map(arr.map((x) => [x.id, x]));
    return {
      zones: map(state.zones),
      vehicles: map(state.vehicles),
      employees: map(state.employees),
      teams: map(state.teams),
      containers: map(state.containers),
      operations: map(state.operations),
      facilities: map(state.facilities),
      organizations: map(state.organizations),
      receptions: map(state.receptions),
    };
  }, [state]);
}
