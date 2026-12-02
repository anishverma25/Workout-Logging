import { useState } from 'react';
import { useNavigate } from 'react-router';
import {
  BottomSheet,
  NumberField,
  PrimaryButton,
  SegmentedControl,
  Switch,
  TextField,
} from '@/components/kit';
import { SuggestError, suggestFood, suggestionFrom } from '@/app/sharedFoods';
import { useToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { FoodError, saveCustomFood } from '@/data/repositories/food';
import { dietFromName } from '@/domain/nutrition/label';
import type { CustomFood } from '@/domain/models/schemas';
import { fillMacros } from '@/domain/nutrition/fillMacros';

type Mode = 'recipe' | 'label';
type Basis = 'serving' | 'per100';
type LabelKey = 'kcal' | 'proteinG' | 'carbsG' | 'fatG' | 'fibreG';

const LABEL_FIELDS: [LabelKey, string, string][] = [
  ['kcal', 'Calories', 'kcal'],
  ['proteinG', 'Protein', 'g'],
  ['carbsG', 'Carbs', 'g'],
  ['fatG', 'Fat', 'g'],
  ['fibreG', 'Fibre', 'g'],
];

/**
 * A food of their own: a packaged food from its label, or the way into the recipe builder
 * (December 2026) for a dish made at home.
 */
export function CustomFoodSheet({
  open,
  onClose,
  initialName,
  editing,
}: {
  open: boolean;
  onClose: () => void;
  initialName?: string;
  editing?: CustomFood | null;
}) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={editing ? `Edit ${editing.name}` : 'Add your own'}
      subtitle="A packaged food from its label, or a recipe made at home"
      wide
    >
      {open ? (
        <CustomFoodForm
          initialName={initialName ?? ''}
          editing={editing ?? null}
          onDone={onClose}
        />
      ) : null}
    </BottomSheet>
  );
}

