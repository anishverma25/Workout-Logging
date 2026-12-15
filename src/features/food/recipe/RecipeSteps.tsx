import { AiIcon, ProIcon } from '@/components/ui/BrandIcons';
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
import { ChevronLeft, ChevronRight, PenLine, Search } from 'lucide-react';
import {
  InlineNotice,
  NumberField,
  PrimaryButton,
  SearchField,
  SecondaryButton,
  SegmentedControl,
  TextField,
} from '@/components/kit';
import { useFeature } from '@/app/entitlement';
import { askFoodLog, FoodAiError, foodFromItem, type FoodItem } from '@/app/foodAi';
import { loadSharedFoods, useSharedFoods } from '@/app/sharedFoods';
import { loadMoreFoods, moreFoodsStore } from '@/data/library/moreFoods';
import { INGREDIENT_FOODS } from '@/data/library/recipeIngredients';
import { portionText, type Food } from '@/domain/nutrition/calc';
import { lineFromFood, RECIPE_LIMITS, type RecipeLine } from '@/domain/nutrition/recipe';
import { searchFoods } from '@/domain/nutrition/search';
import type { UnitId } from '@/domain/nutrition/types';
import { cn } from '@/lib/cn';
import {
  builderPool,
  foodOfLine,
  gramsOf,
  INGREDIENT_BOOST,
  recipeUnits,
  SOURCE_SHORT,
  startingAmount,
} from './recipeFoods';

/** The step being worked on: a food picked (or a line reopened), and how many steps it took. */
export interface Pending {
  food: Food | null;
  line: RecipeLine | null;
  index: number | null;
  /** History entries since the recipe view, so finishing goes back exactly that far. */
  depth: number;
}

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** Foods most home recipes start from, offered before anything is typed. */
const STAPLES = [
  'oil',
  'ghee',
  'onion',
  'tomato',
  'garlic',
  'ginger',
  'green-chilli',
  'rice',
  'atta',
  'toor-dal',
  'paneer',
  'egg',
  'chicken',
  'milk',
]
  .map((id) => INGREDIENT_FOODS.find((f) => f.id === `ing:${id}`))
  .filter((f): f is Food => !!f);

export function AddIngredient({
  step,
  pending,
  onPending,
  onDone,
  onRemove,
  onBack,
  own,
  editingId,
  katoriMl,
  lineCount,
  recentRefs,
}: {
  step: string;
  pending: Pending | null;
  onPending: (p: Pending, step: string) => void;
  onDone: (line: RecipeLine, index: number | null) => void;
  onRemove?: () => void;
  onBack: () => void;
  own: Food[];
  editingId: string | null;
  katoriMl: number | null;
  lineCount: number;
  /** Foods used in the person's other recipes, most recent first. */
  recentRefs: string[];
}) {
  const more = useSyncExternalStore(moreFoodsStore.subscribe, moreFoodsStore.get);
  const shared = useSharedFoods();
  useEffect(() => {
    void loadMoreFoods();
    void loadSharedFoods();
  }, []);
  const pool = useMemo(
    () => builderPool({ own, shared, more, editingId }),
    [own, shared, more, editingId],
  );
  const [query, setQuery] = useState('');

  if (step === 'amount' && pending) {
    const food =
      pending.food ??
      (pending.line
        ? foodOfLine(
            pending.line,
            pool.find((f) => f.id === pending.line!.ref),
          )
        : null);
    if (!food) return null;
    return (
      <AmountStep
        food={food}
        line={pending.line}
        katoriMl={katoriMl}
        onBack={onBack}
        onRemove={onRemove}
        onDone={(line) => onDone(line, pending.index)}
      />
    );
  }
  if (step === 'typed') {
    return (
      <TypedStep
        initialName={query}
        onBack={onBack}
        onFood={(food) =>
          onPending({ food, line: null, index: null, depth: (pending?.depth ?? 2) + 1 }, 'amount')
        }
      />
    );
  }
  if (step === 'ai') {
    return (
      <AiStep
        initialText={query}
        onBack={onBack}
        onFood={(food) =>
          onPending({ food, line: null, index: null, depth: (pending?.depth ?? 2) + 1 }, 'amount')
        }
      />
    );
  }
  return (
    <SearchStep
      pool={pool}
      query={query}
      onQuery={setQuery}
      recentRefs={recentRefs}
      lineCount={lineCount}
      onBack={onBack}
      onPick={(food) => onPending({ food, line: null, index: null, depth: 2 }, 'amount')}
      onTyped={() => onPending({ food: null, line: null, index: null, depth: 2 }, 'typed')}
      onAi={() => onPending({ food: null, line: null, index: null, depth: 2 }, 'ai')}
      loading={more.length === 0}
    />
  );
}

