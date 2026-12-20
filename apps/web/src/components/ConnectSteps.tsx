import { Code, EnvBlock } from '@/components/ui';

/** Where apps should send traces: the API port in dev, the page's own origin in production. */
export const origin = () => (window.location.port === '5173' ? `${window.location.protocol}//${window.location.hostname}:${__OVRA_API_PORT__}` : window.location.origin);

export function ConnectSteps({ apiKey }: { apiKey: string }) {
  return (
    <div className="steps">
      <div className="step">
        <div>
          <h4>Connect your app with one command</h4>
          <p>In a second terminal, inside the Ovra folder, point to your app’s folder (the one with its <span className="mono">package.json</span>; you can drag the folder into the terminal). It installs the small <span className="mono">@ovra/ai-sdk</span> package and writes the two lines below into your app’s <span className="mono">.env</span>.</p>
          <Code>{`npm run connect -- /path/to/your-app`}</Code>
        </div>
      </div>
      <div className="step">
        <div>
          <h4>Or add the key to .env yourself</h4>
          <p>This is what the command writes. Copy puts the real key on your clipboard; on screen it stays hidden. Node loads <span className="mono">.env</span> with <span className="mono">node --env-file=.env</span>; Next.js and Vite read it on their own.</p>
          <EnvBlock lines={[{ name: 'OVRA_URL', value: origin() }, { name: 'OVRA_API_KEY', value: apiKey, secret: true }]} />
        </div>
      </div>
      <div className="step">
        <div>
          <h4>Register once at startup</h4>
          <p>Put this at the top of the file that starts your app, before your first AI call. In Next.js, call it from <span className="mono">instrumentation.ts</span> (see the README). It reads <span className="mono">OVRA_URL</span> and <span className="mono">OVRA_API_KEY</span> from the environment, and every <span className="mono">generateText</span>, <span className="mono">streamText</span>, agent and tool call is traced.</p>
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
