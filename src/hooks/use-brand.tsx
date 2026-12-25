'use client';

import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from 'react';
import { DEFAULT_BRAND_CONFIG, type BrandConfig } from '@/lib/brand';

interface BrandContextValue {
  brand: BrandConfig;
  setBrand: (next: BrandConfig) => void;
  refreshBrand: () => Promise<void>;
}

const BrandContext = createContext<BrandContextValue>({
  brand: DEFAULT_BRAND_CONFIG,
  setBrand: () => {},
  refreshBrand: async () => {},
});

export function BrandProvider({
  initialBranding,
  children,
}: {
  initialBranding?: BrandConfig;
  children: ReactNode;
}) {
  const [brand, setBrand] = useState<BrandConfig>(
    initialBranding ?? DEFAULT_BRAND_CONFIG
  );

  const refreshBrand = useCallback(async () => {
    try {
      const res = await fetch('/api/platform/status', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { branding?: BrandConfig };
      if (data?.branding) {
        setBrand(data.branding);
      }
    } catch {
      // Non-fatal
    }
  }, []);

  return (
    <BrandContext.Provider value={{ brand, setBrand, refreshBrand }}>
      {children}
    </BrandContext.Provider>
  );
}

export function useBrand(): BrandConfig {
  return useContext(BrandContext).brand;
}

export function useBrandActions() {
  const ctx = useContext(BrandContext);
  return { setBrand: ctx.setBrand, refreshBrand: ctx.refreshBrand };
}
