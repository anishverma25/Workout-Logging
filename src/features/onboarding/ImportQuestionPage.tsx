import { useState } from 'react';
import { useNavigate } from 'react-router';
import { ImportOffer } from '@/features/setup/ImportOffer';
import { ChoiceList, ObPrimary, ObScreen, ObTitle } from './ui';

/**
 * After the plan, the Pro screen and (for women who said yes) the cycle questions: one screen
 * asking whether they come from another app. Yes shows the apps we import from; No goes on into
 * the app (owner, 12 Dec 2026).
 */
export function ImportQuestionPage() {
  const navigate = useNavigate();
  const [answer, setAnswer] = useState<'yes' | 'no' | null>(null);
  const [apps, setApps] = useState(false);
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
            if (answer === 'no') navigate('/', { replace: true });
            else if (answer === 'yes') setApps(true);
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
