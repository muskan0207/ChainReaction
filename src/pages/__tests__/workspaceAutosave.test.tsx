// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useProjectStore } from '../../stores/useProjectStore';
import { useSettingsStore } from '../../stores/useSettingsStore';
import type { Project } from '../../types';

// Minimal mock for React Flow so WorkspacePage renders cleanly in jsdom
vi.mock('@xyflow/react', async () => {
  const React = await import('react');
  return {
    ReactFlowProvider: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    ReactFlow: ({ children }: { children?: React.ReactNode }) =>
      React.createElement('div', { className: 'react-flow' }, children),
    Background: () => null,
    Controls: () => null,
    MiniMap: () => null,
    MarkerType: { ArrowClosed: 'arrowclosed' },
    BackgroundVariant: { Dots: 'dots', Lines: 'lines', Cross: 'cross' },
    ConnectionMode: { Loose: 'loose', Strict: 'strict' },
    SelectionMode: { Partial: 'partial', Full: 'full' },
    Handle: () => null,
    Position: { Left: 'left', Right: 'right', Top: 'top', Bottom: 'bottom' },
    BaseEdge: () => null,
    EdgeLabelRenderer: ({ children }: { children?: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    getBezierPath: () => ['M0,0', 0, 0],
    getSmoothStepPath: () => ['M0,0', 0, 0],
    getStraightPath: () => ['M0,0', 0, 0],
    NodeResizer: () => null,
    useNodesState: <T,>(initial: T[]) => {
      const [state, setState] = React.useState<T[]>(initial);
      return [state, setState, () => {}];
    },
    useEdgesState: <T,>(initial: T[]) => {
      const [state, setState] = React.useState<T[]>(initial);
      return [state, setState, () => {}];
    },
    useReactFlow: () => ({
      fitView: vi.fn(),
      zoomIn: vi.fn(),
      zoomOut: vi.fn(),
      setCenter: vi.fn(),
      screenToFlowPosition: ({ x, y }: { x: number; y: number }) => ({ x, y }),
      getNodes: () => [],
      getEdges: () => [],
    }),
  };
});

import { WorkspacePage } from '../WorkspacePage';

const mockProject: Project = {
  id: 'proj-autosave-1',
  name: 'Autosave Test Graph',
  description: 'Verifies 420ms debounced autosave flushes on unmount',
  domain: 'software',
  version: 1,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  nodes: [
    {
      id: 'n1',
      type: 'systemNode',
      position: { x: 100, y: 100 },
      data: {
        label: 'API Service',
        category: 'api-service',
        health: 'healthy',
        criticality: 'critical',
        criticalityScore: 5,
        failureProbability: 5,
        recoveryTimeMinutes: 15,
        operationalCostPerHour: 300,
        description: '',
        tags: [],
        customMetadata: {},
      },
    },
    {
      id: 'n2',
      type: 'systemNode',
      position: { x: 250, y: 200 },
      data: {
        label: 'Primary DB',
        category: 'database',
        health: 'healthy',
        criticality: 'critical',
        criticalityScore: 5,
        failureProbability: 4,
        recoveryTimeMinutes: 30,
        operationalCostPerHour: 500,
        description: '',
        tags: [],
        customMetadata: {},
      },
    },
  ],
  edges: [
    {
      id: 'e1',
      source: 'n1',
      target: 'n2',
      label: 'Reads',
      data: {
        dependencyType: 'sync',
        strength: 'high',
        strengthScore: 4,
        propagationProbability: 90,
        propagationDelayMinutes: 2,
        required: true,
      },
    },
  ],
};

describe('WorkspacePage debounced autosave flush', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useSettingsStore.setState({
      preferences: {
        ...useSettingsStore.getState().preferences,
        autoSave: true,
        onboardingDismissed: true,
      },
    });
    useProjectStore.setState({
      projects: [mockProject],
      remoteWorkspaceId: null,
      saveStatus: 'saved',
      saveError: null,
      snapshotsByProject: {},
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('flushes pending 420ms debounced autosave immediately when unmounting before the timer fires', async () => {
    const saveSpy = vi
      .spyOn(useProjectStore.getState(), 'saveProjectGraph')
      .mockResolvedValue(true);

    const { unmount } = render(
      <MemoryRouter initialEntries={['/app/workspace/proj-autosave-1']}>
        <Routes>
          <Route path="/app/workspace/:projectId" element={<WorkspacePage />} />
        </Routes>
      </MemoryRouter>
    );

    // Trigger a graph mutation (Auto Layout -> Left to Right) which schedules the 420ms debounce.
    const layoutBtn = screen.getByTitle('Automatic graph layout (Dagre)');
    fireEvent.click(layoutBtn);
    const lrItem = screen.getByRole('menuitem', { name: /Left to Right/i });
    fireEvent.click(lrItem);

    // Within 420ms, debounce has NOT fired yet and store is marked unsaved.
    expect(saveSpy).not.toHaveBeenCalled();
    expect(useProjectStore.getState().saveStatus).toBe('unsaved');

    // Navigate away / unmount after only 100ms (well before the 420ms timer expires).
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(saveSpy).not.toHaveBeenCalled();

    unmount();

    // Pending graph edit MUST have been flushed instead of dropped.
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(saveSpy).toHaveBeenCalledWith(
      'proj-autosave-1',
      expect.arrayContaining([
        expect.objectContaining({ id: 'n1' }),
        expect.objectContaining({ id: 'n2' }),
      ]),
      expect.arrayContaining([expect.objectContaining({ id: 'e1' })]),
      false
    );

    // Advancing past the original 420ms window must NOT double-save.
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(saveSpy).toHaveBeenCalledTimes(1);
  });
});
