import assert from 'node:assert/strict';
import { ADMIN_FEATURES, type AdminFeature } from '../src/shared/adminFeatures';
import { ADMINISTRATION_GROUPS } from '../studio/src/navigationConfig';

/** Exercise each frontend's actual navigation; never substitute an obsolete Studio sidebar. */
export async function waitForAdminWorkspace(page: any) {
  await page.locator('.pp-admin-workspace').waitFor({ state: 'visible', timeout: 60000 });
}
export async function openAdminFeature(page: any, id: AdminFeature) {
  const feature = ADMIN_FEATURES.find(item => item.id === id)!;
  if (!(await page.locator('.studio-app').count())) {
    const item = page.locator('#admin-navigation').getByRole('button', { name: feature.label, exact: true });
    await item.click();
    return item;
  }
  const desktop = page.viewportSize().width >= 1024;
  if (ADMINISTRATION_GROUPS.some(group => group.entries.some(entry => entry.id === id))) {
    if (desktop) {
      const item = page.locator(`.studio-sidebar .administration-navigation a[href="#/admin/${id}"]`);
      await item.click();
      await waitForAdminWorkspace(page);
      return item;
    }
    await page.locator('.drawer-trigger').click();
    const drawer = page.locator('#studio-admin-drawer');
    const item = drawer.locator(`a[href="#/admin/${id}"]`);
    await item.click();
    await drawer.waitFor({ state: 'hidden' });
    await waitForAdminWorkspace(page);
    return item;
  }
  const workspace = page.locator(`${desktop ? '.studio-sidebar' : '.studio-bottom'} .nav-items a[href="#/workspace"]`);
  await workspace.click();
  const professional = ['astrology', 'knowledge', 'research'].includes(id);
  await page.getByRole('tab', { name: professional ? 'Professional tools' : 'Practice', exact: true }).click();
  await page.locator(`.workspace-tools a[href="#/admin/${id}"]`).click();
  await waitForAdminWorkspace(page);
  return workspace;
}
export async function assertStudioLocation(page: any, id: AdminFeature) {
  await page.waitForURL(`**#/admin/${id}`);
  assert.equal(new URL(page.url()).hash, `#/admin/${id}`);
}
