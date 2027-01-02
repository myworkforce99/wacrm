'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { canManageMembers } from '@/lib/auth/roles';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import type { Property, PropertyMediaItem } from '@/types';
import {
  uploadAccountMedia,
  deleteAccountMedia,
  compressImageIfNeeded,
  MEDIA_MAX_BYTES,
  MEDIA_MAX_BYTES_BY_KIND,
} from '@/lib/storage/upload-media';
import {
  PropertyFormSchema,
  syncPropertyListingAvailability,
  type PropertyFormValues,
  type PropertyType,
  type PossessionStatus,
  type PropertyListingStatusType,
  type FacingDirection,
  FACING_DIRECTIONS,
} from '@/lib/schemas/property';
import { parseBudget } from '@/lib/contacts/parse-budget';
import { formatINR } from '@/lib/currency';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Loader2,
  Building,
  MapPin,
  IndianRupee,
  ShieldCheck,
  AlertTriangle,
  Plus,
  X,
  Calendar,
  Maximize,
  Compass,
  ImagePlus,
  FileText,
  Upload,
  Trash2,
  ExternalLink,
} from 'lucide-react';

interface PropertyFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  property?: Property | null;
  onSaved: (property: Property) => void;
}

import { PROPERTY_TYPES as CANONICAL_PROPERTY_TYPES } from '@/lib/constants/real-estate';

const PROPERTY_TYPES: PropertyType[] = [...CANONICAL_PROPERTY_TYPES];

const RESIDENTIAL_CONFIGURATIONS = [
  'Studio',
  '1BHK',
  '2BHK',
  '3BHK',
  '4BHK',
  '5+ BHK',
];

const SUGGESTED_AMENITIES = [
  'Swimming Pool',
  'Clubhouse',
  'Gym',
  'Gated Security',
  'Power Backup',
  'Vastu Compliant',
  'Corner Unit',
  'Metro Connectivity',
  'Covered Parking',
  'Children Play Area',
];

function normalizePropertyType(raw?: string | null): PropertyType {
  const lower = (raw || '').trim().toLowerCase();
  if (lower === 'villa') return 'Villa';
  if (lower === 'plot' || lower === 'land') return 'Plot';
  if (lower === 'commercial' || lower === 'office' || lower === 'retail')
    return 'Commercial';
  if (lower === 'penthouse') return 'Penthouse';
  if (lower === 'builder floor' || lower === 'builder_floor')
    return 'Builder Floor';
  return 'Apartment';
}

function normalizeFacingDirection(raw?: string | null): FacingDirection {
  const match = FACING_DIRECTIONS.find(
    (d) => d.toLowerCase() === (raw || '').trim().toLowerCase()
  );
  return match ?? 'East';
}

function parseLegacyPropertySpecs(property: Property): {
  config: string;
  bedrooms: string;
  carpetArea: string;
} {
  let cfg = property.configuration || '';
  let beds = property.bedrooms;
  let area = property.carpet_area;

  if (cfg.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(cfg) as {
        bedrooms?: number;
        area_sqft?: number;
      };
      if (beds == null && typeof parsed.bedrooms === 'number') {
        beds = parsed.bedrooms;
      }
      if (area == null && typeof parsed.area_sqft === 'number') {
        area = parsed.area_sqft;
      }
      cfg = '';
    } catch {
      // keep non-JSON string
    }
  }

  if (!cfg && typeof beds === 'number' && beds >= 0) {
    if (beds === 0) cfg = 'Studio';
    else if (beds >= 5) cfg = '5+ BHK';
    else cfg = `${beds}BHK`;
  }

  return {
    config: cfg || '2BHK',
    bedrooms: beds != null ? String(beds) : '2',
    carpetArea: area != null ? String(area) : '',
  };
}

const DEFAULT_FORM_VALUES: PropertyFormValues = {
  title: '',
  project_name: '',
  builder_name: '',
  location: '',
  property_type: 'Apartment',
  configuration: '2BHK',
  bedrooms: '2',
  carpet_area: '',
  facing: 'East',
  price_input: '',
  rera_id: '',
  possession_status: 'ready_to_move',
  possession_date: '',
  maps_url: '',
  listing_status: 'available',
  units_total: '',
  units_available: '',
  commission_pct: '',
};

