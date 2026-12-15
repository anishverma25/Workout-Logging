import { AiIcon, ProIcon } from '@/components/ui/BrandIcons';
import { useOnce } from '@/lib/useOnce';
import { reportFirst } from '@/app/errorReport';
import {
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { BookUser, Camera, ChevronLeft, History, Minus, Plus, ScanText, X } from 'lucide-react';
import { Link } from 'react-router';
import {
  BottomSheet,
  PrimaryButton,
  SearchField,
  SecondaryButton,
  SegmentedControl,
} from '@/components/kit';
import { useToast } from '@/components/ui/Toast';
import { warmAi } from '@/app/aiWarm';
import { useFeature } from '@/app/entitlement';
import { db } from '@/data/db';
import { STARTER_FOODS } from '@/data/library/foods';
import { loadSharedFoods } from '@/app/sharedFoods';
import { loadMoreFoods, moreFoodsStore } from '@/data/library/moreFoods';
import {
  copyFoodLogs,
  deleteFoodLogs,
  FoodError,
  keepPlateFoods,
  logFoods,
  measurePortion,
  type FoodPortion,
} from '@/data/repositories/food';
import type { FoodLog } from '@/domain/models/schemas';
import {
  mealFoods,
  mealTemplates,
  recentFoods,
  type MealTemplate,
} from '@/domain/nutrition/analysis';
import { portionText, roundNutrients, sumNutrients, type Food } from '@/domain/nutrition/calc';
import {
  collapseVariants,
  fitsDiet,
  groupResults,
  searchFoods,
  unreadableQuery,
  variantChoices,
  variantsOf,
} from '@/domain/nutrition/search';
import { MEALS, ZERO, type Meal } from '@/domain/nutrition/types';
import { cn } from '@/lib/cn';
import { haptic } from '@/lib/haptics';
import { AiFoodLog } from './AiFoodLog';
import { PhotoFoodLog } from './PhotoFoodLog';
import { LabelLog } from './LabelLog';
import { defaultPortion, pieceNamesFood } from './foodText';
import { FoodProfile } from './FoodProfile';
import { NutrientLine } from './PortionEditor';
import { MEAL_LABEL, type FoodContext } from './useFoodContext';

/**
 * Logging a meal: the usual meal and the last one in one tap, then a thali built by tapping
 * foods (each lands on the plate with the portion used last time), adjusted by tapping it on
 * the plate, and logged together. Pro can type the whole meal in one line.
 */
export function AddFoodSheet({
  open,
  onClose,
  ctx,
  date,
  meal,
  lockMeal = false,
  onCreateFood,
}: {
  open: boolean;
  onClose: () => void;
  ctx: FoodContext;
  date: string;
  meal: Meal;
  /** Opened from one meal's +: everything goes to that meal and there is no meal picker. */
  lockMeal?: boolean;
  onCreateFood: (name: string) => void;
}) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Add food" hideHeader wide tall>
      {open ? (
        <AddFoodBody
          ctx={ctx}
          date={date}
          initialMeal={meal}
          lockMeal={lockMeal}
          onDone={onClose}
          onCreateFood={onCreateFood}
        />
      ) : null}
    </BottomSheet>
  );
}

type View =
  | { kind: 'pick' }
  | { kind: 'edit'; index: number }
  | { kind: 'type'; text?: string }
  | { kind: 'photo' }
  | { kind: 'label' }
  | { kind: 'food'; portion: FoodPortion };

