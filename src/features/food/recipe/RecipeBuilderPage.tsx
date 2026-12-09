import { useEntitlement, useFeature } from '@/app/entitlement';
import { ProLock } from '@/features/pro/ProLock';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useBlocker, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import {
  CookingPot,
  Copy,
  MoreHorizontal,
  Package,
  Plus,
  Scale,
  Trash2,
  Users,
} from 'lucide-react';
import { PageHeader } from '@/app/layout/PageHeader';
import { OwnFoodsSheet } from './OwnFoodsSheets';
import {
  ActionMenu,
  CapsuleButton,
  ConfirmSheet,
  EmptyState,
  NumberField,
  PrimaryButton,
  SegmentedControl,
  Skeleton,
  Stepper,
  TextField,
} from '@/components/kit';
import { useToast } from '@/components/ui/Toast';
import { useFoodData, useProfile } from '@/data/hooks';
import { db } from '@/data/db';
import { customToFood } from '@/data/library/foods';
import { recipeLinesOf } from '@/data/library/recipeIngredients';
import { deleteCustomFood, FoodError, saveRecipe } from '@/data/repositories/food';
import type { CustomFood } from '@/domain/models/schemas';
import { portionText } from '@/domain/nutrition/calc';
import {
  macroSplit,
  RECIPE_LIMITS,
  recipeProblem,
  summarizeRecipe,
  type RecipeLine,
  type RecipeSummary,
} from '@/domain/nutrition/recipe';
import type { Nutrients } from '@/domain/nutrition/types';
import { cn } from '@/lib/cn';
import { haptic } from '@/lib/haptics';
import { DIET_LABEL } from '../foodText';
import { clearDraft, loadDraft, sameDraft, saveDraft, type RecipeDraft } from './draft';
import { SOURCE_SHORT } from './recipeFoods';
import { AddIngredient, type Pending } from './RecipeSteps';

/**
 * The recipe builder (December 2026): a full screen for a dish made at home. Any food in the
 * database, in grams or its own measure, a pot that feeds a number of people, and, when the pot
 * is weighed after cooking, exact numbers for any bowl weighed from it. The steps (search, an
 * amount, a food of your own, Macrotrophy AI) are in the address, so the phone's Back always
 * goes back one step inside the builder and never throws the recipe away.
 */
export function RecipeBuilderPage() {
  const { id } = useParams();
  const recipeId = id && id !== 'new' ? id : null;
  const food = useFoodData();
  const editing = useMemo(
    () =>
      recipeId
        ? (food.data?.customFoods.find((c) => c.id === recipeId && c.kind === 'recipe') ?? null)
        : null,
    [food.data, recipeId],
  );
  const title = recipeId ? 'Edit recipe' : 'New recipe';
  const entitlement = useEntitlement();
  const pro = useFeature('recipe_builder');

  // Pro (December 2026). Recipes already made stay in food search for everyone to log.
  if (!entitlement.loading && !entitlement.unknown && !pro) {
    return (
      <>
        <PageHeader title={title} back={{ to: '/food', label: 'Food' }} />
        <div className="mx-auto max-w-2xl" data-recipe-locked>
          <ProLock feature="recipe_builder" />
        </div>
      </>
    );
  }

  if (food.status !== 'success') {
    return (
      <>
        <PageHeader title={title} back={{ to: '/food', label: 'Food' }} />
        <div className="mx-auto flex max-w-2xl flex-col gap-4" aria-busy="true">
          <Skeleton height="3.5rem" radius="field" />
          <Skeleton height="12rem" radius="panel" />
          <Skeleton height="10rem" radius="panel" />
        </div>
      </>
    );
  }
  if (recipeId && !editing) {
    return (
      <>
        <PageHeader title="Recipe" back={{ to: '/food', label: 'Food' }} />
        <EmptyState>
          This recipe is not here any more. It may have been deleted on another device.
        </EmptyState>
      </>
    );
  }
  return (
    <Builder
      key={recipeId ?? 'new'}
      recipeId={recipeId}
      editing={editing}
      own={food.data?.customFoods ?? []}
    />
  );
}

