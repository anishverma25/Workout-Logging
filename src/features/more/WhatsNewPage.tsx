import { PageHeader } from '@/app/layout/PageHeader';
import { ReleaseStepView } from '@/app/layout/WhatsNew';
import { useReleaseSteps } from '@/app/layout/useReleaseSteps';
import { TextButton } from '@/components/kit';
import { RELEASE_STEPS } from '@/app/layout/whatsNewContent';

/** Everything in the latest release, part by part, for reading at any time. */
export function WhatsNewPage() {
  const { earlier } = useReleaseSteps();
  return (
    <>
      <PageHeader
        back={{ to: '/more', label: 'More' }}
        title="What is new"
        subtitle="December 2026"
      />
      <div className="mx-auto flex max-w-xl flex-col gap-10 pb-10" data-whats-new-page>
        {/* Macrotrophy for Women first, for everyone, then the earlier December parts. */}
        {RELEASE_STEPS.map((s) => (
          <section key={s.id} data-whats-new-women>
            <ReleaseStepView step={s} page />
            <TextButton to={s.where.to} className="mt-2">
              {s.where.label}
            </TextButton>
          </section>
        ))}
        {earlier.length ? (
          <h2 className="type-title -mb-4 border-t-[0.5px] border-divider pt-8 text-text-2">
            Earlier in December
          </h2>
        ) : null}
        {earlier.map((s) => (
          <section key={s.id}>
            <ReleaseStepView step={s} page />
            <TextButton to={s.where.to} className="mt-2">
              {s.where.label}
            </TextButton>
          </section>
        ))}
      </div>
    </>
  );
}
