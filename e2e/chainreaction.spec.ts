import { expect, test } from '@playwright/test';

test.describe('ChainReaction End-to-End Workflows', () => {
  test('navigates from landing page, creates a project, edits graph, runs simulation, and opens reports & team views', async ({
    page,
  }) => {
    // 1. Landing Page -> Launch Workspace
    await page.goto('/');
    await expect(
      page.getByText('Understand the consequences before they happen.')
    ).toBeVisible();
    await page.getByRole('link', { name: /Launch Workspace/i }).first().click();

    // 2. Dashboard -> Open Create Project modal & create a new blank project
    await expect(page).toHaveURL(/\/app$/);
    await page.getByRole('button', { name: /New Project/i }).click();

    const createDialog = page.getByRole('dialog', { name: /Create Project/i });
    await expect(createDialog).toBeVisible();
    await createDialog.getByLabel(/Project Name/i).fill('E2E Resilience Topology');
    await createDialog.getByRole('button', { name: /Create & Open Workspace/i }).click();

    // 3. Workspace Canvas -> Verify project & default node, edit graph, and save
    await expect(page).toHaveURL(/\/app\/workspace\/[^/]+$/);
    const createdProjectId = page.url().split('/').pop()!;
    await expect(page.getByText('Primary Entry Component')).toBeVisible();
    await expect(page.locator('.react-flow__node')).toHaveCount(1);

    // Edit graph by inserting a Database component from the Component Library
    await page.getByRole('button', { name: /Database/i }).first().click();
    await expect(page.locator('.react-flow__node')).toHaveCount(2);

    // Trigger explicit save
    await page.getByRole('button', { name: /Save project/i }).click();
    await expect(page.getByText('Topology saved')).toBeVisible();
    await expect(page.getByText(/Persisted "E2E Resilience Topology" \(2 nodes/i)).toBeVisible();

    // 4. Simulation Studio -> Verify created project selected, execute simulation & view Reports tab
    await page.getByRole('link', { name: /Simulation/i }).first().click();
    await expect(page).toHaveURL(/\/app\/simulation$/);
    const targetProjectSelect = page.getByLabel('Target project');
    await expect(targetProjectSelect).toHaveValue(createdProjectId);

    await page.getByRole('button', { name: /Run Cascade Simulation/i }).click();
    await expect(page.getByText(/Visual Propagation Playback/i)).toBeVisible();

    await page.getByRole('button', { name: /Reports & Export/i }).click();
    await expect(page.getByText(/Exportable Simulation Report/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Export CSV/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Export PDF/i })).toBeVisible();

    // 5. Team & Access Collaboration Page -> Honest Local Adapter status
    await page.getByRole('link', { name: /Team & Access/i }).first().click();
    await expect(page).toHaveURL(/\/app\/team$/);
    await expect(page.getByText(/Local Preview Adapter/i)).toBeVisible();
  });
});
