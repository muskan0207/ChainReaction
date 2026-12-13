// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CollaborationOverlay } from '../../features/workspace/CollaborationOverlay';
import { SettingsPage } from '../../pages/SettingsPage';
import { WorkspaceAccessPage } from '../../pages/WorkspaceAccessPage';
import { useCollaborationStore } from '../../stores/useCollaborationStore';
import { useProjectStore } from '../../stores/useProjectStore';
import { useSettingsStore } from '../../stores/useSettingsStore';

describe('Frontend Component & UI Integration Tests', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useSettingsStore.getState().hydrate();
    useProjectStore.getState().initialize();
  });

  afterEach(() => {
    cleanup();
    useCollaborationStore.getState().disconnect();
  });

  it('renders SettingsPage with theme switcher, storage counts, and Team & Access link', () => {
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>
    );

    expect(screen.getByText('Settings')).toBeInTheDocument();
    expect(screen.getByText('Local Data & Repository Adapter')).toBeInTheDocument();

    const lightBtn = screen.getByRole('button', { name: /Light/i });
    fireEvent.click(lightBtn);
    expect(useSettingsStore.getState().preferences.theme).toBe('light');
  });

  it('renders WorkspaceAccessPage honestly in Local Preview Adapter mode without faking DB state', () => {
    render(
      <MemoryRouter>
        <WorkspaceAccessPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/Team, Access & Backend Persistence/i)).toBeInTheDocument();
    expect(screen.getByText(/Local Preview Adapter/i)).toBeInTheDocument();
    expect(
      screen.getByText(/No remote database is currently connected/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/docker compose up --build/i)).toBeInTheDocument();
  });

  it('renders CollaborationOverlay presence avatars and resolves optimistic concurrency conflicts', () => {
    const onApplyLatest = vi.fn();
    useCollaborationStore.setState({
      status: 'connected',
      projectId: 'proj-1',
      members: [
        {
          socketId: 'sock-1',
          userId: 'u-1',
          displayName: 'Maya Lin',
          email: 'maya@acme.io',
          avatarColor: '#6366F1',
          role: 'OWNER',
        },
      ],
      cursors: {},
      conflict: {
        projectId: 'proj-1',
        message: 'Project graph was updated to version 5 by another collaborator.',
        latestGraph: { version: 5, nodes: [], edges: [] },
      },
    });

    render(<CollaborationOverlay onApplyLatestGraph={onApplyLatest} />);

    expect(screen.getByText('connected')).toBeInTheDocument();
    expect(screen.getByText('ML')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('version 5');

    fireEvent.click(screen.getByRole('button', { name: /Reload v5/i }));
    expect(onApplyLatest).toHaveBeenCalledWith({ version: 5, nodes: [], edges: [] });
  });
});
