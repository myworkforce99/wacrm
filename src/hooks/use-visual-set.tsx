'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

export type VisualSet = 'chat' | 'external';

export const VISUAL_SET_STORAGE_KEY = 'wacrm.visualSet';
export const DEFAULT_VISUAL_SET: VisualSet = 'chat';

interface VisualSetContextValue {
  visualSet: VisualSet;
  setVisualSet: (next: VisualSet) => void;
  toggleVisualSet: () => void;
}

const VisualSetContext = createContext<VisualSetContextValue>({
  visualSet: DEFAULT_VISUAL_SET,
  setVisualSet: () => {},
  toggleVisualSet: () => {},
});

function readStoredVisualSet(): VisualSet {
  if (typeof window === 'undefined') return DEFAULT_VISUAL_SET;
  try {
    const raw = window.localStorage.getItem(VISUAL_SET_STORAGE_KEY);
    return raw === 'external' ? 'external' : 'chat';
  } catch {
    return DEFAULT_VISUAL_SET;
  }
}

/**
 * Provides a runtime toggle between the in-chat generated SVG/WebP set
 * (`'chat'`) and the externally generated SVG library from `temp_wacrm_svgs.js`
 * (`'external'`), persisted in localStorage so side-by-side testing survives navigation.
 */
export function VisualSetProvider({ children }: { children: ReactNode }) {
  const [visualSet, setVisualSetState] =
    useState<VisualSet>(DEFAULT_VISUAL_SET);

  useEffect(() => {
    const timer = setTimeout(() => {
      setVisualSetState(readStoredVisualSet());
    }, 0);
    const onStorage = (e: StorageEvent) => {
      if (e.key === VISUAL_SET_STORAGE_KEY) {
        setVisualSetState(e.newValue === 'external' ? 'external' : 'chat');
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setVisualSet = useCallback((next: VisualSet) => {
    setVisualSetState(next);
    try {
      window.localStorage.setItem(VISUAL_SET_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota/privacy-mode errors
    }
  }, []);

  const toggleVisualSet = useCallback(() => {
    setVisualSetState((prev) => {
      const next: VisualSet = prev === 'chat' ? 'external' : 'chat';
      try {
        window.localStorage.setItem(VISUAL_SET_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  return (
    <VisualSetContext.Provider
      value={{ visualSet, setVisualSet, toggleVisualSet }}
    >
      {children}
    </VisualSetContext.Provider>
  );
}

export function useVisualSet(): VisualSetContextValue {
  return useContext(VisualSetContext);
}
