import path from 'node:path';
import express from 'express';
import dotenv from 'dotenv';
import mongoose from "mongoose";
import { createDatabase } from './database';
import PolyptychRouter from './express/PolyptychRouter';
import BackendToRunnerRouter from './express/BackendToRunnerRouter';

// Local dev_host server. Serves the debug landing page (polyptych_frontend/dev_host) 
// at the site root, default over port 4100. Loads route urls from the router factory
// under /express like any other importer.

// Resolve the backend .env regardless of the shell's working directory.
dotenv.config({ path: path.join(import.meta.dirname, '.env'), quiet: true });

const PORT = Number(process.env.PORT ?? 4100);
const app = express();

const DATABASE = process.env.DATABASE_CONNECTION_STRING;
if (!DATABASE) throw new Error('DATABASE_CONNECTION_STRING is required');
await mongoose.connect(DATABASE);
const database = createDatabase(mongoose.connection);

const hostDist = path.join(import.meta.dirname, '../polyptych_frontend/_dist/host');
app.use('/', express.static(hostDist));

// Runner location. With RUNNER_URL (+ RUNNER_SECRET) set, runs go to a separate
// runner service. Unset, the runner routes are served on this same Express under
// /runner, still called over HTTP, with a fresh secret per process.
const runnerUrl = process.env.RUNNER_URL;
const runnerSecret = process.env.RUNNER_SECRET;
if (runnerUrl && !runnerSecret) throw new Error('RUNNER_URL is set but RUNNER_SECRET is not');
const runner = runnerUrl
  ? { url: runnerUrl, secret: runnerSecret! }
  : { url: `http://localhost:${PORT}/runner`, secret: crypto.randomUUID() };
if (!runnerUrl) app.use('/runner', BackendToRunnerRouter({ secret: runner.secret }));


app.use("/api/polyptych", PolyptychRouter({ runner, database,
  editorAssetsDir: path.join(import.meta.dirname, '../polyptych_frontend/_dist/editor'),
}));


app.listen(PORT, () => {
  // The VS Code launch config watches for this line to open debug Chrome.
  console.log(`Polyptych dev server: http://localhost:${PORT}`);
});
