import { Code } from '@/components/ui';

export const origin = () => window.location.origin.replace(':5173', ':4600');

export function ConnectSteps({ apiKey }: { apiKey: string }) {
  const url = origin();
  return (
    <div className="steps">
      <div className="step">
        <div>
          <h4>Install</h4>
          <p>One small package next to the AI SDK 7 you already use. Until it is on npm, install it from your Ovra folder.</p>
          <Code>{`npm install /path/to/ovra/packages/ai-sdk`}</Code>
        </div>
      </div>
      <div className="step">
        <div>
          <h4>Register once at startup</h4>
          <p>Put this before your first AI call. Every <span className="mono">generateText</span>, <span className="mono">streamText</span>, agent and tool call is now traced.</p>
          <Code>{`import { register } from '@ovra/ai-sdk';

register({
  url: '${url}',
  apiKey: '${apiKey}',
});`}</Code>
        </div>
      </div>
      <div className="step">
        <div>
          <h4>Name your calls (optional)</h4>
          <p>A <span className="mono">functionId</span> groups traces, and evaluators can target it.</p>
          <Code>{`const { text } = await generateText({
  model,
  prompt: question,
  telemetry: { functionId: 'support-bot' },
});`}</Code>
        </div>
      </div>
    </div>
  );
}
