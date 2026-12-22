'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useQueryState } from 'nuqs';
import { searchParams } from '@/lib/searchparams';
import { Breadcrumbs } from '@/components/breadcrumbs';
import PageContainer from '@/components/layout/page-container';
import { Separator } from '@/components/ui/separator';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useText } from '@/components/locale-text';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import {
  AuditEvent,
  AuditEventPage,
  auditActionLabel,
  AUTH_METHOD_LABELS,
  extraDetailKeys,
  formatAuditTime,
  parseAuditDetail,
  roleLabel
} from '../types';

const breadcrumbItems = [
  { title: 'Dashboard', link: '/dashboard' },
  { title: 'Audit log', link: '/dashboard/audit' }
];

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];
const ACTIONS = [
  'auth.login',
  'auth.register',
  'auth.reset_password',
  'user.update',
  'user.manage',
  'channel.update',
  'channel.create',
  'token.create',
  'option.update'
];

function ResultBadge({ success }: { success: boolean }) {
  const tr = useText();
  return (
    <Badge
      variant="outline"
      className={
        success
          ? 'border-green-200 bg-green-50 text-green-700'
          : 'border-red-200 bg-red-50 text-red-700'
      }
    >
      {success ? tr('Success') : tr('Failed')}
    </Badge>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const { copyToClipboard } = useCopyToClipboard();
  if (!text) return null;
  return (
    <button
      type="button"
      aria-label={`Copy ${label}`}
      className="ml-1 rounded px-1 text-xs text-muted-foreground opacity-70 hover:text-primary hover:opacity-100"
      onClick={(e) => {
        e.stopPropagation();
        copyToClipboard(text, label);
      }}
    >
      Copy
    </button>
  );
}

function EventDetail({ event }: { event: AuditEvent }) {
  const tr = useText();
  const detail = parseAuditDetail(event.detail);
  const fieldNames = detail?.fields ?? [];
  const valueEntries = detail?.values ? Object.entries(detail.values) : [];
  const extraKeys = detail ? extraDetailKeys(detail) : [];

  const rows: { label: string; value: React.ReactNode }[] = [
    { label: 'Time', value: formatAuditTime(event.created_at) },
    {
      label: 'Operator',
      value: event.username ? (
        <>
          {event.username}
          {event.user_id ? ` (#${event.user_id})` : ''} ·{' '}
          {roleLabel(event.actor_role)}
        </>
      ) : (
        tr('Unknown')
      )
    },
    {
      label: 'Auth method',
      value: event.auth_method
        ? AUTH_METHOD_LABELS[event.auth_method] ?? event.auth_method
        : '—'
    },
    {
      label: 'Action',
      value: `${auditActionLabel(event.action)} (${event.action})`
    },
    {
      label: 'Resource',
      value:
        event.resource_type || event.resource_id
          ? `${event.resource_type || '—'}${
              event.resource_id ? ` #${event.resource_id}` : ''
            }`
          : '—'
    },
    { label: 'Request', value: `${event.method} ${event.path}` },
    { label: 'Status', value: `${event.status_code}` },
    { label: 'Result', value: <ResultBadge success={event.success} /> },
    {
      label: 'Client IP',
      value: (
        <>
          {event.client_ip || '—'}
          <CopyButton text={event.client_ip} label="IP" />
        </>
      )
    },
    {
      label: 'Request ID',
      value: (
        <>
          {event.request_id || '—'}
          <CopyButton text={event.request_id} label="Request ID" />
        </>
      )
    },
    { label: 'User agent', value: event.user_agent || '—' }
  ];

  return (
    <div className="space-y-4 p-5">
      <SheetTitle className="text-base">
        {auditActionLabel(event.action)}
      </SheetTitle>
      <div className="space-y-2 rounded-md border p-4 text-sm">
        {rows.map((row) => (
          <div key={row.label} className="flex flex-wrap gap-2 break-all">
            <span className="w-28 flex-none text-muted-foreground">
              {tr(row.label)}
            </span>
            <span className="min-w-0 flex-1">{row.value}</span>
          </div>
        ))}
      </div>

      {event.error_msg ? (
        <div className="space-y-1">
          <div className="text-sm font-medium">{tr('Error')}</div>
          <div className="break-all rounded-md bg-red-50 p-3 text-sm text-red-700">
            {event.error_msg}
          </div>
        </div>
      ) : null}

      {fieldNames.length > 0 ? (
        <div className="space-y-1">
          <div className="text-sm font-medium">
            {tr('Submitted fields')} ({fieldNames.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {fieldNames.map((name) => (
              <Badge key={name} variant="secondary" className="font-mono">
                {name}
              </Badge>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {tr(
              'Only field names and allowlisted values are recorded; credentials never are.'
            )}
          </p>
        </div>
      ) : null}

      {valueEntries.length > 0 ? (
        <div className="space-y-1">
          <div className="text-sm font-medium">{tr('Values')}</div>
          <div className="space-y-1 rounded-md border p-3 font-mono text-xs">
            {valueEntries.map(([key, value]) => (
              <div key={key} className="break-all">
                <span className="text-muted-foreground">{key}: </span>
                {typeof value === 'string' ? value : JSON.stringify(value)}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {extraKeys.length > 0 && detail ? (
        <div className="space-y-1">
          <div className="text-sm font-medium">{tr('Details')}</div>
          <div className="space-y-1 rounded-md border p-3 font-mono text-xs">
            {extraKeys.map((key) => {
              const value = detail[key];
              return (
                <div key={key} className="break-all">
                  <span className="text-muted-foreground">{key}: </span>
                  {typeof value === 'string' ? value : JSON.stringify(value)}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function AuditListingPage() {
  const tr = useText();
  const { status } = useSession();
  const [page, setPage] = useQueryState(
    'page',
    searchParams.page.withOptions({ shallow: true }).withDefault(1)
  );
  const [pageSize, setPageSize] = useQueryState(
    'limit',
    searchParams.limit.withOptions({ shallow: true }).withDefault(20)
  );
  const [username, setUsername] = useQueryState(
    'username',
    searchParams.username.withOptions({ shallow: true }).withDefault('')
  );
  const [action, setAction] = useQueryState(
    'action',
    searchParams.action.withOptions({ shallow: true }).withDefault('')
  );
  const [success, setSuccess] = useQueryState(
    'success',
    searchParams.success.withOptions({ shallow: true }).withDefault('')
  );

  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AuditEvent | null>(null);

  const safePageSize = PAGE_SIZE_OPTIONS.includes(Number(pageSize))
    ? Number(pageSize)
    : 20;

  useEffect(() => {
    if (status !== 'authenticated') return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      p: String(Math.max(1, page)),
      page_size: String(safePageSize)
    });
    if (username) params.set('username', username);
    if (action) params.set('action', action);
    if (success) params.set('success', success);

    setLoading(true);
    fetch(`/api/audit/events?${params}`, {
      signal: controller.signal,
      cache: 'no-store'
    })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(
            (body && (body.message || body.error)) || `HTTP ${res.status}`
          );
        }
        const payload = body?.data as AuditEventPage | undefined;
        if (!body?.success) {
          throw new Error(body?.message || tr('Failed to load audit logs.'));
        }
        setEvents(payload?.items ?? []);
        setTotal(payload?.total ?? 0);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setEvents([]);
        setTotal(0);
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [status, page, safePageSize, username, action, success, tr]);

  const pageCount = Math.max(1, Math.ceil(total / safePageSize));
  const currentPage = Math.min(Math.max(1, page), pageCount);

  const resetFilters = useCallback(() => {
    void setUsername(null);
    void setAction(null);
    void setSuccess(null);
    void setPage(1);
  }, [setUsername, setAction, setSuccess, setPage]);

  const hasFilters = Boolean(username || action || success);

  return (
    <PageContainer scrollable={false}>
      <div className="space-y-4">
        <Breadcrumbs items={breadcrumbItems} />
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              {tr('Audit log')} ({total})
            </h1>
            <p className="text-sm text-muted-foreground">
              {tr(
                'Who did what, from where, and whether it succeeded. Logins, credential changes and every admin write action.'
              )}
            </p>
          </div>
        </div>
        <Separator />

        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={username}
            onChange={(e) => {
              setUsername(e.target.value || null);
              setPage(1);
            }}
            placeholder={tr('Username')}
            className="h-9 w-full sm:w-44"
          />
          <Select
            value={action || 'all'}
            onValueChange={(value) => {
              setAction(value === 'all' ? null : value);
              setPage(1);
            }}
          >
            <SelectTrigger className="h-9 w-full sm:w-56">
              <SelectValue placeholder={tr('Action')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{tr('All')}</SelectItem>
              {ACTIONS.map((a) => (
                <SelectItem key={a} value={a}>
                  {auditActionLabel(a)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={success || 'all'}
            onValueChange={(value) => {
              setSuccess(value === 'all' ? null : value);
              setPage(1);
            }}
          >
            <SelectTrigger className="h-9 w-full sm:w-36">
              <SelectValue placeholder={tr('Status')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{tr('All')}</SelectItem>
              <SelectItem value="true">{tr('Success')}</SelectItem>
              <SelectItem value="false">{tr('Failed')}</SelectItem>
            </SelectContent>
          </Select>
          {hasFilters ? (
            <Button variant="outline" size="sm" onClick={resetFilters}>
              {tr('Clear filters')}
            </Button>
          ) : null}
        </div>

        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        <Card className="overflow-hidden">
          <ScrollArea className="max-h-[calc(100dvh-320px)]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-40">{tr('Time')}</TableHead>
                  <TableHead className="w-36">{tr('Username')}</TableHead>
                  <TableHead>{tr('Action')}</TableHead>
                  <TableHead className="w-32">{tr('Client IP')}</TableHead>
                  <TableHead className="w-24">{tr('Status')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-24 text-center">
                      {tr('Loading...')}
                    </TableCell>
                  </TableRow>
                ) : events.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="h-24 text-center text-muted-foreground"
                    >
                      {tr('No data')}
                    </TableCell>
                  </TableRow>
                ) : (
                  events.map((event) => (
                    <TableRow
                      key={event.id}
                      className="cursor-pointer"
                      onClick={() => setSelected(event)}
                    >
                      <TableCell className="whitespace-nowrap font-mono text-xs">
                        {formatAuditTime(event.created_at)}
                      </TableCell>
                      <TableCell className="max-w-36 truncate">
                        {event.username || (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="max-w-64 truncate">
                        <span className="font-medium">
                          {auditActionLabel(event.action)}
                        </span>
                        {event.resource_id ? (
                          <span className="ml-1 text-xs text-muted-foreground">
                            #{event.resource_id}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {event.client_ip || '—'}
                      </TableCell>
                      <TableCell>
                        <ResultBadge success={event.success} />
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </ScrollArea>
        </Card>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm text-muted-foreground">
            {tr('Total')} {total}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">
              {tr('Rows per page')}
            </span>
            <Select
              value={String(safePageSize)}
              onValueChange={(value) => {
                void setPageSize(Number(value));
                void setPage(1);
              }}
            >
              <SelectTrigger className="h-8 w-[72px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent side="top">
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <SelectItem key={size} value={String(size)}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage <= 1 || loading}
              onClick={() => setPage(currentPage - 1)}
            >
              {tr('Previous')}
            </Button>
            <span className="text-sm tabular-nums">
              {currentPage} / {pageCount}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage >= pageCount || loading}
              onClick={() => setPage(currentPage + 1)}
            >
              {tr('Next')}
            </Button>
          </div>
        </div>
      </div>

      <Sheet
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <SheetContent
          aria-describedby={undefined}
          className="w-full overflow-y-auto p-0 sm:max-w-2xl"
        >
          {selected ? <EventDetail event={selected} /> : null}
        </SheetContent>
      </Sheet>
    </PageContainer>
  );
}
