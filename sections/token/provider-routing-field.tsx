'use client';

import { memo, useMemo } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent
} from '@dnd-kit/core';
import {
  restrictToParentElement,
  restrictToVerticalAxis
} from '@dnd-kit/modifiers';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { AlertTriangle, GripVertical, Route, X } from 'lucide-react';
import { useText } from '@/components/locale-text';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import {
  deselectProvider,
  isProviderRoutingEmpty,
  groupSources,
  reorderProviders,
  setOnlySelected,
  toggleIgnoredProvider,
  providerChoices,
  usableSources
} from '@/lib/provider-routing';
import type { TokenProviderRouting, TokenSource } from '@/lib/types/token';

import { SourcePicker, SourcePrice } from './source-picker';

function SortableProvider({
  name,
  index,
  label,
  discount,
  unavailable,
  onRemove
}: {
  name: string;
  index: number;
  label: string;
  discount: TokenSource['effective_discount'];
  unavailable: boolean;
  onRemove: () => void;
}) {
  const tr = useText();
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id: name });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'flex items-center gap-2 rounded-md border bg-background px-2 py-2',
        isDragging && 'relative z-10 shadow-md'
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        className="cursor-grab touch-none rounded p-1 text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
        aria-label={tr('Reorder {name}', { name: label })}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-4 w-4" aria-hidden="true" />
      </button>
      <span className="w-5 shrink-0 text-center text-xs tabular-nums text-muted-foreground">
        {index + 1}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{label}</div>
      </div>
      <SourcePrice discount={discount} />
      {unavailable && (
        <Badge variant="outline" className="shrink-0 font-normal">
          {tr('Unavailable')}
        </Badge>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-7 w-7 shrink-0"
        onClick={onRemove}
        aria-label={tr('Remove {name}', { name: label })}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </Button>
    </li>
  );
}

export const ProviderRoutingField = memo(function ProviderRoutingField({
  value,
  onChange,
  sources,
  loadFailed
}: {
  value: TokenProviderRouting;
  onChange: (value: TokenProviderRouting) => void;
  sources: TokenSource[];
  /** The provider list could not be loaded; availability is unknown. */
  loadFailed: boolean;
}) {
  const tr = useText();
  const groups = useMemo(() => groupSources(sources), [sources]);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const choices = useMemo(
    () => providerChoices(sources, value),
    [sources, value]
  );
  const byName = useMemo(() => {
    const map: Record<string, TokenSource> = Object.create(null);
    choices.forEach((source) => {
      map[source.name] = source;
    });
    return map;
  }, [choices]);

  const labelOf = (name: string) =>
    byName[name]?.display_name ||
    (name.startsWith('G:') || name.startsWith('S:') ? name.slice(2) : name);
  const prices = useMemo(
    () =>
      new Map(
        groups.flatMap((g) => [
          [g.key, g.effective_discount] as const,
          ...g.children.map((c) => [c.name, c.effective_discount] as const)
        ])
      ),
    [groups]
  );
  const nothingUsable =
    !loadFailed &&
    !isProviderRoutingEmpty(value) &&
    usableSources(sources, value).length === 0;

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = value.order.indexOf(String(active.id));
    const to = value.order.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    onChange(reorderProviders(value, arrayMove(value.order, from, to)));
  };

  return (
    <section className="min-w-0 rounded-xl border bg-card text-card-foreground shadow-sm">
      <h2 className="flex items-center gap-2 border-b px-4 py-4 text-base font-semibold sm:px-5">
        <Route size={17} className="text-primary" aria-hidden />
        {tr('Provider routing')}
      </h2>
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-medium">{tr('Source priority')}</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {value.order.length
                ? tr('Drag to change priority.')
                : tr('All available providers, default order')}
            </p>
          </div>
          <SourcePicker
            groups={groups}
            value={value}
            onChange={onChange}
            mode="order"
            disabled={loadFailed || !groups.length}
          />
        </div>
        {loadFailed && <p role="status">{tr('Unable to load providers.')}</p>}
        {value.order.length > 0 && (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            modifiers={[restrictToVerticalAxis, restrictToParentElement]}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={value.order}
              strategy={verticalListSortingStrategy}
            >
              <ol className="space-y-2">
                {value.order.map((name, index) => (
                  <SortableProvider
                    key={name}
                    name={name}
                    index={index}
                    label={labelOf(name)}
                    discount={prices.get(name)}
                    unavailable={!loadFailed && !byName[name]}
                    onRemove={() => onChange(deselectProvider(value, name))}
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        )}
        <div className="flex items-start justify-between gap-3 rounded-lg bg-muted/60 p-3">
          <div className="space-y-1">
            <Label htmlFor="provider-routing-only">
              {tr('Only selected providers')}
            </Label>
            <p className="text-sm text-muted-foreground">
              {value.order.length === 0
                ? tr('Select at least one provider to turn this on.')
                : tr(
                    'When off, the other providers are used after the selected ones. When on, requests never leave the selection.'
                  )}
            </p>
          </div>
          <Switch
            id="provider-routing-only"
            checked={value.only}
            disabled={value.order.length === 0}
            onCheckedChange={(checked) =>
              onChange(setOnlySelected(value, checked))
            }
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3 border-t pt-3">
            <Label>{tr('Ignore providers')}</Label>
            <SourcePicker
              groups={groups}
              value={value}
              onChange={onChange}
              mode="ignore"
              disabled={loadFailed || !groups.length}
            />
          </div>
          {value.ignore.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {value.ignore.map((name) => (
                <Badge
                  key={name}
                  variant="secondary"
                  className="gap-1 pr-1 font-normal"
                >
                  {labelOf(name)}
                  <button
                    type="button"
                    className="rounded-sm p-0.5 hover:bg-background/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => onChange(toggleIgnoredProvider(value, name))}
                    aria-label={tr('Remove {name}', { name: labelOf(name) })}
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </Badge>
              ))}
            </div>
          )}
        </div>

        {nothingUsable && (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <AlertDescription>
              {tr(
                'No provider is left for this key. Requests will fail until you change the routing.'
              )}
            </AlertDescription>
          </Alert>
        )}
      </div>
    </section>
  );
});
