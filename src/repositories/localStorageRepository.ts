import type {
  ActivityEvent,
  EditorPreferences,
  Project,
  ProjectSnapshot,
  Scenario,
  SimulationResult,
} from '../types';
import type {
  IActivityRepository,
  IProjectRepository,
  IScenarioRepository,
  ISettingsRepository,
  ISimulationRunRepository,
  ISnapshotRepository,
} from './interfaces';

export const STORAGE_KEYS = {
  PROJECTS: 'chainreaction.v1.projects',
  SNAPSHOTS: 'chainreaction.v2.snapshots',
  SCENARIOS: 'chainreaction.v3.scenarios',
  SIMULATION_RUNS: 'chainreaction.v3.simulation_runs',
  ACTIVITY: 'chainreaction.v1.activity',
  SETTINGS: 'chainreaction.v1.settings',
  SEEDED: 'chainreaction.v1.seeded',
} as const;

export const DEFAULT_PREFERENCES: EditorPreferences = {
  theme: 'dark',
  snapToGrid: true,
  gridSize: 16,
  showMiniMap: true,
  edgeCurveStyle: 'smoothstep',
  autoSave: true,
  defaultNodeHealth: 'healthy',
  sidebarCollapsed: false,
  onboardingDismissed: false,
};

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage quota exceeded or unavailable; handled gracefully in UI layer
  }
}

export class LocalStorageProjectRepository implements IProjectRepository {
  findAll(): Project[] {
    const projects = safeReadJson<Project[]>(STORAGE_KEYS.PROJECTS, []);
    return [...projects].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  findById(id: string): Project | null {
    return this.findAll().find((p) => p.id === id) ?? null;
  }

  save(project: Project): Project {
    const existing = this.findAll();
    const index = existing.findIndex((p) => p.id === project.id);
    if (index >= 0) {
      existing[index] = project;
    } else {
      existing.unshift(project);
    }
    safeWriteJson(STORAGE_KEYS.PROJECTS, existing);
    return project;
  }

  saveAll(projects: Project[]): void {
    safeWriteJson(STORAGE_KEYS.PROJECTS, projects);
  }

  delete(id: string): boolean {
    const existing = this.findAll();
    const next = existing.filter((p) => p.id !== id);
    if (next.length === existing.length) return false;
    safeWriteJson(STORAGE_KEYS.PROJECTS, next);
    return true;
  }

  clear(): void {
    safeWriteJson(STORAGE_KEYS.PROJECTS, []);
  }
}

export class LocalStorageSnapshotRepository implements ISnapshotRepository {
  private readAll(): ProjectSnapshot[] {
    return safeReadJson<ProjectSnapshot[]>(STORAGE_KEYS.SNAPSHOTS, []);
  }

  findByProjectId(projectId: string): ProjectSnapshot[] {
    return this.readAll()
      .filter((s) => s.projectId === projectId)
      .sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  }

  findById(snapshotId: string): ProjectSnapshot | null {
    return this.readAll().find((s) => s.id === snapshotId) ?? null;
  }

  save(snapshot: ProjectSnapshot): ProjectSnapshot {
    const all = this.readAll();
    const next = [snapshot, ...all.filter((s) => s.id !== snapshot.id)];
    safeWriteJson(STORAGE_KEYS.SNAPSHOTS, next);
    return snapshot;
  }

  delete(snapshotId: string): boolean {
    const all = this.readAll();
    const next = all.filter((s) => s.id !== snapshotId);
    if (next.length === all.length) return false;
    safeWriteJson(STORAGE_KEYS.SNAPSHOTS, next);
    return true;
  }

  deleteByProjectId(projectId: string): void {
    const all = this.readAll();
    safeWriteJson(
      STORAGE_KEYS.SNAPSHOTS,
      all.filter((s) => s.projectId !== projectId)
    );
  }

  clear(): void {
    safeWriteJson(STORAGE_KEYS.SNAPSHOTS, []);
  }
}

export class LocalStorageActivityRepository implements IActivityRepository {
  private readonly maxEntries = 80;

  findAll(): ActivityEvent[] {
    return safeReadJson<ActivityEvent[]>(STORAGE_KEYS.ACTIVITY, []);
  }

  append(event: ActivityEvent): ActivityEvent {
    const existing = this.findAll();
    const next = [event, ...existing].slice(0, this.maxEntries);
    safeWriteJson(STORAGE_KEYS.ACTIVITY, next);
    return event;
  }

