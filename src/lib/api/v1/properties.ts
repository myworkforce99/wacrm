import type { SupabaseClient } from '@supabase/supabase-js';
import type { Property, PropertyMediaItem } from '@/types';

export const PROPERTY_SELECT = '*';

export class PropertyError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'PropertyError';
    this.status = status;
  }
}

export function serializeProperty(row: Record<string, unknown>): Property {
  return {
    id: row.id as string,
    account_id: row.account_id as string,
    title: row.title as string,
    location: (row.location as string | null) ?? undefined,
    price: (row.price as number | null) ?? undefined,
    property_type: (row.property_type as string | null) ?? undefined,
    bedrooms: (row.bedrooms as number | null) ?? undefined,
    tags: (row.tags as string[] | null) ?? undefined,
    configuration: (row.configuration as string | null) ?? undefined,
    builder_name: (row.builder_name as string | null) ?? undefined,
    project_name: (row.project_name as string | null) ?? undefined,
    rera_id: (row.rera_id as string | null) ?? undefined,
    possession_status:
      (row.possession_status as
        'ready_to_move' | 'under_construction' | 'nearing_possession' | null) ??
      undefined,
    possession_date: (row.possession_date as string | null) ?? undefined,
    carpet_area: (row.carpet_area as number | null) ?? undefined,
    facing: (row.facing as string | null) ?? undefined,
    maps_url: (row.maps_url as string | null) ?? undefined,
    listing_status:
      (row.listing_status as 'available' | 'reserved' | 'sold' | null) ??
      'available',
    units_total: (row.units_total as number | null) ?? undefined,
    units_available: (row.units_available as number | null) ?? undefined,
    commission_pct: (row.commission_pct as number | null) ?? undefined,
    images: Array.isArray(row.images)
      ? (row.images as PropertyMediaItem[])
      : undefined,
    documents: Array.isArray(row.documents)
      ? (row.documents as PropertyMediaItem[])
      : undefined,
    created_at: row.created_at as string,
    updated_at: row.updated_at as string,
  };
}

export async function getPropertyById(
  db: SupabaseClient,
  accountId: string,
  propertyId: string
): Promise<Property | null> {
  const { data, error } = await db
    .from('properties')
    .select(PROPERTY_SELECT)
    .eq('id', propertyId)
    .eq('account_id', accountId)
    .maybeSingle();
  if (error || !data) return null;
  return serializeProperty(data as Record<string, unknown>);
}