function CustomFoodForm({
  initialName,
  editing,
  onDone,
}: {
  initialName: string;
  editing: CustomFood | null;
  onDone: () => void;
}) {
  const toast = useToast();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>(editing?.kind === 'food' ? 'label' : 'recipe');
  const [name, setName] = useState(editing?.name ?? initialName);
  const [busy, setBusy] = useState(false);
  // Own label foods say their diet (batch 10, D12): from the name until the person picks.
  const [pickedDiet, setPickedDiet] = useState<CustomFood['diet'] | null>(
    editing?.kind === 'food' ? editing.diet : null,
  );
  const diet = pickedDiet ?? dietFromName(name);
  const [error, setError] = useState<string | null>(null);

  // Label: typed for one serving (the usual way people know a food) or per 100 g.
  const [basis, setBasis] = useState<Basis>(editing?.kind === 'food' ? 'per100' : 'serving');
  const [label, setLabel] = useState({
    kcal: editing?.kind === 'food' ? editing.kcal : null,
    proteinG: editing?.kind === 'food' ? editing.proteinG : null,
    carbsG: editing?.kind === 'food' ? editing.carbsG : null,
    fatG: editing?.kind === 'food' ? editing.fatG : null,
    fibreG: editing?.kind === 'food' ? editing.fibreG : null,
  } as Record<LabelKey, number | null>);
  const [pieceG, setPieceG] = useState<number | null>(editing?.pieceG ?? null);
  // Carbs and fat the person has typed themselves are never filled in for them.
  const [typed, setTyped] = useState<Set<LabelKey>>(
    () => new Set(editing?.kind === 'food' ? (['carbsG', 'fatG'] as LabelKey[]) : []),
  );
  const [filled, setFilled] = useState(false);
  // Suggest it for the shared library (label foods only: a family recipe is personal).
  const [forEveryone, setForEveryone] = useState(false);
  const setField = (key: LabelKey) => (v: number | null) => {
    const now = new Set(typed).add(key);
    setTyped(now);
    setLabel((x) => {
      const next = { ...x, [key]: v };
      if ((key === 'kcal' || key === 'proteinG') && !(now.has('carbsG') && now.has('fatG'))) {
        const m = fillMacros(next.kcal, next.proteinG);
        if (m) {
          if (!now.has('carbsG')) next.carbsG = m.carbsG;
          if (!now.has('fatG')) next.fatG = m.fatG;
          setFilled(true);
        }
      }
      return next;
    });
  };
  const servingMissing = mode === 'label' && basis === 'serving' && !(pieceG && pieceG > 0);

  async function save() {
    setError(null);
    if (servingMissing) {
      setError('Enter how many grams one serving weighs.');
      return;
    }
    setBusy(true);
    // Saved per 100 g, the way every food is kept.
    const per100 = (v: number | null) =>
      v === null ? null : basis === 'serving' && pieceG ? (v * 100) / pieceG : v;
    try {
      const saved = await saveCustomFood(
        db,
        {
          name,
          pieceG,
          diet,
          per100: {
            kcal: per100(label.kcal) ?? NaN,
            proteinG: per100(label.proteinG) ?? 0,
            carbsG: per100(label.carbsG) ?? 0,
            fatG: per100(label.fatG) ?? 0,
            fibreG: per100(label.fibreG) ?? 0,
          },
        },
        editing?.id,
      );
      let note = `Saved ${name.trim()}`;
      if (forEveryone && saved.kind === 'food') {
        try {
          await suggestFood(suggestionFrom(saved)!);
          note = `Saved ${saved.name}. Sent for a check before it is added for everyone.`;
        } catch (e) {
          note = e instanceof SuggestError ? `Saved for you. ${e.message}` : note;
        }
      }
      toast(note);
      onDone();
    } catch (e) {
      setError(e instanceof FoodError ? e.message : 'Could not save. Try again.');
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {editing ? null : (
        <SegmentedControl<Mode>
          label="What are you adding"
          block
          value={mode}
          onChange={setMode}
          options={[
            { value: 'recipe', label: 'Family recipe' },
            { value: 'label', label: 'From a label' },
          ]}
        />
      )}
      <TextField
        label="Name"
        value={name}
        maxLength={60}
        onChange={(e) => setName(e.target.value)}
        placeholder={mode === 'recipe' ? 'Mum’s rajma' : 'Protein bar'}
      />
      {mode === 'label' ? (
        <SegmentedControl<CustomFood['diet']>
          label="Diet"
          block
          value={diet}
          onChange={setPickedDiet}
          options={[
            { value: 'veg', label: 'Veg' },
            { value: 'egg', label: 'Egg' },
            { value: 'nonveg', label: 'Non-veg' },
          ]}
        />
      ) : null}

      {mode === 'recipe' ? (
        <div className="rounded-nested bg-surface-2 p-4" data-open-recipe-builder>
          <p className="type-headline text-text-1">Build it in the recipe builder</p>
          <p className="type-meta mt-1 text-text-2">
            A full screen for a dish made at home: any food from the database in grams or spoons,
            the people it feeds, the cooked weight, and the numbers for one share as you go.
          </p>
          <PrimaryButton
            block
            className="mt-3"
            onClick={() => {
              onDone();
              navigate(
                `/food/recipe/new${name.trim() ? `?name=${encodeURIComponent(name.trim())}` : ''}`,
              );
            }}
            data-open-builder
          >
            Open the recipe builder
          </PrimaryButton>
        </div>
      ) : (
        <>
          <NumberField
            label={basis === 'serving' ? 'One serving' : 'One serving (optional)'}
            value={pieceG}
            onValueChange={setPieceG}
            allowDecimal
            min={1}
            max={2000}
            unit="g"
            data-serving-g
          />
          <SegmentedControl<Basis>
            label="The numbers are for"
            block
            value={basis}
            onChange={setBasis}
            options={[
              { value: 'serving', label: 'One serving' },
              { value: 'per100', label: 'Per 100 g' },
            ]}
          />
          <div className="grid grid-cols-2 gap-3">
            {LABEL_FIELDS.map(([key, title, unit]) => (
              <NumberField
                key={key}
                label={title}
                value={label[key]}
                onValueChange={setField(key)}
                allowDecimal
                min={0}
                max={
                  basis === 'serving' ? (key === 'kcal' ? 9000 : 1000) : key === 'kcal' ? 900 : 100
                }
                unit={unit}
              />
            ))}
          </div>
          <p className="type-caption -mt-1 text-text-2" data-macros-hint>
            {filled
              ? 'Carbs and fat follow your calories and protein. Change them if you know them.'
              : 'Type the calories and protein; carbs and fat are filled in for you.'}
          </p>
        </>
      )}

      {/* Also for a food saved earlier: editing it can send it for everyone (recipes never). */}
      {mode === 'label' ? (
        <div
          className="flex items-start gap-3 rounded-nested bg-surface-2 px-4 py-3"
          data-share-food
        >
          <div className="min-w-0 flex-1">
            <p id="share-food-label" className="type-headline text-text-1">
              Add it for everyone
            </p>
            <p className="type-caption mt-0.5 text-text-2">
              We check the numbers, then anyone can find it in search. Your name is never shown.
            </p>
          </div>
          <Switch
            checked={forEveryone}
            onChange={setForEveryone}
            aria-labelledby="share-food-label"
          />
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="type-meta text-danger-text">
          {error}
        </p>
      ) : null}
      {mode === 'label' ? (
        <PrimaryButton block loading={busy} onClick={() => void save()}>
          Save
        </PrimaryButton>
      ) : null}
    </div>
  );
}