  clear(): void {
    safeWriteJson(STORAGE_KEYS.ACTIVITY, []);
  }
}

export class LocalStorageSettingsRepository implements ISettingsRepository {
  get(): EditorPreferences {
    const saved = safeReadJson<Partial<EditorPreferences>>(STORAGE_KEYS.SETTINGS, {});
    return {
      ...DEFAULT_PREFERENCES,
      ...saved,
    };
  }

  save(preferences: EditorPreferences): EditorPreferences {
    safeWriteJson(STORAGE_KEYS.SETTINGS, preferences);
    return preferences;
  }

  reset(): EditorPreferences {
    safeWriteJson(STORAGE_KEYS.SETTINGS, DEFAULT_PREFERENCES);
    return { ...DEFAULT_PREFERENCES };
  }
}

export function getLocalStorageUsageBytes(): number {
  try {
    let total = 0;
    for (const key of Object.values(STORAGE_KEYS)) {
      const value = window.localStorage.getItem(key);
      if (value) {
        total += (key.length + value.length) * 2;
      }
    }
    return total;
  } catch {
    return 0;
  }
}

export class LocalStorageScenarioRepository implements IScenarioRepository {
  findAll(): Scenario[] {
    return safeReadJson<Scenario[]>(STORAGE_KEYS.SCENARIOS, []).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  findByProjectId(projectId: string): Scenario[] {
    return this.findAll().filter((s) => s.projectId === projectId);
  }

  findById(scenarioId: string): Scenario | null {
    return this.findAll().find((s) => s.id === scenarioId) ?? null;
  }

  save(scenario: Scenario): Scenario {
    const all = this.findAll();
    const next = [scenario, ...all.filter((s) => s.id !== scenario.id)];
    safeWriteJson(STORAGE_KEYS.SCENARIOS, next);
    return scenario;
  }

  delete(scenarioId: string): boolean {
    const all = this.findAll();
    const next = all.filter((s) => s.id !== scenarioId);
    if (next.length === all.length) return false;
    safeWriteJson(STORAGE_KEYS.SCENARIOS, next);
    return true;
  }

  deleteByProjectId(projectId: string): void {
    const all = this.findAll();
    safeWriteJson(
      STORAGE_KEYS.SCENARIOS,
      all.filter((s) => s.projectId !== projectId)
    );
  }

  clear(): void {
    safeWriteJson(STORAGE_KEYS.SCENARIOS, []);
  }
}

export class LocalStorageSimulationRunRepository implements ISimulationRunRepository {
  private readonly maxStoredRuns = 40;

  findAll(): SimulationResult[] {
    return safeReadJson<SimulationResult[]>(STORAGE_KEYS.SIMULATION_RUNS, []).sort(
      (a, b) => new Date(b.executedAt).getTime() - new Date(a.executedAt).getTime()
    );
  }

  findByProjectId(projectId: string): SimulationResult[] {
    return this.findAll().filter((r) => r.projectId === projectId);
  }

  findById(runId: string): SimulationResult | null {
    return this.findAll().find((r) => r.id === runId) ?? null;
  }

  save(run: SimulationResult): SimulationResult {
    // Strip heavy playback frames when persisting historical runs to protect localStorage quota
    const compactRun: SimulationResult = {
      ...run,
      frames: run.frames && run.frames.length > 0
        ? [run.frames[0], run.frames[run.frames.length - 1]]
        : undefined,
    };
    const all = this.findAll();
    const next = [compactRun, ...all.filter((r) => r.id !== run.id)].slice(
      0,
      this.maxStoredRuns
    );
    safeWriteJson(STORAGE_KEYS.SIMULATION_RUNS, next);
    return compactRun;
  }

  delete(runId: string): boolean {
    const all = this.findAll();
    const next = all.filter((r) => r.id !== runId);
    if (next.length === all.length) return false;
    safeWriteJson(STORAGE_KEYS.SIMULATION_RUNS, next);
    return true;
  }

  deleteByProjectId(projectId: string): void {
    const all = this.findAll();
    safeWriteJson(
      STORAGE_KEYS.SIMULATION_RUNS,
      all.filter((r) => r.projectId !== projectId)
    );
  }

  clear(): void {
    safeWriteJson(STORAGE_KEYS.SIMULATION_RUNS, []);
  }
}

export const projectRepository = new LocalStorageProjectRepository();
export const snapshotRepository = new LocalStorageSnapshotRepository();
export const scenarioRepository = new LocalStorageScenarioRepository();
export const simulationRunRepository = new LocalStorageSimulationRunRepository();
export const activityRepository = new LocalStorageActivityRepository();
export const settingsRepository = new LocalStorageSettingsRepository();