type Basis = 'serving' | 'pot' | 'per100';

function Builder({
  recipeId,
  editing,
  own,
}: {
  recipeId: string | null;
  editing: CustomFood | null;
  own: CustomFood[];
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const profile = useProfile();
  const katoriMl = profile.data?.katoriMl ?? null;

  // Where the recipe started (what "unsaved" is measured against) and where it is now.
  const start = useMemo<RecipeDraft>(
    () =>
      editing
        ? {
            name: editing.name,
            lines: recipeLinesOf(editing),
            servings: editing.servings ?? 1,
            // A pot saved without weighing keeps its raw weight as cookedG: show it as unweighed.
            cookedG:
              editing.cookedG &&
              Math.abs(editing.cookedG - recipeLinesOf(editing).reduce((s, l) => s + l.grams, 0)) >
                0.5
                ? editing.cookedG
                : null,
          }
        : {
            name: params.get('name')?.slice(0, RECIPE_LIMITS.name) ?? '',
            lines: [],
            servings: 4,
            cookedG: null,
          },
    // Only on first open: later changes to the stored recipe do not reset the person's work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [restored] = useState(() => {
    const d = loadDraft(recipeId);
    return d && !sameDraft(d, start) ? d : null;
  });
  const [draft, setDraft] = useState<RecipeDraft>(restored ?? start);
  const [showRestored, setShowRestored] = useState(restored !== null);
  const [basis, setBasis] = useState<Basis>('serving');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [ownList, setOwnList] = useState<'foods' | 'recipes' | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const leaving = useRef(false);
  const menuButton = useRef<HTMLButtonElement>(null);

  const dirty = !sameDraft(draft, start);
  useEffect(() => {
    if (dirty) saveDraft(recipeId, draft);
    else clearDraft(recipeId);
  }, [draft, dirty, recipeId]);

  const summary = useMemo(
    () => summarizeRecipe(draft.lines, draft.servings, draft.cookedG),
    [draft.lines, draft.servings, draft.cookedG],
  );
  const problem = recipeProblem(draft);
  const ownFoods = useMemo(() => own.map(customToFood), [own]);
  const recentRefs = useMemo(() => {
    const out: string[] = [];
    const recipes = [...own]
      .filter((c) => c.kind === 'recipe' && c.id !== recipeId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    for (const c of recipes)
      for (const l of c.recipeLines ?? [])
        if (!out.includes(l.ref) && !l.ref.startsWith('typed:') && !l.ref.startsWith('ai-'))
          out.push(l.ref);
    return out;
  }, [own, recipeId]);

  // Steps live in the address. Opening one adds a page to the phone's history; finishing it
  // goes back the steps it took, so Back and Done always agree.
  const step = params.get('step');
  const stepDepth = step === 'add' ? 1 : step && pending ? pending.depth : 0;
  const openStep = (s: string) => {
    const next = new URLSearchParams(params);
    next.set('step', s);
    setParams(next);
  };
  const closeSteps = () => {
    if (stepDepth > 0) navigate(-stepDepth);
    setPending(null);
  };
  // A step reopened from history without what it needs (after a reload) shows the recipe.
  useEffect(() => {
    if (step && step !== 'add' && !pending) {
      const next = new URLSearchParams(params);
      next.delete('step');
      setParams(next, { replace: true });
    }
  }, [step, pending, params, setParams]);

  // Leaving the builder with changes asks first; moving between its own steps does not.
  const blocker = useBlocker(
    ({ nextLocation }) => dirty && !leaving.current && nextLocation.pathname !== location.pathname,
  );

  const set = <K extends keyof RecipeDraft>(k: K, v: RecipeDraft[K]) => {
    setError(null);
    setDraft((d) => ({ ...d, [k]: v }));
  };

  function putLine(line: RecipeLine, index: number | null) {
    setError(null);
    setDraft((d) => {
      const lines = [...d.lines];
      if (index === null) lines.push(line);
      else lines[index] = line;
      return { ...d, lines };
    });
    haptic('light');
    closeSteps();
  }

  function removeLine(index: number) {
    setDraft((d) => ({ ...d, lines: d.lines.filter((_, i) => i !== index) }));
    if (step) closeSteps();
  }

  function goBack() {
    leaving.current = true;
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1 - stepDepth);
    else navigate('/food', { replace: true });
  }

  async function save() {
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await saveRecipe(db, draft, recipeId ?? undefined);
      clearDraft(recipeId);
      haptic('success');
      toast(
        recipeId
          ? `Saved ${saved.name}. Earlier logs keep their numbers.`
          : `Saved ${saved.name}. Find it in Add food by its name.`,
      );
      goBack();
    } catch (e) {
      setError(e instanceof FoodError ? e.message : 'Could not save. Try again.');
      setBusy(false);
    }
  }

  async function remove() {
    if (!recipeId) return;
    setBusy(true);
    await deleteCustomFood(db, recipeId);
    clearDraft(recipeId);
    toast(`Deleted ${draft.name.trim() || 'the recipe'}`);
    goBack();
  }

  function copy() {
    setMenu(false);
    saveDraft(null, { ...draft, name: `${draft.name.trim()} (copy)`.slice(0, RECIPE_LIMITS.name) });
    leaving.current = true;
    navigate('/food/recipe/new', { replace: true });
  }

  if (step && step !== 'recipe' && (step === 'add' || pending)) {
    return (
      <AddIngredient
        step={step}
        pending={pending}
        onPending={(p, s) => {
          setPending(p);
          openStep(s);
        }}
        onDone={putLine}
        onRemove={pending?.index != null ? () => removeLine(pending.index!) : undefined}
        onBack={() => navigate(-1)}
        own={ownFoods}
        editingId={recipeId}
        katoriMl={katoriMl}
        lineCount={draft.lines.length}
        recentRefs={recentRefs}
      />
    );
  }

  const shown: { n: Nutrients; label: string } =
    basis === 'serving'
      ? { n: summary.perServing, label: `One share, about ${Math.round(summary.servingG)} g` }
      : basis === 'pot'
        ? { n: summary.total, label: `Whole pot, ${Math.round(summary.weightG)} g` }
        : { n: summary.per100, label: 'Per 100 g' };

  return (
    <>
      <PageHeader
        title={recipeId ? 'Edit recipe' : 'New recipe'}
        back={{ to: '/food', label: 'Food' }}
        lead={
          <div className="flex flex-wrap gap-2" data-recipe-own-buttons>
            <CapsuleButton
              tone="lime"
              icon={<Package />}
              onClick={() => setOwnList('foods')}
              data-recipe-your-foods
            >
              Your foods
            </CapsuleButton>
            <CapsuleButton
              tone="lime"
              icon={<CookingPot />}
              onClick={() => setOwnList('recipes')}
              data-recipe-edit-existing
            >
              Edit a recipe
            </CapsuleButton>
          </div>
        }
        actions={
          recipeId ? (
            <button
              ref={menuButton}
              type="button"
              onClick={() => setMenu(true)}
              aria-label="Recipe options"
              aria-haspopup="menu"
              className="pressable tap-target inline-flex size-11 items-center justify-center rounded-full bg-fill text-text-1"
              data-recipe-menu
            >
              <MoreHorizontal className="size-5" aria-hidden />
            </button>
          ) : undefined
        }
      />
      <OwnFoodsSheet
        open={ownList !== null}
        onClose={() => setOwnList(null)}
        own={own}
        recipesOnly={ownList === 'recipes'}
        currentId={recipeId}
      />
      <ActionMenu
        open={menu}
        onClose={() => setMenu(false)}
        anchor={menuButton}
        label="Recipe options"
        items={[
          { label: 'Make a copy', icon: <Copy className="size-5" />, onSelect: copy },
          {
            label: 'Delete recipe',
            icon: <Trash2 className="size-5" />,
            danger: true,
            onSelect: () => {
              setMenu(false);
              setConfirmDelete(true);
            },
          },
        ]}
      />

      <form
        className="mx-auto flex w-full max-w-2xl flex-col gap-7 pb-36 lg:pb-8"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        data-recipe-builder
      >
        {showRestored ? (
          <div
            className="flex items-center justify-between gap-3 rounded-card bg-surface px-4 py-3"
            role="status"
            data-recipe-restored
          >
            <p className="type-meta text-text-2">Your unsaved changes are back.</p>
            <button
              type="button"
              className="pressable type-meta shrink-0 font-semibold text-lime"
              onClick={() => {
                setDraft(start);
                setShowRestored(false);
              }}
            >
              Start over
            </button>
          </div>
        ) : null}

        <TextField
          label="Recipe name"
          placeholder="Mum’s rajma"
          maxLength={RECIPE_LIMITS.name}
          value={draft.name}
          onChange={(e) => set('name', e.target.value)}
          autoComplete="off"
          data-recipe-name
        />

        <section aria-label="Nutrients" className="rounded-card bg-surface p-4" data-recipe-summary>
          <SegmentedControl<Basis>
            label="Show nutrients for"
            block
            value={basis}
            onChange={setBasis}
            options={[
              { value: 'serving', label: 'One share' },
              { value: 'pot', label: 'Whole pot' },
              { value: 'per100', label: 'Per 100 g' },
            ]}
          />
          {summary.rawG > 0 ? (
            <NutrientsBlock n={shown.n} label={shown.label} summary={summary} />
          ) : (
            <p className="type-meta mt-4 py-6 text-center text-text-2" data-recipe-summary-empty>
              Add an ingredient to see the calories, protein, carbs and fat for one share.
            </p>
          )}
        </section>

        <section aria-labelledby="ingredients-title" data-recipe-ingredients>
          <div className="mb-2 flex min-h-8 items-center justify-between gap-3">
            <h2 id="ingredients-title" className="type-section text-text-1">
              Ingredients
            </h2>
            <span className="type-meta tabular text-text-2">
              {draft.lines.length
                ? `${draft.lines.length} · ${Math.round(summary.rawG).toLocaleString('en-IN')} g`
                : 'Weigh them raw'}
            </span>
          </div>
          {draft.lines.length ? (
            <ul className="divide-y-[0.5px] divide-divider overflow-hidden rounded-card bg-surface">
              {draft.lines.map((l, i) => (
                <LineRow
                  key={`${l.ref}-${i}`}
                  line={l}
                  onOpen={() => {
                    setPending({ food: null, line: l, index: i, depth: 1 });
                    openStep('amount');
                  }}
                  onRemove={() => removeLine(i)}
                />
              ))}
            </ul>
          ) : (
            <div className="rounded-card bg-surface px-4 py-6 text-center">
              <p className="type-headline text-text-1">Start with what went into the pot</p>
              <p className="type-meta mx-auto mt-1 max-w-sm text-text-2 [text-wrap:balance]">
                Search any food: raw dal and rice, oil, vegetables, packs and your own foods. Weigh
                them before cooking for the closest numbers.
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => openStep('add')}
            disabled={draft.lines.length >= RECIPE_LIMITS.lines}
            className="pressable chrome type-headline mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-field bg-lime-dim text-lime disabled:opacity-40"
            data-recipe-add
          >
            <Plus className="size-5" aria-hidden />
            {draft.lines.length >= RECIPE_LIMITS.lines
              ? `${RECIPE_LIMITS.lines} ingredients is the most`
              : 'Add ingredient'}
          </button>
        </section>

        <section aria-labelledby="pot-title" data-recipe-pot>
          <h2 id="pot-title" className="type-section mb-2 text-text-1">
            The pot
          </h2>
          <div className="divide-y-[0.5px] divide-divider overflow-hidden rounded-card bg-surface">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-[0.5rem] bg-fill text-text-1">
                  <Users className="size-4.5" aria-hidden />
                </span>
                <span className="type-body text-text-1">Feeds</span>
              </div>
              <Stepper
                label="People it feeds"
                value={draft.servings}
                min={1}
                max={RECIPE_LIMITS.servings}
                step={1}
                size="headline"
                format={(v) => `${v} ${v === 1 ? 'person' : 'people'}`}
                onChange={(v) => set('servings', v)}
              />
            </div>
            <div className="flex flex-col gap-3 px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-[0.5rem] bg-fill text-text-1">
                    <Scale className="size-4.5" aria-hidden />
                  </span>
                  <span className="type-body text-text-1">Cooked weight</span>
                </div>
                <NumberField
                  label="Cooked weight"
                  hideLabel
                  unit="g"
                  value={draft.cookedG}
                  min={1}
                  max={RECIPE_LIMITS.potG}
                  onValueChange={(v) => set('cookedG', v && v > 0 ? v : null)}
                  placeholder="Optional"
                  className="w-36"
                  inputMode="decimal"
                  data-recipe-cooked
                />
              </div>
              <p className="type-meta text-text-2" data-recipe-cooked-help>
                {draft.cookedG
                  ? `A bowl you weigh from this pot is counted exactly. ${Math.round(draft.cookedG).toLocaleString('en-IN')} g cooked from ${Math.round(summary.rawG).toLocaleString('en-IN')} g raw.`
                  : `Optional. Weigh the pot after cooking and take off the pot's own weight. Cooking adds or boils off water, so the cooked weight makes a weighed bowl exact.${summary.rawG > 0 ? ` Until then, ${Math.round(summary.rawG).toLocaleString('en-IN')} g raw is used.` : ''}`}
              </p>
            </div>
          </div>
        </section>

        {summary.contributors.length >= 2 ? (
          <section aria-labelledby="calories-title" data-recipe-contributors>
            <h2 id="calories-title" className="type-section mb-2 text-text-1">
              Where the calories come from
            </h2>
            <div className="flex flex-col gap-3 rounded-card bg-surface p-4">
              {summary.contributors.slice(0, 5).map((c) => (
                <div key={c.index}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="type-subhead min-w-0 [overflow-wrap:anywhere] text-text-1">
                      {c.name}
                    </span>
                    <span className="type-meta tabular shrink-0 text-text-2">
                      {Math.round(c.kcal)} kcal · {Math.round(c.share * 100)}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-fill">
                    <div
                      className="h-full rounded-full bg-lime"
                      style={{ width: `${Math.max(2, Math.round(c.share * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
              <p className="type-caption text-text-2">
                Oil, ghee and nuts change a pot the most: weigh them, rather than guess.
              </p>
            </div>
          </section>
        ) : null}

        {error ? (
          <p role="alert" className="type-meta text-danger-text" data-recipe-error>
            {error}
          </p>
        ) : null}

        <div
          className="fixed inset-x-0 bottom-0 z-20 border-t-[0.5px] border-divider bg-bg/85 px-4 pt-3 backdrop-blur-xl lg:static lg:border-0 lg:bg-transparent lg:px-0 lg:pt-0 lg:backdrop-blur-none"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.75rem)' }}
          data-bottom-bar
        >
          <div className="mx-auto flex max-w-2xl flex-col gap-1.5">
            {problem && !error ? (
              <p className="type-caption text-center text-text-2" data-recipe-hint>
                {problem}
              </p>
            ) : null}
            <PrimaryButton type="submit" block disabled={busy || !!problem} data-save-recipe>
              {busy ? 'Saving' : recipeId ? 'Save changes' : 'Save recipe'}
            </PrimaryButton>
          </div>
        </div>
      </form>

      <ConfirmSheet
        open={confirmDelete}
        title={`Delete ${draft.name.trim() || 'this recipe'}?`}
        body="Meals you already logged with it keep their numbers."
        confirmLabel="Delete recipe"
        destructive
        busy={busy}
        onConfirm={() => void remove()}
        onClose={() => setConfirmDelete(false)}
      />
      <ConfirmSheet
        open={blocker.state === 'blocked'}
        title="Leave without saving?"
        body="Your recipe stays here on this phone until you close the app, so you can come back to it."
        confirmLabel="Leave"
        cancelLabel="Keep editing"
        onConfirm={() => blocker.proceed?.()}
        onClose={() => blocker.reset?.()}
      />
    </>
  );
}

const MACROS = [
  { key: 'proteinG', label: 'Protein', tone: 'bg-lime' },
  { key: 'carbsG', label: 'Carbs', tone: 'bg-chart-2' },
  { key: 'fatG', label: 'Fat', tone: 'bg-text-2' },
] as const;

function NutrientsBlock({
  n,
  label,
  summary,
}: {
  n: Nutrients;
  label: string;
  summary: RecipeSummary;
}) {
  const split = macroSplit(n);
  const pct = (v: number) => Math.round(v * 100);
  const fmt = (v: number) => (v < 10 ? v.toFixed(1) : Math.round(v).toString());
  return (
    <div className="mt-4">
      <div className="flex items-end justify-between gap-4">
        <p className="min-w-0">
          <span className="type-display tabular text-text-1" data-recipe-kcal>
            {Math.round(n.kcal).toLocaleString('en-IN')}
          </span>
          <span className="type-headline ml-1.5 text-text-2">kcal</span>
        </p>
        <span
          className="type-caption shrink-0 rounded-full bg-fill px-2.5 py-1 font-semibold text-text-2"
          data-recipe-diet
        >
          {DIET_LABEL[summary.diet].title}
        </span>
      </div>
      <p className="type-meta tabular mt-1 text-text-2" data-recipe-basis>
        {label}
      </p>
      <div
        className="mt-4 flex h-2 overflow-hidden rounded-full bg-fill"
        role="img"
        aria-label={`Energy from protein ${pct(split.protein)}%, carbs ${pct(split.carbs)}%, fat ${pct(split.fat)}%`}
      >
        <span className="h-full bg-lime" style={{ width: `${pct(split.protein)}%` }} />
        <span className="h-full bg-chart-2" style={{ width: `${pct(split.carbs)}%` }} />
        <span className="h-full bg-text-2" style={{ width: `${pct(split.fat)}%` }} />
      </div>
      <dl className="mt-4 grid grid-cols-4 gap-2">
        {MACROS.map((m) => (
          <div key={m.key} className="min-w-0">
            <dt className="type-caption flex items-center gap-1.5 text-text-2">
              <span className={cn('size-2 shrink-0 rounded-full', m.tone)} aria-hidden />
              {m.label}
            </dt>
            <dd className="type-title tabular mt-0.5 text-text-1">
              {fmt(n[m.key])}
              <span className="type-meta ml-0.5 text-text-2">g</span>
            </dd>
          </div>
        ))}
        <div className="min-w-0">
          <dt className="type-caption text-text-2">Fibre</dt>
          <dd className="type-title tabular mt-0.5 text-text-1">
            {fmt(n.fibreG)}
            <span className="type-meta ml-0.5 text-text-2">g</span>
          </dd>
        </div>
      </dl>
    </div>
  );
}

function LineRow({
  line,
  onOpen,
  onRemove,
}: {
  line: RecipeLine;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const kcal = Math.round((line.per100.kcal * line.grams) / 100);
  const amount =
    line.unit === 'g'
      ? `${Math.round(line.grams * 10) / 10} g`
      : `${portionText(line.amount, line.unit, null)} · ${Math.round(line.grams)} g`;
  return (
    <li className="flex items-center gap-1 pr-2" data-recipe-line={line.ref}>
      <button
        type="button"
        onClick={onOpen}
        className="pressable flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2.5 pl-4 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="type-headline block [overflow-wrap:anywhere] text-text-1">
            {line.name}
          </span>
          <span className="type-meta tabular block text-text-2">
            {amount} · {SOURCE_SHORT[line.source]}
          </span>
        </span>
        <span className="type-subhead tabular shrink-0 text-text-1">{kcal} kcal</span>
      </button>
      <IconRemove label={`Remove ${line.name}`} onClick={onRemove} />
    </li>
  );
}

function IconRemove({ label, onClick }: { label: string; onClick: () => void }): ReactNode {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="pressable tap-target inline-flex size-10 shrink-0 items-center justify-center rounded-full text-text-2 hover:text-danger-text"
      data-recipe-remove
    >
      <Trash2 className="size-4.5" aria-hidden />
    </button>
  );
}
