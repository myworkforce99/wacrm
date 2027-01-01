'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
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

/**
 * Locks the active illustration library to the Current Chat SVGs (`'chat'`)
 * set while preserving context compatibility and clearing any stale dev toggle
 * preference from localStorage.
 */
export function VisualSetProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    try {
      window.localStorage.removeItem(VISUAL_SET_STORAGE_KEY);
    } catch {
      // Ignore storage quota/privacy-mode errors
    }
  }, []);

  const setVisualSet = useCallback((_next: VisualSet) => {
    // Visual set switching disabled: Current Chat SVGs ('chat') is finalized.
  }, []);

  const toggleVisualSet = useCallback(() => {
    // Visual set switching disabled: Current Chat SVGs ('chat') is finalized.
  }, []);

  return (
    <VisualSetContext.Provider
      value={{
        visualSet: DEFAULT_VISUAL_SET,
        setVisualSet,
        toggleVisualSet,
      }}
    >
      {children}
    </VisualSetContext.Provider>
  );
}

export function useVisualSet(): VisualSetContextValue {
  return useContext(VisualSetContext);
}
