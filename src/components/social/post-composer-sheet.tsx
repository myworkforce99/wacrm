'use client';

import {
  useState,
  useEffect,
  useRef,
  useTransition,
  useId,
  useCallback,
} from 'react';
import { useTranslations } from 'next-intl';
import type { SocialAccount } from '@/types';
import { createClient } from '@/lib/supabase/client';
import { uploadAccountMedia } from '@/lib/storage/upload-media';
import {
  autoCropSocialImage,
  readDefaultAspectRatio,
  saveDefaultAspectRatio,
  SOCIAL_ASPECT_RATIO_PRESETS,
  type SocialAspectRatioPreset,
} from '@/lib/social/image-crop';
import {
  combineLocalDateAndTime,
  getQuickScheduleDateTime,
  isFutureSchedule,
  isoToLocalDateTimeInput,
  parseLocalDateTime,
  splitLocalDateTime,
  toLocalDateString,
  type QuickSchedulePreset,
} from '@/lib/social/schedule-time';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Textarea } from '@/components/ui/textarea';
import { formatDateTime } from '@/lib/date';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Loader2,
  X,
  Upload,
  Info,
  FileCheck,
  Sparkles,
  LayoutTemplate,
  Building2,
  Crop,
  Calendar,
  Clock,
} from 'lucide-react';
import { Instagram, Facebook } from '@/components/social/icons';
import { TemplatePicker } from '@/components/social/template-picker';
import { PropertyAttachPicker } from '@/components/social/property-attach-picker';
import { SocialPostTemplate } from '@/lib/social/templates';
import { SocialPost } from '@/types';
import { toast } from 'sonner';

interface PostComposerSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accounts: SocialAccount[];
  accountId: string;
  canPublish?: boolean;
  postToEdit?: SocialPost | null;
  initialDate?: string | null;
  onPostCreated?: () => void;
}

