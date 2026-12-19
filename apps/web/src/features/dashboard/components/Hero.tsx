import { Logo } from '@/components/icons';

const PILLARS = [
  { title: 'Traces', text: 'Every model call, tool call and answer your app makes, as a conversation and a timeline.' },
  { title: 'Evaluators', text: 'Simple checks that score every answer automatically. No extra model calls.' },
  { title: 'Datasets', text: 'Questions you care about with expected answers. Run them before you ship.' },
];

/** Logo, one-line pitch and the three things Ovra does. Always on the dashboard. */
export function Hero({ compact }: { compact: boolean }) {
  return (
    <div className={`hero card ${compact ? 'compact' : ''}`}>
      <div className="hero-head">
        <div className="hero-logo"><Logo /></div>
        <div>
          <h1>Ovra</h1>
          <p>See, test and score what your AI app does. Open source, running on your machine.</p>
        </div>
      </div>
      {!compact && (
        <div className="grid grid-3 hero-pillars">
          {PILLARS.map((p) => (
            <div key={p.title}>
              <b>{p.title}</b>
              <span>{p.text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
