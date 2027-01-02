'use client';

import { useState, useRef } from 'react';
import * as xlsx from 'xlsx';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { parseBudget } from '@/lib/contacts/parse-budget';
import {
  ChevronLeft,
  Upload,
  TableProperties,
  PlayCircle,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import { OnboardingIllustration } from '@/components/visuals';
import Link from 'next/link';
import { useAuth } from '@/hooks/use-auth';
import { canEditSettings } from '@/lib/auth/roles';
import { useTranslations } from 'next-intl';

const CRM_FIELD_IDS = [
  'ignore',
  'name',
  'phone',
  'email',
  'source',
  'budget_min',
  'budget_max',
  'location',
  'bhk_config',
  'stage',
  'notes',
] as const;

function smartMapHeader(header: string): string {
  const h = header.toLowerCase().replace(/[^a-z]/g, '');
  if (h.includes('name')) return 'name';
  if (
    h.includes('phone') ||
    h.includes('mobile') ||
    h.includes('contact') ||
    h.includes('whatsapp') ||
    h === 'number' ||
    h === 'ph'
  )
    return 'phone';
  if (h.includes('email')) return 'email';
  if (
    h.includes('source') ||
    h.includes('campaign') ||
    h.includes('platform') ||
    h.includes('channel')
  )
    return 'source';
  if (h.includes('min') && h.includes('budget')) return 'budget_min';
  if (h.includes('max') && h.includes('budget')) return 'budget_max';
  if (h.includes('budget')) return 'budget_min'; // fallback
  if (
    h.includes('location') ||
    h.includes('city') ||
    h.includes('area') ||
    h.includes('locality') ||
    h.includes('project')
  )
    return 'location';
  if (h.includes('bhk') || h.includes('type') || h.includes('config'))
    return 'bhk_config';
  if (h.includes('stage') || h.includes('status')) return 'stage';
  if (
    h.includes('note') ||
    h.includes('remark') ||
    h.includes('comment') ||
    h.includes('query') ||
    h.includes('requirement')
  )
    return 'notes';
  if (h.includes('tag') || h.includes('label')) return 'tags';
  return 'ignore';
}

function parseIndianMobile(raw: string): string {
  let cleaned = String(raw).replace(/[\s-]/g, '');
  if (cleaned.startsWith('0') && cleaned.length > 1)
    cleaned = cleaned.substring(1);
  if (cleaned.length === 10 && /^[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  if (!cleaned.startsWith('+')) {
    return `+${cleaned}`;
  }
  return cleaned;
}

export default function ImportLeadsPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { accountRole, profileLoading } = useAuth();
  const tImport = useTranslations('Contacts.importPage');

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [headers, setHeaders] = useState<string[]>([]);
  const [data, setData] = useState<unknown[][]>([]);
  const [mapping, setMapping] = useState<Record<number, string>>({});
  const [autoRoute, setAutoRoute] = useState(true);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<{
    created?: number;
    skipped?: number;
    errors?: number;
  } | null>(null);

  if (profileLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="text-primary size-6 animate-spin" />
      </div>
    );
  }

  if (!accountRole || !canEditSettings(accountRole)) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center px-4">
        <div className="border-border bg-card w-full max-w-md rounded-2xl border p-6 text-center shadow-xs">
          <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400">
            <ShieldAlert className="size-5" />
          </div>
          <h2 className="text-foreground text-base font-semibold">
            {tImport('adminRequiredTitle')}
          </h2>
          <p className="text-muted-foreground mt-1.5 text-sm">
            {tImport('adminRequiredDesc')}
          </p>
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link href="/contacts" />}
            className="mt-5"
          >
            <ChevronLeft className="mr-1 size-4" />
            {tImport('backToLeads')}
          </Button>
        </div>
      </div>
    );
  }

  const processFile = (f: File) => {
    setFile(f);

    const reader = new FileReader();
    reader.onerror = () => {
      toast.error(tImport('unreadableFile'));
    };
    reader.onload = (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = xlsx.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        if (!wsname || !wb.Sheets[wsname]) {
          toast.error(tImport('emptySheet'));
          return;
        }
        const ws = wb.Sheets[wsname];
        const rawData: unknown[][] = xlsx.utils.sheet_to_json(ws, {
          header: 1,
        });

        if (rawData.length < 2) {
          toast.error(tImport('minRowsError'));
          return;
        }

        const h = rawData[0].map(String);
        const rows = rawData
          .slice(1)
          .filter((r) => r.length > 0 && r.some((cell) => cell));

        if (rows.length > 2000) {
          toast.error(tImport('maxRowsError'));
          return;
        }

        const initialMapping: Record<number, string> = {};
        h.forEach((header, idx) => {
          initialMapping[idx] = smartMapHeader(header);
        });

        setHeaders(h);
        setData(rows);
        setMapping(initialMapping);
        setStep(2);
      } catch (err) {
        console.error(err);
        toast.error(tImport('parseError'));
      }
    };
    reader.readAsBinaryString(f);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) processFile(f);
  };

  const handleImport = async () => {
    // Validate that mobile is mapped
    const hasPhone = Object.values(mapping).includes('phone');
    if (!hasPhone) {
      toast.error(tImport('missingPhoneMap'));
      return;
    }

    setImporting(true);

    try {
      const payload = data.map((row) => {
        const mappedRow: Record<string, unknown> = {};
        headers.forEach((_, idx) => {
          const field = mapping[idx];
          if (field && field !== 'ignore') {
            const val = row[idx];
            if (val !== undefined && val !== null) {
              if (field === 'phone')
                mappedRow[field] = parseIndianMobile(String(val));
              else if (field === 'budget_min' || field === 'budget_max')
                mappedRow[field] = parseBudget(String(val));
              else mappedRow[field] = String(val);
            }
          }
        });
        return mappedRow;
      });

      const res = await fetch(
        `/api/contacts/import${autoRoute ? '?auto_route=true' : ''}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || tImport('importFailed'));

      setResult(json);
      setStep(3);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tImport('importError'));
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="w-full space-y-6">
      <div className="flex items-center gap-4">
        <Button
          variant="ghost"
          size="icon"
          nativeButton={false}
          render={<Link href="/contacts" />}
          aria-label={tImport('backToLeads')}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <div>
          <h2 className="text-xl font-bold">{tImport('title')}</h2>
          <p className="text-muted-foreground text-sm">{tImport('subtitle')}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 border-b pb-4">
        <div
          className={`flex items-center gap-2 ${step >= 1 ? 'text-primary' : 'text-muted-foreground'}`}
        >
          <Upload className="size-4" /> <span>{tImport('stepUpload')}</span>
        </div>
        <div className="bg-border h-px w-8" />
        <div
          className={`flex items-center gap-2 ${step >= 2 ? 'text-primary' : 'text-muted-foreground'}`}
        >
          <TableProperties className="size-4" />{' '}
          <span>{tImport('stepMap')}</span>
        </div>
        <div className="bg-border h-px w-8" />
        <div
          className={`flex items-center gap-2 ${step >= 3 ? 'text-primary' : 'text-muted-foreground'}`}
        >
          <PlayCircle className="size-4" /> <span>{tImport('stepResult')}</span>
        </div>
      </div>

      {step === 1 && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) processFile(f);
          }}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed py-24 transition-colors ${
            isDragging
              ? 'border-primary bg-primary/5'
              : 'border-border/80 bg-card hover:border-primary/50'
          }`}
        >
          <input
            type="file"
            ref={fileInputRef}
            className="hidden"
            accept=".csv,.xlsx"
            onChange={handleFileUpload}
          />
          <OnboardingIllustration
            variant="contacts-import"
            className="mb-4 h-28 md:h-36"
          />
          <h3 className="text-foreground mb-2 text-lg font-semibold">
            {isDragging ? tImport('dropHere') : tImport('selectOrDrop')}
          </h3>
          <p className="text-muted-foreground mb-6 text-sm">
            {tImport('supportedFormats')}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] rounded-full px-6"
            >
              {tImport('browseFiles')}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px] rounded-full px-5"
              onClick={(e) => {
                e.stopPropagation();
                const sampleCsv = [
                  'name,phone,email,source,budget_min,budget_max,location,bhk_config,notes,tags',
                  'Rahul Verma,+919876543210,rahul@example.in,99acres,90L,1.4Cr,"Whitefield, Bengaluru",3BHK,"Looking for ready-to-move","🔥 Hot, 99acres"',
                  'Anita Desai,+919812345678,anita@example.in,MagicBricks,60L,85L,"Powai, Mumbai",2BHK,"Needs home loan","🟡 Warm, Loan Inquiry"',
                ].join('\n');
                const blob = new Blob([sampleCsv], {
                  type: 'text/csv;charset=utf-8;',
                });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = 'wacrm-leads-sample.csv';
                link.click();
                URL.revokeObjectURL(url);
              }}
            >
              Download sample CSV
            </Button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-6">
          <div className="border-border bg-card overflow-x-auto rounded-xl border shadow-xs">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left">
                <tr className="border-border border-b">
                  <th className="text-muted-foreground p-3 font-medium whitespace-nowrap">
                    {tImport('colFileHeader')}
                  </th>
                  <th className="text-muted-foreground p-3 font-medium whitespace-nowrap">
                    {tImport('colCrmField')}
                  </th>
                  <th className="text-muted-foreground p-3 font-medium whitespace-nowrap">
                    {tImport('colPreviewRow')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-border/60 divide-y">
                {headers.map((header, idx) => (
                  <tr key={idx} className="hover:bg-muted/30 transition-colors">
                    <td className="text-foreground p-3 font-medium whitespace-nowrap">
                      {header}
                    </td>
                    <td className="p-3">
                      <Select
                        value={mapping[idx]}
                        onValueChange={(v) =>
                          v &&
                          setMapping((prev) => ({
                            ...prev,
                            [idx]: v,
                          }))
                        }
                      >
                        <SelectTrigger className="h-8 min-w-[150px] text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CRM_FIELD_IDS.map((fieldId) => (
                            <SelectItem key={fieldId} value={fieldId}>
                              {tImport(`fields.${fieldId}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="text-muted-foreground max-w-[200px] truncate p-3 text-xs">
                      {data[0] ? String(data[0][idx] || '') : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <label className="text-foreground flex cursor-pointer items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={autoRoute}
                onChange={(e) => setAutoRoute(e.target.checked)}
                className="accent-primary size-4 rounded"
              />
              <span>
                Auto-assign imported leads using routing rules &amp; trigger
                welcome automations
              </span>
            </label>
            <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
              <Button
                variant="outline"
                onClick={() => setStep(1)}
                className="border-border"
              >
                {tImport('cancelBtn')}
              </Button>
              <Button onClick={handleImport} disabled={importing}>
                {importing
                  ? tImport('importingBtn')
                  : tImport('importCountBtn', { count: data.length })}
              </Button>
            </div>
          </div>
        </div>
      )}

      {step === 3 && result && (
        <div className="bg-card border-border space-y-4 rounded-xl border p-6 text-center shadow-xs">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <PlayCircle className="size-6" />
          </div>
          <h2 className="text-foreground text-xl font-semibold">
            {tImport('importCompleteTitle')}
          </h2>
          <div className="flex justify-center gap-8 pt-4">
            <div>
              <p className="text-3xl font-bold text-emerald-600 dark:text-emerald-400">
                {result.created}
              </p>
              <p className="text-muted-foreground text-sm">
                {tImport('statImported')}
              </p>
            </div>
            <div>
              <p className="text-3xl font-bold text-amber-500 dark:text-amber-400">
                {result.skipped}
              </p>
              <p className="text-muted-foreground text-sm">
                {tImport('statSkipped')}
              </p>
            </div>
            <div>
              <p className="text-3xl font-bold text-rose-500 dark:text-rose-400">
                {result.errors}
              </p>
              <p className="text-muted-foreground text-sm">
                {tImport('statErrors')}
              </p>
            </div>
          </div>
          <div className="pt-6">
            <Link href="/contacts">
              <Button>{tImport('goToLeadsBtn')}</Button>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
