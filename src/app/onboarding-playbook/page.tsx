'use client';

import { useState, useId } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  CheckCircle2,
  AlertTriangle,
  Copy,
  ExternalLink,
  ShieldCheck,
  Terminal,
  Building2,
  PhoneCall,
  Smartphone,
  Key,
  Webhook,
  Send,
  HelpCircle,
  Sparkles,
  ArrowRight,
  ChevronRight,
  RotateCcw,
  Layers,
  FileText,
  UserCheck,
  Calendar,
  Lock,
  Globe,
  RefreshCw,
  Search,
  MessageSquare,
  BadgeCheck,
  Settings,
  LayoutDashboard,
  Cpu,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';

// Types for interactive state
type OnboardingTrack = 'greenfield' | 'mobile-migration' | 'bsp-migration';
type AudienceMode = 'customer' | 'developer';

interface ChecklistItem {
  id: string;
  label: string;
  detail: string;
  roles: ('customer' | 'developer')[];
}

interface StepData {
  step: number;
  title: string;
  badge: string;
  summary: string;
  customerSummary: string;
  devSummary: string;
  checklist: ChecklistItem[];
}

export default function OnboardingPlaybookPage() {
  const [track, setTrack] = useState<OnboardingTrack>('greenfield');
  const [audience, setAudience] = useState<AudienceMode>('customer');
  const [activeStep, setActiveStep] = useState<number>(1);
  const [completedItems, setCompletedItems] = useState<Record<string, boolean>>(
    {}
  );

  // Credential Validator State
  const [testPhoneId, setTestPhoneId] = useState('');
  const [testWabaId, setTestWabaId] = useState('');
  const [testToken, setTestToken] = useState('');
  const [testPin, setTestPin] = useState('');

  // Webhook Generator State
  const [customDomain, setCustomDomain] = useState('crm.skylinegroup.com');
  const [generatedVerifyToken, setGeneratedVerifyToken] = useState(
    'Skyline_Verify_2026_wA9'
  );

  // WhatsApp Chat Simulator State
  const [chatMessages, setChatMessages] = useState<
    Array<{
      sender: 'user' | 'bot';
      text: string;
      time: string;
      buttons?: string[];
    }>
  >([
    {
      sender: 'user',
      text: 'Hi, I saw your Ad on Housing.com for Skyline Emerald 3BHK. Please share brochure and pricing.',
      time: '10:14 AM',
    },
    {
      sender: 'bot',
      text: 'Welcome to Skyline Realty! 🏙️\nI am your 24/7 Property Assistant. I have located the brochure for Skyline Emerald. Which configuration are you interested in?',
      time: '10:14 AM',
      buttons: ['2 BHK (1250 sq.ft)', '3 BHK (1850 sq.ft)', '4 BHK Villa'],
    },
  ]);
  const [selectedBhk, setSelectedBhk] = useState<string | null>(null);
  const [assignedAgent, setAssignedAgent] = useState<boolean>(false);

  // Error diagnostic search state
  const [selectedErrorCode, setSelectedErrorCode] = useState<string>('190');

  // Template Previewer State
  const [templateType, setTemplateType] = useState<
    'brochure' | 'visit_reminder' | 'price_drop'
  >('brochure');
  const [clientName, setClientName] = useState('Vikram Sharma');
  const [projectName, setProjectName] = useState('Skyline Grandeur');

  // Checklist definitions
  const steps: StepData[] = [
    {
      step: 1,
      title: 'Business Legal Verification',
      badge: 'Identity & Trust',
      summary:
        'Establish the official legal identity of the real estate entity with Meta.',
      customerSummary:
        'Submit legal business documents (GST Certificate, Incorporation, utility bill) and official company email to obtain Meta Verified status.',
      devSummary:
        'Meta Business Portfolio must pass Business Verification to raise messaging limits from 250 to 1,000+ daily conversations and approve official display names.',
      checklist: [
        {
          id: 'step1_gst',
          label: 'GST / Incorporation Certificate Ready',
          detail:
            'Must display the exact legal registered business name and address.',
          roles: ['customer', 'developer'],
        },
        {
          id: 'step1_utility',
          label: 'Utility Bill (within 90 days)',
          detail: 'Electricity or landline bill matching company address.',
          roles: ['customer'],
        },
        {
          id: 'step1_email',
          label: 'Corporate Domain Email (Not Gmail/Yahoo)',
          detail: 'E.g., contact@skylinegroup.com with live matching website.',
          roles: ['customer', 'developer'],
        },
        {
          id: 'step1_2fa',
          label: '2-Factor Authentication (2FA) on Personal FB Admin',
          detail:
            'Meta requires 2FA on the admin user managing the Business Portfolio.',
          roles: ['customer', 'developer'],
        },
      ],
    },
    {
      step: 2,
      title: 'SIM & Phone Number Readiness',
      badge: 'Telephony',
      summary:
        'Prepare the dedicated WhatsApp number for Cloud API activation.',
      customerSummary:
        track === 'mobile-migration'
          ? 'CRITICAL: Open WhatsApp Business on your phone, go to Settings → Account → Delete My Account. Cellular SIM remains active for OTP.'
          : 'Acquire a dedicated SIM card or virtual landline capable of receiving SMS or voice call OTP verification.',
      devSummary:
        'Meta Cloud API requires numbers to be deregistered from consumer WhatsApp mobile servers before binding to a WABA. Number must not be active on any phone app.',
      checklist: [
        {
          id: 'step2_sim_active',
          label: 'Active Cellular Network / Voice Call Ready',
          detail: 'Must receive immediate SMS or automated voice call OTP.',
          roles: ['customer'],
        },
        {
          id: 'step2_deregister',
          label:
            track === 'mobile-migration'
              ? 'Delete Account in WhatsApp Mobile App'
              : 'Clean / Unregistered Number',
          detail:
            track === 'mobile-migration'
              ? 'WhatsApp App → Settings → Account → Delete My Account (DO NOT just uninstall).'
              : 'Number has never been used on WhatsApp or was cleared 5+ minutes ago.',
          roles: ['customer', 'developer'],
        },
        {
          id: 'step2_pin',
          label: 'Set 6-Digit Two-Step Verification PIN',
          detail:
            'Configured in WhatsApp Manager → Phone numbers → Two-step verification.',
          roles: ['customer', 'developer'],
        },
      ],
    },
    {
      step: 3,
      title: 'Meta Developer App & WhatsApp Product',
      badge: 'Meta Infrastructure',
      summary:
        'Register the Meta Developer application and configure WhatsApp Cloud API.',
      customerSummary:
        'Authorize technical team as an administrator in your Meta Business Portfolio so they can bind the developer app.',
      devSummary:
        'Create App in developers.facebook.com with Type: Business. Add WhatsApp product. Note App ID and App Secret in App Settings → Basic.',
      checklist: [
        {
          id: 'step3_app_created',
          label: 'Developer App Created (Type: Business)',
          detail: 'Created under the real estate company Business Portfolio.',
          roles: ['developer'],
        },
        {
          id: 'step3_product_added',
          label: 'WhatsApp Product Added to App',
          detail: 'Found under Add products to your app → WhatsApp → Set up.',
          roles: ['developer'],
        },
        {
          id: 'step3_number_verified',
          label: 'Phone Number Added & OTP Verified',
          detail: 'Added under WhatsApp → API Setup with Real Estate category.',
          roles: ['developer', 'customer'],
        },
      ],
    },
    {
      step: 4,
      title: 'System User & Permanent Access Token',
      badge: 'Security & Auth',
      summary: 'Generate a non-expiring production token with proper scopes.',
      customerSummary:
        'Confirm Admin System User creation in Meta Business Settings. Avoid temporary 24-hour tokens that break communications.',
      devSummary:
        'Business Settings → System Users → Add Admin User → Assign WABA Asset (Full Control) → Generate Token with Expiry: NEVER, Scopes: whatsapp_business_management, whatsapp_business_messaging.',
      checklist: [
        {
          id: 'step4_system_user',
          label: 'Admin System User Created',
          detail:
            'Name e.g., wacrm-system-user with Admin role in Business Settings.',
          roles: ['developer'],
        },
        {
          id: 'step4_asset_assigned',
          label: 'WABA Asset Assigned (Full Control)',
          detail:
            'System user given Manage WhatsApp Account permission under WhatsApp accounts.',
          roles: ['developer'],
        },
        {
          id: 'step4_permanent_token',
          label: 'Permanent Token Generated (Never Expire)',
          detail:
            'Scoped with whatsapp_business_management & whatsapp_business_messaging.',
          roles: ['developer'],
        },
      ],
    },
    {
      step: 5,
      title: 'Webhook & Server Handshake',
      badge: 'Networking',
      summary: 'Establish real-time event delivery from Meta to WaCRM.',
      customerSummary:
        'Ensure custom domain or SSL certificate is ready so WhatsApp messages route securely into your CRM inbox.',
      devSummary:
        'Set Callback URL to https://<host>/api/whatsapp/webhook, verify token handshake, subscribe to messages field, and configure META_APP_SECRET in server environment.',
      checklist: [
        {
          id: 'step5_url_configured',
          label: 'Callback URL & Verify Token Saved in Meta',
          detail: 'Meta Developers → WhatsApp → Configuration → Edit Webhook.',
          roles: ['developer'],
        },
        {
          id: 'step5_messages_subscribed',
          label: 'Subscribed to "messages" Field',
          detail:
            'Manage webhook fields → Subscribe to messages & template status.',
          roles: ['developer'],
        },
        {
          id: 'step5_env_configured',
          label: 'META_APP_SECRET & ENCRYPTION_KEY in .env.local',
          detail:
            'Ensures HMAC signature verification and AES-256-GCM token security.',
          roles: ['developer'],
        },
      ],
    },
    {
      step: 6,
      title: 'WaCRM Settings Connection',
      badge: 'In-App Activation',
      summary:
        'Link credentials inside WaCRM and execute the 4-stage validation.',
      customerSummary:
        'Open Settings → WhatsApp connection in WaCRM, input Phone ID, WABA ID, Token, and PIN, and click Save Configuration.',
      devSummary:
        'Server performs verify_number (GET /{phone_id}), waba_phone_numbers check, register (POST /register with PIN), and subscribe_waba (POST /subscribed_apps).',
      checklist: [
        {
          id: 'step6_ids_entered',
          label: 'Phone Number ID & WABA ID Entered',
          detail: 'Numeric digit strings verified from Meta API Setup.',
          roles: ['customer', 'developer'],
        },
        {
          id: 'step6_pin_entered',
          label: 'Two-Step 6-Digit PIN Entered',
          detail:
            'Required for Cloud API registration POST /{phone_id}/register.',
          roles: ['customer', 'developer'],
        },
        {
          id: 'step6_saved_connected',
          label: 'Green "Connected" & "Registered" Badges Confirmed',
          detail:
            'Click Test API Connection to confirm bidirectional heartbeat.',
          roles: ['customer', 'developer'],
        },
      ],
    },
    {
      step: 7,
      title: 'Real Estate Go-Live & Workflows',
      badge: 'Production Launch',
      summary:
        'Activate qualification bot, site visit reminders, and team routing.',
      customerSummary:
        'Invite sales agents, set up property brochures, test lead capture from 99acres/Housing.com, and start closing deals!',
      devSummary:
        'Verify seeded 5-stage RE pipeline (New, Contacted, Site Visit, Negotiation, Closed), activate Real Estate Qualifier Flow in /flows, and connect portal webhooks in /integrations.',
      checklist: [
        {
          id: 'step7_pipeline_checked',
          label: '5-Stage Real Estate Pipeline Verified',
          detail:
            'Inspect /pipelines: New, Contacted, Site Visit, Negotiation, Closed.',
          roles: ['customer', 'developer'],
        },
        {
          id: 'step7_qualifier_flow',
          label: 'Real Estate Qualifier Bot Activated',
          detail: 'Open /flows and toggle Qualifier Flow from Draft to Active.',
          roles: ['customer', 'developer'],
        },
        {
          id: 'step7_site_visit_automations',
          label: 'T-24h & T-2h Site Visit Reminders Active',
          detail:
            'Automated WhatsApp confirmation and pickup instructions ready.',
          roles: ['customer'],
        },
        {
          id: 'step7_team_invited',
          label: 'Sales Agents & Managers Invited to /team',
          detail:
            'Ensure team members toggle presence to Online for round-robin routing.',
          roles: ['customer'],
        },
      ],
    },
  ];

  // Calculate progress
  const totalItems = steps.flatMap((s) => s.checklist).length;
  const completedCount = Object.values(completedItems).filter(Boolean).length;
  const progressPercent = Math.round((completedCount / totalItems) * 100);

  const toggleCheck = (id: string) => {
    setCompletedItems((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const copyToClipboard = (text: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      toast.success(`${label} copied to clipboard!`);
    }
  };

  // Error code definitions for diagnostic finder
  const errorMap: Record<
    string,
    {
      title: string;
      step: string;
      reason: string;
      fix: string;
      type: 'warning' | 'danger' | 'info';
    }
  > = {
    '190': {
      title: 'Meta Error 190 / 463: Access Token Expired',
      step: 'verify_number',
      reason:
        'A temporary 24-hour token from the Meta Developer "API Setup" tab was pasted instead of a Permanent System User token.',
      fix: 'Open Meta Business Settings → Users → System Users → Select Admin User → Generate Token with Expiry: NEVER and whatsapp_business_* permissions. Paste into WaCRM.',
      type: 'danger',
    },
    '10': {
      title: 'Meta Error 10 / 200–299: Insufficient Permissions',
      step: 'subscribe_waba',
      reason:
        'The System User token lacks whatsapp_business_management permission or was never assigned to the WhatsApp Business Account asset.',
      fix: 'In Meta Business Settings → System Users → click "Add Assets" → WhatsApp Accounts → select your WABA and toggle "Full control (Manage WhatsApp Account)". Then generate a new token.',
      type: 'warning',
    },
    '100': {
      title: 'Meta Error 100 / 33: Unsupported Get Request / Invalid ID',
      step: 'verify_number',
      reason:
        'Phone Number ID contains non-numeric characters, was mistyped, or you pasted the phone number digits (+91...) instead of the numeric Meta ID.',
      fix: 'Copy the numeric Phone number ID directly from Meta Developer Portal → WhatsApp → API Setup. It must only contain decimal digits.',
      type: 'danger',
    },
    mismatch: {
      title: 'Validation Error: Phone Number Under Different WABA',
      step: 'waba_phone_numbers',
      reason:
        'The Phone Number ID entered exists, but belongs to a different WhatsApp Business Account than the WABA ID entered.',
      fix: 'Check Meta API Setup screen: both the Phone Number ID and the WhatsApp Business Account ID displayed on the same page must be used together.',
      type: 'warning',
    },
    '133010': {
      title: 'Meta Error 133010: Number Not Registered with Cloud API',
      step: 'register',
      reason:
        'The phone number was verified via SMS, but has not completed the POST /register handshake with Meta Cloud API.',
      fix: 'Enter the 6-digit Two-Step Verification PIN set in WhatsApp Manager into the PIN field in WaCRM Settings and click Save Configuration.',
      type: 'info',
    },
    '133005': {
      title: 'Meta Error 133005 / 136025: Wrong Two-Step PIN',
      step: 'register',
      reason:
        'The 6-digit PIN entered in WaCRM does not match the Two-step verification PIN configured in WhatsApp Manager.',
      fix: 'Open WhatsApp Manager → Phone numbers → Two-step verification. Reset or re-enter the 6-digit PIN there, then save the identical PIN in WaCRM.',
      type: 'danger',
    },
    '131031': {
      title: 'Meta Error 131031 / 368: Account Restricted by Meta',
      step: 'Any Meta call',
      reason:
        'Meta has restricted or suspended the WhatsApp Business Account due to missing business verification, policy strikes, or unconfirmed portfolio details.',
      fix: 'Open Meta Business Manager → Account Quality (or WhatsApp Manager → Overview) to view the policy infraction and file an appeal.',
      type: 'danger',
    },
    '401': {
      title: 'HTTP 401: Webhook HMAC Signature Verification Failed',
      step: 'Inbound Webhook Delivery',
      reason:
        'Meta delivered a webhook signed with an App Secret that does not match the server’s META_APP_SECRET environment variable.',
      fix: 'In Meta Developer Portal → App Settings → Basic → copy the App Secret and set META_APP_SECRET in your server .env.local file.',
      type: 'warning',
    },
    '409': {
      title: 'HTTP 409 Conflict: Phone Number ID Already Claimed',
      step: 'handleSave in WaCRM',
      reason:
        'This specific WhatsApp Phone Number ID is already connected to another tenant or account on this WaCRM instance.',
      fix: 'A single WhatsApp phone number can only bind to one WaCRM account to avoid webhook race conditions. Connect a different number or release the previous account.',
      type: 'danger',
    },
  };

  return (
    <div className="bg-background text-foreground min-h-screen">
      {/* Top Glassmorphic Navigation Banner */}
      <header className="border-border/60 bg-background/80 sticky top-0 z-50 w-full border-b backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="bg-primary/10 text-primary border-primary/20 flex h-9 w-9 items-center justify-center rounded-xl border">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight sm:text-lg">
                  WaCRM Real Estate Playbook
                </span>
                <Badge
                  variant="outline"
                  className="border-emerald-500/30 bg-emerald-500/10 text-[11px] text-emerald-500"
                >
                  Interactive
                </Badge>
              </div>
              <p className="text-muted-foreground hidden text-xs sm:block">
                Step-by-step production onboarding for WhatsApp Cloud API & CRM
                Workflows
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Audience View Switcher */}
            <div className="bg-muted flex items-center rounded-lg p-0.5 text-xs">
              <button
                onClick={() => setAudience('customer')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-all ${
                  audience === 'customer'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Client View</span>
              </button>
              <button
                onClick={() => setAudience('developer')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-all ${
                  audience === 'developer'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Cpu className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Tech View</span>
              </button>
            </div>

            <Link href="/settings">
              <Button size="sm" variant="outline" className="gap-1.5 text-xs">
                <Settings className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Open CRM Settings</span>
              </Button>
            </Link>

            <Link href="/dashboard">
              <Button size="sm" className="gap-1.5 text-xs">
                <LayoutDashboard className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Dashboard</span>
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Hero Section */}
        <div className="border-primary/20 from-primary/10 via-background to-secondary/20 relative mb-8 overflow-hidden rounded-2xl border bg-linear-to-br p-6 sm:p-8">
          <div className="relative z-10 max-w-3xl">
            <div className="border-primary/30 bg-primary/10 text-primary mb-3 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium">
              <Sparkles className="h-3.5 w-3.5" />
              Real Estate Vertical CRM Architecture
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-balance sm:text-4xl">
              WhatsApp Business Onboarding & Setup Playbook
            </h1>
            <p className="text-muted-foreground mt-2 text-sm leading-relaxed sm:text-base">
              Whether you are launching with zero prior Meta experience or
              migrating an active WhatsApp Business number from a phone SIM or
              third-party BSP, follow this interactive guide to connect to Meta
              Cloud API v21.0 and activate your property qualification engine.
            </p>

            {/* Live Progress Bar */}
            <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
              <div className="flex-1">
                <div className="mb-1 flex justify-between text-xs font-semibold">
                  <span>
                    Setup Progress: {completedCount} of {totalItems} tasks
                    verified
                  </span>
                  <span className="text-primary">
                    {progressPercent}% Completed
                  </span>
                </div>
                <div className="bg-muted h-2.5 w-full overflow-hidden rounded-full">
                  <div
                    className="bg-primary h-full transition-all duration-500 ease-out"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCompletedItems({})}
                className="gap-1 self-start text-xs sm:self-auto"
              >
                <RotateCcw className="h-3 w-3" /> Reset Checklist
              </Button>
            </div>
          </div>
        </div>

        {/* Track Selector Bar (The 3 Onboarding Paths) */}
        <section className="mb-8">
          <div className="mb-3 flex flex-col gap-1">
            <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
              <Layers className="text-primary h-4 w-4" /> Select Your Onboarding
              Track
            </h2>
            <p className="text-muted-foreground text-xs">
              Choose the situation that matches your real estate business today.
              The steps below will customize automatically.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {/* Track 1 */}
            <div
              onClick={() => setTrack('greenfield')}
              className={`cursor-pointer rounded-xl border p-4 transition-all ${
                track === 'greenfield'
                  ? 'border-primary bg-primary/5 ring-primary shadow-md ring-1'
                  : 'border-border bg-card hover:border-primary/40'
              }`}
            >
              <div className="flex items-start justify-between">
                <Badge
                  variant={track === 'greenfield' ? 'default' : 'outline'}
                  className="text-[10px]"
                >
                  Track 1
                </Badge>
                <span className="text-muted-foreground text-xs">
                  ⏱️ ~30 Mins
                </span>
              </div>
              <h3 className="mt-2 text-sm font-semibold">
                Greenfield / Zero Meta
              </h3>
              <p className="text-muted-foreground mt-1 text-xs leading-normal">
                New real estate business with no Meta Business Portfolio, no
                developer app, and a clean SIM card.
              </p>
            </div>

            {/* Track 2A */}
            <div
              onClick={() => setTrack('mobile-migration')}
              className={`cursor-pointer rounded-xl border p-4 transition-all ${
                track === 'mobile-migration'
                  ? 'border-primary bg-primary/5 ring-primary shadow-md ring-1'
                  : 'border-border bg-card hover:border-primary/40'
              }`}
            >
              <div className="flex items-start justify-between">
                <Badge
                  variant={track === 'mobile-migration' ? 'default' : 'outline'}
                  className="text-[10px]"
                >
                  Track 2A
                </Badge>
                <span className="text-muted-foreground text-xs">
                  ⏱️ ~20 Mins
                </span>
              </div>
              <h3 className="mt-2 text-sm font-semibold">
                Migrating from Phone App
              </h3>
              <p className="text-muted-foreground mt-1 text-xs leading-normal">
                Already using WhatsApp Business on a mobile phone. Moving the
                number to Cloud API without losing telecom SIM.
              </p>
            </div>

            {/* Track 2B */}
            <div
              onClick={() => setTrack('bsp-migration')}
              className={`cursor-pointer rounded-xl border p-4 transition-all ${
                track === 'bsp-migration'
                  ? 'border-primary bg-primary/5 ring-primary shadow-md ring-1'
                  : 'border-border bg-card hover:border-primary/40'
              }`}
            >
              <div className="flex items-start justify-between">
                <Badge
                  variant={track === 'bsp-migration' ? 'default' : 'outline'}
                  className="text-[10px]"
                >
                  Track 2B
                </Badge>
                <span className="text-muted-foreground text-xs">
                  ⏱️ ~15 Mins
                </span>
              </div>
              <h3 className="mt-2 text-sm font-semibold">Migrating from BSP</h3>
              <p className="text-muted-foreground mt-1 text-xs leading-normal">
                Moving off third-party providers (WATI, Interakt, AiSensy,
                Twilio) directly to Meta Cloud API with 0% markup.
              </p>
            </div>
          </div>
        </section>

        {/* Two-Column Layout: Left Stepper & Checklist | Right Sandbox Simulators */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left Column: Interactive Stepper & Tasks (7 Cols) */}
          <div className="flex flex-col gap-6 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold tracking-tight">
                Onboarding Steps & Checklist
              </h2>
              <span className="text-muted-foreground text-xs">
                Showing{' '}
                {audience === 'customer'
                  ? 'Business Client View'
                  : 'Technical Developer View'}
              </span>
            </div>

            {/* Steps Accordion Cards */}
            <div className="space-y-4">
              {steps.map((s) => {
                const isSelected = activeStep === s.step;
                const stepChecklist = s.checklist.filter((item) =>
                  item.roles.includes(audience)
                );
                const stepCompleted = stepChecklist.every(
                  (item) => completedItems[item.id]
                );

                return (
                  <div
                    key={s.step}
                    className={`rounded-xl border transition-all ${
                      isSelected
                        ? 'border-primary/60 bg-card shadow-sm'
                        : 'border-border/80 bg-card/60 hover:border-border'
                    }`}
                  >
                    {/* Header */}
                    <div
                      onClick={() => setActiveStep(s.step)}
                      className="flex cursor-pointer items-center justify-between p-4"
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold transition-all ${
                            stepCompleted
                              ? 'bg-emerald-500 text-white'
                              : isSelected
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {stepCompleted ? (
                            <CheckCircle2 className="h-4 w-4" />
                          ) : (
                            s.step
                          )}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-semibold">{s.title}</h3>
                            <Badge variant="outline" className="text-[10px]">
                              {s.badge}
                            </Badge>
                          </div>
                          <p className="text-muted-foreground mt-0.5 line-clamp-1 text-xs">
                            {audience === 'customer'
                              ? s.customerSummary
                              : s.devSummary}
                          </p>
                        </div>
                      </div>
                      <ChevronRight
                        className={`text-muted-foreground h-4 w-4 transition-transform ${
                          isSelected ? 'text-primary rotate-90' : ''
                        }`}
                      />
                    </div>

                    {/* Expanded Content */}
                    {isSelected && (
                      <div className="border-border/50 space-y-4 border-t p-4 pt-3">
                        {/* Explanation Box */}
                        <div className="bg-muted/50 text-muted-foreground rounded-lg p-3 text-xs leading-relaxed">
                          <p className="text-foreground mb-1 font-medium">
                            {audience === 'customer'
                              ? 'What you need to do:'
                              : 'Technical Specification:'}
                          </p>
                          {audience === 'customer'
                            ? s.customerSummary
                            : s.devSummary}
                        </div>

                        {/* Checklist items */}
                        <div className="space-y-2">
                          <p className="text-foreground text-xs font-semibold">
                            Action Checklist:
                          </p>
                          {stepChecklist.map((item) => (
                            <label
                              key={item.id}
                              className={`flex cursor-pointer items-start gap-3 rounded-lg border p-2.5 text-xs transition-all ${
                                completedItems[item.id]
                                  ? 'text-foreground border-emerald-500/30 bg-emerald-500/5'
                                  : 'border-border bg-background hover:border-primary/30'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(completedItems[item.id])}
                                onChange={() => toggleCheck(item.id)}
                                className="border-primary text-primary focus:ring-primary mt-0.5 h-4 w-4 rounded-sm"
                              />
                              <div className="flex-1">
                                <span
                                  className={`font-medium ${completedItems[item.id] ? 'text-muted-foreground line-through' : ''}`}
                                >
                                  {item.label}
                                </span>
                                <p className="text-muted-foreground mt-0.5 text-[11px]">
                                  {item.detail}
                                </p>
                              </div>
                            </label>
                          ))}
                        </div>

                        {/* Interactive contextual quick link */}
                        <div className="flex items-center justify-between pt-1">
                          {s.step < 7 ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveStep(s.step + 1);
                              }}
                              className="text-primary ml-auto gap-1 text-xs"
                            >
                              Next Step: {steps[s.step]?.title}{' '}
                              <ArrowRight className="h-3 w-3" />
                            </Button>
                          ) : (
                            <span className="ml-auto flex items-center gap-1 text-xs font-semibold text-emerald-500">
                              <BadgeCheck className="h-4 w-4" /> Ready for
                              Production!
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: Interactive Sandbox Simulators (5 Cols) */}
          <div className="flex flex-col gap-6 lg:col-span-5">
            <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
              <Cpu className="text-primary h-4 w-4" /> Interactive Sandboxes &
              Tools
            </h2>

            {/* Sandbox Tabs */}
            <Tabs defaultValue="validator" className="w-full">
              <TabsList className="grid w-full grid-cols-4 text-xs">
                <TabsTrigger value="validator">Validator</TabsTrigger>
                <TabsTrigger value="webhook">Webhook</TabsTrigger>
                <TabsTrigger value="bot">Bot Chat</TabsTrigger>
                <TabsTrigger value="diagnostics">Fix Errors</TabsTrigger>
              </TabsList>

              {/* TAB 1: Credential Formatter & Validator */}
              <TabsContent value="validator" className="space-y-4 pt-3">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-center gap-2 text-sm">
                      <Key className="text-primary h-4 w-4" /> Credential Format
                      Inspector
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Test your Phone ID, WABA ID, and PIN formatting before
                      saving in CRM.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 text-xs">
                    <div>
                      <Label htmlFor="sim_phone_id" className="text-xs">
                        Phone Number ID (Numeric Meta ID)
                      </Label>
                      <Input
                        id="sim_phone_id"
                        value={testPhoneId}
                        onChange={(e) => setTestPhoneId(e.target.value)}
                        placeholder="e.g. 939656362572111"
                        className="mt-1 font-mono text-xs"
                      />
                      {testPhoneId && (
                        <div className="mt-1 flex items-center gap-1 text-[11px]">
                          {/^\d+$/.test(testPhoneId.trim()) ? (
                            <span className="flex items-center gap-1 text-emerald-500">
                              <CheckCircle2 className="h-3 w-3" /> Valid decimal
                              ID format
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 font-medium text-red-500">
                              <AlertTriangle className="h-3 w-3" /> Error:
                              Contains non-digits. Do NOT paste telephone
                              numbers like +91...
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <Label htmlFor="sim_waba_id" className="text-xs">
                        WhatsApp Business Account (WABA) ID
                      </Label>
                      <Input
                        id="sim_waba_id"
                        value={testWabaId}
                        onChange={(e) => setTestWabaId(e.target.value)}
                        placeholder="e.g. 2111247669610431"
                        className="mt-1 font-mono text-xs"
                      />
                      {testWabaId && (
                        <div className="mt-1 flex items-center gap-1 text-[11px]">
                          {/^\d+$/.test(testWabaId.trim()) ? (
                            <span className="flex items-center gap-1 text-emerald-500">
                              <CheckCircle2 className="h-3 w-3" /> Valid WABA ID
                              format
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 text-red-500">
                              <AlertTriangle className="h-3 w-3" /> Invalid WABA
                              ID format (must be digits only)
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <Label htmlFor="sim_pin" className="text-xs">
                        Two-Step Verification PIN (6 Digits)
                      </Label>
                      <Input
                        id="sim_pin"
                        maxLength={6}
                        value={testPin}
                        onChange={(e) => setTestPin(e.target.value)}
                        placeholder="e.g. 482910"
                        className="mt-1 font-mono text-xs"
                      />
                      {testPin && (
                        <div className="mt-1 flex items-center gap-1 text-[11px]">
                          {/^\d{6}$/.test(testPin.trim()) ? (
                            <span className="flex items-center gap-1 text-emerald-500">
                              <CheckCircle2 className="h-3 w-3" /> Valid 6-digit
                              PIN
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 text-amber-500">
                              <AlertTriangle className="h-3 w-3" /> PIN must be
                              exactly 6 decimal digits
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="bg-muted text-muted-foreground rounded-lg p-2.5 text-[11px] leading-normal">
                      💡 <strong>Tip:</strong> WaCRM automatically executes{' '}
                      <code>verify_number</code>, ensures the number belongs to
                      the WABA, registers it with your PIN, and subscribes the
                      WABA to the app upon clicking Save.
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* TAB 2: Webhook Generator */}
              <TabsContent value="webhook" className="space-y-4 pt-3">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-center gap-2 text-sm">
                      <Webhook className="text-primary h-4 w-4" /> Webhook URL &
                      Token Builder
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Generate your live callback URL and high-entropy verify
                      token.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 text-xs">
                    <div>
                      <Label htmlFor="sim_domain" className="text-xs">
                        Your Custom CRM Domain
                      </Label>
                      <Input
                        id="sim_domain"
                        value={customDomain}
                        onChange={(e) => setCustomDomain(e.target.value)}
                        placeholder="e.g. crm.mybuilder.com"
                        className="mt-1 text-xs"
                      />
                    </div>

                    <div className="bg-muted/40 space-y-1.5 rounded-lg border p-3">
                      <span className="text-muted-foreground text-[11px] font-semibold">
                        Generated Callback URL:
                      </span>
                      <div className="bg-background flex items-center justify-between rounded-md border p-1.5 font-mono text-[11px] break-all">
                        <span>
                          https://{customDomain.replace(/^https?:\/\//, '')}
                          /api/whatsapp/webhook
                        </span>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="ml-1 h-6 w-6 shrink-0 p-0"
                          onClick={() =>
                            copyToClipboard(
                              `https://${customDomain.replace(/^https?:\/\//, '')}/api/whatsapp/webhook`,
                              'Callback URL'
                            )
                          }
                        >
                          <Copy className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>

                    <div className="bg-muted/40 space-y-1.5 rounded-lg border p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground text-[11px] font-semibold">
                          Webhook Verify Token:
                        </span>
                        <button
                          onClick={() => {
                            const rand =
                              'WaCRM_' +
                              Math.random().toString(36).substring(2, 10) +
                              '_' +
                              Date.now().toString(36);
                            setGeneratedVerifyToken(rand);
                            toast.success('Generated fresh token!');
                          }}
                          className="text-primary flex items-center gap-1 text-[10px] hover:underline"
                        >
                          <RefreshCw className="h-2.5 w-2.5" /> Re-roll
                        </button>
                      </div>
                      <div className="bg-background flex items-center justify-between rounded-md border p-1.5 font-mono text-[11px]">
                        <span>{generatedVerifyToken}</span>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="ml-1 h-6 w-6 shrink-0 p-0"
                          onClick={() =>
                            copyToClipboard(
                              generatedVerifyToken,
                              'Verify Token'
                            )
                          }
                        >
                          <Copy className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* TAB 3: Interactive WhatsApp Qualifier Bot */}
              <TabsContent value="bot" className="space-y-4 pt-3">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-center gap-2 text-sm">
                      <Smartphone className="h-4 w-4 text-emerald-500" />{' '}
                      WhatsApp Qualifier Simulator
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Experience how the Real Estate Qualifier Flow
                      automatically interrogates leads.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {/* Simulated Phone Screen */}
                    <div className="border-border flex h-[340px] flex-col gap-2.5 overflow-y-auto rounded-xl border bg-zinc-950 p-3 shadow-inner">
                      <div className="flex items-center justify-between rounded-lg bg-emerald-800 px-3 py-1 text-[11px] text-white">
                        <span className="flex items-center gap-1.5 font-semibold">
                          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />{' '}
                          Skyline Realty Bot
                        </span>
                        <span className="text-[10px] opacity-80">
                          Official WhatsApp Business
                        </span>
                      </div>

                      {chatMessages.map((msg, idx) => (
                        <div
                          key={idx}
                          className={`flex max-w-[85%] flex-col text-xs ${
                            msg.sender === 'user'
                              ? 'ml-auto items-end'
                              : 'mr-auto items-start'
                          }`}
                        >
                          <div
                            className={`rounded-2xl px-3 py-2 leading-relaxed ${
                              msg.sender === 'user'
                                ? 'rounded-tr-none bg-emerald-600 text-white'
                                : 'rounded-tl-none border border-zinc-700/60 bg-zinc-800 text-zinc-100'
                            }`}
                          >
                            <p className="whitespace-pre-line">{msg.text}</p>

                            {/* Interactive Quick-Reply Buttons */}
                            {msg.buttons && (
                              <div className="mt-2.5 flex flex-col gap-1.5 border-t border-zinc-700/50 pt-2">
                                {msg.buttons.map((btnLabel) => (
                                  <button
                                    key={btnLabel}
                                    onClick={() => {
                                      if (selectedBhk) return;
                                      setSelectedBhk(btnLabel);
                                      setChatMessages((prev) => [
                                        ...prev,
                                        {
                                          sender: 'user',
                                          text: `Selected: ${btnLabel}`,
                                          time: '10:15 AM',
                                        },
                                        {
                                          sender: 'bot',
                                          text: `Great choice! I have attached the floor plans for ${btnLabel} at Skyline Emerald.\n\n📍 Location: Whitefield, Bangalore\n🏷️ Pricing: ₹1.45 Cr onwards\n\nTransferring conversation to Lead Specialist Rahul (Online) now.`,
                                          time: '10:15 AM',
                                        },
                                      ]);
                                      setAssignedAgent(true);
                                    }}
                                    className="rounded-md border border-emerald-500/40 bg-emerald-950/80 px-2 py-1.5 text-center text-[11px] font-medium text-emerald-300 transition-all hover:bg-emerald-900"
                                  >
                                    {btnLabel}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                          <span className="mt-0.5 px-1 text-[9px] text-zinc-400">
                            {msg.time}
                          </span>
                        </div>
                      ))}

                      {assignedAgent && (
                        <div className="border-primary/30 text-primary mx-auto my-1 flex items-center gap-1.5 rounded-full border bg-zinc-900/90 px-3 py-1 text-[10px]">
                          <BadgeCheck className="h-3 w-3" /> Lead Assigned to
                          Rahul · Deal Moved to &quot;Contacted&quot;
                        </div>
                      )}
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full text-xs"
                      onClick={() => {
                        setSelectedBhk(null);
                        setAssignedAgent(false);
                        setChatMessages([
                          {
                            sender: 'user',
                            text: 'Hi, I saw your Ad on Housing.com for Skyline Emerald 3BHK. Please share brochure and pricing.',
                            time: '10:14 AM',
                          },
                          {
                            sender: 'bot',
                            text: 'Welcome to Skyline Realty! 🏙️\nI am your 24/7 Property Assistant. I have located the brochure for Skyline Emerald. Which configuration are you interested in?',
                            time: '10:14 AM',
                            buttons: [
                              '2 BHK (1250 sq.ft)',
                              '3 BHK (1850 sq.ft)',
                              '4 BHK Villa',
                            ],
                          },
                        ]);
                      }}
                    >
                      <RotateCcw className="mr-1 h-3 w-3" /> Replay
                      Qualification Flow
                    </Button>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* TAB 4: Meta Error Code Diagnostic Finder */}
              <TabsContent value="diagnostics" className="space-y-4 pt-3">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-center gap-2 text-sm">
                      <HelpCircle className="text-primary h-4 w-4" /> Meta Error
                      Diagnostic Finder
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Pick any Meta error code you encounter in Settings to see
                      the exact root cause and fix.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 text-xs">
                    <div>
                      <Label className="text-xs">
                        Select Error Code / Scenario
                      </Label>
                      <select
                        value={selectedErrorCode}
                        onChange={(e) => setSelectedErrorCode(e.target.value)}
                        className="border-input bg-background focus:border-primary mt-1 w-full rounded-md border px-3 py-1.5 text-xs focus:outline-hidden"
                      >
                        <option value="190">
                          Code 190 / 463 — Access Token Expired (Temporary
                          Token)
                        </option>
                        <option value="10">
                          Code 10 / 200 — Insufficient Permissions / Asset Not
                          Assigned
                        </option>
                        <option value="100">
                          Code 100 / 33 — Unsupported GET Request / Invalid ID
                        </option>
                        <option value="mismatch">
                          Mismatch — Phone Number Under Different WABA
                        </option>
                        <option value="133010">
                          Code 133010 — Phone Number Not Registered with Cloud
                          API
                        </option>
                        <option value="133005">
                          Code 133005 — Wrong 2-Step Verification PIN
                        </option>
                        <option value="131031">
                          Code 131031 — Account Restricted by Meta Policy
                        </option>
                        <option value="401">
                          HTTP 401 — Webhook HMAC Signature Mismatch
                          (META_APP_SECRET)
                        </option>
                        <option value="409">
                          HTTP 409 — Phone Number ID Already Claimed
                        </option>
                      </select>
                    </div>

                    {errorMap[selectedErrorCode] && (
                      <div className="border-destructive/20 bg-destructive/5 space-y-2 rounded-xl border p-3.5">
                        <div className="text-destructive flex items-center gap-2 text-xs font-semibold">
                          <AlertTriangle className="h-4 w-4" />
                          {errorMap[selectedErrorCode].title}
                        </div>
                        <div className="text-muted-foreground space-y-1 text-[11px]">
                          <p>
                            <strong>Failing Step:</strong>{' '}
                            <code>{errorMap[selectedErrorCode].step}</code>
                          </p>
                          <p>
                            <strong>Root Cause:</strong>{' '}
                            {errorMap[selectedErrorCode].reason}
                          </p>
                        </div>
                        <div className="bg-background text-foreground rounded-lg border p-2.5 text-[11px] font-medium">
                          <strong>Immediate Fix:</strong>{' '}
                          {errorMap[selectedErrorCode].fix}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>

            {/* Quick Template Preview Section */}
            <Card className="border-border/70">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-1.5">
                    <FileText className="text-primary h-4 w-4" /> Real Estate
                    Template Preview
                  </span>
                  <Badge variant="outline" className="text-[10px]">
                    24h Window Compliant
                  </Badge>
                </CardTitle>
                <CardDescription className="text-xs">
                  Templates pre-approved for outreach outside the 24-hour
                  service window.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-[11px]">
                      Client Name &#123;&#123;1&#125;&#125;
                    </Label>
                    <Input
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      className="mt-0.5 h-7 text-xs"
                    />
                  </div>
                  <div>
                    <Label className="text-[11px]">
                      Project Name &#123;&#123;2&#125;&#125;
                    </Label>
                    <Input
                      value={projectName}
                      onChange={(e) => setProjectName(e.target.value)}
                      className="mt-0.5 h-7 text-xs"
                    />
                  </div>
                </div>

                {/* Preview Message Bubble */}
                <div className="bg-muted/60 rounded-xl border p-3 font-sans text-xs leading-relaxed">
                  <div className="text-primary mb-1 flex items-center gap-1.5 text-[11px] font-semibold">
                    <Building2 className="h-3.5 w-3.5" /> Project Brochure &
                    Specs Dispatch
                  </div>
                  <p>
                    Hello{' '}
                    <strong className="text-foreground">
                      {clientName || 'Vikram'}
                    </strong>
                    , thank you for your interest in{' '}
                    <strong className="text-foreground">
                      {projectName || 'Skyline Grandeur'}
                    </strong>
                    . Attached is the verified RERA prospectus, floor plans, and
                    ₹ INR pricing schedule.
                  </p>
                  <p className="text-muted-foreground mt-2 text-[11px]">
                    Would you like to schedule an accompanied on-site tour with
                    pickup this Saturday?
                  </p>
                  <div className="border-border/60 mt-2 flex items-center justify-between border-t pt-2 text-[11px]">
                    <span className="text-muted-foreground">
                      Category: UTILITY / MARKETING
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-primary h-6 text-[10px]"
                      onClick={() =>
                        copyToClipboard(
                          `Hello ${clientName}, thank you for your interest in ${projectName}. Attached is the verified RERA prospectus, floor plans, and pricing schedule.`,
                          'Template body'
                        )
                      }
                    >
                      <Copy className="mr-1 h-3 w-3" /> Copy
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Footer Notes and Documentation References */}
        <section className="border-border/80 mt-12 border-t pt-8">
          <div className="bg-muted/30 flex flex-col items-center justify-between gap-4 rounded-2xl border p-6 sm:flex-row">
            <div>
              <h3 className="text-sm font-semibold">
                Need complete written documentation?
              </h3>
              <p className="text-muted-foreground mt-0.5 text-xs">
                Inspect{' '}
                <code>
                  docs/REAL_ESTATE_ONBOARDING_AND_WHATSAPP_SETUP_GUIDE.md
                </code>{' '}
                for exhaustive Meta policy, migration instructions, and schema
                details.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  window.print();
                }}
                className="text-xs"
              >
                Print / Save PDF
              </Button>
              <Link href="/settings">
                <Button size="sm" className="gap-1 text-xs">
                  Connect in Settings <ArrowRight className="h-3 w-3" />
                </Button>
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
