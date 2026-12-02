import { useId, useMemo } from 'react';
import { Card, PrimaryButton, SegmentedControl } from '@/components/kit';
import {
  EDITABLE_ROLES,
  ROLE_LABEL,
  type ColumnMap,
  type ColumnRole,
  type GenericFile,
} from '@/domain/import/generic';
import type { DateOrder } from '@/domain/import/dates';
import type { ImportedLog } from '@/domain/import/formats';
import { KNOWN_NAME, previewOf } from './otherApps';
import { formatCalendarDate, pluralize } from '@/lib/format';

const fmtKg = (kg: number, unit: 'kg' | 'lb') =>
  unit === 'lb'
    ? `${Math.round((kg / 0.45359237) * 10) / 10} lb`
    : `${Math.round(kg * 100) / 100} kg`;

export function ColumnsStep({
  file,
  fileName,
  map,
  onMap,
  unit,
  onUnit,
  order,
  appName,
  onContinue,
  busy,
}: {
  file: GenericFile;
  fileName: string;
  map: ColumnMap;
  onMap: (map: ColumnMap) => void;
  unit: 'kg' | 'lb';
  onUnit: (unit: 'kg' | 'lb') => void;
  order: DateOrder;
  appName: string;
  onContinue: (log: ImportedLog) => void;
  busy: boolean;
}) {
  const { log, error } = useMemo(
    () => previewOf(file, map, unit, order, appName),
    [file, map, unit, order, appName],
  );
  const sets =
    log?.workouts.reduce((n, w) => n + w.exercises.reduce((m, e) => m + e.sets.length, 0), 0) ?? 0;
  const latest = log?.workouts[log.workouts.length - 1] ?? null;
  // The file's own unit wins; the person only chooses when the file does not say.
  const shownUnit = file.unit ?? unit;
  const sample = (h: string) => file.table.rows.find((r) => (r[h] ?? '').trim())?.[h]?.trim() ?? '';

  return (
    <section
      aria-labelledby="columns-title"
      className="mt-4 flex flex-1 flex-col"
      data-import-columns
    >
      <h1 id="columns-title" className="type-display text-text-1 [text-wrap:balance]">
        Check what was read
      </h1>
      <p className="type-body mt-2 text-text-2 [overflow-wrap:anywhere]">
        {file.app ? `This looks like a ${KNOWN_NAME[file.app]} export. ` : ''}
        {pluralize(file.table.rows.length, 'row')} in {fileName}. Nothing is saved yet.
      </p>

      <Card className="mt-6" data-import-preview>
        {log ? (
          <>
            <dl className="grid grid-cols-2 gap-4">
              <div>
                <dd className="type-stat tabular text-text-1">
                  {log.workouts.length.toLocaleString('en-IN')}
                </dd>
                <dt className="type-meta text-text-2">
                  {log.workouts.length === 1 ? 'workout' : 'workouts'}
                </dt>
              </div>
              <div>
                <dd className="type-stat tabular text-text-1">{sets.toLocaleString('en-IN')}</dd>
                <dt className="type-meta text-text-2">sets</dt>
              </div>
            </dl>
            <p className="type-meta tabular mt-4 text-text-2">
              {formatCalendarDate(log.workouts[0]!.startedAt)} to{' '}
              {formatCalendarDate(log.workouts[log.workouts.length - 1]!.startedAt)}
              {log.skippedRows
                ? ` · ${pluralize(log.skippedRows, 'row')} without a date or sets left out`
                : ''}
            </p>
            {latest ? (
              <div className="mt-4 border-t-[0.5px] border-divider pt-3" data-import-latest>
                <p className="type-caption font-semibold text-text-2">
                  Latest: {latest.title}, {formatCalendarDate(latest.startedAt)}
                </p>
                <ul className="mt-2 flex flex-col gap-1.5">
                  {latest.exercises.slice(0, 4).map((e, i) => (
                    <li
                      key={`${e.name}-${i}`}
                      className="flex items-baseline justify-between gap-3"
                    >
                      <span className="type-subhead min-w-0 [overflow-wrap:anywhere] text-text-1">
                        {e.name}
                      </span>
                      <span className="type-meta tabular shrink-0 text-right text-text-2">
                        {e.sets
                          .slice(0, 3)
                          .map((s) =>
                            s.weightKg !== null && s.reps !== null
                              ? `${fmtKg(s.weightKg, shownUnit)} × ${s.reps}`
                              : s.reps !== null
                                ? `${s.reps} reps`
                                : s.durationSec !== null
                                  ? `${Math.round(s.durationSec / 60)} min`
                                  : s.weightKg !== null
                                    ? fmtKg(s.weightKg, shownUnit)
                                    : '–',
                          )
                          .join(', ')}
                        {e.sets.length > 3 ? ` +${e.sets.length - 3}` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        ) : (
          <p role="alert" className="type-body text-text-1" data-import-columns-error>
            {error}
          </p>
        )}
      </Card>

      {file.unit ? (
        <p className="type-meta mt-4 text-text-2">Weights are in {file.unit}, as the file says.</p>
      ) : (
        <SegmentedControl<'kg' | 'lb'>
          label="Weights in this file are in"
          block
          value={unit}
          onChange={onUnit}
          options={[
            { value: 'kg', label: 'kg' },
            { value: 'lb', label: 'lb' },
          ]}
          className="mt-4"
        />
      )}

      <h2 className="type-section mt-7 mb-2 text-text-1">Columns</h2>
      <p className="type-meta mb-3 text-text-2">
        Change any that are wrong; the numbers above follow.
        {map.setColumns.length ? ` Sets are read from ${map.setColumns.length} set columns.` : ''}
      </p>
      <ul className="divide-y-[0.5px] divide-divider overflow-hidden rounded-card bg-surface">
        {EDITABLE_ROLES.map((role) => (
          <ColumnRow
            key={role}
            role={role}
            value={map[role]}
            headers={file.table.headers.filter((h) => h !== '__exercise' || map.exercise === h)}
            sample={sample}
            onChange={(h) => {
              const next: ColumnMap = { ...map };
              // One column has one meaning.
              for (const r of EDITABLE_ROLES) if (h && next[r] === h) next[r] = null;
              next[role] = h;
              onMap(next);
            }}
          />
        ))}
      </ul>

      <div className="mt-auto pt-8">
        <PrimaryButton
          block
          disabled={!log || busy}
          onClick={() => log && onContinue(log)}
          data-import-columns-next
        >
          {log
            ? `Continue with ${pluralize(log.workouts.length, 'workout')}`
            : 'Choose the columns'}
        </PrimaryButton>
      </div>
    </section>
  );
}

function ColumnRow({
  role,
  value,
  headers,
  sample,
  onChange,
}: {
  role: ColumnRole;
  value: string | null;
  headers: string[];
  sample: (h: string) => string;
  onChange: (h: string | null) => void;
}) {
  const id = useId();
  const required = role === 'date' || role === 'exercise';
  const shownName = (h: string) => (h === '__exercise' ? 'exercise name (joined)' : h);
  return (
    <li className="flex items-center justify-between gap-3 px-4 py-2.5" data-import-column={role}>
      <label htmlFor={id} className="type-body min-w-0 text-text-1">
        {ROLE_LABEL[role]}
        {required ? <span className="sr-only"> (needed)</span> : null}
      </label>
      <select
        id={id}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value || null)}
        className="type-meta max-w-[55%] min-w-0 truncate rounded-field bg-surface-2 px-2 py-2 text-text-1"
      >
        <option value="">{required ? 'Choose a column' : 'Not in this file'}</option>
        {headers.map((h) => {
          const s = sample(h);
          return (
            <option key={h} value={h}>
              {shownName(h)}
              {s ? ` · ${s.slice(0, 18)}` : ''}
            </option>
          );
        })}
      </select>
    </li>
  );
}
