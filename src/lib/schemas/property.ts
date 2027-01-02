import { z } from 'zod';

export const PropertyTypeEnum = z.enum([
  'Apartment',
  'Villa',
  'Plot',
  'Commercial',
  'Penthouse',
  'Builder Floor',
]);

export const PossessionStatusEnum = z.enum([
  'ready_to_move',
  'under_construction',
  'nearing_possession',
]);

export const PropertyListingStatusEnum = z.enum([
  'available',
  'reserved',
  'sold',
]);

function isSafeHttpUrl(val: string): boolean {
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Canonical compass-facing directions for property listings.
 * Matches the UI options in property-form-modal.tsx.
 * DB column `properties.facing` is plain TEXT — no DB-level CHECK constraint.
 */
export const FacingDirectionEnum = z.enum([
  'East',
  'North',
  'North-East',
  'West',
  'South',
  'North-West',
  'South-East',
  'South-West',
]);

export type FacingDirection = z.infer<typeof FacingDirectionEnum>;

export const FACING_DIRECTIONS = FacingDirectionEnum.options;

export const PropertyMediaItemSchema = z.object({
  url: z.string().url(),
  path: z.string().min(1),
  name: z.string().min(1),
  size: z.number().nonnegative().optional(),
});

export function syncPropertyListingAvailability(args: {
  listing_status?: 'available' | 'reserved' | 'sold' | null;
  units_total?: number | null;
  units_available?: number | null;
}): {
  listing_status: 'available' | 'reserved' | 'sold';
  units_total: number | null | undefined;
  units_available: number | null | undefined;
} {
  let listingStatus = args.listing_status ?? 'available';
  let unitsAvailable = args.units_available;
  const unitsTotal = args.units_total;

  if (typeof unitsAvailable === 'number' && unitsAvailable === 0) {
    listingStatus = 'sold';
  } else if (listingStatus === 'sold') {
    unitsAvailable = 0;
  }

  return {
    listing_status: listingStatus,
    units_total: unitsTotal,
    units_available: unitsAvailable,
  };
}

export const PropertyBaseSchema = z.object({
  title: z
    .string({
      required_error: "'title' is required",
      invalid_type_error: "'title' must be a string",
    })
    .trim()
    .min(1, "'title' is required")
    .max(200, 'Title cannot exceed 200 characters'),
  location: z.string().trim().nullable().optional(),
  price: z
    .number({ invalid_type_error: 'Price must be a number' })
    .nonnegative('Price cannot be negative')
    .nullable()
    .optional(),
  property_type: PropertyTypeEnum.nullable().optional(),
  bedrooms: z
    .number({ invalid_type_error: 'Bedrooms must be a number' })
    .int('Bedrooms must be an integer')
    .min(0, 'Bedrooms cannot be negative')
    .max(20, 'Bedrooms cannot exceed 20')
    .nullable()
    .optional(),
  tags: z.array(z.string()).nullable().optional(),
  configuration: z.string().nullable().optional(),
  builder_name: z.string().nullable().optional(),
  project_name: z.string().nullable().optional(),
  rera_id: z.string().nullable().optional(),
  possession_status: PossessionStatusEnum.nullable().optional(),
  /**
   * Date-only ISO string (YYYY-MM-DD). DB column type is DATE, not TIMESTAMPTZ.
   */
  possession_date: z
    .string()
    .regex(
      /^\d{4}-\d{2}-\d{2}$/,
      'possession_date must be a date string in YYYY-MM-DD format'
    )
    .nullable()
    .optional()
    .or(z.literal('').transform(() => null)),
  carpet_area: z
    .number({ invalid_type_error: 'Carpet area must be a number' })
    .positive('Carpet area must be positive')
    .nullable()
    .optional(),
  facing: FacingDirectionEnum.nullable().optional(),
  maps_url: z
    .string()
    .trim()
    .refine((v) => !v || isSafeHttpUrl(v), {
      message: 'maps_url must be a valid http(s) URL',
    })
    .nullable()
    .optional()
    .or(z.literal('').transform(() => null)),
  listing_status: PropertyListingStatusEnum.optional(),
  units_total: z
    .number({ invalid_type_error: 'Total units must be a number' })
    .int()
    .nonnegative()
    .nullable()
    .optional(),
  units_available: z
    .number({ invalid_type_error: 'Available units must be a number' })
    .int()
    .nonnegative()
    .nullable()
    .optional(),
  commission_pct: z
    .number({ invalid_type_error: 'Commission percentage must be a number' })
    .min(0)
    .max(100)
    .nullable()
    .optional(),
  images: z.array(PropertyMediaItemSchema).nullable().optional(),
  documents: z.array(PropertyMediaItemSchema).nullable().optional(),
});

export const PropertyInputSchema = PropertyBaseSchema.superRefine(
  (val, ctx) => {
    if (
      typeof val.units_available === 'number' &&
      typeof val.units_total === 'number' &&
      val.units_available > val.units_total
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['units_available'],
        message: 'Available units cannot exceed total units',
      });
    }
  }
);

export const PropertyPatchSchema = PropertyBaseSchema.partial().superRefine(
  (val, ctx) => {
    if (
      typeof val.units_available === 'number' &&
      typeof val.units_total === 'number' &&
      val.units_available > val.units_total
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['units_available'],
        message: 'Available units cannot exceed total units',
      });
    }
  }
);

export type PropertyType = z.infer<typeof PropertyTypeEnum>;
export type PossessionStatus = z.infer<typeof PossessionStatusEnum>;
export type PropertyListingStatusType = z.infer<
  typeof PropertyListingStatusEnum
>;
export type PropertyInput = z.infer<typeof PropertyInputSchema>;
export type PropertyPatch = z.infer<typeof PropertyPatchSchema>;

export const PropertyFormSchema = z
  .object({
    title: z
      .string({ required_error: 'Title is required' })
      .trim()
      .min(1, 'Title is required')
      .max(200, 'Title cannot exceed 200 characters'),
    project_name: z.string().trim().optional(),
    builder_name: z.string().trim().optional(),
    location: z.string().trim().optional(),
    property_type: PropertyTypeEnum.optional(),
    configuration: z.string().optional(),
    bedrooms: z.string().optional(),
    carpet_area: z.string().trim().optional(),
    facing: FacingDirectionEnum.optional(),
    price_input: z.string().trim().optional(),
    rera_id: z.string().trim().optional(),
    possession_status: PossessionStatusEnum.optional(),
    possession_date: z.string().optional(),
    maps_url: z
      .string()
      .trim()
      .refine((v) => !v || isSafeHttpUrl(v), {
        message: 'Google Maps link must start with http:// or https://',
      })
      .optional(),
    listing_status: PropertyListingStatusEnum.optional(),
    units_total: z.string().trim().optional(),
    units_available: z.string().trim().optional(),
    commission_pct: z.string().trim().optional(),
  })
  .superRefine((val, ctx) => {
    const availStr = val.units_available?.trim();
    const totalStr = val.units_total?.trim();
    if (!availStr || !totalStr) return;
    const avail = Number.parseInt(availStr, 10);
    const total = Number.parseInt(totalStr, 10);
    if (Number.isFinite(avail) && Number.isFinite(total) && avail > total) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['units_available'],
        message: 'Available units cannot exceed total units',
      });
    }
  });

export type PropertyFormValues = z.infer<typeof PropertyFormSchema>;
