'use client';

import { ChevronDown, ShieldCheck } from 'lucide-react';
import { useLocale } from '@/components/providers/locale-provider';
import { cn } from '@/lib/utils';
import {
  allowedTemplates,
  highImpact,
  scopeLabels,
  scopeSections,
  templateNames,
  type Grant,
  type TokenCatalog,
  type Template
} from '@/lib/personal-token';

export const selectStyle =
  'h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';

export function TokenPermissions({
  catalog,
  value,
  onChange
}: {
  catalog: TokenCatalog;
  value: Grant;
  onChange: (next: Grant) => void;
}) {
  const zh = useLocale().lang === 'zh';
  const l = zh ? 1 : 0;
  const { template, scopes } = value;
  const custom = template === 'custom';
  const available = Object.keys(scopeLabels).filter((key) =>
    catalog.available_scopes.includes(key)
  );
  const missing = scopes.filter((scope) => !available.includes(scope));
  const allSelected = available.every((scope) => scopes.includes(scope));
  const dangerous = scopes.filter(highImpact);
  return (
    <div className="space-y-3">
      <label className="block space-y-2">
        <span className="text-sm font-medium">
          {zh ? '权限模板' : 'Permission template'}
        </span>
        <select
          className={selectStyle}
          value={template}
          onChange={(e) => {
            const next = e.currentTarget.value as Template;
            onChange({
              template: next,
              scopes: next === 'custom' ? scopes : catalog.templates[next]
            });
          }}
        >
          {allowedTemplates(catalog).map((key) => (
            <option key={key} value={key}>
              {templateNames[key][l]}
            </option>
          ))}
        </select>
      </label>
      {missing.length > 0 && (
        <div role="alert" className="text-sm text-destructive">
          {zh
            ? '部分权限已不可用，请移除后再保存。'
            : 'Some grants are no longer available.'}
          <button
            className="ml-2 underline"
            type="button"
            onClick={() =>
              onChange({
                template: 'custom',
                scopes: scopes.filter((scope) => available.includes(scope))
              })
            }
          >
            {zh ? '移除不可用权限' : 'Remove unavailable grants'}
          </button>
        </div>
      )}
      {!custom ? (
        <div className="space-y-2 rounded-xl border bg-muted/30 px-4 py-3">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <ShieldCheck className="size-4 text-primary" aria-hidden />
              {zh ? '授权范围' : 'Permissions'} ({scopes.length})
            </span>
            <button
              type="button"
              className="text-xs font-medium text-primary underline-offset-4 hover:underline"
              onClick={() => onChange({ template: 'custom', scopes })}
            >
              {zh ? '自定义' : 'Customize'}
            </button>
          </div>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground marker:text-primary">
            {scopes.map((key) => (
              <li key={key}>{scopeLabels[key]?.[l] ?? key}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="divide-y rounded-xl border">
          <div className="flex flex-wrap items-center justify-between gap-x-3 px-4 py-1.5 text-sm">
            <span aria-live="polite">
              {zh ? '已选权限' : 'Selected permissions'} (
              {scopes.length - missing.length} / {available.length})
            </span>
            <div className="ml-auto flex items-center gap-4 text-xs font-medium text-primary">
              <button
                type="button"
                className="min-h-8 underline-offset-4 enabled:hover:underline disabled:text-muted-foreground"
                disabled={allSelected}
                onClick={() =>
                  onChange({ template: 'custom', scopes: available })
                }
              >
                {zh ? '全选' : 'Select all'}
              </button>
              <button
                type="button"
                className="min-h-8 underline-offset-4 enabled:hover:underline disabled:text-muted-foreground"
                disabled={!scopes.length}
                onClick={() => onChange({ template: 'custom', scopes: [] })}
              >
                {zh ? '清空' : 'Clear'}
              </button>
            </div>
          </div>
          {scopeSections.map((section) => {
            const options = available.filter((scope) =>
              section.resources.includes(scope.split(':')[0])
            );
            if (!options.length) return null;
            const count = options.filter((scope) =>
              scopes.includes(scope)
            ).length;
            return (
              <details
                key={section.label[0]}
                className="group px-4"
                open={count > 0 || available.length <= 3}
              >
                <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
                  <ChevronDown
                    aria-hidden
                    className="size-4 -rotate-90 text-muted-foreground group-open:rotate-0"
                  />
                  <span className="flex-1">{section.label[l]}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {count} / {options.length}
                  </span>
                </summary>
                <div className="pb-2">
                  {options.map((scope) => {
                    const checked = scopes.includes(scope);
                    return (
                      <label
                        key={scope}
                        className="flex min-h-9 cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          className="size-4 shrink-0 accent-primary"
                          onChange={() =>
                            onChange({
                              template: 'custom',
                              scopes: checked
                                ? scopes.filter((key) => key !== scope)
                                : [...scopes, scope]
                            })
                          }
                        />
                        <span
                          className={cn(
                            highImpact(scope) &&
                              'text-amber-700 dark:text-amber-400'
                          )}
                        >
                          {scopeLabels[scope][l]}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </details>
            );
          })}
        </div>
      )}
      {dangerous.length > 0 && (
        <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
          {zh
            ? '此令牌包含高风险权限，请仅交给可信的服务。'
            : 'This token can make sensitive changes. Share it only with trusted services.'}{' '}
          {dangerous
            .map((key) => scopeLabels[key]?.[l] ?? key)
            .join(zh ? '、' : ', ')}
        </p>
      )}
    </div>
  );
}
