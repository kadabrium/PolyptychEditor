import { exec, spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { RunnerJob, RunEvent, type RunStatus, type WorkspaceFile,
  DEFAULT_RUNLIMITS
 } from "polyptych_contracts";

// Executes one job and yields its RunEvents in seq order, ending with 'finished'.
// Runs inside the runner service only. signal aborts when the job's caller goes away,
// so the real implementation can kill and remove the container.


// for runner env setup cmds 
// resolves when cmd exits 0; otherwise rejects with its stderr
function exitOk(p: ChildProcess, what: string) {
  let err = "";
  p.stderr?.setEncoding("utf8").on("data", (t: string) => { err += t; });
  return new Promise<void>((resolve, reject) => {
    p.on("error", reject);
    p.on("close", code => code == 0? 
      resolve() : reject(new Error(`${what} exited ${code}: ${err}`)));
  });
}

// Copy user code files into a container's tmpfs through a temp folder on disk
// both refreshed per run
async function loadFileTarToTmpfs(container: string, files: WorkspaceFile[], signal: AbortSignal) {
  let dir;
  try {
    dir = await mkdtemp(path.join(tmpdir(), "polyptych-"));
    for (const f of files) await writeFile(path.join(dir, f.name), f.text);  
    
    // create auto-removing container kept for 300s by an inert python script within
    const tmpfs = spawn("docker", ["run", "-d", "--rm", "--name", container, 
      "--network", "none", 
      "--memory", `${DEFAULT_RUNLIMITS.memoryMiB}m`, "--memory-swap", `${DEFAULT_RUNLIMITS.memoryMiB}m`,
      "--tmpfs", "/dockerws:size=32m", 
      "python", "sleep", "300"]);
    await exitOk(tmpfs, "create container and tmpfs");

    const pack = spawn("tar", ["-c", "-f", "-", "-C", dir, ...files.map(f => "./" + f.name)],
      { env: { ...process.env, COPYFILE_DISABLE: "1" } });
    const unpack = spawn("docker", ["exec", "-i", container, 
      "tar", "-x", "--no-same-owner", "-C", "/dockerws", "-f", "-"]);
    
    pack.stdout.pipe(unpack.stdin);
    await Promise.all([exitOk(pack, "tar: pack"), exitOk(unpack, "tar: docker unpack")]);
  } 
  finally {
    if (dir) await rm(dir, { recursive: true, force: true });
  }

}


// Reads the container's memory counters (cgroup v2). Call before the container is removed.
async function readMemory(container: string) {
  const p = spawn("docker", ["exec", container, "cat", "/sys/fs/cgroup/memory.peak", "/sys/fs/cgroup/memory.events"]);
  let out = "";
  p.stdout.setEncoding("utf8").on("data", (t: string) => { out += t; });
  await exitOk(p, "read memory");
  const [peak, ...events] = out.trim().split("\n");
  const oomKill = Number(events.find(l => l.startsWith("oom_kill "))?.split(" ")[1] ?? 0);
  return { peakMemoryKiB: Math.round(Number(peak) / 1024), oomKilled: oomKill > 0 };
}

export async function* runJob({ runId, request }: RunnerJob, signal: AbortSignal):AsyncGenerator<RunEvent> {
  let seq = 0;
  const base = () => ({ runId, seq: seq++, ts: Date.now() });
  const finished = (status: RunStatus, exitCode: number|null = null, sig: string|null = null): RunEvent =>
    ({ ...base(), 
      type: "finished", 
      result: { status, exitCode, signal: sig, snapshotHash: "", truncated: false } 
  });

  // run limits, first hit of all quits the run
  let limit: RunStatus | null = null;       
  const stopFor = (status: RunStatus) => { limit ??= status; killContainer(); };
  let timer: NodeJS.Timeout|undefined;
  let timedOut = false;
  let totalOutput = 0;  

  timer = setTimeout(() => stopFor("time limit exceeded"), 1000 * DEFAULT_RUNLIMITS.cpuSeconds);
  const countOutput = (text: string) => {
    const room = DEFAULT_RUNLIMITS.outputBytes - totalOutput;
    totalOutput += text.length;
    if (totalOutput <= DEFAULT_RUNLIMITS.outputBytes) return text;
    stopFor("output limit exceeded");
    return room > 0 ? text.slice(0, room) : "";   
  };

  const container = `polyptych-${runId}`;
  // shared quit handle
  const killContainer = () => { 
    spawn("docker", ["rm", "-f", container], { stdio: "ignore" }).on("error", () => {}); 
  };
  
  try {
    const files = request.snapshot.files;
    await loadFileTarToTmpfs(container, files, signal);

    if (signal.aborted) { yield finished("cancelled"); return; }  
    yield { ...base(), type: "started" };

    signal.addEventListener("abort", killContainer, { once: true });             
  //  timer = setTimeout(() => { timedOut = true; killContainer();}, 1000*DEFAULT_RUNLIMITS.cpuSeconds);

    const mainName = files.find((f) => f.id == request.snapshot.entryFileId)?.name?? "main.py";
    // exec in same container with unbuffered output; -i attaches stdin
    const runCmd = ["exec", "-i", "-w", "/dockerws", container, "python", "-u", mainName];
    const dockerRun = spawn("docker", runCmd/*, { timeout: 10000 }*/);
    dockerRun.stdout.setEncoding('utf8');
    dockerRun.stdin.on("error", () => {}).end(request.stdin);

    const exited = new Promise<[number|null, NodeJS.Signals|null]>((resolve, reject) => {
      dockerRun.on("error", reject); // spawn error eg. ENOENT docker
      dockerRun.on("close", (code, sig) => resolve([code, sig]));
    });

    let stderr = "";
    dockerRun.stderr
      .setEncoding("utf8")
      .on("data", (t: string) => { if (!limit) stderr += t; });

    for await (const out of dockerRun.stdout) {
      const text = countOutput(out);
     // totalOutput += out.length;
      if (text) yield { ...base(), type: "stdout", text };
      if (limit) break;
    }

    const [exitCode, sig] = await exited;
    if (stderr) yield { ...base(), type: "stderr", text: stderr }; 
    //await exitOk(spawn("docker", ["rm", "-f", container]), "container exit");
    const memStat = (signal.aborted || timedOut)? null : await readMemory(container).catch(() => null);

    if (signal.aborted) yield finished("cancelled");
    else if (limit) yield finished(limit);   
    else if (memStat?.oomKilled) yield finished("memory limit exceeded");
    else yield finished(exitCode === 0 ? "succeeded" : "failed", exitCode, sig);

  }
  finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", killContainer); killContainer();
  }

  
}