/** A step's own header: Back to the previous step and a large title. */
function StepHeader({
  title,
  onBack,
  children,
}: {
  title: string;
  onBack: () => void;
  children?: ReactNode;
}) {
  return (
    <header className="mb-4 pt-safe">
      <div className="flex h-11 items-center">
        <button
          type="button"
          onClick={onBack}
          className="pressable tap-target type-body -ml-2 inline-flex h-11 items-center gap-0.5 rounded-field pr-2 font-medium text-lime"
          data-step-back
        >
          <ChevronLeft className="size-6" strokeWidth={1.75} aria-hidden />
          Back
        </button>
      </div>
      <h1 className="type-display mt-0.5 text-text-1 [overflow-wrap:anywhere] [text-wrap:balance]">
        {title}
      </h1>
      {children}
    </header>
  );
}

function SearchStep({
  pool,
  query,
  onQuery,
  recentRefs,
  lineCount,
  onBack,
  onPick,
  onTyped,
  onAi,
  loading,
}: {
  pool: Food[];
  query: string;
  onQuery: (q: string) => void;
  recentRefs: string[];
  lineCount: number;
  onBack: () => void;
  onPick: (food: Food) => void;
  onTyped: () => void;
  onAi: () => void;
  loading: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector('input')?.focus({ preventScroll: true });
  }, []);
  const deferred = useDeferredValue(query);
  const results = useMemo(
    () => (deferred.trim() ? searchFoods(pool, deferred, null, 60, INGREDIENT_BOOST) : []),
    [pool, deferred],
  );
  // Ingredients from the person's other recipes come first when nothing is typed.
  const usual = useMemo(() => {
    const byId = new Map(pool.map((f) => [f.id, f]));
    const staples = new Set(STAPLES.map((f) => f.id));
    return recentRefs
      .filter((r) => !staples.has(r))
      .map((r) => byId.get(r))
      .filter((f): f is Food => !!f)
      .slice(0, 8);
  }, [pool, recentRefs]);
  const typed = query.trim();
  return (
    <div className="mx-auto w-full max-w-2xl pb-16" data-recipe-search>
      <StepHeader title="Add ingredient" onBack={onBack}>
        <p className="type-meta mt-1 text-text-2">
          {lineCount} of {RECIPE_LIMITS.lines} ingredients. Raw weights give the closest numbers.
        </p>
      </StepHeader>
      <div ref={box} className="sticky top-0 z-10 -mx-1 bg-bg/90 px-1 pt-1 pb-3 backdrop-blur-xl">
        <SearchField
          label="Search foods"
          value={query}
          onChange={onQuery}
          placeholder="Rajma, oil, paneer, Amul butter"
        />
      </div>

      {!typed ? (
        <section aria-labelledby="staples-title">
          <h2 id="staples-title" className="type-section mb-2 text-text-1">
            {usual.length ? 'Used in your recipes, and common ones' : 'Common in home cooking'}
          </h2>
          <ul className="divide-y-[0.5px] divide-divider overflow-hidden rounded-card bg-surface">
            {[...usual, ...STAPLES].map((f) => (
              <FoodChoice key={f.id} food={f} onPick={onPick} />
            ))}
          </ul>
        </section>
      ) : results.length ? (
        <ul
          className="divide-y-[0.5px] divide-divider overflow-hidden rounded-card bg-surface"
          data-recipe-results
        >
          {results.map((f) => (
            <FoodChoice key={f.id} food={f} onPick={onPick} />
          ))}
        </ul>
      ) : loading ? (
        <p
          className="type-meta rounded-card bg-surface p-4 text-center text-text-2"
          aria-live="polite"
        >
          Looking through every food…
        </p>
      ) : (
        <div className="rounded-card bg-surface p-4 text-center" data-recipe-not-found>
          <p className="type-headline text-text-1">“{typed}” is not in our foods yet</p>
          <p className="type-meta mt-1 text-text-2">Add it with its numbers below.</p>
        </div>
      )}

      <section className="mt-6" aria-labelledby="missing-title">
        <h2 id="missing-title" className="type-section mb-2 text-text-1">
          Not in the list?
        </h2>
        <ul className="divide-y-[0.5px] divide-divider overflow-hidden rounded-card bg-surface">
          <StepChoice
            icon={<AiIcon className="size-4.5" aria-hidden />}
            title="Ask Macrotrophy AI"
            detail="It looks the food up and works out its numbers for you to check."
            onClick={onAi}
            data="data-recipe-ai"
          />
          <StepChoice
            icon={<PenLine className="size-4.5" aria-hidden />}
            title="Enter it yourself"
            detail="From the pack's label, per 100 g or per serving."
            onClick={onTyped}
            data="data-recipe-typed"
          />
        </ul>
      </section>
    </div>
  );
}

