import type { Language } from './LanguageData';

// Environments: what a project runs on. Milestone 1-2 needs
// only the summary and the run limits. The full manifest (libraries, typing
// levels, image digest) arrives in Milestone 4.

// Per-run resource limits a profile publishes 
export interface RunLimits {
  memoryMiB: number;
  cpuSeconds: number;
  outputBytes: number;  
  wallSeconds?: number;
  maxProcesses?: number;
  scratchMiB?: number;
}
export const DEFAULT_RUNLIMITS: RunLimits = {
  memoryMiB: 128,
  cpuSeconds: 16,
  outputBytes: 8192,
  wallSeconds: 16,
  maxProcesses: 1,
  scratchMiB: 128
}

// One item of GET /environments.
export interface EnvironmentSummary {
  id: string;  // immutable, e.g. 'python-basic-v1'
  language: Language;
  displayName: string;
  limits: RunLimits;
}
