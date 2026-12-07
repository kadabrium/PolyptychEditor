import path from 'node:path';
import express from 'express';
import dotenv from 'dotenv';
import BackendToRunnerRouter from './BackendToRunnerRouter';

// Standalone express server for docker runner on Droplet host
// where BackendToRunnerRouter listens for calls from BackendToRunnerClient
// plugged into host site. 
// Currently set to accept all calls with the SECRET, not a particular url.

// Keep runner configuration at the package root, independent of launch directory.
dotenv.config({ path: path.join(import.meta.dirname, '../.env'), quiet: true });
const app = express();

const runnerSecret = process.env.RUNNER_SECRET;
if (!runnerSecret) throw new Error('RUNNER_SECRET is required');

const port = Number(process.env.PORT ?? 4200);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}
// An HTTPS reverse proxy on the Droplet forwards requests to this local address.
const host = process.env.RUNNER_HOST ?? '127.0.0.1';

app.get('/health', (_req, res) => res.json({ ok: true }));
app.use('/runner', BackendToRunnerRouter({ secret: runnerSecret }));

app.listen(port, host, () => {
  console.log(`Polyptych docker runner listening on ${host}:${port}`);
});