function StepChoice({
  icon,
  title,
  detail,
  onClick,
  data,
}: {
  icon: ReactNode;
  title: string;
  detail: string;
  onClick: () => void;
  data: string;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="pressable flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left"
        {...{ [data]: '' }}
      >
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-[0.5rem] bg-lime-dim text-lime">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="type-headline block text-text-1">{title}</span>
          <span className="type-meta block text-text-2">{detail}</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-text-3" aria-hidden />
      </button>
    </li>
  );
}

function FoodChoice({ food, onPick }: { food: Food; onPick: (f: Food) => void }) {
  const p = food.per100;
  return (
    <li>
      <button
        type="button"
        onClick={() => onPick(food)}
        className="pressable flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left"
        data-recipe-food={food.id}
      >
        <span className="min-w-0 flex-1">
          <span className="type-headline block [overflow-wrap:anywhere] text-text-1">
            {food.name}
          </span>
          <span className="type-meta tabular block text-text-2">
            {[
              food.brand,
              SOURCE_SHORT[food.source],
              `${Math.round(p.kcal)} kcal, ${p.proteinG.toFixed(1)} g protein per 100 g`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-text-3" aria-hidden />
      </button>
    </li>
  );
}

const UNIT_WORD: Partial<Record<UnitId, string>> = {
  g: 'grams',
  ml: 'ml',
  tbsp: 'tbsp',
  tsp: 'tsp',
  katori: 'katori',
  cup: 'cup',
  glass: 'glass',
  ladle: 'ladle',
  serving: 'serving',
  share: 'share',
  plate: 'plate',
  bowl: 'bowl',
};

function unitLabel(food: Food, unit: UnitId): string {
  if (unit === 'piece') return food.pieceName?.[0] ?? 'piece';
  if (unit === 'serving' && food.servingName) return food.servingName[0];
  return UNIT_WORD[unit] ?? unit;
}

function AmountStep({
  food,
  line,
  katoriMl,
  onBack,
  onRemove,
  onDone,
}: {
  food: Food;
  line: RecipeLine | null;
  katoriMl: number | null;
  onBack: () => void;
  onRemove?: () => void;
  onDone: (line: RecipeLine) => void;
}) {
  const units = useMemo(() => recipeUnits(food, katoriMl), [food, katoriMl]);
  const first = line
    ? { amount: line.amount, unit: units.includes(line.unit) ? line.unit : ('g' as UnitId) }
    : food.source === 'ai' && food.servingG
      ? { amount: Math.round(food.servingG), unit: 'g' as UnitId }
      : startingAmount(food);
  const [unit, setUnit] = useState<UnitId>(units.includes(first.unit) ? first.unit : 'g');
  const [amount, setAmount] = useState<number | null>(
    line && !units.includes(line.unit) ? line.grams : first.amount,
  );
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const input = box.current?.querySelector('input');
    input?.focus({ preventScroll: true });
    input?.select();
  }, []);
  const grams = amount ? gramsOf(food, amount, unit, katoriMl) : null;
  const tooMuch = grams !== null && grams > RECIPE_LIMITS.lineGrams;
  const n = grams
    ? {
        kcal: (food.per100.kcal * grams) / 100,
        p: (food.per100.proteinG * grams) / 100,
        c: (food.per100.carbsG * grams) / 100,
        f: (food.per100.fatG * grams) / 100,
      }
    : null;
  const quick = unit === 'g' || unit === 'ml' ? [25, 50, 100, 200, 500] : [0.5, 1, 2, 3];
  const ok = grams !== null && grams > 0 && !tooMuch;

  function done() {
    if (!ok || !amount) return;
    const made = lineFromFood(food, amount, unit, grams!);
    onDone(food.id.startsWith('typed:') ? { ...made, source: 'typed' } : made);
  }

  return (
    <form
      className="mx-auto flex w-full max-w-2xl flex-col pb-36 lg:pb-8"
      onSubmit={(e) => {
        e.preventDefault();
        done();
      }}
      data-recipe-amount
    >
      <StepHeader title={food.name} onBack={onBack}>
        <p className="type-meta mt-1 text-text-2">
          {SOURCE_SHORT[food.id.startsWith('typed:') ? 'typed' : food.source]} ·{' '}
          {Math.round(food.per100.kcal)} kcal per 100 g
        </p>
      </StepHeader>

      <section className="rounded-card bg-surface p-4" aria-label="Amount">
        {units.length > 1 ? (
          <SegmentedControl<UnitId>
            label="Measure in"
            block
            value={unit}
            onChange={(u) => {
              // Keep the same weight when switching between measures.
              const one = gramsOf(food, 1, u, katoriMl);
              if (grams && one) setAmount(Math.round((grams / one) * 100) / 100);
              setUnit(u);
            }}
            options={units.slice(0, 4).map((u) => ({ value: u, label: unitLabel(food, u) }))}
          />
        ) : null}
        <div ref={box} className={cn(units.length > 1 && 'mt-4')}>
          <NumberField
            label={
              unit === 'g'
                ? 'Grams'
                : unit === 'ml'
                  ? 'Millilitres'
                  : unit === 'piece'
                    ? `Number of ${food.pieceName?.[1] ?? 'pieces'}`
                    : `How many ${unitLabel(food, unit)}`
            }
            unit={unit === 'g' ? 'g' : unit === 'ml' ? 'ml' : undefined}
            value={amount}
            min={0}
            max={unit === 'g' || unit === 'ml' ? RECIPE_LIMITS.lineGrams : 1000}
            onValueChange={setAmount}
            inputMode="decimal"
            data-recipe-amount-input
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Quick amounts">
          {quick.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setAmount(q)}
              aria-pressed={amount === q}
              className={cn(
                'pressable type-subhead tabular h-9 rounded-full px-3.5 font-semibold',
                amount === q ? 'bg-lime text-on-lime' : 'bg-fill text-text-1',
              )}
            >
              {unit === 'g' || unit === 'ml' ? `${q} ${unit}` : portionText(q, unit, null, food)}
            </button>
          ))}
        </div>
      </section>

      <section
        className="mt-4 rounded-card bg-surface p-4"
        aria-label="What it adds"
        aria-live="polite"
        data-recipe-adds
      >
        {n && grams ? (
          <>
            <p className="type-meta text-text-2">
              Adds to the pot{unit === 'g' ? '' : `, ${Math.round(grams * 10) / 10} g`}
            </p>
            <p className="mt-1">
              <span className="type-title-1 tabular text-text-1">{Math.round(n.kcal)}</span>
              <span className="type-headline ml-1 text-text-2">kcal</span>
            </p>
            <p className="type-meta tabular mt-1 text-text-2">
              {n.p.toFixed(1)} g protein · {n.c.toFixed(1)} g carbs · {n.f.toFixed(1)} g fat
            </p>
          </>
        ) : (
          <p className="type-meta text-text-2">Enter an amount to see what it adds.</p>
        )}
        {tooMuch ? (
          <p role="alert" className="type-meta mt-2 text-danger-text">
            One ingredient can weigh up to 10 kg.
          </p>
        ) : null}
      </section>

      <div
        className="fixed inset-x-0 bottom-0 z-20 border-t-[0.5px] border-divider bg-bg/85 px-4 pt-3 backdrop-blur-xl lg:static lg:mt-6 lg:border-0 lg:bg-transparent lg:px-0 lg:pt-0 lg:backdrop-blur-none"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.75rem)' }}
        data-bottom-bar
      >
        <div className="mx-auto flex max-w-2xl gap-2">
          {line && onRemove ? (
            <SecondaryButton
              type="button"
              onClick={onRemove}
              className="flex-1"
              data-recipe-line-remove
            >
              Remove
            </SecondaryButton>
          ) : null}
          <PrimaryButton
            type="submit"
            block
            disabled={!ok}
            className="flex-[2]"
            data-recipe-amount-done
          >
            {line ? 'Update' : 'Add to recipe'}
          </PrimaryButton>
        </div>
      </div>
    </form>
  );
}

