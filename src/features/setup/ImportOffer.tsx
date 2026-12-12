import { Link } from 'react-router';
import { FileSpreadsheet, MoreHorizontal } from 'lucide-react';
import { IMPORT_APPS, importLink, type ImportAppKey } from '@/features/import/otherApps';

/**
 * Setup's first step for a new account (owner, 3 Dec 2026): anyone coming from another app sees
 * every app we import from and opens that app's steps in one tap. Their history comes in first,
 * so setup then knows their routine; "Continue without importing" goes on to the questions.
 * App names are plain text on a monogram tile, never the apps' own logos.
 */
export function ImportOffer({ back }: { back: string }) {
  return (
    <div data-import-offer>
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3" aria-label="Apps you can import from">
        {IMPORT_APPS.map((a) => (
          <li key={a.key} className="min-w-0">
            <Link
              to={importLink(back, { app: a.key, welcome: true })}
              className="pressable chrome flex h-full min-h-16 items-center gap-2.5 rounded-card bg-surface p-3"
              data-import-app={a.key}
              aria-label={a.key === 'other' ? 'Import from any other app' : `Import from ${a.name}`}
            >
              <Monogram app={a.key} name={a.name} />
              <span className="min-w-0 flex-1 text-[0.875rem] leading-5 font-semibold [overflow-wrap:break-word] text-text-1 min-[400px]:text-[0.9375rem]">
                {a.name}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <ul className="mt-6 flex flex-col gap-2">
        {[
          'Every workout, set and record, and your body weight.',
          'Your routine rebuilt, so your plan starts where you left off.',
          'Nothing is saved until you have checked it.',
        ].map((line) => (
          <li key={line} className="type-meta flex gap-2.5 text-text-2">
            <span className="mt-[0.45rem] size-1.5 shrink-0 rounded-full bg-lime" aria-hidden />
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Monogram({ app, name }: { app: ImportAppKey; name: string }) {
  const Icon = app === 'sheet' ? FileSpreadsheet : app === 'other' ? MoreHorizontal : null;
  return (
    <span
      className="type-headline grid size-10 shrink-0 place-items-center rounded-tile bg-lime-dim font-semibold text-lime"
      aria-hidden
    >
      {Icon ? <Icon className="size-5" /> : name.charAt(0)}
    </span>
  );
}