function AddFoodBody({
  ctx,
  date,
  initialMeal,
  lockMeal,
  onDone,
  onCreateFood,
}: {
  ctx: FoodContext;
  date: string;
  initialMeal: Meal;
  lockMeal: boolean;
  onDone: () => void;
  onCreateFood: (name: string) => void;
}) {
  const toast = useToast();
  const pro = useFeature('ai_food');
  useEffect(() => {
    void loadMoreFoods();
    void loadSharedFoods();
  }, []);
  // Pro may snap or type the meal: start the AI server while they choose.
  useEffect(() => {
    if (pro) warmAi();
  }, [pro]);
  const [meal, setMeal] = useState<Meal>(initialMeal);
  const [query, setQuery] = useState('');
  // Typing stays smooth on slow phones: the list follows a moment behind (D12).
  const searchQuery = useDeferredValue(query);
  const [plate, setPlate] = useState<FoodPortion[]>([]);
  const [view, setView] = useState<View>({ kind: 'pick' });
  const [busy, setBusy] = useState(false);

  const last = useMemo(() => {
    const map = new Map<string, FoodLog>();
    for (const l of recentFoods(ctx.logs, 200)) map.set(l.foodId, l);
    return map;
  }, [ctx.logs]);

  /** The portion this person used last time, else the food's usual one. */
  const portionFor = (food: Food): FoodPortion => {
    const prev = last.get(food.id);
    if (prev && food.units.includes(prev.unit))
      return {
        food,
        amount: prev.amount,
        unit: prev.unit,
        size: prev.size,
        oilLevel: prev.oilLevel,
      };
    return defaultPortion(food);
  };
  const hasHistory = (food: Food) => {
    const prev = last.get(food.id);
    return !!prev && food.units.includes(prev.unit);
  };

  /**
   * Puts a portion on the plate. The same food in the same measure adds up ("2 rotis", then "4
   * rotis") instead of becoming a second line. The screen stays where it is, search and all.
   */
  const putOnPlate = (portion: FoodPortion) =>
    setPlate((list) => {
      const i = list.findIndex(
        (p) => p.food.id === portion.food.id && p.unit === portion.unit && p.size === portion.size,
      );
      if (i < 0) return [...list, portion];
      return list.map((p, j) =>
        j === i ? { ...p, amount: Math.round((p.amount + portion.amount) * 100) / 100 } : p,
      );
    });

  const add = (food: Food) => {
    haptic('light');
    putOnPlate(portionFor(food));
  };

  /** One step less of a food on the plate (the amount one tap adds), off the plate at zero. */
  const takeOne = (food: Food) => {
    haptic('light');
    const step = portionFor(food);
    setPlate((list) => {
      const i = list.findLastIndex((p) => p.food.id === food.id);
      if (i < 0) return list;
      const p = list[i]!;
      const less = p.unit === step.unit ? p.amount - step.amount : 0;
      return less > 0.001
        ? list.map((x, j) => (j === i ? { ...x, amount: Math.round(less * 100) / 100 } : x))
        : list.filter((_, j) => j !== i);
    });
  };

  /** What of each food is on the plate now, for the rows. */
  const onPlate = useMemo(() => {
    const map = new Map<string, FoodPortion>();
    for (const p of plate) if (!map.has(p.food.id)) map.set(p.food.id, p);
    return map;
  }, [plate]);

  // Coming back from a food's profile or the plate keeps the list where it was.
  const pickRef = useRef<HTMLDivElement>(null);
  const scrollTop = useRef(0);
  const leave = (next: View) => {
    const scroller = pickRef.current?.closest('[data-sheet-body]');
    if (scroller) scrollTop.current = scroller.scrollTop;
    setView(next);
  };
  useLayoutEffect(() => {
    if (view.kind !== 'pick') return;
    const scroller = pickRef.current?.closest('[data-sheet-body]');
    if (scroller && scrollTop.current) scroller.scrollTop = scrollTop.current;
  }, [view.kind]);

  /** Opens the food's profile to see its nutrients and set the amount before adding it. */
  const open = (food: Food) => leave({ kind: 'food', portion: portionFor(food) });

  const rows: RowProps = {
    ctx,
    stepFor: portionFor,
    hasHistory,
    onPlate,
    onPick: open,
    onAdd: add,
    onRemove: takeOne,
  };

  const totals = roundNutrients(
    sumNutrients(
      plate.map((p) => {
        try {
          return measurePortion(p, ctx.katoriMl).nutrients;
        } catch {
          return ZERO;
        }
      }),
    ),
  );

  async function logPlate() {
    setBusy(true);
    try {
      const kept = await keepPlateFoods(db, plate);
      const logs = await logFoods(db, kept, { date, meal, katoriMl: ctx.katoriMl });
      reportFirst('first_food');
      haptic('medium');
      toast(
        `Logged ${logs.length === 1 ? logs[0]!.foodName : `${logs.length} foods`} to ${MEAL_LABEL[meal].toLowerCase()}`,
        {
          label: 'Undo',
          onSelect: () =>
            void deleteFoodLogs(
              db,
              logs.map((l) => l.id),
            ),
        },
      );
      onDone();
    } catch (e) {
      toast(e instanceof FoodError ? e.message : 'Could not log that. Try again.');
      setBusy(false);
    }
  }

  const [, onceTemplate] = useOnce();
  const logTemplate = (t: MealTemplate) => onceTemplate(() => logTemplateNow(t));

  async function logTemplateNow(t: MealTemplate) {
    const logs = await copyFoodLogs(db, t.items, { date, meal });
    haptic('medium');
    toast(
      `Logged your ${t.kind === 'usual' ? 'usual' : 'last'} ${MEAL_LABEL[meal].toLowerCase()}`,
      {
        label: 'Undo',
        onSelect: () =>
          void deleteFoodLogs(
            db,
            logs.map((l) => l.id),
          ),
      },
    );
    onDone();
  }

  const footer =
    plate.length > 0 && view.kind !== 'edit' ? (
      <div className="flex flex-col gap-3" data-plate>
        <ul className="flex flex-wrap gap-2" aria-label="On your plate">
          {plate.map((p, i) => (
            <li key={`${p.food.id}-${i}`} className="flex">
              <button
                type="button"
                onClick={() => leave({ kind: 'edit', index: i })}
                className="pressable chrome type-meta inline-flex h-9 items-center gap-1 rounded-l-full bg-surface-2 pr-2 pl-3 font-semibold text-text-1"
              >
                {portionText(p.amount, p.unit, p.size, p.food)}{' '}
                {pieceNamesFood(p.food, p.unit) ? '' : p.food.name.toLowerCase()}
              </button>
              <button
                type="button"
                aria-label={`Remove ${p.food.name}`}
                onClick={() => setPlate((list) => list.filter((_, j) => j !== i))}
                className="pressable chrome inline-flex h-9 items-center rounded-r-full bg-surface-2 pr-2.5 pl-1 text-text-2"
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between gap-3">
          <NutrientLine kcal={totals.kcal} proteinG={totals.proteinG} />
          <PrimaryButton onClick={() => void logPlate()} loading={busy} data-log-plate>
            Log to {MEAL_LABEL[meal].toLowerCase()}
          </PrimaryButton>
        </div>
      </div>
    ) : null;

  if (view.kind === 'edit') {
    const p = plate[view.index];
    if (!p) {
      setView({ kind: 'pick' });
      return null;
    }
    return (
      <div className="flex flex-col gap-4 pt-5">
        <BackRow label={p.food.name} onBack={() => setView({ kind: 'pick' })} />
        <FoodProfile
          portion={p}
          katoriMl={ctx.katoriMl}
          targets={ctx.targets}
          actionLabel="Done"
          variants={variantsOf(ctx.foods, p.food)}
          onChange={(next) => setPlate((list) => list.map((x, j) => (j === view.index ? next : x)))}
          onDone={() => setView({ kind: 'pick' })}
        />
      </div>
    );
  }

  if (view.kind === 'food')
    return (
      <div className="flex flex-col gap-4 pt-5">
        <BackRow label={view.portion.food.name} onBack={() => setView({ kind: 'pick' })} />
        <FoodProfile
          portion={view.portion}
          katoriMl={ctx.katoriMl}
          targets={ctx.targets}
          actionLabel="Add to plate"
          variants={variantsOf(ctx.foods, view.portion.food)}
          onChange={(next) => setView({ kind: 'food', portion: next })}
          onDone={() => {
            haptic('light');
            putOnPlate(view.portion);
            setView({ kind: 'pick' });
          }}
        />
      </div>
    );

  if (view.kind === 'photo')
    return (
      <div className="flex flex-col gap-4 pt-5">
        <BackRow label="Snap your plate" onBack={() => setView({ kind: 'pick' })} />
        <PhotoFoodLog
          ctx={ctx}
          meal={meal}
          onType={() => setView({ kind: 'type' })}
          onFill={(items) => {
            setPlate((p) => [...p, ...items]);
            setView({ kind: 'pick' });
          }}
        />
      </div>
    );

  if (view.kind === 'label')
    return (
      <div className="flex flex-col gap-4 pt-5">
        <BackRow label="From a pack" onBack={() => setView({ kind: 'pick' })} />
        <LabelLog
          pro={pro}
          onFill={(items) => {
            setPlate((p) => [...p, ...items]);
            setView({ kind: 'pick' });
          }}
        />
      </div>
    );

  if (view.kind === 'type')
    return (
      <div className="flex flex-col gap-4 pt-5">
        <BackRow label="Tell Macrotrophy AI" onBack={() => setView({ kind: 'pick' })} />
        <AiFoodLog
          ctx={ctx}
          initialText={view.text}
          onFill={(items) => {
            setPlate((p) => [...p, ...items]);
            setView({ kind: 'pick' });
          }}
        />
      </div>
    );

  return (
    <div className="flex flex-col" ref={pickRef}>
      <div className="sticky top-0 z-10 -mx-5 flex flex-col gap-3 bg-surface px-5 pt-5 pb-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="type-title text-text-1">
            {lockMeal ? `Add to ${MEAL_LABEL[meal].toLowerCase()}` : 'Add food'}
          </h2>
          <button
            type="button"
            onClick={onDone}
            aria-label="Close"
            className="pressable tap-target inline-flex size-9 items-center justify-center rounded-full bg-surface-2 text-text-2"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {lockMeal ? null : (
          <SegmentedControl<Meal>
            label="Meal"
            block
            value={meal}
            onChange={setMeal}
            options={MEALS.map((m) => ({ value: m, label: MEAL_LABEL[m] }))}
          />
        )}
        <SearchField
          label="Search food"
          value={query}
          onChange={setQuery}
          placeholder="Dal, roti, paneer, chai…"
        />
      </div>
      <div className="pt-2 pb-4">
        {query.trim() ? (
          <Results
            rows={rows}
            // The first letters are searched at once: a deferred "" would list every food.
            query={searchQuery.trim() ? searchQuery : query}
            stale={!!searchQuery.trim() && searchQuery !== query}
            pro={pro}
            onCreate={() => onCreateFood(query.trim())}
            onAsk={() => leave({ kind: 'type', text: query.trim() })}
          />
        ) : (
          <Quick
            rows={rows}
            meal={meal}
            date={date}
            pro={pro}
            onTemplate={(t) => void logTemplate(t)}
            onType={() => leave({ kind: 'type' })}
            onPhoto={() => leave({ kind: 'photo' })}
            onLabel={() => leave({ kind: 'label' })}
            onCreate={() => onCreateFood('')}
          />
        )}
      </div>
      {footer ? (
        <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 border-t-[0.5px] border-divider bg-surface px-5 pt-3 pb-5">
          {footer}
        </div>
      ) : null}
    </div>
  );
}

function BackRow({ label, onBack }: { label: string; onBack: () => void }) {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onBack}
        aria-label="Back"
        className="pressable tap-target -ml-2 inline-flex size-9 items-center justify-center rounded-full text-text-1"
      >
        <ChevronLeft className="size-6" aria-hidden />
      </button>
      {/* Food names can be long ("Paneer butter masala with butter naan"): wrapped, never cut. */}
      <h2 className="type-title min-w-0 [overflow-wrap:anywhere] text-text-1">{label}</h2>
    </div>
  );
}

interface RowProps {
  ctx: FoodContext;
  /** What one tap of + adds: the amount from last time, else the usual portion. */
  stepFor: (f: Food) => FoodPortion;
  hasHistory: (f: Food) => boolean;
  onPlate: Map<string, FoodPortion>;
  onPick: (f: Food) => void;
  onAdd: (f: Food) => void;
  onRemove: (f: Food) => void;
}

function FoodRow({ food, rows }: { food: Food; rows: RowProps }) {
  const step = rows.stepFor(food);
  const detail = describe(step, rows.ctx.katoriMl, rows.hasHistory(food));
  const protein = proteinOf(step, rows.ctx.katoriMl);
  const there = rows.onPlate.get(food.id);
  return (
    // Owner, 2 Dec: each food in its own slim box. The name on one line; the portion, calories
    // and the protein pill together on the next, so the row stays two lines tall.
    <li
      className={cn(
        'flex items-center gap-2 rounded-nested bg-surface-2 py-1 pr-3 pl-1',
        there && 'ring-1 ring-lime/60',
      )}
    >
      <button
        type="button"
        onClick={() => rows.onPick(food)}
        className="pressable chrome flex min-h-14 min-w-0 flex-1 flex-col justify-center rounded-nested px-2.5 py-2 text-left"
        data-food-row={food.id}
      >
        {/* The whole name, wrapped: a cut-off name cannot be told apart from its neighbours. */}
        <span className="type-headline block [overflow-wrap:anywhere] text-text-1">
          {food.variant ? food.variant.groupName : food.name}
        </span>
        {food.variant ? <VariantHint food={food} foods={rows.ctx.foods} /> : null}
        {detail || protein ? (
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            {detail ? (
              <span className="type-meta tabular inline-flex items-center gap-1 text-text-2">
                {detail}
              </span>
            ) : null}
            {protein ? (
              <span
                className="type-caption tabular inline-flex h-5 items-center rounded-full bg-macro-protein-dim px-2 font-semibold whitespace-nowrap text-macro-protein"
                data-row-protein
              >
                {protein}
              </span>
            ) : null}
          </span>
        ) : null}
        {there ? (
          <span className="type-caption tabular mt-0.5 block font-semibold text-lime" data-on-plate>
            On your plate: {portionText(there.amount, there.unit, there.size, food)}
          </span>
        ) : null}
      </button>
      {there ? (
        <button
          type="button"
          onClick={() => rows.onRemove(food)}
          aria-label={`Less ${food.name}`}
          className="pressable tap-target inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-text-1"
          data-quick-remove
          data-keep-keyboard
        >
          <Minus className="size-5" aria-hidden />
        </button>
      ) : null}
      <button
        type="button"
        onClick={() => rows.onAdd(food)}
        aria-label={`Add ${portionText(step.amount, step.unit, step.size, food)} of ${food.name} to plate`}
        className={cn(
          'pressable tap-target inline-flex size-10 shrink-0 items-center justify-center rounded-full',
          'bg-lime text-on-lime',
        )}
        data-quick-add
        data-keep-keyboard
      >
        <Plus className="size-5" aria-hidden />
      </button>
    </li>
  );
}

/** "3 sizes · 4 crusts": a product with versions to choose on its page. */
function VariantHint({ food, foods }: { food: Food; foods: readonly Food[] }) {
  const text = useMemo(
    () =>
      variantChoices(variantsOf(foods, food))
        .filter(([, values]) => values.length > 1)
        .map(([dim, values]) => `${values.length} ${dim.toLowerCase()}s`)
        .join(' · '),
    [food, foods],
  );
  return text ? (
    <span className="type-caption block font-semibold text-lime" data-variant-hint>
      {text}
    </span>
  ) : null;
}

/**
 * "Last time: 2 rotis · 204 kcal · 7 g protein" (or the usual portion for a food not eaten
 * before): exactly what one tap of + adds, numbers in bold.
 */
function proteinOf(p: FoodPortion, katoriMl: number | null) {
  try {
    return `${measurePortion(p, katoriMl).nutrients.proteinG.toFixed(0)} g protein`;
  } catch {
    return null;
  }
}

function describe(p: FoodPortion, katoriMl: number | null, fromHistory: boolean) {
  try {
    const m = measurePortion(p, katoriMl);
    return (
      <>
        {/* Last time's amount (what + adds) shows as a small clock, to keep the row short. */}
        {fromHistory ? (
          <>
            <History className="size-3.5 shrink-0" aria-hidden />
            <span className="sr-only">Last time: </span>
          </>
        ) : null}
        <span>
          {portionText(p.amount, p.unit, p.size, p.food)} ·{' '}
          <strong className="font-semibold text-text-1">{m.nutrients.kcal} kcal</strong>
        </span>
      </>
    );
  } catch {
    return null;
  }
}

const DIET_WORD = {
  veg: 'vegetarian',
  egg: 'eggetarian',
  nonveg: 'non-vegetarian',
  jain: 'Jain',
} as const;

function Results({
  rows,
  query,
  stale = false,
  pro,
  onCreate,
  onAsk,
}: {
  rows: RowProps;
  query: string;
  /** The list is still for what was typed a moment ago: it cannot be tapped until it catches up. */
  stale?: boolean;
  pro: boolean;
  onCreate: () => void;
  /** Opens Macrotrophy AI with the search already typed in. */
  onAsk: () => void;
}) {
  const { ctx } = rows;
  // The long tail (regional dishes, USDA, INDB) loads when the sheet opens: until it is here,
  // an empty result is "still looking", not "we do not have it".
  const longTail = useSyncExternalStore(moreFoodsStore.subscribe, moreFoodsStore.get);
  const stillLoading = longTail.length === 0;
  // Foods the person logs often move up a little in search (never above an exact name).
  const usual = useMemo(() => {
    const counts = new Map<string, number>();
    for (const l of ctx.logs)
      if (!l.deletedAt) counts.set(l.foodId, (counts.get(l.foodId) ?? 0) + 1);
    return counts;
  }, [ctx.logs]);
  const results = useMemo(
    () => searchFoods(ctx.foods, query, ctx.diet, 150, usual),
    [ctx.foods, query, ctx.diet, usual],
  );
  const grouped = useMemo(() => groupResults(collapseVariants(results), query), [results, query]);
  // "Show more" opens the rest for this search only.
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = openFor === query;
  const shownResults = open ? [...grouped.first, ...grouped.more] : grouped.first;
  const hidden = useMemo(
    () => results.length === 0 && !!ctx.diet && searchFoods(ctx.foods, query, null, 1).length > 0,
    [results.length, ctx.foods, query, ctx.diet],
  );
  return (
    <div
      data-food-results
      aria-busy={stale || undefined}
      className={cn(stale && 'pointer-events-none')}
    >
      {results.length ? (
        <>
          {/* Each result its own box, 8 apart, like the lists before a search (owner, Dec 2026). */}
          <ul className="flex flex-col gap-2" data-result-list>
            {shownResults.map((f) => (
              <FoodRow key={f.id} food={f} rows={rows} />
            ))}
          </ul>
          {!open && grouped.more.length ? (
            <button
              type="button"
              onClick={() => setOpenFor(query)}
              className="pressable type-headline mt-2 flex h-11 w-full items-center justify-center rounded-nested bg-surface-2 text-text-1"
              data-keep-keyboard
              data-more-results
            >
              {grouped.brandTyped
                ? `Show ${grouped.more.length} more`
                : `Show ${grouped.more.length} more, including brands`}
            </button>
          ) : null}
        </>
      ) : stillLoading && !unreadableQuery(query) ? (
        <p
          className="type-meta rounded-nested bg-surface-2 p-4 text-center text-text-2"
          aria-live="polite"
          data-food-search-loading
        >
          Looking through every food…
        </p>
      ) : hidden ? (
        <p className="type-meta rounded-nested bg-surface-2 p-4 text-center text-text-2">
          “{query.trim()}” does not fit your {DIET_WORD[ctx.diet!]} diet. You can change your diet
          in food settings.
        </p>
      ) : (
        <div className="rounded-nested bg-surface-2 p-4 text-center" data-food-not-found>
          <p className="type-headline text-text-1">
            {unreadableQuery(query)
              ? 'Search in English letters for now, for example dal'
              : `“${query.trim()}” is not in our foods yet`}
          </p>
          <p className="type-meta mt-1 text-text-2">
            {pro
              ? 'Macrotrophy AI can look it up and work out its numbers for you to check.'
              : 'With Pro, Macrotrophy AI looks it up and works out its numbers for you to check.'}
          </p>
          <div className="mt-3 flex justify-center">
            {pro ? (
              <PrimaryButton
                compact
                onClick={onAsk}
                icon={<AiIcon className="size-4" aria-hidden />}
                data-ask-gpt-food
              >
                Ask AI
              </PrimaryButton>
            ) : (
              <Link
                to="/pro"
                className="pressable chrome type-headline inline-flex h-11 items-center gap-1.5 rounded-field bg-lime px-4 text-on-lime"
                data-ask-gpt-food
              >
                <ProIcon className="size-4" aria-hidden />
                Ask AI with Pro
              </Link>
            )}
          </div>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <SecondaryButton compact onClick={onCreate} icon={<Plus className="size-4" aria-hidden />}>
          Add your own
        </SecondaryButton>
        <Link
          to={`/feedback?message=${encodeURIComponent(`Please add this dish: ${query.trim()}`)}`}
          className="pressable type-meta inline-flex h-9 items-center px-2 font-semibold text-text-2"
        >
          Suggest this dish
        </Link>
      </div>
    </div>
  );
}

function Quick({
  rows,
  meal,
  date,
  pro,
  onTemplate,
  onType,
  onPhoto,
  onLabel,
  onCreate,
}: {
  rows: RowProps;
  meal: Meal;
  date: string;
  pro: boolean;
  onLabel: () => void;
  onTemplate: (t: MealTemplate) => void;
  onType: () => void;
  onPhoto: () => void;
  onCreate: () => void;
}) {
  const { ctx } = rows;
  const [ownOpen, setOwnOpen] = useState(false);
  const ownFoods = useMemo(
    () =>
      ctx.customFoods
        .map((c) => ctx.foodById.get(c.id))
        .filter((f): f is Food => Boolean(f))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [ctx.customFoods, ctx.foodById],
  );
  // Logging a whole meal again in one tap is Pro; single foods stay one tap for everyone.
  const usualPro = useFeature('usual_meals');
  const templates = useMemo(() => mealTemplates(ctx.logs, meal, date), [ctx.logs, meal, date]);
  const lists = useMemo(() => mealFoods(ctx.logs, meal, date), [ctx.logs, meal, date]);
  const foodsOf = (logs: { foodId: string }[]) =>
    logs.map((l) => ctx.foodById.get(l.foodId)).filter((f): f is Food => Boolean(f));
  const recent = foodsOf(lists.recent);
  const usual = foodsOf(lists.usual.map((u) => u.log));
  const starters = STARTER_FOODS[meal]
    .map((id) => ctx.foodById.get(id))
    .filter(
      (f): f is Food =>
        Boolean(f) && fitsDiet(f!, ctx.diet) && !recent.includes(f!) && !usual.includes(f!),
    );

  return (
    <div className="flex flex-col gap-5">
      <AiQuick
        pro={pro}
        onType={onType}
        onPhoto={onPhoto}
        onLabel={onLabel}
        onCreate={onCreate}
        onOwn={() => setOwnOpen((v) => !v)}
        ownOpen={ownOpen}
      />
      {ownOpen ? (
        ownFoods.length ? (
          <FoodList
            id="own-foods"
            title="Your own foods and recipes"
            foods={ownFoods}
            rows={rows}
          />
        ) : (
          <p
            className="type-meta rounded-nested bg-surface-2 p-4 text-center text-text-2"
            data-own-empty
          >
            Foods and recipes you create show here, ready to log in one tap.
          </p>
        )
      ) : null}
      {ownOpen ? null : recent.length ? (
        <FoodList id="recent-foods" title="Recently eaten" foods={recent} rows={rows} />
      ) : null}
      {!ownOpen && usual.length ? (
        <FoodList
          id="usual-foods"
          title={`Usually at ${MEAL_LABEL[meal].toLowerCase()}`}
          foods={usual}
          rows={rows}
        />
      ) : null}

      {!ownOpen && templates.length ? (
        <section aria-label="Log again">
          <ul className="flex flex-col gap-2">
            {templates.map((t) => {
              const n = roundNutrients(
                sumNutrients(
                  t.items.map((i) => ({
                    kcal: i.kcal,
                    proteinG: i.proteinG,
                    carbsG: i.carbsG,
                    fatG: i.fatG,
                    fibreG: i.fibreG,
                  })),
                ),
              );
              return (
                <li key={t.kind}>
                  <div
                    className="flex items-center gap-3 rounded-nested bg-surface-2 p-3"
                    data-template={t.kind}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="type-headline text-text-1">
                        {t.kind === 'usual'
                          ? `Your usual ${MEAL_LABEL[meal].toLowerCase()}`
                          : `Same as last time`}
                      </p>
                      <p className="type-meta truncate text-text-2">
                        {t.items.map((i) => i.foodName).join(', ')} · {n.kcal} kcal
                      </p>
                    </div>
                    {usualPro ? (
                      <PrimaryButton compact onClick={() => onTemplate(t)}>
                        Log
                      </PrimaryButton>
                    ) : (
                      <Link
                        to="/pro"
                        className="pressable type-subhead inline-flex shrink-0 items-center gap-1 font-semibold text-lime"
                        data-template-locked
                      >
                        <ProIcon className="size-3.5" aria-hidden />
                        Pro
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {!ownOpen && starters.length ? (
        <FoodList
          id="starter-foods"
          title={`Popular at ${MEAL_LABEL[meal].toLowerCase()}`}
          foods={starters}
          rows={rows}
        />
      ) : null}
    </div>
  );
}

function FoodList({
  id,
  title,
  foods,
  rows,
}: {
  id: string;
  title: string;
  foods: Food[];
  rows: RowProps;
}) {
  return (
    <section aria-labelledby={id} data-food-list={id}>
      <h3 id={id} className="type-meta mb-1 font-semibold text-text-2">
        {title}
      </h3>
      <ul className="flex flex-col gap-2">
        {foods.map((f) => (
          <FoodRow key={f.id} food={f} rows={rows} />
        ))}
      </ul>
    </section>
  );
}

/**
 * The ways to log with Macrotrophy AI, as one slim row above the lists: ask (type or say the
 * meal), snap the plate, or read a pack's label. Small on purpose, so it says AI logging is
 * here without pushing the foods down. Free accounts see the same row; asking and snapping
 * lead to Pro, and typing a label's numbers stays free.
 */
function AiQuick({
  pro,
  onType,
  onPhoto,
  onLabel,
  onCreate,
  onOwn,
  ownOpen,
}: {
  pro: boolean;
  onType: () => void;
  onPhoto: () => void;
  onLabel: () => void;
  onCreate: () => void;
  /** Shows only her own foods and recipes, to log one straight away. */
  onOwn: () => void;
  ownOpen: boolean;
}) {
  const chip =
    'pressable chrome type-meta inline-flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-full bg-surface-2 px-2 font-semibold text-text-1';
  const icon = 'size-4 shrink-0 text-lime';
  const lock = pro ? null : <ProIcon className="size-3.5 shrink-0 text-text-2" aria-label="Pro" />;
  return (
    <section aria-label="Log with Macrotrophy AI" data-ai-hero>
      <div className="grid grid-cols-3 gap-2" data-ai-row>
        {pro ? (
          <>
            <button type="button" onClick={onType} className={chip} data-type-meal>
              <AiIcon className={icon} aria-hidden />
              <span className="truncate">Ask AI</span>
            </button>
            <button type="button" onClick={onPhoto} className={chip} data-photo-meal>
              <Camera className={icon} aria-hidden />
              <span className="truncate">AI snap</span>
            </button>
          </>
        ) : (
          <>
            <Link to="/pro" className={chip} data-type-meal>
              <AiIcon className={icon} aria-hidden />
              <span className="truncate">Ask AI</span>
              {lock}
            </Link>
            <Link to="/pro" className={chip} data-snap-locked>
              <Camera className={icon} aria-hidden />
              <span className="truncate">AI snap</span>
              {lock}
            </Link>
          </>
        )}
        <button type="button" onClick={onLabel} className={chip} data-pack-food>
          <ScanText className={icon} aria-hidden />
          <span className="truncate">Label</span>
        </button>
      </div>
      {/* Owner request (December 2026): your own foods at the top, made or logged in one tap. */}
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onCreate}
          className="pressable chrome type-subhead inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full whitespace-nowrap max-[379px]:gap-1 max-[379px]:text-[15px] bg-surface-2 px-3 py-2 max-[379px]:px-2 text-center font-semibold text-text-1"
          data-create-own-food
        >
          <Plus className="size-4 shrink-0 text-lime" aria-hidden />
          Create your own
        </button>
        <button
          type="button"
          onClick={onOwn}
          aria-pressed={ownOpen}
          className={cn(
            'pressable chrome type-subhead inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full whitespace-nowrap max-[379px]:gap-1 max-[379px]:text-[15px] px-3 py-2 max-[379px]:px-2 text-center font-semibold',
            ownOpen ? 'bg-lime text-on-lime' : 'bg-surface-2 text-text-1',
          )}
          data-own-foods
        >
          <BookUser className={cn('size-4 shrink-0', ownOpen ? '' : 'text-lime')} aria-hidden />
          Your own foods
        </button>
      </div>
    </section>
  );
}
