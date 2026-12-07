import { useState } from 'react';
import { Zap } from 'lucide-react';
import {
  BottomSheet,
  NumberField,
  PrimaryButton,
  SegmentedControl,
  TextField,
} from '@/components/kit';
import { useToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { FoodError, logQuickAdd, QUICK_ADD_MAX_KCAL } from '@/data/repositories/food';
import { MEALS, type Meal } from '@/domain/nutrition/types';
import { MEAL_LABEL, mealForHour } from './useFoodContext';

/**
 * Quick add (owner request, December 2026; MyFitnessPal has the same): only the calories are
 * needed, for anything she ate that is not worth finding in the library. A name, the macros and
 * the meal are optional; without a meal it goes to the one for the time of day.
 */
export function QuickAddButton({ date, now }: { date: string; now: Date }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div
        className="flex items-center gap-3 rounded-card bg-surface py-3 pr-3 pl-4"
        data-quick-add-row
      >
        <span className="min-w-0 flex-1">
          <span className="type-headline block text-text-1">Quick add</span>
          <span className="type-meta block text-text-2">
            Just the calories, for anything you ate
          </span>
        </span>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="pressable chrome type-subhead inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-lime px-4 font-semibold text-on-lime"
          data-quick-add
        >
          <Zap className="size-4" aria-hidden />
          Quick add
        </button>
      </div>
      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Quick add"
        subtitle="Only the calories are needed."
      >
        {open ? <QuickAddForm date={date} now={now} onDone={() => setOpen(false)} /> : null}
      </BottomSheet>
    </>
  );
}

function QuickAddForm({ date, now, onDone }: { date: string; now: Date; onDone: () => void }) {
  const toast = useToast();
  const [kcal, setKcal] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [protein, setProtein] = useState<number | null>(null);
  const [carbs, setCarbs] = useState<number | null>(null);
  const [fat, setFat] = useState<number | null>(null);
  const [meal, setMeal] = useState<Meal>(mealForHour(now.getHours()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The macros as calories, when any were typed: a gentle check, never a block.
  const fromMacros =
    protein !== null || carbs !== null || fat !== null
      ? Math.round((protein ?? 0) * 4 + (carbs ?? 0) * 4 + (fat ?? 0) * 9)
      : null;
  const over = kcal !== null && fromMacros !== null && fromMacros > kcal * 1.15 + 10;

  async function save() {
    if (kcal === null) {
      setError('Enter the calories.');
      return;
    }
    setBusy(true);
    try {
      await logQuickAdd(db, {
        date,
        meal,
        name,
        kcal,
        proteinG: protein,
        carbsG: carbs,
        fatG: fat,
      });
      toast(
        `${Math.round(kcal).toLocaleString('en-IN')} kcal added to ${MEAL_LABEL[meal].toLowerCase()}`,
      );
      onDone();
    } catch (e) {
      setError(e instanceof FoodError ? e.message : 'Could not save. Try again.');
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 pt-1" data-quick-add-form>
      <NumberField
        label="Calories"
        value={kcal}
        onValueChange={(v) => {
          setKcal(v);
          setError(null);
        }}
        allowDecimal={false}
        min={1}
        max={QUICK_ADD_MAX_KCAL}
        unit="kcal"
        error={error ?? undefined}
        autoFocus
        data-quick-kcal
      />
      <TextField
        label="Name (optional)"
        value={name}
        maxLength={60}
        placeholder="Office samosa, wedding plate"
        onChange={(e) => setName(e.target.value)}
      />
      <fieldset className="min-w-0">
        <legend className="type-meta mb-2 text-text-2">Macros (optional)</legend>
        <div className="grid grid-cols-3 gap-2">
          <NumberField
            label="Protein"
            value={protein}
            onValueChange={setProtein}
            min={0}
            max={1000}
            unit="g"
          />
          <NumberField
            label="Carbs"
            value={carbs}
            onValueChange={setCarbs}
            min={0}
            max={1000}
            unit="g"
          />
          <NumberField label="Fat" value={fat} onValueChange={setFat} min={0} max={1000} unit="g" />
        </div>
        {over ? (
          <p className="type-meta mt-2 text-text-2" role="note" data-quick-macros-over>
            These macros add up to about {fromMacros!.toLocaleString('en-IN')} kcal, more than the
            calories you typed. Check either one if that looks off.
          </p>
        ) : null}
      </fieldset>
      <div>
        <p className="type-meta mb-2 text-text-2">Meal</p>
        <SegmentedControl<Meal>
          label="Meal"
          block
          value={meal}
          onChange={setMeal}
          options={MEALS.map((m) => ({ value: m, label: MEAL_LABEL[m] }))}
        />
      </div>
      <PrimaryButton block loading={busy} onClick={() => void save()} data-quick-save>
        Add {kcal ? `${Math.round(kcal).toLocaleString('en-IN')} kcal` : 'calories'}
      </PrimaryButton>
    </div>
  );
}
