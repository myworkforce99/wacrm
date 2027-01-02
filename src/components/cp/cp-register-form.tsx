'use client';

import { useState, useEffect } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { formatINR } from '@/lib/currency';
import {
  normalizePhone,
  parseInternationalPhone,
} from '@/lib/whatsapp/phone-utils';

interface PortalPropertyOption {
  id: string;
  title: string;
  location: string | null;
  configuration: string | null;
  price: number | null;
}

interface CpRegisterFormProps {
  slug: string;
  workspaceName: string;
  logoUrl: string | null;
  protectionDays: number;
  properties: PortalPropertyOption[];
}

type SubmissionResult =
  | {
      kind: 'registered' | 'already_protected';
      registrationId: string;
      protectedUntil: string;
    }
  | {
      kind: 'duplicate_rejected' | 'error';
      message: string;
    };

export function CpRegisterForm({
  slug,
  workspaceName,
  logoUrl,
  protectionDays,
  properties,
}: CpRegisterFormProps) {
  const [cpName, setCpName] = useState('');
  const [cpPhone, setCpPhone] = useState('');
  const [cpCompany, setCpCompany] = useState('');
  const [cpReraId, setCpReraId] = useState('');
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [propertyId, setPropertyId] = useState('');
  const [budgetText, setBudgetText] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<SubmissionResult | null>(null);

  const storageKey = `cp_partner_profile:${slug}`;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        cpName?: string;
        cpPhone?: string;
        cpCompany?: string;
        cpReraId?: string;
      };
      if (saved.cpName) setCpName(saved.cpName);
      if (saved.cpPhone) setCpPhone(saved.cpPhone);
      if (saved.cpCompany) setCpCompany(saved.cpCompany);
      if (saved.cpReraId) setCpReraId(saved.cpReraId);
    } catch {
      // ignore storage unavailability
    }
  }, [storageKey]);

  const formatPhoneOnBlur = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return trimmed;
    const digits = normalizePhone(trimmed);
    if (!trimmed.startsWith('+') && /^[6-9]\d{9}$/.test(digits)) {
      return parseInternationalPhone(`+91${digits}`) || trimmed;
    }
    if (trimmed.startsWith('+')) {
      return parseInternationalPhone(trimmed) || trimmed;
    }
    return trimmed;
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ cpName, cpPhone, cpCompany, cpReraId })
      );
    } catch {
      // non-fatal
    }
    setSubmitting(true);
    setResult(null);

    try {
      const res = await fetch(
        `/api/public/cp/${encodeURIComponent(slug)}/register`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cp_name: cpName,
            cp_phone: cpPhone,
            cp_company: cpCompany || null,
            cp_rera_id: cpReraId || null,
            lead_name: leadName,
            lead_phone: leadPhone,
            property_id: propertyId || null,
            budget_text: budgetText || null,
            notes: notes || null,
          }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as {
        status?: string;
        registrationId?: string;
        protectedUntil?: string;
        error?: string;
      };

      if (
        res.ok &&
        (json.status === 'registered' || json.status === 'already_protected')
      ) {
        setResult({
          kind: json.status,
          registrationId: json.registrationId || 'REF',
          protectedUntil: json.protectedUntil || '',
        });
        if (json.status === 'registered') {
          setLeadName('');
          setLeadPhone('');
          setBudgetText('');
          setNotes('');
        }
        return;
      }

      if (json.status === 'duplicate_rejected' || res.status === 409) {
        setResult({
          kind: 'duplicate_rejected',
          message:
            json.error || 'This client is already registered in our system.',
        });
        return;
      }

      setResult({
        kind: 'error',
        message:
          json.error || 'Could not submit registration. Please verify fields.',
      });
    } catch {
      setResult({
        kind: 'error',
        message: 'Network error. Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-8 sm:py-12">
      {/* Header */}
      <div className="mb-6 text-center">
        <div className="mb-3 inline-flex items-center justify-center gap-2.5">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoUrl}
              alt={workspaceName}
              className="border-border h-11 w-11 rounded-xl border object-cover"
            />
          ) : (
            <div className="bg-primary/10 text-primary flex h-11 w-11 items-center justify-center rounded-xl">
              <Building2 className="size-6" />
            </div>
          )}
          <div className="text-left">
            <p className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
              Channel Partner Portal
            </p>
            <h1 className="text-foreground text-lg font-bold sm:text-xl">
              {workspaceName}
            </h1>
          </div>
        </div>

        <div className="bg-primary/10 text-primary inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium">
          <ShieldCheck className="size-3.5" />
          <span>{protectionDays}-Day Timestamped Lead Protection</span>
        </div>
      </div>

      {/* Submission Feedback Banner */}
      {result && (
        <div className="mb-6">
          {result.kind === 'registered' ||
          result.kind === 'already_protected' ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div className="space-y-1">
                  <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                    {result.kind === 'registered'
                      ? 'Client Lead Registered & Protected'
                      : 'Lead Already Active Under Your Protection'}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    Reference ID:{' '}
                    <span className="text-foreground font-mono font-semibold">
                      {result.registrationId.slice(0, 8).toUpperCase()}
                    </span>
                    {result.protectedUntil && (
                      <>
                        {' · '}Protected until{' '}
                        <span className="text-foreground font-medium">
                          {new Date(result.protectedUntil).toLocaleDateString(
                            'en-IN',
                            {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            }
                          )}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
                <div>
                  <p className="font-semibold text-amber-800 dark:text-amber-300">
                    {result.kind === 'duplicate_rejected'
                      ? 'Client Already Registered'
                      : 'Submission Failed'}
                  </p>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    {'message' in result ? result.message : ''}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Intake Card */}
      <form
        onSubmit={handleSubmit}
        className="border-border bg-card space-y-6 rounded-2xl border p-5 shadow-xs sm:p-6"
      >
        {/* Partner Details */}
        <section className="space-y-3">
          <h2 className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
            1. Channel Partner Details
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cp-name" className="text-xs font-medium">
                Your Name *
              </Label>
              <Input
                id="cp-name"
                required
                value={cpName}
                onChange={(e) => setCpName(e.target.value)}
                placeholder="e.g. Rajesh Sharma"
                className="text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cp-phone" className="text-xs font-medium">
                Your Mobile *
              </Label>
              <Input
                id="cp-phone"
                required
                type="tel"
                value={cpPhone}
                onChange={(e) => setCpPhone(e.target.value)}
                onBlur={() => setCpPhone((v) => formatPhoneOnBlur(v))}
                placeholder="+91 98765 43210"
                className="text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cp-company" className="text-xs font-medium">
                Agency / Firm Name
              </Label>
              <Input
                id="cp-company"
                value={cpCompany}
                onChange={(e) => setCpCompany(e.target.value)}
                placeholder="e.g. Sharma Realtors"
                className="text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cp-rera" className="text-xs font-medium">
                CP RERA ID (Optional)
              </Label>
              <Input
                id="cp-rera"
                value={cpReraId}
                onChange={(e) => setCpReraId(e.target.value)}
                placeholder="e.g. A518000..."
                className="font-mono text-xs"
              />
            </div>
          </div>
        </section>

        {/* Client Details */}
        <section className="border-border space-y-3 border-t pt-5">
          <h2 className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
            2. Client / Buyer Registration
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="lead-name" className="text-xs font-medium">
                Client Name *
              </Label>
              <Input
                id="lead-name"
                required
                value={leadName}
                onChange={(e) => setLeadName(e.target.value)}
                placeholder="e.g. Priya Nair"
                className="text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-phone" className="text-xs font-medium">
                Client Mobile *
              </Label>
              <Input
                id="lead-phone"
                required
                type="tel"
                value={leadPhone}
                onChange={(e) => setLeadPhone(e.target.value)}
                onBlur={() => setLeadPhone((v) => formatPhoneOnBlur(v))}
                placeholder="+91 98111 22333"
                className="text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cp-property" className="text-xs font-medium">
                Project / Property
              </Label>
              <select
                id="cp-property"
                value={propertyId}
                onChange={(e) => setPropertyId(e.target.value)}
                className="border-input bg-background text-foreground h-9 w-full rounded-md border px-2.5 text-xs outline-none"
              >
                <option value="">General Inquiry / Any Project</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                    {p.location ? ` (${p.location})` : ''}
                    {p.price ? ` — ${formatINR(p.price)}` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-budget" className="text-xs font-medium">
                Approx. Budget
              </Label>
              <Input
                id="lead-budget"
                value={budgetText}
                onChange={(e) => setBudgetText(e.target.value)}
                placeholder="e.g. 1.2 Cr"
                className="text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="lead-notes" className="text-xs font-medium">
              Notes & Visit Preference
            </Label>
            <Textarea
              id="lead-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Looking for 3BHK high-floor unit, planning site visit this Sunday"
              rows={2}
              maxLength={1000}
              className="text-xs"
            />
          </div>
        </section>

        <Button
          type="submit"
          disabled={submitting}
          className="h-11 w-full gap-2 text-sm font-semibold"
        >
          {submitting ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <UserPlus className="size-4" />
          )}
          Register & Lock Lead Protection
        </Button>

        <p className="text-muted-foreground text-center text-[11px]">
          Submissions are timestamped for {protectionDays}-day attribution.
          Existing CRM leads are automatically rejected to prevent overlap.
        </p>
      </form>
    </main>
  );
}
