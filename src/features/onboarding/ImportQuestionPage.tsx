import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Flame, Footprints, Lock, Watch, Weight, type LucideIcon } from 'lucide-react';
import { healthBrand, type HealthBrand } from '@/app/healthBrand';
import { ImportOffer } from '@/features/setup/ImportOffer';
import { useConnectHealth } from '@/features/activity/HealthCard';
import { HealthIcon } from '@/features/activity/HealthIcon';
import { healthOffered } from '@/features/activity/useHealthDay';
import { ChoiceList, ObPrimary, ObScreen, ObSecondary, ObTitle } from './ui';

/**
 * After the plan, the Pro screen and (for women who said yes) the cycle questions: one screen
 * asking whether they come from another app. Yes shows the apps we import from; No goes on into
 * the app (owner, 12 Dec 2026). In the store apps, the next screen offers Apple Health
 * (owner, 15 Dec 2026) or Health Connect on Android, then the apps list or the app.
 */
export function ImportQuestionPage() {
  const navigate = useNavigate();
  const [answer, setAnswer] = useState<'yes' | 'no' | null>(null);
  const [apps, setApps] = useState(false);
  const [askHealth, setAskHealth] = useState<'yes' | 'no' | null>(null);
  const { connect, busy } = useConnectHealth();
  const onward = (a: 'yes' | 'no') => {
    if (a === 'no') navigate('/', { replace: true });
    else setApps(true);
  };
  if (askHealth) {
    const brand = healthBrand();
    const next = () => {
      const a = askHealth;
      setAskHealth(null);
      onward(a);
    };
    return (
      <ObScreen
        footer={
          <>
            <ObPrimary
              loading={busy}
              onClick={() => void connect().then(next)}
              data-ob-health-connect
            >
              Connect {brand.name}
            </ObPrimary>
            <ObSecondary onClick={next} data-ob-health-skip>
              Not now
            </ObSecondary>
          </>
        }
      >
        <HealthHero />
        <ObTitle
          title={`Let your ${brand.phone} do the counting`}
          sub={`Connect ${brand.name} and your day fills itself in.`}
        />
        <ul className="mt-6 flex flex-col gap-4" data-ob-health-benefits>
          {healthBenefits(brand).map((b) => (
            <li key={b.title} className="flex items-start gap-3.5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-[0.75rem] bg-surface text-lime">
                <b.icon className="size-5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-[1rem] font-semibold text-text-1">{b.title}</span>
                <span className="block text-[0.9375rem] leading-[1.375rem] text-text-2">
                  {b.detail}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-6 flex items-start gap-2 text-[0.8125rem] leading-5 text-text-2">
          <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Read only. Macrotrophy never writes to {brand.name} or uses it for ads. You choose what to
          share on the next screen, and can change it any time in {brand.android ? 'Health Connect' : 'Settings'}.
        </p>
      </ObScreen>
    );
  }
  if (apps) {
    return (
      <ObScreen
        onBack={() => setApps(false)}
        footer={
          <ObPrimary onClick={() => navigate('/', { replace: true })} data-import-later>
            Not now, take me to the app
          </ObPrimary>
        }
      >
        <ObTitle
          title="Which app did you use?"
          sub="Your workouts, records and body weight come with you. Nothing is saved until you check it."
        />
        <ImportOffer back="/" />
      </ObScreen>
    );
  }
  return (
    <ObScreen
      footer={
        <ObPrimary
          disabled={answer === null}
          onClick={() => {
            if (answer === null) return;
            if (healthOffered()) setAskHealth(answer);
            else onward(answer);
          }}
          data-ob-continue
        >
          Continue
        </ObPrimary>
      }
    >
      <ObTitle title="Coming from another app?" sub="Bring your workout history with you." />
      <ChoiceList
        label="Coming from another app"
        value={answer}
        onChange={(v) => setAnswer(v)}
        choices={[
          {
            value: 'yes',
            label: 'Yes, I used another app',
            detail: 'Hevy, Strong, Lyfta, a spreadsheet and more',
          },
          { value: 'no', label: 'No, I’m starting here' },
        ]}
      />
    </ObScreen>
  );
}

const healthBenefits = (brand: HealthBrand): { icon: LucideIcon; title: string; detail: string }[] => [
  {
    icon: Footprints,
    title: 'Steps, counted for you',
    detail: `No typing. Your ${brand.phone} counts them, Home shows them.`,
  },
  {
    icon: Flame,
    title: 'Calories burned, measured',
    detail: `By ${brand.devices}, so what is left to eat is real.`,
  },
  {
    icon: Watch,
    title: 'Nothing counted twice',
    detail: 'A workout your watch also recorded is counted once.',
  },
  {
    icon: Weight,
    title: 'Weight that keeps up',
    detail: 'Smart scale weigh-ins fill the days you did not log one.',
  },
];

/** The health store's mark (Apple Health's own icon on iPhone) with the four data types it brings. */
function HealthHero() {
  const around = [Footprints, Flame, Watch, Weight];
  return (
    <div className="relative mb-8 h-36 w-full" aria-hidden data-ob-health-hero>
      <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-[22.5%] shadow-[0_0_48px_-6px_rgba(255,80,120,0.55)]">
        <HealthIcon size={88} />
      </span>
      {around.map((Icon, k) => {
        const angle = (k / around.length) * Math.PI * 2 - Math.PI / 4;
        const x = Math.cos(angle) * 132;
        const y = Math.sin(angle) * 50;
        return (
          <span
            key={k}
            className="absolute top-1/2 left-1/2"
            style={{ transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))` }}
          >
            <span
              className="ob-in flex size-11 items-center justify-center rounded-full bg-surface text-text-1"
              style={{ animationDelay: `${120 + k * 90}ms` }}
            >
              <Icon className="size-5" />
            </span>
          </span>
        );
      })}
    </div>
  );
}
