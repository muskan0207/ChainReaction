import { expect, test } from '@playwright/test';

test.describe('ChainReaction End-to-End Workflows', () => {
  test('navigates from landing page, creates a project, edits graph, runs simulation, and opens reports & team views', async ({
    page,
  }) => {
    // 1. Landing Page -> Launch Workspace
    await page.goto('/');
    await expect(page.getByText('Understand the consequences before they happen.')).toBeVisible();
    await page.getByRole('link', { name: /Launch Workspace/i }).first().click();

    // 2. Dashboard -> Create a new project
    await expect(page).toHaveURL(/\/app/);
    await page.getByRole('button', { name: /New Project/i }).click();
    await page.getByPlaceholder(/Global Payment/i).fill('E2E Resilience Topology');
    await page.getByRole('button', { name: /Create Project/i }).click();

    // 3. Workspace Canvas -> Verify component loaded and trigger Save
    await expect(page).toHaveURL(/\/app\/workspace\//);
    await expect(page.getByText('Primary Entry Component')).toBeVisible();
    await page.getByRole('button', { name: /Save/i }).first().click();

    // 4. Simulation Studio -> Execute simulation & view Reports tab
    await page.getByRole('link', { name: /Simulation/i }).first().click();
    await expect(page).toHaveURL(/\/app\/simulation/);
    await page.getByRole('button', { name: /Run Simulation/i }).first().click();
    await page.getByRole('button', { name: /Reports & Export/i }).click();
    await expect(page.getByRole('button', { name: /Export CSV/i })).toBeVisible();

    // 5. Team & Access Collaboration Page -> Honest Local Adapter status
    await page.getByRole('link', { name: /Team & Access/i }).first().click();
    await expect(page).toHaveURL(/\/app\/team/);
    await expect(page.getByText(/Local Preview Adapter/i)).toBeVisible();
  });
});
