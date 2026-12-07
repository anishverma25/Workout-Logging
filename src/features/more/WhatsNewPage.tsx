import { PageHeader } from '@/app/layout/PageHeader';
import { ReleaseStepView } from '@/app/layout/WhatsNew';
import { useReleaseSteps } from '@/app/layout/useReleaseSteps';
import { TextButton } from '@/components/kit';

/** Everything in the latest release, part by part, for reading at any time. */
export function WhatsNewPage() {
  const { steps } = useReleaseSteps();
  return (
    <>
      <PageHeader
        back={{ to: '/more', label: 'More' }}
        title="What is new"
        subtitle="December 2026"
      />
      <div className="mx-auto flex max-w-xl flex-col gap-10 pb-10" data-whats-new-page>
        {steps.map((s) => (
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