export function PostComposerSheet({
  open,
  onOpenChange,
  accounts,
  accountId,
  canPublish = true,
  postToEdit = null,
  initialDate = null,
  onPostCreated,
}: PostComposerSheetProps) {
  const t = useTranslations('SocialMedia');
  const fileInputId = useId();
  const scheduleDateId = useId();
  const scheduleTimeId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const rawImageFileRef = useRef<File | null>(null);
  const stagedFileRef = useRef<File | null>(null);
  const objectPreviewUrlRef = useRef<string | null>(null);
  const uploadedMediaRef = useRef<{
    forFile: File;
    publicUrl: string;
    path: string;
  } | null>(null);

  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    accounts[0]?.id ?? ''
  );
  const [caption, setCaption] = useState('');
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaStoragePath, setMediaStoragePath] = useState<string | null>(null);
  const [mediaAspectRatio, setMediaAspectRatio] = useState<number | null>(null);
  const [stagedDimensions, setStagedDimensions] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [aspectRatio, setAspectRatio] = useState<SocialAspectRatioPreset>(() =>
    readDefaultAspectRatio()
  );
  const [scheduledAt, setScheduledAt] = useState('');
  const [uploading, setUploading] = useState(false);
  const [isSubmitting, startSubmitting] = useTransition();

  // Phase 3: AI Caption Assist & Templates State
  const [showAiAssist, setShowAiAssist] = useState(false);
  const [propertyDetails, setPropertyDetails] = useState('');
  const [tone, setTone] = useState<'professional' | 'friendly' | 'urgent'>(
    'professional'
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const [propertyPickerOpen, setPropertyPickerOpen] = useState(false);

  const selectedAccount =
    accounts.find((a) => a.id === selectedAccountId) ?? accounts[0];
  const isInstagram = selectedAccount?.platform === 'instagram';
  const charLimit = isInstagram ? 2200 : 63206;
  const charsRemaining = charLimit - caption.length;
  const { date: scheduleDate, time: scheduleTime } =
    splitLocalDateTime(scheduledAt);
  const parsedScheduleDate = scheduledAt
    ? parseLocalDateTime(scheduledAt)
    : null;
  const isScheduleValid = !scheduledAt || isFutureSchedule(scheduledAt);

  const openNativePicker = (input: HTMLInputElement | null) => {
    if (!input) return;
    try {
      (input as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
    } catch {
      // Browsers without showPicker or non-gesture calls handle focus natively
    }
  };

  const formatScheduleTime = (dateStr: string) => {
    try {
      const d = parseLocalDateTime(dateStr) ?? new Date(dateStr);
      if (Number.isNaN(d.getTime())) return dateStr;
      return formatDateTime(d, 'short', dateStr);
    } catch {
      return dateStr;
    }
  };

  const revokePreviewUrl = useCallback(() => {
    if (objectPreviewUrlRef.current) {
      URL.revokeObjectURL(objectPreviewUrlRef.current);
      objectPreviewUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      revokePreviewUrl();
    };
  }, [revokePreviewUrl]);

  const resetForm = useCallback(() => {
    setCaption('');
    revokePreviewUrl();
    setMediaUrl(null);
    setMediaStoragePath(null);
    setMediaAspectRatio(null);
    setStagedDimensions(null);
    rawImageFileRef.current = null;
    stagedFileRef.current = null;
    uploadedMediaRef.current = null;
    setAspectRatio(readDefaultAspectRatio());
    setScheduledAt('');
    setUploading(false);
    setPropertyDetails('');
    setShowAiAssist(false);
    setIsGenerating(false);
  }, [revokePreviewUrl]);

  // Sync state on open or postToEdit change
  useEffect(() => {
    if (!open) return;
    if (postToEdit) {
      revokePreviewUrl();
      rawImageFileRef.current = null;
      stagedFileRef.current = null;
      uploadedMediaRef.current = null;
      setStagedDimensions(null);
      setMediaAspectRatio(null);
      setSelectedAccountId(postToEdit.social_account_id);
      setCaption(postToEdit.caption ?? '');
      setMediaUrl(postToEdit.media_url ?? null);
      setMediaStoragePath(postToEdit.media_storage_path ?? null);
      setScheduledAt(isoToLocalDateTimeInput(postToEdit.scheduled_at));
    } else {
      resetForm();
      if (initialDate) {
        setScheduledAt(combineLocalDateAndTime(initialDate, '', new Date()));
      }
    }
  }, [open, postToEdit, initialDate, resetForm, revokePreviewUrl]);

  // Keep selectedAccountId valid when accounts load or disconnect without resetting form inputs
  useEffect(() => {
    if (postToEdit) return;
    if (!accounts.some((a) => a.id === selectedAccountId)) {
      setSelectedAccountId(accounts[0]?.id ?? '');
    }
  }, [accounts, selectedAccountId, postToEdit]);

  const handleUpdatePost = () => {
    if (!postToEdit) return;
    if (scheduledAt && !isFutureSchedule(scheduledAt)) {
      toast.error(t('composer.schedulePastError'));
      return;
    }

    startSubmitting(async () => {
      try {
        const uploaded = await ensureMediaUploaded();
        const supabase = createClient();
        const parsedTarget = scheduledAt
          ? parseLocalDateTime(scheduledAt)
          : null;
        const nextStatus = parsedTarget
          ? canPublish
            ? 'scheduled'
            : 'draft'
          : postToEdit.status === 'scheduled'
            ? 'draft'
            : postToEdit.status;
        const { error } = await supabase
          .from('social_posts')
          .update({
            social_account_id: selectedAccountId,
            caption: caption.trim() || null,
            media_url: uploaded.mediaUrl,
            media_storage_path: uploaded.mediaStoragePath,
            scheduled_at: parsedTarget ? parsedTarget.toISOString() : null,
            status: nextStatus,
            ...(nextStatus === 'scheduled'
              ? { failure_reason: null, retry_count: 0 }
              : {}),
            updated_at: new Date().toISOString(),
          })
          .eq('id', postToEdit.id);

        if (error) throw error;
        toast.success(t('composer.postUpdated'));
        onOpenChange(false);
        onPostCreated?.();
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : t('composer.updateFailed')
        );
      }
    });
  };

  const handleSelectProperty = (
    propertyText: string,
    suggestedHashtags: string[],
    imageUrl?: string
  ) => {
    setPropertyDetails(propertyText);
    if (!mediaUrl && imageUrl) {
      setMediaUrl(imageUrl);
      setMediaStoragePath(null);
    }
    setShowAiAssist(true);
    void handleGenerateCaption(propertyText, suggestedHashtags);
  };

  const handleGenerateCaption = async (
    overrideDetails?: string,
    suggestedHashtags?: string[]
  ) => {
    const details = (overrideDetails ?? propertyDetails).trim();
    if (!details) {
      toast.error(t('composer.enterPropertyDetails'));
      setShowAiAssist(true);
      return;
    }

    setIsGenerating(true);
    try {
      const res = await fetch('/api/social/generate-caption', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: selectedAccount?.platform ?? 'instagram',
          property_details: details,
          tone,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? t('composer.generateFailed'));
      }

      let generated = (data.caption as string) || '';
      if (suggestedHashtags && suggestedHashtags.length > 0) {
        const tagsString = suggestedHashtags.join(' ');
        if (!generated.includes(suggestedHashtags[0])) {
          generated = `${generated.trim()}\n\n${tagsString}`;
        }
      }

      setCaption(generated);
      toast.success(t('composer.captionGenerated'));
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('composer.aiGenerationFailed')
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSelectTemplate = (template: SocialPostTemplate) => {
    setPropertyDetails(template.promptSeed);
    setShowAiAssist(true);
    void handleGenerateCaption(template.promptSeed, template.suggestedHashtags);
  };

  const getPresetLabel = (preset: SocialAspectRatioPreset) => {
    if (preset === '1:1') return t('composer.aspectRatioSquare');
    if (preset === '4:5') return t('composer.aspectRatioPortrait');
    if (preset === '1.91:1') return t('composer.aspectRatioLandscape');
    return t('composer.aspectRatioAuto');
  };

  const stageCroppedImage = async (
    rawFile: File,
    targetPreset: SocialAspectRatioPreset,
    source: 'file' | 'ratio'
  ) => {
    setUploading(true);
    try {
      const cropped = await autoCropSocialImage(rawFile, targetPreset);
      if (cropped.file.size > 8 * 1024 * 1024) {
        toast.error(t('errors.imageTooLarge'));
        return;
      }

      uploadedMediaRef.current = null;
      stagedFileRef.current = cropped.file;
      revokePreviewUrl();
      const previewUrl = URL.createObjectURL(cropped.file);
      objectPreviewUrlRef.current = previewUrl;
      setMediaUrl(previewUrl);
      setMediaStoragePath(null);
      setMediaAspectRatio(cropped.aspectRatio);
      setStagedDimensions(
        cropped.width > 0 && cropped.height > 0
          ? { width: cropped.width, height: cropped.height }
          : null
      );

      const ratioLabel = getPresetLabel(targetPreset);
      if (
        isInstagram &&
        (cropped.aspectRatio < 0.8 || cropped.aspectRatio > 1.91)
      ) {
        toast.warning(t('errors.instagramAspectRatioWarning'));
      } else if (cropped.width > 0 && cropped.height > 0) {
        toast.success(
          t(
            source === 'ratio'
              ? 'composer.aspectRatioApplied'
              : 'composer.imageReady',
            {
              ratio: ratioLabel,
              width: cropped.width,
              height: cropped.height,
            }
          )
        );
      }
    } catch (err) {
      toast.error(
        t('errors.uploadFailed') +
          (err instanceof Error ? `: ${err.message}` : '')
      );
    } finally {
      setUploading(false);
    }
  };

  const ensureMediaUploaded = async (): Promise<{
    mediaUrl: string | null;
    mediaStoragePath: string | null;
  }> => {
    const stagedFile = stagedFileRef.current;
    if (!stagedFile) {
      return { mediaUrl, mediaStoragePath };
    }

    if (uploadedMediaRef.current?.forFile === stagedFile) {
      return {
        mediaUrl: uploadedMediaRef.current.publicUrl,
        mediaStoragePath: uploadedMediaRef.current.path,
      };
    }

    setUploading(true);
    try {
      let result;
      try {
        result = await uploadAccountMedia('social-media', stagedFile);
      } catch {
        // Fallback to chat-media bucket if social-media bucket is not yet active
        result = await uploadAccountMedia('chat-media', stagedFile);
      }

      uploadedMediaRef.current = {
        forFile: stagedFile,
        publicUrl: result.publicUrl,
        path: result.path,
      };
      revokePreviewUrl();
      setMediaUrl(result.publicUrl);
      setMediaStoragePath(result.path);
      return {
        mediaUrl: result.publicUrl,
        mediaStoragePath: result.path,
      };
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;

    if (!rawFile.type.startsWith('image/')) {
      toast.error(t('composer.onlyImagesSupported'));
      return;
    }

    rawImageFileRef.current = rawFile;
    saveDefaultAspectRatio(aspectRatio);
    await stageCroppedImage(rawFile, aspectRatio, 'file');
    e.target.value = '';
  };

  const handleSelectAspectRatio = async (
    nextPreset: SocialAspectRatioPreset
  ) => {
    setAspectRatio(nextPreset);
    saveDefaultAspectRatio(nextPreset);
    if (uploading) return;

    if (rawImageFileRef.current) {
      await stageCroppedImage(rawImageFileRef.current, nextPreset, 'ratio');
      return;
    }

    if (mediaUrl && /^https?:\/\//i.test(mediaUrl)) {
      try {
        const res = await fetch(mediaUrl, { mode: 'cors' });
        if (!res.ok) return;
        const blob = await res.blob();
        if (!blob.type.startsWith('image/')) return;
        const fetchedFile = new File([blob], 'post-image.jpg', {
          type: blob.type,
        });
        rawImageFileRef.current = fetchedFile;
        await stageCroppedImage(fetchedFile, nextPreset, 'ratio');
      } catch {
        // Ignore CORS/network errors when re-cropping remote post URLs
      }
    }
  };

  const handleSaveDraft = () => {
    if (!selectedAccount) {
      toast.error(t('composer.selectAccountError'));
      return;
    }

    startSubmitting(async () => {
      try {
        const uploaded = await ensureMediaUploaded();
        const supabase = createClient();
        const parsedTarget = scheduledAt
          ? parseLocalDateTime(scheduledAt)
          : null;
        const { error } = await supabase.from('social_posts').insert({
          account_id: accountId,
          social_account_id: selectedAccount.id,
          caption: caption.trim() || null,
          media_url: uploaded.mediaUrl,
          media_storage_path: uploaded.mediaStoragePath,
          status: 'draft',
          scheduled_at: parsedTarget ? parsedTarget.toISOString() : null,
        });

        if (error) throw error;
        toast.success(t('composer.draftSaved'));
        resetForm();
        onOpenChange(false);
        onPostCreated?.();
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : t('composer.saveDraftFailed')
        );
      }
    });
  };

  const handleSchedule = () => {
    if (!selectedAccount) {
      toast.error(t('composer.selectAccountError'));
      return;
    }

    if (!mediaUrl) {
      toast.error(t('errors.missingMedia'));
      return;
    }

    if (!scheduledAt) {
      toast.error(t('composer.selectDateTimeError'));
      return;
    }

    const parsedTarget = parseLocalDateTime(scheduledAt);
    if (!parsedTarget || !isFutureSchedule(scheduledAt)) {
      toast.error(t('composer.schedulePastError'));
      return;
    }

    startSubmitting(async () => {
      try {
        const uploaded = await ensureMediaUploaded();
        if (!uploaded.mediaUrl) {
          throw new Error(t('errors.missingMedia'));
        }
        const supabase = createClient();
        const scheduledIso = parsedTarget.toISOString();
        const { error } = await supabase.from('social_posts').insert({
          account_id: accountId,
          social_account_id: selectedAccount.id,
          caption: caption.trim() || null,
          media_url: uploaded.mediaUrl,
          media_storage_path: uploaded.mediaStoragePath,
          status: 'scheduled',
          scheduled_at: scheduledIso,
        });

        if (error) throw error;
        toast.success(
          t('composer.scheduledSuccessfully', {
            time: formatScheduleTime(scheduledAt),
          })
        );
        resetForm();
        onOpenChange(false);
        onPostCreated?.();
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : t('composer.scheduleFailed')
        );
      }
    });
  };

  const handlePublishNow = () => {
    if (!selectedAccount) {
      toast.error(t('composer.selectAccountError'));
      return;
    }

    if (!mediaUrl) {
      toast.error(t('errors.missingMedia'));
      return;
    }

    startSubmitting(async () => {
      try {
        const uploaded = await ensureMediaUploaded();
        if (!uploaded.mediaUrl) {
          throw new Error(t('errors.missingMedia'));
        }
        const supabase = createClient();

        // Step 1: Create social_post row as draft so pre-flight publish gates
        // (paused platform, plan upgrade, network timeout) never leave it
        // stranded in 'publishing'. /api/social/publish transitions it.
        const { data: newPost, error: insertErr } = await supabase
          .from('social_posts')
          .insert({
            account_id: accountId,
            social_account_id: selectedAccount.id,
            caption: caption.trim() || null,
            media_url: uploaded.mediaUrl,
            media_storage_path: uploaded.mediaStoragePath,
            status: 'draft',
          })
          .select('id')
          .single();

        if (insertErr || !newPost) {
          throw new Error(
            insertErr?.message ?? t('composer.createRecordFailed')
          );
        }

        // Step 2: Trigger publish endpoint
        const res = await fetch('/api/social/publish', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ post_id: newPost.id }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error ?? t('composer.publishFailed'));
        }

        toast.success(t('status.published'));
        resetForm();
        onOpenChange(false);
        onPostCreated?.();
      } catch (err) {
        toast.error(
          t('errors.publishFailed', {
            message:
              err instanceof Error ? err.message : t('composer.unknownError'),
          })
        );
        onPostCreated?.();
      }
    });
  };

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className="flex w-full flex-col justify-between overflow-x-hidden overflow-y-auto p-4 data-[side=right]:w-full data-[side=right]:max-w-full sm:p-6 data-[side=right]:sm:max-w-xl"
        >
          <div className="space-y-6">
            <SheetHeader className="p-0">
              <SheetTitle className="text-xl font-bold">
                {postToEdit ? t('composer.editTitle') : t('composer.title')}
              </SheetTitle>
            </SheetHeader>

            {!canPublish && (
              <div className="border-primary/20 bg-primary/5 text-foreground/90 flex items-start gap-2.5 rounded-lg border p-3 text-xs">
                <Info className="text-primary mt-0.5 size-4 shrink-0" />
                <span>
                  {scheduledAt
                    ? t('composer.scheduledDraftNotice')
                    : t('composer.agentNotice')}
                </span>
              </div>
            )}

            {/* Account Selector */}
            <div className="space-y-2">
              <label className="text-foreground text-sm font-medium">
                {t('composer.selectAccount')}
              </label>
              <Select
                value={selectedAccountId}
                onValueChange={(val) => {
                  if (val) setSelectedAccountId(val as string);
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={t('composer.selectAccount')} />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((acc) => (
                    <SelectItem key={acc.id} value={acc.id}>
                      <div className="flex items-center gap-2">
                        {acc.platform === 'instagram' ? (
                          <Instagram className="size-3.5 text-pink-600 dark:text-pink-400" />
                        ) : (
                          <Facebook className="size-3.5 text-blue-600 dark:text-blue-400" />
                        )}
                        <span>{acc.display_name}</span>
                        <span className="text-muted-foreground text-xs">
                          (
                          {acc.platform === 'instagram'
                            ? t('composer.platformInstagram')
                            : t('composer.platformFacebook')}
                          )
                        </span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Media Uploader */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-foreground text-sm font-medium">
                  {t('composer.uploadImage')}
                </label>
                <span className="text-muted-foreground flex items-center gap-1 text-[11px]">
                  <Crop className="size-3" />
                  {t('composer.aspectRatioHint')}
                </span>
              </div>

              {/* Default / Auto-Crop Aspect Ratio Selector */}
              <div
                className="grid grid-cols-2 gap-1.5 sm:grid-cols-4"
                role="radiogroup"
                aria-label={t('composer.aspectRatio')}
              >
                {SOCIAL_ASPECT_RATIO_PRESETS.map((preset) => {
                  const active = aspectRatio === preset.value;
                  const label = getPresetLabel(preset.value);
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={uploading}
                      onClick={() => void handleSelectAspectRatio(preset.value)}
                      className={`min-h-[36px] rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <input
                id={fileInputId}
                ref={fileInputRef}
                type="file"
                accept="image/png, image/jpeg, image/webp"
                onChange={handleFileChange}
                className="hidden"
              />

              {mediaUrl ? (
                <div
                  style={
                    mediaAspectRatio
                      ? {
                          aspectRatio: String(mediaAspectRatio),
                          maxWidth:
                            mediaAspectRatio < 1.2
                              ? `${Math.round(320 * mediaAspectRatio)}px`
                              : undefined,
                        }
                      : undefined
                  }
                  className={`border-border bg-muted relative mx-auto max-h-80 w-full max-w-full overflow-hidden rounded-xl border ${
                    !mediaAspectRatio ? 'aspect-video' : ''
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={mediaUrl}
                    alt={t('composer.postPreviewAlt')}
                    className="h-full w-full object-contain"
                  />
                  {stagedDimensions && (
                    <span className="bg-background/85 text-foreground border-border absolute top-2 left-2 rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium shadow-xs">
                      {stagedDimensions.width}×{stagedDimensions.height} JPEG
                    </span>
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon-sm"
                    onClick={() => {
                      revokePreviewUrl();
                      setMediaUrl(null);
                      setMediaStoragePath(null);
                      setMediaAspectRatio(null);
                      setStagedDimensions(null);
                      rawImageFileRef.current = null;
                      stagedFileRef.current = null;
                      uploadedMediaRef.current = null;
                    }}
                    className="bg-background/80 hover:bg-background absolute top-2 right-2 rounded-full shadow-xs"
                  >
                    <X className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="bg-background/80 hover:bg-background absolute right-2 bottom-2 text-xs"
                  >
                    {uploading ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      t('composer.changeImage')
                    )}
                  </Button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="border-border hover:border-primary/50 hover:bg-muted/50 bg-muted/20 flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed transition-colors"
                >
                  {uploading ? (
                    <Loader2 className="text-primary size-8 animate-spin" />
                  ) : (
                    <>
                      <div className="bg-primary/10 text-primary flex size-10 items-center justify-center rounded-full">
                        <Upload className="size-5" />
                      </div>
                      <span className="text-foreground text-xs font-medium">
                        {t('composer.uploadImage')}
                      </span>
                      <span className="text-muted-foreground text-[11px]">
                        {t('composer.uploadHint')}
                      </span>
                    </>
                  )}
                </button>
              )}

              {mediaUrl &&
                isInstagram &&
                mediaAspectRatio !== null &&
                (mediaAspectRatio < 0.8 || mediaAspectRatio > 1.91) && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    {t('errors.instagramAspectRatioWarning')}
                  </p>
                )}
            </div>

            {/* Caption Textarea & AI Assist Section */}
            <div className="space-y-2.5">
              {/* Header: Label + Character Counter */}
              <div className="flex items-center justify-between">
                <label className="text-foreground text-sm font-medium">
                  {t('composer.caption')}
                </label>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-muted-foreground text-[11px]">
                    {caption
                      ? t('composer.charactersCount', { count: caption.length })
                      : ''}
                  </span>
                  <span
                    className={
                      charsRemaining < 0
                        ? 'text-destructive text-[11px] font-semibold'
                        : 'text-muted-foreground text-[11px]'
                    }
                  >
                    {t('composer.charactersLeft', { count: charsRemaining })}
                  </span>
                </div>
              </div>

              {/* Action Toolbar Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPropertyPickerOpen(true)}
                  className="hover:bg-muted h-7 rounded-full px-2.5 text-xs"
                >
                  <Building2 className="text-muted-foreground mr-1.5 size-3.5" />
                  {t('composer.attachProperty')}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setTemplatePickerOpen(true)}
                  className="hover:bg-muted h-7 rounded-full px-2.5 text-xs"
                >
                  <LayoutTemplate className="text-muted-foreground mr-1.5 size-3.5" />
                  {t('composer.useTemplate')}
                </Button>

                <Button
                  type="button"
                  variant={showAiAssist ? 'secondary' : 'outline'}
                  size="sm"
                  onClick={() => setShowAiAssist(!showAiAssist)}
                  className="border-primary/20 hover:bg-primary/10 text-primary h-7 rounded-full px-2.5 text-xs"
                >
                  <Sparkles className="mr-1.5 size-3.5" />
                  {t('composer.aiAssistLabel')}
                </Button>
              </div>

              {/* AI Assist Drawer Box */}
              {showAiAssist && (
                <div className="border-primary/20 bg-primary/5 space-y-2.5 rounded-xl border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-foreground flex items-center gap-1.5 text-xs font-semibold">
                      <Sparkles className="text-primary size-3" />
                      {t('composer.generateCaption')}
                    </span>
                    <div className="flex flex-wrap items-center gap-1 text-[11px]">
                      {(['professional', 'friendly', 'urgent'] as const).map(
                        (tVal) => (
                          <button
                            key={tVal}
                            type="button"
                            onClick={() => setTone(tVal)}
                            className={`cursor-pointer rounded-full px-2 py-0.5 capitalize transition-colors ${
                              tone === tVal
                                ? 'bg-primary text-primary-foreground font-medium'
                                : 'bg-background/80 text-muted-foreground hover:text-foreground'
                            }`}
                          >
                            {t(
                              `composer.tone${
                                (tVal.charAt(0).toUpperCase() +
                                  tVal.slice(1)) as
                                  'Professional' | 'Friendly' | 'Urgent'
                              }`
                            )}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={propertyDetails}
                      onChange={(e) => setPropertyDetails(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !isGenerating) {
                          e.preventDefault();
                          void handleGenerateCaption();
                        }
                      }}
                      placeholder={t('composer.propertyDetailsPlaceholder')}
                      className="border-border bg-background text-foreground focus:ring-primary w-full min-w-0 flex-1 rounded-md border px-3 py-1.5 text-xs shadow-xs focus:ring-1 focus:outline-hidden"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={isGenerating || !propertyDetails.trim()}
                      onClick={() => void handleGenerateCaption()}
                      className="bg-primary text-primary-foreground h-8 w-full shrink-0 px-3 text-xs sm:w-auto"
                    >
                      {isGenerating ? (
                        <>
                          <Loader2 className="mr-1.5 size-3 animate-spin" />
                          {t('composer.generating')}
                        </>
                      ) : (
                        <>
                          <Sparkles className="mr-1.5 size-3" />
                          {t('composer.generateCaption')}
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              )}

              <Textarea
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder={t('composer.captionPlaceholder')}
                rows={5}
                className="resize-none"
              />
            </div>

            {/* Schedule Post for Later */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor={scheduleDateId}
                  className="text-foreground text-sm font-medium"
                >
                  {t('composer.schedulePost')}
                </label>
                {scheduledAt && (
                  <button
                    type="button"
                    onClick={() => setScheduledAt('')}
                    className="text-muted-foreground hover:text-foreground cursor-pointer text-xs"
                  >
                    {t('composer.cancelSchedule')}
                  </button>
                )}
              </div>

              {/* Quick schedule presets */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: '1h', label: t('composer.schedulePreset1h') },
                    { id: '3h', label: t('composer.schedulePreset3h') },
                    {
                      id: 'tomorrow',
                      label: t('composer.schedulePresetTomorrow'),
                    },
                    { id: '3d', label: t('composer.schedulePreset3d') },
                  ] as Array<{ id: QuickSchedulePreset; label: string }>
                ).map((preset) => {
                  const presetValue = getQuickScheduleDateTime(preset.id);
                  const active = scheduledAt === presetValue;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setScheduledAt(getQuickScheduleDateTime(preset.id))
                      }
                      className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {/* Optimized Local Date & Time Inputs */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor={scheduleDateId}
                    className="text-muted-foreground flex items-center gap-1 text-[11px] font-medium"
                  >
                    <Calendar className="size-3" />
                    {t('composer.scheduleDate')}
                  </label>
                  <DatePicker
                    id={scheduleDateId}
                    min={toLocalDateString(new Date())}
                    value={scheduleDate}
                    onChange={(nextDate) =>
                      setScheduledAt(
                        nextDate
                          ? combineLocalDateAndTime(nextDate, scheduleTime)
                          : ''
                      )
                    }
                    inputClassName="border-border bg-background text-foreground shadow-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor={scheduleTimeId}
                    className="text-muted-foreground flex items-center gap-1 text-[11px] font-medium"
                  >
                    <Clock className="size-3" />
                    {t('composer.scheduleTime')}
                  </label>
                  <input
                    id={scheduleTimeId}
                    type="time"
                    value={scheduleTime}
                    onClick={(e) => openNativePicker(e.currentTarget)}
                    onChange={(e) => {
                      const nextTime = e.target.value;
                      if (!nextTime && !scheduleDate) {
                        setScheduledAt('');
                        return;
                      }
                      setScheduledAt(
                        combineLocalDateAndTime(
                          scheduleDate || toLocalDateString(new Date()),
                          nextTime
                        )
                      );
                    }}
                    className="border-border bg-background text-foreground focus:ring-ring focus:border-ring w-full rounded-md border px-3 py-2 text-sm shadow-xs focus:ring-1 focus:outline-hidden"
                  />
                </div>
              </div>

              {scheduledAt && !isScheduleValid && (
                <p className="text-destructive text-xs">
                  {t('composer.schedulePastError')}
                </p>
              )}

              {scheduledAt && isScheduleValid && parsedScheduleDate && (
                <p className="text-primary flex items-center gap-1.5 text-xs font-medium">
                  <Clock className="size-3.5 shrink-0" />
                  <span>
                    {t('composer.scheduleSummary', {
                      time: formatScheduleTime(scheduledAt),
                    })}
                  </span>
                </p>
              )}
            </div>
          </div>

          {/* Footer actions */}
          <div className="border-border mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t pt-4">
            {postToEdit ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmitting || uploading}
                  onClick={() => onOpenChange(false)}
                >
                  {t('delete.cancel')}
                </Button>
                <Button
                  type="button"
                  disabled={
                    isSubmitting ||
                    uploading ||
                    !mediaUrl ||
                    charsRemaining < 0 ||
                    !isScheduleValid
                  }
                  onClick={handleUpdatePost}
                  className="bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="mr-2 size-4 animate-spin" />
                      {t('composer.updating')}
                    </>
                  ) : (
                    t('composer.updatePost')
                  )}
                </Button>
              </>
            ) : canPublish ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmitting || uploading}
                  onClick={handleSaveDraft}
                >
                  {t('composer.saveDraft')}
                </Button>

                <Button
                  type="button"
                  disabled={
                    isSubmitting ||
                    uploading ||
                    !mediaUrl ||
                    charsRemaining < 0 ||
                    (Boolean(scheduledAt) &&
                      (!parsedScheduleDate || !isScheduleValid))
                  }
                  onClick={scheduledAt ? handleSchedule : handlePublishNow}
                  className="bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="mr-2 size-4 animate-spin" />
                      {t('composer.publishing')}
                    </>
                  ) : scheduledAt ? (
                    t('composer.scheduleFor', {
                      time: formatScheduleTime(scheduledAt),
                    })
                  ) : (
                    t('composer.publishNow')
                  )}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                disabled={isSubmitting || uploading || charsRemaining < 0}
                onClick={handleSaveDraft}
                className="bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" />
                    {t('composer.publishing')}
                  </>
                ) : (
                  <>
                    <FileCheck className="mr-2 size-4" />
                    {t('composer.submitForReview')}
                  </>
                )}
              </Button>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Template Picker Dialog */}
      <TemplatePicker
        open={templatePickerOpen}
        onOpenChange={setTemplatePickerOpen}
        onSelectTemplate={handleSelectTemplate}
      />

      {/* Property Attach Picker Dialog */}
      <PropertyAttachPicker
        open={propertyPickerOpen}
        onOpenChange={setPropertyPickerOpen}
        accountId={accountId}
        onSelectProperty={handleSelectProperty}
      />
    </>
  );
}