type TypedBasis = 'per100' | 'serving';

function TypedStep({
  initialName,
  onBack,
  onFood,
}: {
  initialName: string;
  onBack: () => void;
  onFood: (food: Food) => void;
}) {
  const [name, setName] = useState(initialName.slice(0, RECIPE_LIMITS.lineName));
  const [basis, setBasis] = useState<TypedBasis>('per100');
  const [servingG, setServingG] = useState<number | null>(null);
  const [kcal, setKcal] = useState<number | null>(null);
  const [protein, setProtein] = useState<number | null>(null);
  const [carbs, setCarbs] = useState<number | null>(null);
  const [fat, setFat] = useState<number | null>(null);
  const [fibre, setFibre] = useState<number | null>(null);
  const [diet, setDiet] = useState<Food['diet']>('veg');
  const [error, setError] = useState<string | null>(null);

  function next() {
    const per = basis === 'serving' && servingG ? 100 / servingG : 1;
    const v = (x: number | null) => (x ?? 0) * per;
    if (!name.trim()) return setError('Give it a name.');
    if (basis === 'serving' && !(servingG && servingG > 0))
      return setError('Enter how many grams one serving weighs.');
    if (kcal === null) return setError('Enter the calories.');
    const p100 = {
      kcal: v(kcal),
      proteinG: v(protein),
      carbsG: v(carbs),
      fatG: v(fat),
      fibreG: v(fibre),
    };
    if (p100.kcal > 900) return setError('That is over 900 kcal per 100 g. Check the numbers.');
    if (p100.proteinG + p100.carbsG + p100.fatG > 100.5)
      return setError('Protein, carbs and fat add up to more than 100 g per 100 g. Check them.');
    onFood({
      id: `typed:${newId()}`,
      name: name.trim(),
      aliases: [],
      category: 'basic',
      region: 'all',
      meals: ['breakfast', 'lunch', 'snacks', 'dinner'],
      diet,
      jain: false,
      per100: p100,
      fatPer100: null,
      units: basis === 'serving' ? ['serving', 'g'] : ['g'],
      defaultAmount: 100,
      density: 1,
      pieceG: null,
      pieceName: null,
      servingG: basis === 'serving' ? servingG : null,
      source: 'custom',
      recipe: null,
    });
  }

  const field = (
    label: string,
    value: number | null,
    set: (v: number | null) => void,
    unit: string,
    data: string,
  ) => (
    <NumberField
      label={label}
      unit={unit}
      value={value}
      min={0}
      max={unit === 'kcal' ? 9000 : 1000}
      onValueChange={(x) => {
        setError(null);
        set(x);
      }}
      inputMode="decimal"
      {...{ [data]: '' }}
    />
  );

  return (
    <form
      className="mx-auto flex w-full max-w-2xl flex-col gap-4 pb-36 lg:pb-8"
      onSubmit={(e) => {
        e.preventDefault();
        next();
      }}
      data-recipe-typed-form
    >
      <StepHeader title="Enter it yourself" onBack={onBack}>
        <p className="type-meta mt-1 text-text-2">Copy the numbers from the pack’s label.</p>
      </StepHeader>
      <TextField
        label="Name"
        value={name}
        maxLength={RECIPE_LIMITS.lineName}
        onChange={(e) => {
          setError(null);
          setName(e.target.value);
        }}
        placeholder="Everest garam masala"
        data-typed-name
      />
      <SegmentedControl<TypedBasis>
        label="The label gives numbers"
        block
        value={basis}
        onChange={setBasis}
        options={[
          { value: 'per100', label: 'Per 100 g' },
          { value: 'serving', label: 'Per serving' },
        ]}
      />
      {basis === 'serving'
        ? field('One serving weighs', servingG, setServingG, 'g', 'data-typed-serving')
        : null}
      <div className="grid grid-cols-2 gap-3">
        {field('Calories', kcal, setKcal, 'kcal', 'data-typed-kcal')}
        {field('Protein', protein, setProtein, 'g', 'data-typed-protein')}
        {field('Carbs', carbs, setCarbs, 'g', 'data-typed-carbs')}
        {field('Fat', fat, setFat, 'g', 'data-typed-fat')}
        {field('Fibre', fibre, setFibre, 'g', 'data-typed-fibre')}
      </div>
      <SegmentedControl<Food['diet']>
        label="It is"
        block
        value={diet}
        onChange={setDiet}
        options={[
          { value: 'veg', label: 'Veg' },
          { value: 'egg', label: 'Has egg' },
          { value: 'nonveg', label: 'Non-veg' },
        ]}
      />
      {error ? (
        <p role="alert" className="type-meta text-danger-text">
          {error}
        </p>
      ) : null}
      <div
        className="fixed inset-x-0 bottom-0 z-20 border-t-[0.5px] border-divider bg-bg/85 px-4 pt-3 backdrop-blur-xl lg:static lg:mt-2 lg:border-0 lg:bg-transparent lg:px-0 lg:pt-0 lg:backdrop-blur-none"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.75rem)' }}
        data-bottom-bar
      >
        <div className="mx-auto max-w-2xl">
          <PrimaryButton type="submit" block data-typed-next>
            Next: how much went in
          </PrimaryButton>
        </div>
      </div>
    </form>
  );
}

