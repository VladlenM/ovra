import { origin } from '@/components/ConnectSteps';
import { Code, Modal } from '@/components/ui';

export function RunHowToModal({ name, onClose }: { name: string; onClose: () => void }) {
  return (
    <Modal title="Run an experiment" subtitle="Experiments run in your code, with your model and your prompt. Ovra records and scores them." onClose={onClose} wide
      footer={<button className="btn primary" onClick={onClose}>Got it</button>}>
      <Code>{`import { register, runExperiment } from '@ovra/ai-sdk';
import { generateText } from 'ai';

register({ url: '${origin()}', apiKey: process.env.OVRA_API_KEY });

await runExperiment('${name}', (input, ctx) =>
  generateText({ model, prompt: input, ...ctx }),
  { name: 'New system prompt' },
);`}</Code>
      <p className="muted" style={{ marginBottom: 0 }}>
        Each row runs once. <span className="mono">ctx</span> tags the trace with the row, so scores that compare against the expected answer work.
        Change the prompt or the model, run again, and compare the runs side by side.
      </p>
    </Modal>
  );
}

