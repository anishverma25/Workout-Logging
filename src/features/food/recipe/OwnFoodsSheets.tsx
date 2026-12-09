import type { ComponentProps, ReactNode } from 'react';
import { ChevronRight, CookingPot, Package } from 'lucide-react';
import { useNavigate } from 'react-router';
import { BottomSheet, EmptyState } from '@/components/kit';
import type { CustomFood } from '@/domain/models/schemas';

/**
 * Two lists at the top of the recipe builder: every food and recipe she made (open one to edit
 * it), and her recipes only (open one to change its name and ingredients).
 */
export function OwnFoodsSheet({
  open,
  onClose,
  own,
  recipesOnly,
  currentId,
}: {
  open: boolean;
  onClose: () => void;
  own: CustomFood[];
  recipesOnly: boolean;
  currentId: string | null;
}) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={recipesOnly ? 'Edit a recipe' : 'Your foods'}
      subtitle={
        recipesOnly
          ? 'Change its name, ingredients or how many it feeds.'
          : 'Foods from a label and recipes you made. Tap one to edit it.'
      }
      tall
    >
      {open ? (
        <List
          items={own
            .filter((c) => c.deletedAt === null && (!recipesOnly || c.kind === 'recipe'))
            .sort((a, b) => a.name.localeCompare(b.name))}
          currentId={currentId}
          recipesOnly={recipesOnly}
          onDone={onClose}
        />
      ) : null}
    </BottomSheet>
  );
}

function List({
  items,
  currentId,
  recipesOnly,
  onDone,
}: {
  items: CustomFood[];
  currentId: string | null;
  recipesOnly: boolean;
  onDone: () => void;
}) {
  const navigate = useNavigate();
  if (!items.length)
    return (
      <EmptyState>
        {recipesOnly
          ? 'No saved recipes yet. Save this one and it shows here.'
          : 'Family recipes and packaged foods you add show here.'}
      </EmptyState>
    );
  return (
    <ul className="flex flex-col gap-1.5 pt-1" data-own-foods-list>
      {items.map((c) => {
        const recipe = c.kind === 'recipe';
        const here = c.id === currentId;
        return (
          <li key={c.id}>
            <button
              type="button"
              disabled={here}
              onClick={() => {
                onDone();
                navigate(recipe ? `/food/recipe/${c.id}` : `/food?editFood=${c.id}`);
              }}
              className="pressable flex w-full items-center gap-3 rounded-field bg-surface-2 px-3.5 py-3 text-left disabled:opacity-60"
              data-own-food={c.id}
            >
              <span
                aria-hidden
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-lime-dim text-lime [&>svg]:size-[1.125rem]"
              >
                {recipe ? <CookingPot /> : <Package />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="type-headline block break-words text-text-1">{c.name}</span>
                <span className="type-meta tabular block text-text-2">
                  {here
                    ? 'Open now'
                    : recipe
                      ? `Recipe, feeds ${c.servings ?? 1} · ${Math.round(c.kcal)} kcal per 100 g`
                      : `From a label · ${Math.round(c.kcal)} kcal per 100 g`}
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-text-3" aria-hidden />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** A compact champagne pill beside the large title. */
export function OwnButton({
  icon,
  children,
  ...rest
}: { icon: ReactNode; children: ReactNode } & ComponentProps<'button'>) {
  return (
    <button
      type="button"
      {...rest}
      className="pressable chrome type-footnote inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-lime px-3.5 font-semibold whitespace-nowrap text-on-lime [&>svg]:size-4 [&>svg]:shrink-0"
    >
      {icon}
      {children}
    </button>
  );
}
