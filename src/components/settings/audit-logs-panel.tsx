'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Loader2, RefreshCw, ShieldCheck } from 'lucide-react';

import { useAuth } from '@/hooks/use-auth';
import {
  extractWorkspaceSettings,
  formatDateInTimezone,
} from '@/lib/workspace/branding';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { SettingsPanelHead } from './settings-panel-head';

interface AuditLogRow {
  id: string;
  actor_user_id: string | null;
  actor_email: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

export function AuditLogsPanel() {
  const t = useTranslations('Settings.auditLogs');
  const { account } = useAuth();
  const ws = extractWorkspaceSettings(account?.settings);

  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState('');

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: '50' });
      if (actionFilter) qs.set('action', actionFilter);
      const res = await fetch(`/api/account/audit-logs?${qs.toString()}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error('Failed to load audit logs');
      }
      const json = (await res.json()) as { logs?: AuditLogRow[] };
      setLogs(json.logs ?? []);
    } catch {
      toast.error(t('loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [actionFilter, t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadLogs();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadLogs]);

  return (
    <section className="animate-in fade-in-50 max-w-4xl space-y-5 duration-200">
      <SettingsPanelHead
        title={t('title')}
        description={t('description')}
        action={
          <div className="flex items-center gap-2">
            <select
              aria-label={t('filterLabel')}
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="border-border bg-muted text-foreground h-9 rounded-lg border px-2.5 text-xs outline-none"
            >
              <option value="">{t('allActions')}</option>
              <option value="whatsapp.disconnected">
                whatsapp.disconnected
              </option>
              <option value="social_account.disconnected">
                social_account.disconnected
              </option>
              <option value="member.role_changed">member.role_changed</option>
              <option value="member.removed">member.removed</option>
              <option value="ownership.transferred">
                ownership.transferred
              </option>
              <option value="api_key.created">api_key.created</option>
              <option value="api_key.revoked">api_key.revoked</option>
              <option value="property.deleted">property.deleted</option>
              <option value="workspace.exported">workspace.exported</option>
              <option value="workspace.updated">workspace.updated</option>
            </select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadLogs}
              disabled={loading}
              className="gap-1.5"
            >
              <RefreshCw
                className={`size-3.5 ${loading ? 'animate-spin' : ''}`}
              />
              {t('refresh')}
            </Button>
          </div>
        }
      />

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex h-40 items-center justify-center">
              <Loader2 className="text-primary size-6 animate-spin" />
            </div>
          ) : logs.length === 0 ? (
            <div className="text-muted-foreground flex flex-col items-center justify-center py-12 text-center text-sm">
              <ShieldCheck className="mb-2 size-8 opacity-40" />
              <p>{t('empty')}</p>
            </div>
          ) : (
            <div className="divide-border divide-y">
              {logs.map((row) => (
                <div
                  key={row.id}
                  className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant="secondary"
                        className="font-mono text-[11px]"
                      >
                        {row.action}
                      </Badge>
                      {row.entity_type && (
                        <span className="text-muted-foreground text-xs">
                          {row.entity_type}
                          {row.entity_id
                            ? ` · ${row.entity_id.slice(0, 8)}`
                            : ''}
                        </span>
                      )}
                    </div>
                    <p className="text-muted-foreground truncate text-xs">
                      {t('actor')}:{' '}
                      <span className="text-foreground font-mono">
                        {row.actor_email || row.actor_user_id || 'system'}
                      </span>
                      {row.ip_address ? ` · IP ${row.ip_address}` : ''}
                    </p>
                  </div>

                  <div className="text-muted-foreground shrink-0 text-xs">
                    {formatDateInTimezone(row.created_at, ws.timezone, {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