function AiStep({
  initialText,
  onBack,
  onFood,
}: {
  initialText: string;
  onBack: () => void;
  onFood: (food: Food) => void;
}) {
  const pro = useFeature('ai_food');
  const [text, setText] = useState(initialText);
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<FoodItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function ask() {
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    setItems(null);
    try {
      const found = await askFoodLog(text, null);
      if (!found.length) setError('Macrotrophy AI could not find that. Try other words.');
      setItems(found);
    } catch (e) {
      setError(e instanceof FoodAiError ? e.message : 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 pb-16" data-recipe-ai-step>
      <StepHeader title="Ask Macrotrophy AI" onBack={onBack}>
        <p className="type-meta mt-1 text-text-2">
          Name the food and its brand. You check the numbers before they go in.
        </p>
      </StepHeader>
      {!pro ? (
        <div className="rounded-card bg-surface p-4 text-center" data-recipe-ai-pro>
          <p className="type-headline text-text-1">Macrotrophy AI comes with Pro</p>
          <p className="type-meta mt-1 text-text-2">
            Or enter the food yourself from its label: that works for everyone.
          </p>
          <div className="mt-3 flex justify-center">
            <Link
              to="/pro"
              className="pressable chrome type-headline inline-flex h-11 items-center gap-1.5 rounded-field bg-lime px-4 text-on-lime"
            >
              <ProIcon className="size-4" aria-hidden />
              See Pro
            </Link>
          </div>
        </div>
      ) : (
        <>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void ask();
            }}
          >
            <TextField
              label="What is it?"
              value={text}
              maxLength={200}
              onChange={(e) => setText(e.target.value)}
              placeholder="Everest kitchen king masala"
              data-recipe-ai-text
            />
            <PrimaryButton
              type="submit"
              block
              disabled={busy || !text.trim()}
              icon={<Search className="size-4" aria-hidden />}
              data-recipe-ai-ask
            >
              {busy ? 'Looking it up' : 'Look it up'}
            </PrimaryButton>
          </form>
          {error ? <InlineNotice tone="warning">{error}</InlineNotice> : null}
          {items?.length ? (
            <ul
              className="divide-y-[0.5px] divide-divider overflow-hidden rounded-card bg-surface"
              data-recipe-ai-results
            >
              {items.map((item, i) => (
                <li key={`${item.name}-${i}`}>
                  <button
                    type="button"
                    onClick={() => onFood(foodFromItem(item))}
                    className="pressable flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left"
                    data-recipe-ai-item
                  >
                    <span className="min-w-0 flex-1">
                      <span className="type-headline block [overflow-wrap:anywhere] text-text-1">
                        {item.name}
                      </span>
                      <span className="type-meta tabular block text-text-2">
                        {item.basis === 'web' ? 'From the web' : 'Estimated'} ·{' '}
                        {Math.round((item.kcal * 100) / item.grams)} kcal per 100 g
                      </span>
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-text-3" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </div>
  );
}
