import type {
  ActivityEvent,
  EditorPreferences,
  Project,
  ProjectSnapshot,
  Scenario,
  SimulationResult,
} from '../types';

/**
 * Persistence contract designed for Phase 1-3 (LocalStorage) and
 * drop-in replacement with a NestJS + PostgreSQL HTTP adapter.
 */
export interface IProjectRepository {
  findAll(): Project[];
  findById(id: string): Project | null;
  save(project: Project): Project;
  saveAll(projects: Project[]): void;
  delete(id: string): boolean;
  clear(): void;
}

export interface ISnapshotRepository {
  findByProjectId(projectId: string): ProjectSnapshot[];
  findById(snapshotId: string): ProjectSnapshot | null;
  save(snapshot: ProjectSnapshot): ProjectSnapshot;
  delete(snapshotId: string): boolean;
  deleteByProjectId(projectId: string): void;
  clear(): void;
}

export interface IScenarioRepository {
  findAll(): Scenario[];
  findByProjectId(projectId: string): Scenario[];
  findById(scenarioId: string): Scenario | null;
  save(scenario: Scenario): Scenario;
  delete(scenarioId: string): boolean;
  deleteByProjectId(projectId: string): void;
  clear(): void;
}

export interface ISimulationRunRepository {
  findAll(): SimulationResult[];
  findByProjectId(projectId: string): SimulationResult[];
  findById(runId: string): SimulationResult | null;
  save(run: SimulationResult): SimulationResult;
  delete(runId: string): boolean;
  deleteByProjectId(projectId: string): void;
  clear(): void;
}

export interface IActivityRepository {
  findAll(): ActivityEvent[];
  append(event: ActivityEvent): ActivityEvent;
  clear(): void;
}

export interface ISettingsRepository {
  get(): EditorPreferences;
  save(preferences: EditorPreferences): EditorPreferences;
  reset(): EditorPreferences;
}