export function PropertyFormModal({
  open,
  onOpenChange,
  property,
  onSaved,
}: PropertyFormModalProps) {
  const t = useTranslations('Properties.form');
  const supabase = createClient();
  const { accountId, accountRole } = useAuth();
  const isManager = accountRole ? canManageMembers(accountRole) : false;
  const isEdit = !!property;
  const queryClient = useQueryClient();

  const [tags, setTags] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState('');
  const [images, setImages] = useState<PropertyMediaItem[]>([]);
  const [documents, setDocuments] = useState<PropertyMediaItem[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [uploadingDocs, setUploadingDocs] = useState(false);
  const [saving, setSaving] = useState(false);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const newlyUploadedPathsRef = useRef<Set<string>>(new Set());
  const removedSavedPathsRef = useRef<Set<string>>(new Set());

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<PropertyFormValues>({
    resolver: zodResolver(PropertyFormSchema),
    defaultValues: DEFAULT_FORM_VALUES,
  });

  const propertyType = watch('property_type');
  const configuration = watch('configuration');
  const facing = watch('facing');
  const priceInput = watch('price_input');
  const reraId = watch('rera_id') || '';
  const possessionStatus = watch('possession_status');
  const listingStatus = watch('listing_status') || 'available';

  // Live parsed budget preview
  const parsedPrice = useMemo(() => {
    return parseBudget(priceInput || '');
  }, [priceInput]);

  const isNonBhkPropertyType =
    propertyType === 'Plot' || propertyType === 'Commercial';

  const availableConfigurations = useMemo(() => {
    const list = [...RESIDENTIAL_CONFIGURATIONS];
    if (
      configuration &&
      !list.includes(configuration) &&
      configuration !== 'Plot' &&
      configuration !== 'Commercial'
    ) {
      list.push(configuration);
    }
    return list;
  }, [configuration]);

  // Sync state with open/property
  useEffect(() => {
    if (!open) return;

    if (property) {
      const normalizedType = normalizePropertyType(property.property_type);
      const legacySpecs = parseLegacyPropertySpecs(property);
      reset({
        title: property.title || '',
        project_name: property.project_name || '',
        builder_name: property.builder_name || '',
        location: property.location || '',
        property_type: normalizedType,
        configuration:
          normalizedType === 'Plot' || normalizedType === 'Commercial'
            ? normalizedType
            : legacySpecs.config,
        bedrooms:
          normalizedType === 'Plot' || normalizedType === 'Commercial'
            ? ''
            : legacySpecs.bedrooms,
        carpet_area: legacySpecs.carpetArea,
        facing: normalizeFacingDirection(property.facing),
        price_input: property.price != null ? String(property.price) : '',
        rera_id: property.rera_id || '',
        possession_status:
          (property.possession_status as PossessionStatus) || 'ready_to_move',
        possession_date: property.possession_date || '',
        maps_url: property.maps_url || '',
        listing_status:
          (property.listing_status as PropertyListingStatusType) || 'available',
        units_total:
          property.units_total != null ? String(property.units_total) : '',
        units_available:
          property.units_available != null
            ? String(property.units_available)
            : '',
        commission_pct:
          property.commission_pct != null
            ? String(property.commission_pct)
            : '',
      });
      setTags(property.tags || []);
      setImages(Array.isArray(property.images) ? property.images : []);
      setDocuments(Array.isArray(property.documents) ? property.documents : []);
    } else {
      reset(DEFAULT_FORM_VALUES);
      setTags([]);
      setImages([]);
      setDocuments([]);
    }
    newlyUploadedPathsRef.current.clear();
    removedSavedPathsRef.current.clear();
    setNewTagInput('');
  }, [open, property, reset]);

  function handleDialogOpenChange(nextOpen: boolean) {
    if (!nextOpen && !saving) {
      // Discard any unsaved newly uploaded storage objects when cancelling
      for (const path of newlyUploadedPathsRef.current) {
        void deleteAccountMedia('property-media', path).catch(() => {});
      }
      newlyUploadedPathsRef.current.clear();
      removedSavedPathsRef.current.clear();
    }
    onOpenChange(nextOpen);
  }

  async function handleImageFilesSelected(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    setUploadingImages(true);
    try {
      const uploaded: PropertyMediaItem[] = [];
      for (const rawFile of files) {
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(rawFile.type)) {
          toast.error(t('invalidImageType', { name: rawFile.name }));
          continue;
        }
        const processed = await compressImageIfNeeded(rawFile);
        if (processed.size > MEDIA_MAX_BYTES_BY_KIND.image) {
          toast.error(t('imageTooLarge', { name: rawFile.name }));
          continue;
        }
        const { publicUrl, path } = await uploadAccountMedia(
          'property-media',
          processed
        );
        newlyUploadedPathsRef.current.add(path);
        uploaded.push({
          url: publicUrl,
          path,
          name: rawFile.name,
          size: processed.size,
        });
      }
      if (uploaded.length > 0) {
        setImages((prev) => [...prev, ...uploaded]);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('mediaUploadFailed'));
    } finally {
      setUploadingImages(false);
    }
  }

  async function handlePdfFilesSelected(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    setUploadingDocs(true);
    try {
      const uploaded: PropertyMediaItem[] = [];
      for (const file of files) {
        const isPdf =
          file.type === 'application/pdf' ||
          file.name.toLowerCase().endsWith('.pdf');
        if (!isPdf) {
          toast.error(t('invalidPdfType', { name: file.name }));
          continue;
        }
        if (file.size > MEDIA_MAX_BYTES) {
          toast.error(t('pdfTooLarge', { name: file.name }));
          continue;
        }
        const { publicUrl, path } = await uploadAccountMedia(
          'property-media',
          file
        );
        newlyUploadedPathsRef.current.add(path);
        uploaded.push({
          url: publicUrl,
          path,
          name: file.name,
          size: file.size,
        });
      }
      if (uploaded.length > 0) {
        setDocuments((prev) => [...prev, ...uploaded]);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('mediaUploadFailed'));
    } finally {
      setUploadingDocs(false);
    }
  }

  function handleRemoveImage(item: PropertyMediaItem) {
    setImages((prev) => prev.filter((img) => img.path !== item.path));
    if (newlyUploadedPathsRef.current.has(item.path)) {
      newlyUploadedPathsRef.current.delete(item.path);
      void deleteAccountMedia('property-media', item.path).catch(() => {});
    } else {
      removedSavedPathsRef.current.add(item.path);
    }
  }

  function handleRemoveDocument(item: PropertyMediaItem) {
    setDocuments((prev) => prev.filter((doc) => doc.path !== item.path));
    if (newlyUploadedPathsRef.current.has(item.path)) {
      newlyUploadedPathsRef.current.delete(item.path);
      void deleteAccountMedia('property-media', item.path).catch(() => {});
    } else {
      removedSavedPathsRef.current.add(item.path);
    }
  }

  function handleAddTag(tagToAdd: string) {
    const trimmed = tagToAdd.trim();
    if (!trimmed || tags.includes(trimmed)) return;
    setTags((prev) => [...prev, trimmed]);
    setNewTagInput('');
  }

  function handleRemoveTag(tagToRemove: string) {
    setTags((prev) => prev.filter((t) => t !== tagToRemove));
  }

  async function onFormSubmit(values: PropertyFormValues) {
    if (!accountId) {
      toast.error(t('errorNoAccount'));
      return;
    }

    if (!isManager) {
      toast.error(t('errorManagerOnly'));
      return;
    }

    setSaving(true);

    const isNonBhk =
      values.property_type === 'Plot' || values.property_type === 'Commercial';
    const computedPrice = parseBudget(values.price_input || '');

    const parsedTotal = values.units_total?.trim()
      ? parseInt(values.units_total.trim(), 10)
      : null;
    const parsedAvailable = values.units_available?.trim()
      ? parseInt(values.units_available.trim(), 10)
      : null;
    const syncedAvailability = syncPropertyListingAvailability({
      listing_status: values.listing_status || 'available',
      units_total: parsedTotal,
      units_available: parsedAvailable,
    });

    const payload = {
      title: values.title.trim(),
      project_name: values.project_name?.trim() || null,
      builder_name: values.builder_name?.trim() || null,
      location: values.location?.trim() || null,
      property_type: values.property_type || null,
      configuration: isNonBhk
        ? values.property_type
        : values.configuration || null,
      bedrooms: isNonBhk
        ? null
        : values.bedrooms
          ? parseInt(values.bedrooms, 10)
          : null,
      carpet_area: values.carpet_area ? parseFloat(values.carpet_area) : null,
      facing: values.facing || null,
      price: computedPrice,
      rera_id: values.rera_id?.trim() || null,
      possession_status: values.possession_status,
      possession_date: values.possession_date
        ? values.possession_date.slice(0, 10)
        : null,
      maps_url: values.maps_url?.trim() || null,
      listing_status: syncedAvailability.listing_status,
      units_total: syncedAvailability.units_total ?? null,
      units_available: syncedAvailability.units_available ?? null,
      commission_pct: values.commission_pct?.trim()
        ? parseFloat(values.commission_pct.trim())
        : null,
      tags: tags.length > 0 ? tags : null,
      images,
      documents,
    };

    try {
      if (isEdit && property) {
        const { data, error } = await supabase
          .from('properties')
          .update(payload)
          .eq('id', property.id)
          .select()
          .single();

        if (error) throw error;
        // DB persisted — commit storage state (keep newly uploaded, GC removed saved files)
        newlyUploadedPathsRef.current.clear();
        for (const path of removedSavedPathsRef.current) {
          void deleteAccountMedia('property-media', path).catch(() => {});
        }
        removedSavedPathsRef.current.clear();

        toast.success(t('toastUpdated'));
        onSaved(data as Property);
        void queryClient.invalidateQueries({ queryKey: ['properties'] });
        void queryClient.invalidateQueries({
          queryKey: ['property', property.id],
        });
        onOpenChange(false);
      } else {
        const { data, error } = await supabase
          .from('properties')
          .insert({
            ...payload,
            account_id: accountId,
          })
          .select()
          .single();

        if (error) throw error;
        newlyUploadedPathsRef.current.clear();
        removedSavedPathsRef.current.clear();

        toast.success(t('toastCreated'));
        onSaved(data as Property);
        void queryClient.invalidateQueries({ queryKey: ['properties'] });
        onOpenChange(false);
      }
    } catch (err: unknown) {
      console.error(err);
      toast.error(t('toastSaveFailed'));
    } finally {
      setSaving(false);
    }
  }

  function onFormInvalid(fieldErrors: Record<string, { message?: string }>) {
    const firstError = Object.values(fieldErrors).find((e) => e?.message);
    if (firstError?.message) {
      toast.error(firstError.message);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="flex max-h-[90vh] w-full max-w-[95vw] flex-col overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="border-border shrink-0 border-b px-4 pt-4 pb-3 sm:px-6 sm:pt-6">
          <DialogTitle className="flex items-center gap-2">
            <Building className="text-primary size-5" />
            {isEdit ? t('editTitle') : t('createTitle')}
          </DialogTitle>
          <DialogDescription>
            {isEdit ? t('editDescription') : t('createDescription')}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit(onFormSubmit, onFormInvalid)}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6">
            {/* Section 1: Basic Identity */}
            <div className="space-y-3">
              <h3 className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                {t('sectionBasic')}
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="prop-title" className="text-xs font-medium">
                    {t('labelTitle')}{' '}
                    <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="prop-title"
                    {...register('title')}
                    placeholder={t('placeholderTitle')}
                    className="h-9 text-xs"
                  />
                  {errors.title && (
                    <p className="text-destructive text-[11px]">
                      {errors.title.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="prop-project" className="text-xs font-medium">
                    {t('labelProject')}
                  </Label>
                  <Input
                    id="prop-project"
                    {...register('project_name')}
                    placeholder={t('placeholderProject')}
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="prop-builder" className="text-xs font-medium">
                    {t('labelBuilder')}
                  </Label>
                  <Input
                    id="prop-builder"
                    {...register('builder_name')}
                    placeholder={t('placeholderBuilder')}
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label
                    htmlFor="prop-location"
                    className="flex items-center gap-1 text-xs font-medium"
                  >
                    <MapPin className="text-muted-foreground size-3" />
                    {t('labelLocation')}
                  </Label>
                  <Input
                    id="prop-location"
                    {...register('location')}
                    placeholder={t('placeholderLocation')}
                    className="h-9 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Configuration & Specs */}
            <div className="border-border space-y-3 border-t pt-4">
              <h3 className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                {t('sectionSpecs')}
              </h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">
                    {t('labelType')}
                  </Label>
                  <Select
                    value={propertyType}
                    onValueChange={(val) => {
                      if (val) {
                        setValue('property_type', val as PropertyType);
                        if (val === 'Plot' || val === 'Commercial') {
                          setValue('configuration', val);
                          setValue('bedrooms', '');
                        } else if (
                          configuration === 'Plot' ||
                          configuration === 'Commercial'
                        ) {
                          setValue('configuration', '2BHK');
                          setValue('bedrooms', '2');
                        }
                      }
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder={t('selectType')} />
                    </SelectTrigger>
                    <SelectContent>
                      {PROPERTY_TYPES.map((type) => (
                        <SelectItem key={type} value={type} className="text-xs">
                          {type}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">
                    {t('labelConfig')}
                  </Label>
                  {isNonBhkPropertyType ? (
                    <div className="border-border/60 bg-muted/40 text-muted-foreground flex h-9 items-center rounded-md border px-3 text-xs">
                      <span>
                        {t('configNotApplicable', { type: propertyType })}
                      </span>
                    </div>
                  ) : (
                    <Select
                      value={configuration}
                      onValueChange={(val) => {
                        if (val) {
                          setValue('configuration', val);
                          // Auto-populate bedroom count if format matches \d+BHK
                          const match = val.match(/^(\d+)BHK/);
                          if (match) setValue('bedrooms', match[1]);
                          else if (val === 'Studio') setValue('bedrooms', '1');
                        }
                      }}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder={t('selectConfig')} />
                      </SelectTrigger>
                      <SelectContent>
                        {availableConfigurations.map((cfg) => (
                          <SelectItem key={cfg} value={cfg} className="text-xs">
                            {cfg}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="prop-bedrooms"
                    className="text-xs font-medium"
                  >
                    {t('labelBedrooms')}
                  </Label>
                  {isNonBhkPropertyType ? (
                    <div className="border-border/60 bg-muted/40 text-muted-foreground flex h-9 items-center rounded-md border px-3 text-xs">
                      <span>N/A</span>
                    </div>
                  ) : (
                    <Input
                      id="prop-bedrooms"
                      type="number"
                      min="0"
                      max="20"
                      {...register('bedrooms')}
                      className="h-9 text-xs"
                    />
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="prop-carpet-area"
                    className="flex items-center gap-1 text-xs font-medium"
                  >
                    <Maximize className="text-muted-foreground size-3" />
                    {t('labelCarpetArea')}
                  </Label>
                  <Input
                    id="prop-carpet-area"
                    type="number"
                    min="0"
                    {...register('carpet_area')}
                    placeholder="e.g. 1450"
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="flex items-center gap-1 text-xs font-medium">
                    <Compass className="text-muted-foreground size-3" />
                    {t('labelFacing')}
                  </Label>
                  <Select
                    value={facing}
                    onValueChange={(val) => {
                      if (val) setValue('facing', val as FacingDirection);
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder={t('selectFacing')} />
                    </SelectTrigger>
                    <SelectContent>
                      {FACING_DIRECTIONS.map((f) => (
                        <SelectItem key={f} value={f} className="text-xs">
                          {f}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="prop-price"
                    className="flex items-center gap-1 text-xs font-medium"
                  >
                    <IndianRupee className="text-muted-foreground size-3" />
                    {t('labelPrice')}
                  </Label>
                  <Input
                    id="prop-price"
                    {...register('price_input')}
                    placeholder="e.g. 1.25 Cr, 85L"
                    className="h-9 text-xs"
                  />
                  {parsedPrice !== null && parsedPrice > 0 && (
                    <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      {t('livePricePreview', {
                        formatted: formatINR(parsedPrice),
                      })}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Section 3: Compliance & Timeline */}
            <div className="border-border space-y-3 border-t pt-4">
              <h3 className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                {t('sectionCompliance')}
              </h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-3">
                  <Label
                    htmlFor="prop-rera"
                    className="flex items-center justify-between text-xs font-medium"
                  >
                    <span className="flex items-center gap-1">
                      <ShieldCheck className="text-muted-foreground size-3" />
                      {t('labelRera')}
                    </span>
                    {reraId.trim() ? (
                      <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                        {t('reraVerified')}
                      </span>
                    ) : (
                      <span className="flex items-center gap-0.5 text-[10px] font-medium text-amber-500">
                        <AlertTriangle className="size-2.5" />
                        {t('reraMissingNote')}
                      </span>
                    )}
                  </Label>
                  <Input
                    id="prop-rera"
                    {...register('rera_id')}
                    placeholder="e.g. PRM/KA/RERA/1251/446/PR/190823/002804"
                    className="h-9 font-mono text-xs"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-medium">
                    {t('labelPossessionStatus')}
                  </Label>
                  <Select
                    value={possessionStatus}
                    onValueChange={(val) => {
                      if (val) {
                        setValue('possession_status', val as PossessionStatus);
                      }
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ready_to_move" className="text-xs">
                        {t('possessionReady')}
                      </SelectItem>
                      <SelectItem
                        value="under_construction"
                        className="text-xs"
                      >
                        {t('possessionUnderConstruction')}
                      </SelectItem>
                      <SelectItem
                        value="nearing_possession"
                        className="text-xs"
                      >
                        {t('possessionNearing')}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="prop-possession-date"
                    className="flex items-center gap-1 text-xs font-medium"
                  >
                    <Calendar className="text-muted-foreground size-3" />
                    {t('labelPossessionDate')}
                  </Label>
                  <DatePicker
                    id="prop-possession-date"
                    value={watch('possession_date') || ''}
                    onChange={(next) =>
                      setValue('possession_date', next, {
                        shouldDirty: true,
                        shouldValidate: true,
                      })
                    }
                    inputClassName="h-9 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-medium">
                    {t('labelListingStatus')}
                  </Label>
                  <Select
                    value={listingStatus}
                    onValueChange={(val) => {
                      const next =
                        (val as PropertyListingStatusType) || 'available';
                      setValue('listing_status', next, {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                      if (next === 'sold') {
                        setValue('units_available', '0', {
                          shouldDirty: true,
                          shouldValidate: true,
                        });
                      } else if (
                        next === 'available' &&
                        watch('units_available')?.trim() === '0'
                      ) {
                        setValue('units_available', '', {
                          shouldDirty: true,
                          shouldValidate: true,
                        });
                      }
                    }}
                  >
                    <SelectTrigger className="h-9 w-full text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="available">
                        {t('statusAvailable')}
                      </SelectItem>
                      <SelectItem value="reserved">
                        {t('statusReserved')}
                      </SelectItem>
                      <SelectItem value="sold">{t('statusSold')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="prop-units-avail"
                    className="text-xs font-medium"
                  >
                    {t('labelUnitsAvailable')}
                  </Label>
                  <Input
                    id="prop-units-avail"
                    type="number"
                    min="0"
                    {...register('units_available', {
                      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                        const raw = e.target.value.trim();
                        if (raw === '0') {
                          setValue('listing_status', 'sold', {
                            shouldDirty: true,
                          });
                        } else if (
                          raw &&
                          Number.parseInt(raw, 10) > 0 &&
                          listingStatus === 'sold'
                        ) {
                          setValue('listing_status', 'available', {
                            shouldDirty: true,
                          });
                        }
                      },
                    })}
                    placeholder="e.g. 12"
                    className="h-9 text-xs"
                  />
                  {errors.units_available && (
                    <p className="text-destructive text-[11px]">
                      {errors.units_available.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="prop-units-total"
                    className="text-xs font-medium"
                  >
                    {t('labelUnitsTotal')}
                  </Label>
                  <Input
                    id="prop-units-total"
                    type="number"
                    min="0"
                    {...register('units_total')}
                    placeholder="e.g. 40"
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label
                    htmlFor="prop-maps-url"
                    className="text-xs font-medium"
                  >
                    {t('labelMapsUrl')}
                  </Label>
                  <Input
                    id="prop-maps-url"
                    type="url"
                    {...register('maps_url')}
                    placeholder="https://maps.google.com/?q=..."
                    className="h-9 text-xs"
                  />
                  {errors.maps_url && (
                    <p className="text-destructive text-[11px]">
                      {errors.maps_url.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="prop-comm-pct"
                    className="text-xs font-medium"
                  >
                    {t('labelCommissionPct')}
                  </Label>
                  <Input
                    id="prop-comm-pct"
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    {...register('commission_pct')}
                    placeholder="e.g. 2.0"
                    className="h-9 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Section 4: Amenities / Tags */}
            <div className="border-border space-y-3 border-t pt-4">
              <h3 className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                {t('sectionAmenities')}
              </h3>

              {/* Selected tags */}
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="bg-primary/10 text-primary inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium"
                    >
                      {tag}
                      <button
                        type="button"
                        aria-label={t('removeTag', { tag })}
                        onClick={() => handleRemoveTag(tag)}
                        className="hover:text-destructive text-primary/70"
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Custom tag input */}
              <div className="flex items-center gap-2">
                <Input
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTag(newTagInput);
                    }
                  }}
                  placeholder={t('customTagPlaceholder')}
                  className="h-8 text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleAddTag(newTagInput)}
                  disabled={!newTagInput.trim()}
                  className="h-8 gap-1 px-2.5 text-xs"
                >
                  <Plus className="size-3.5" />
                  {t('addTagBtn')}
                </Button>
              </div>

              {/* Suggested quick chips */}
              <div className="space-y-1">
                <span className="text-muted-foreground text-[11px]">
                  {t('suggestedTags')}:
                </span>
                <div className="flex flex-wrap gap-1">
                  {SUGGESTED_AMENITIES.filter((a) => !tags.includes(a))
                    .slice(0, 6)
                    .map((suggested) => (
                      <button
                        key={suggested}
                        type="button"
                        onClick={() => handleAddTag(suggested)}
                        className="border-border/70 bg-card text-muted-foreground hover:bg-muted hover:text-foreground rounded border px-2 py-0.5 text-[11px] transition-colors"
                      >
                        + {suggested}
                      </button>
                    ))}
                </div>
              </div>
            </div>

            {/* Section 5: Photos & Brochures (Images & PDFs) */}
            <div className="border-border space-y-4 border-t pt-4">
              <h3 className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                {t('sectionMedia')}
              </h3>

              {/* Property Images */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label className="flex items-center gap-1.5 text-xs font-medium">
                    <ImagePlus className="text-muted-foreground size-3.5" />
                    {t('labelImages')}
                  </Label>
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    className="hidden"
                    onChange={handleImageFilesSelected}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={uploadingImages || saving}
                    onClick={() => imageInputRef.current?.click()}
                    className="h-7 gap-1.5 px-2.5 text-xs"
                  >
                    {uploadingImages ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <Upload className="size-3" />
                    )}
                    {t('addImagesBtn')}
                  </Button>
                </div>

                {images.length > 0 ? (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {images.map((img) => (
                      <div
                        key={img.path}
                        className="border-border bg-muted/40 group relative aspect-video overflow-hidden rounded-lg border"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={img.url}
                          alt={img.name}
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveImage(img)}
                          aria-label={t('removeMedia')}
                          className="bg-background/90 text-destructive hover:bg-destructive hover:text-destructive-foreground absolute top-1 right-1 rounded-full p-1 shadow-xs transition-colors"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-muted-foreground text-[11px]">
                    {t('imagesHint')}
                  </p>
                )}
              </div>

              {/* Property PDF Brochures / Floor Plans */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label className="flex items-center gap-1.5 text-xs font-medium">
                    <FileText className="text-muted-foreground size-3.5" />
                    {t('labelDocuments')}
                  </Label>
                  <input
                    ref={docInputRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    multiple
                    className="hidden"
                    onChange={handlePdfFilesSelected}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={uploadingDocs || saving}
                    onClick={() => docInputRef.current?.click()}
                    className="h-7 gap-1.5 px-2.5 text-xs"
                  >
                    {uploadingDocs ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <Upload className="size-3" />
                    )}
                    {t('addDocumentsBtn')}
                  </Button>
                </div>

                {documents.length > 0 ? (
                  <div className="space-y-1.5">
                    {documents.map((doc) => (
                      <div
                        key={doc.path}
                        className="border-border bg-muted/30 flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <FileText className="text-primary size-4 shrink-0" />
                          <span className="truncate font-medium">
                            {doc.name}
                          </span>
                          {doc.size ? (
                            <span className="text-muted-foreground shrink-0 text-[10px]">
                              ({(doc.size / (1024 * 1024)).toFixed(1)} MB)
                            </span>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <a
                            href={doc.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-muted-foreground hover:text-foreground rounded p-1"
                            aria-label={t('viewDocument')}
                          >
                            <ExternalLink className="size-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => handleRemoveDocument(doc)}
                            aria-label={t('removeMedia')}
                            className="text-muted-foreground hover:text-destructive rounded p-1"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-muted-foreground text-[11px]">
                    {t('documentsHint')}
                  </p>
                )}
              </div>
            </div>
          </div>

          <DialogFooter className="border-border bg-popover shrink-0 gap-2 border-t px-4 py-3 sm:gap-2 sm:px-6 sm:py-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleDialogOpenChange(false)}
              disabled={saving || uploadingImages || uploadingDocs}
            >
              {t('cancel')}
            </Button>
            <Button
              type="submit"
              disabled={saving || uploadingImages || uploadingDocs}
              className="gap-1.5"
            >
              {saving && <Loader2 className="size-4 animate-spin" />}
              {isEdit ? t('updateBtn') : t('createBtn')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
