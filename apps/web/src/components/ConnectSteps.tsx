import { Code, EnvBlock } from '@/components/ui';

/** Where apps should send traces: the API port in dev, the page's own origin in production. */
export const origin = () => (window.location.port === '5173' ? `${window.location.protocol}//${window.location.hostname}:${__OVRA_API_PORT__}` : window.location.origin);

export function ConnectSteps({ apiKey }: { apiKey: string }) {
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
          <h4>Add your key to .env</h4>
          <p>Keep the key out of your code. Copy puts the real key on your clipboard; on screen it stays hidden. Node 22 loads it with <span className="mono">node --env-file=.env</span>; Next.js and Vite read <span className="mono">.env</span> on their own.</p>
          <EnvBlock lines={[{ name: 'OVRA_URL', value: origin() }, { name: 'OVRA_API_KEY', value: apiKey, secret: true }]} />
        </div>
      </div>
      <div className="step">
        <div>
          <h4>Register once at startup</h4>
          <p>Put this before your first AI call. It reads <span className="mono">OVRA_URL</span> and <span className="mono">OVRA_API_KEY</span> from the environment, and every <span className="mono">generateText</span>, <span className="mono">streamText</span>, agent and tool call is traced.</p>
          <Code>{`import { register } from '@ovra/ai-sdk';

register(); // uses process.env.OVRA_URL and process.env.OVRA_API_KEY`}</Code>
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
