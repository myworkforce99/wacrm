'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import {
  CheckCircle2,
  Copy,
  KeyRound,
  LifeBuoy,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatDate } from '@/lib/date';
import type {
  PortalDebuggerResponse,
  SupportUsersResponse,
  TenantItem,
} from './types';

interface SupportRescueTabProps {
  tenants: TenantItem[];
  supportUsers: SupportUsersResponse | null;
  supportUsersLoading: boolean;
  userQuery: string;
  onUserQueryChange: (q: string) => void;
  onSearchUsers: () => void;
  onRescueUser: (payload: Record<string, unknown>) => Promise<{
    invite_url?: string;
    expires_at?: string;
  } | null>;
  selectedPortalAccountId: string;
  onSelectPortalAccount: (accountId: string) => void;
  portalDebug: PortalDebuggerResponse | null;
  portalDebugLoading: boolean;
  onRefreshPortalDebug: () => void;
  onInjectTestLead: (payload: {
    source: string;
    name: string;
    phone: string;
    configuration?: string;
    budget_max?: number;
  }) => Promise<void>;
}

export function SupportRescueTab({
  tenants,
  supportUsers,
  supportUsersLoading,
  userQuery,
  onUserQueryChange,
  onSearchUsers,
  onRescueUser,
  selectedPortalAccountId,
  onSelectPortalAccount,
  portalDebug,
  portalDebugLoading,
  onRefreshPortalDebug,
  onInjectTestLead,
}: SupportRescueTabProps) {
  const t = useTranslations('SuperAdmin');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [attachTargetUser, setAttachTargetUser] = useState<{
    user_id: string;
    email: string | null;
  } | null>(null);
  const [attachAccountId, setAttachAccountId] = useState('');
  const [attachRole, setAttachRole] = useState<'admin' | 'agent' | 'viewer'>(
    'agent'
  );
  const [reissuedLink, setReissuedLink] = useState<string | null>(null);

  // Test lead injector state
  const [leadSource, setLeadSource] = useState('99acres');
  const [leadName, setLeadName] = useState('Support Test Buyer');
  const [leadPhone, setLeadPhone] = useState('+919876543210');
  const [leadConfig, setLeadConfig] = useState('3BHK');
  const [leadBudgetMax, setLeadBudgetMax] = useState('15000000');
  const [injectingLead, setInjectingLead] = useState(false);

  const handleAction = async (
    key: string,
    payload: Record<string, unknown>
  ) => {
    setBusyId(key);
    try {
      const res = await onRescueUser(payload);
      if (res?.invite_url) {
        setReissuedLink(res.invite_url);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleAttachSubmit = async () => {
    if (!attachTargetUser || !attachAccountId) return;
    await handleAction(`attach:${attachTargetUser.user_id}`, {
      action: 'attach_to_workspace',
      user_id: attachTargetUser.user_id,
      account_id: attachAccountId,
      account_role: attachRole,
    });
    setAttachTargetUser(null);
  };

  const handleSendTestLead = async () => {
    if (!selectedPortalAccountId) return;
    setInjectingLead(true);
    try {
      const budget = Number(leadBudgetMax);
      await onInjectTestLead({
        source: leadSource,
        name: leadName.trim() || 'Support Test Buyer',
        phone: leadPhone.trim() || '+919876543210',
        configuration: leadConfig.trim() || undefined,
        budget_max: Number.isFinite(budget) && budget > 0 ? budget : undefined,
      });
    } finally {
      setInjectingLead(false);
    }
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t('copiedSuccess'));
    } catch {
      toast.error(t('copyFailed'));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-foreground text-base font-semibold">
          {t('supportTitle')}
        </h2>
        <p className="text-muted-foreground text-xs">{t('supportDesc')}</p>
      </div>

      {/* User & Invite Rescue */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <LifeBuoy className="text-primary size-4" />
              {t('supportUsersTitle')}
            </CardTitle>
            <CardDescription>{t('supportUsersDesc')}</CardDescription>
          </div>
          {supportUsers && (
            <Badge
              variant={
                supportUsers.unlinked_count > 0 ? 'destructive' : 'secondary'
              }
            >
              {t('unlinkedBadge', { count: supportUsers.unlinked_count })}
            </Badge>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSearchUsers();
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <div className="relative min-w-[220px] flex-1">
              <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
              <Input
                value={userQuery}
                onChange={(e) => onUserQueryChange(e.target.value)}
                placeholder={t('supportUserSearchPlaceholder')}
                className="pl-9"
              />
            </div>
            <Button
              type="submit"
              variant="outline"
              disabled={supportUsersLoading}
            >
              {supportUsersLoading ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : (
                <Search className="mr-1.5 size-4" />
              )}
              {t('searchBtn')}
            </Button>
          </form>

          {reissuedLink && (
            <div className="border-border bg-muted/50 flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs">
              <div className="min-w-0 flex-1">
                <p className="text-foreground font-semibold">
                  {t('reissuedInviteReady')}
                </p>
                <p className="text-muted-foreground truncate font-mono">
                  {reissuedLink}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void copyText(reissuedLink)}
              >
                <Copy className="mr-1 size-3.5" />
                {t('copyBtn')}
              </Button>
            </div>
          )}

          {supportUsersLoading && !supportUsers ? (
            <div className="flex justify-center py-8">
              <Loader2 className="text-primary size-5 animate-spin" />
            </div>
          ) : !supportUsers ? null : (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="space-y-2">
                <p className="text-foreground flex items-center gap-1.5 text-xs font-semibold">
                  <Users className="size-3.5" />
                  {t('authUsersSection')} ({supportUsers.users.length})
                </p>
                {supportUsers.users.length === 0 ? (
                  <p className="text-muted-foreground text-xs">
                    {t('supportNoUsers')}
                  </p>
                ) : (
                  <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                    {supportUsers.users.map((u) => (
                      <div
                        key={u.user_id}
                        className="border-border space-y-2 rounded-lg border p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-foreground truncate font-semibold">
                              {u.email || u.user_id}
                            </p>
                            <p className="text-muted-foreground truncate">
                              {u.full_name || '—'} ·{' '}
                              <span className="font-mono">
                                {u.user_id.slice(0, 8)}
                              </span>
                            </p>
                          </div>
                          {u.is_unlinked ? (
                            <Badge variant="destructive">
                              {t('unlinkedLabel')}
                            </Badge>
                          ) : (
                            <Badge variant="outline">
                              {u.account_name} · {u.account_role}
                            </Badge>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {u.is_unlinked ? (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busyId !== null}
                                onClick={() =>
                                  void handleAction(`personal:${u.user_id}`, {
                                    action: 'create_personal_workspace',
                                    user_id: u.user_id,
                                  })
                                }
                              >
                                <UserPlus className="mr-1 size-3.5" />
                                {t('createPersonalWsBtn')}
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busyId !== null}
                                onClick={() => {
                                  setAttachTargetUser({
                                    user_id: u.user_id,
                                    email: u.email,
                                  });
                                  setAttachAccountId(tenants[0]?.id || '');
                                }}
                              >
                                {t('attachWorkspaceBtn')}
                              </Button>
                            </>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyId !== null}
                              onClick={() =>
                                void handleAction(`avail:${u.user_id}`, {
                                  action: 'toggle_availability',
                                  user_id: u.user_id,
                                  is_available: !(u.is_available === true),
                                })
                              }
                            >
                              <UserCheck className="mr-1 size-3.5" />
                              {u.is_available
                                ? t('setAwayBtn')
                                : t('setAvailableBtn')}
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-foreground flex items-center gap-1.5 text-xs font-semibold">
                  <Mail className="size-3.5" />
                  {t('pendingInvitesSection')} (
                  {supportUsers.pending_invitations.length})
                </p>
                {supportUsers.pending_invitations.length === 0 ? (
                  <p className="text-muted-foreground text-xs">
                    {t('supportNoInvites')}
                  </p>
                ) : (
                  <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                    {supportUsers.pending_invitations.map((inv) => (
                      <div
                        key={inv.id}
                        className="border-border flex flex-col justify-between gap-2 rounded-lg border p-3 text-xs sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold">
                              {inv.account_name}
                            </span>
                            <Badge variant="outline">{inv.role}</Badge>
                            {inv.is_expired && (
                              <Badge variant="destructive">
                                {t('expiredLabel')}
                              </Badge>
                            )}
                          </div>
                          <p className="text-muted-foreground truncate">
                            {inv.label || inv.id.slice(0, 8)} ·{' '}
                            {formatDate(inv.expires_at, 'medium')}
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId !== null}
                            onClick={() =>
                              void handleAction(`reissue:${inv.id}`, {
                                action: 'reissue_invite',
                                invitation_id: inv.id,
                                expires_in_days: 7,
                              })
                            }
                          >
                            <RefreshCw className="mr-1 size-3.5" />
                            {t('reissueInviteBtn')}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-destructive dark:text-red-400"
                            aria-label={t('revokeInviteBtn')}
                            disabled={busyId !== null}
                            onClick={() =>
                              void handleAction(`revoke:${inv.id}`, {
                                action: 'revoke_invite',
                                invitation_id: inv.id,
                              })
                            }
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Portal & Inbound-Email Debugger */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">{t('portalDebugTitle')}</CardTitle>
            <CardDescription>{t('portalDebugDesc')}</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={selectedPortalAccountId}
              onValueChange={(v) => {
                if (v) onSelectPortalAccount(v);
              }}
            >
              <SelectTrigger className="w-[240px]">
                <SelectValue placeholder={t('selectWorkspace')} />
              </SelectTrigger>
              <SelectContent>
                {tenants.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="sm"
              onClick={onRefreshPortalDebug}
              disabled={!selectedPortalAccountId || portalDebugLoading}
            >
              <RefreshCw
                className={`mr-1.5 size-3.5 ${portalDebugLoading ? 'animate-spin' : ''}`}
              />
              {t('refresh')}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {portalDebugLoading && !portalDebug ? (
            <div className="flex justify-center py-8">
              <Loader2 className="text-primary size-5 animate-spin" />
            </div>
          ) : !portalDebug ? (
            <p className="text-muted-foreground text-sm">
              {t('selectWorkspace')}
            </p>
          ) : (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="space-y-4 text-xs">
                <div className="border-border space-y-1.5 rounded-lg border p-3">
                  <p className="text-foreground font-semibold">
                    {t('inboundEmailCaptureTitle')}
                  </p>
                  <p className="font-mono">
                    {portalDebug.account.capture_email ||
                      portalDebug.account.inbound_email_prefix ||
                      '—'}
                  </p>
                </div>

                <div className="border-border space-y-2 rounded-lg border p-3">
                  <p className="text-foreground font-semibold">
                    {t('portalConnectionsLabel')}
                  </p>
                  {Object.keys(portalDebug.account.portal_connections)
                    .length === 0 ? (
                    <p className="text-muted-foreground">
                      {t('noPortalConnections')}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {Object.entries(
                        portalDebug.account.portal_connections
                      ).map(([portal, meta]) => (
                        <div
                          key={portal}
                          className="flex items-center justify-between"
                        >
                          <span className="font-medium">{portal}</span>
                          <div className="flex items-center gap-1.5">
                            {meta.test_lead_received && (
                              <CheckCircle2 className="size-3.5 text-emerald-500" />
                            )}
                            <Badge variant="outline">
                              {meta.connected
                                ? t('connectedLabel')
                                : t('disconnectedLabel')}
                            </Badge>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="border-border space-y-2 rounded-lg border p-3">
                  <p className="text-foreground flex items-center gap-1.5 font-semibold">
                    <KeyRound className="size-3.5" />
                    {t('drawerApiKeys')} ({portalDebug.api_keys.length})
                  </p>
                  {portalDebug.api_keys.length === 0 ? (
                    <p className="text-muted-foreground">{t('noApiKeys')}</p>
                  ) : (
                    portalDebug.api_keys.map((k) => (
                      <div
                        key={k.id}
                        className="flex flex-wrap items-center justify-between gap-2"
                      >
                        <span className="font-medium">{k.name}</span>
                        <code className="bg-muted rounded px-1.5 py-0.5">
                          {k.key_prefix}…
                        </code>
                      </div>
                    ))
                  )}
                </div>

                <div className="border-border space-y-2 rounded-lg border p-3">
                  <p className="text-foreground font-semibold">
                    {t('routingRulesLabel')} ({portalDebug.routing_rules.length}
                    )
                  </p>
                  {portalDebug.routing_rules.length === 0 ? (
                    <p className="text-muted-foreground">
                      {t('noRoutingRules')}
                    </p>
                  ) : (
                    portalDebug.routing_rules.map((r) => (
                      <div
                        key={r.id}
                        className="flex flex-wrap items-center justify-between gap-2"
                      >
                        <span>
                          #{r.priority} {r.condition_type}: {r.condition_value}
                          {' → '}
                          {r.action_type}: {r.action_value}
                        </span>
                        <Badge variant={r.is_active ? 'secondary' : 'outline'}>
                          {r.action_type}
                        </Badge>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Synthetic Test Lead Injector */}
              <div className="border-border space-y-3 rounded-lg border p-4">
                <div>
                  <p className="text-foreground text-sm font-semibold">
                    {t('injectTestLeadTitle')}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {t('injectTestLeadDesc')}
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">{t('leadSourceLabel')}</Label>
                    <Select
                      value={leadSource}
                      onValueChange={(v) => setLeadSource(v || '99acres')}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="99acres">99acres</SelectItem>
                        <SelectItem value="MagicBricks">MagicBricks</SelectItem>
                        <SelectItem value="Housing.com">Housing.com</SelectItem>
                        <SelectItem value="NoBroker">NoBroker</SelectItem>
                        <SelectItem value="MetaLeadAds">MetaLeadAds</SelectItem>
                        <SelectItem value="CustomWebhooks">
                          CustomWebhooks
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{t('leadPhoneLabel')}</Label>
                    <Input
                      value={leadPhone}
                      onChange={(e) => setLeadPhone(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label className="text-xs">{t('leadNameLabel')}</Label>
                    <Input
                      value={leadName}
                      onChange={(e) => setLeadName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{t('leadConfigLabel')}</Label>
                    <Input
                      value={leadConfig}
                      onChange={(e) => setLeadConfig(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{t('leadBudgetLabel')}</Label>
                    <Input
                      type="number"
                      value={leadBudgetMax}
                      onChange={(e) => setLeadBudgetMax(e.target.value)}
                    />
                  </div>
                </div>

                <Button
                  onClick={() => void handleSendTestLead()}
                  disabled={injectingLead || !selectedPortalAccountId}
                >
                  {injectingLead ? (
                    <Loader2 className="mr-1.5 size-4 animate-spin" />
                  ) : (
                    <Send className="mr-1.5 size-4" />
                  )}
                  {t('injectTestLeadBtn')}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Attach Orphaned User Dialog */}
      <Dialog
        open={Boolean(attachTargetUser)}
        onOpenChange={(open) => {
          if (!open) setAttachTargetUser(null);
        }}
      >
        <DialogContent className="border-border bg-popover max-w-md p-6">
          <DialogHeader>
            <DialogTitle>{t('attachWorkspaceTitle')}</DialogTitle>
            <DialogDescription>
              {attachTargetUser?.email || attachTargetUser?.user_id}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>{t('selectWorkspace')}</Label>
              <Select
                value={attachAccountId}
                onValueChange={(v) => setAttachAccountId(v || '')}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {tenants.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{t('attachRoleLabel')}</Label>
              <Select
                value={attachRole}
                onValueChange={(v) =>
                  setAttachRole((v as 'admin' | 'agent' | 'viewer') || 'agent')
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">admin</SelectItem>
                  <SelectItem value="agent">agent</SelectItem>
                  <SelectItem value="viewer">viewer</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => setAttachTargetUser(null)}>
              {t('cancel')}
            </Button>
            <Button
              onClick={() => void handleAttachSubmit()}
              disabled={!attachAccountId || busyId !== null}
            >
              {t('attachWorkspaceBtn')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
