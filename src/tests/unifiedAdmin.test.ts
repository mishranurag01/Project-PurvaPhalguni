import { test } from "node:test";
import assert from "node:assert/strict";
import { AdminSync } from "../services/adminSync";
import {
  ADMIN_RESOURCES,
  validAdminResource,
  type AdminState,
  type AdminResource,
} from "../shared/adminResources";
import { ADMIN_FEATURES } from "../shared/adminFeatures";
import { requireSharedProject } from "../../studio/config";
import { readFileSync } from "node:fs";
const tick = () => new Promise((resolve) => setImmediate(resolve));
const state = (): AdminState =>
  Object.fromEntries(
    ADMIN_RESOURCES.map((key) => [
      key,
      {
        value: key === "settings" ? { brandName: "Original" } : [],
        version: "initial",
      },
    ]),
  ) as AdminState;
test("both shells expose the complete single feature registry through the same workspace", () => {
  assert.deepEqual(
    ADMIN_FEATURES.map((f) => f.id).sort(),
    [
      "dashboard",
      "bookings",
      "studio",
      "clients",
      "services",
      "payments",
      "affiliates",
      "content",
      "reviews",
      "astrology",
      "knowledge",
      "research",
      "audit",
      "settings",
    ].sort(),
  );
  for (const path of [
    "src/components/admin/WebsiteAdmin.tsx",
    "studio/src/App.tsx",
  ])
    assert.match(readFileSync(path, "utf8"), /UnifiedAdminWorkspace/);
  const portal = readFileSync("src/components/admin/AdminPortal.tsx", "utf8");
  for (const feature of ADMIN_FEATURES)
    assert.match(portal, new RegExp(`activeTab === '${feature.id}'`));
  assert.match(portal, /ADMIN_FEATURES\.filter/);
  const website = readFileSync('src/App.tsx', 'utf8');
  const adminRoute = website.slice(website.indexOf("{currentRoute === '/admin'"), website.indexOf('{/* Fixed bottom-corner'));
  assert.match(adminRoute, /<AdminPortal/);
  assert.doesNotMatch(adminRoute, /currentUser\.role/); // Shared backend gate is the authority in both shells.
});
test("two interface sessions observe one central record and reject stale concurrent edits", async () => {
  let central = state();
  const views: Record<string, any>[] = [{}, {}];
  const failures: string[] = [];
  const transport = async (key: AdminResource, record: any) => {
    if (central[key].version !== record.version) throw Error("Conflict");
    const result = {
      value: structuredClone(record.value),
      version: record.version + "+",
    };
    central[key] = result;
    return result;
  };
  const sessions = views.map(
    (view) =>
      new AdminSync(
        central,
        transport,
        (key, value) => {
          view[key] = value;
        },
        (text, failed) => {
          if (failed) failures.push(text);
        },
      ),
  );
  sessions[0].write("settings", { brandName: "Website edit" });
  await tick();
  sessions[1].refresh(central);
  assert.equal(views[1].settings.brandName, "Website edit");
  sessions[1].write("settings", { brandName: "Studio edit" });
  await tick();
  sessions[0].refresh(central);
  assert.equal(views[0].settings.brandName, "Studio edit");
  sessions[0].write("settings", { brandName: "Winner" });
  await tick();
  sessions[1].write("settings", { brandName: "Stale" });
  await tick();
  assert.equal(central.settings.value.brandName, "Winner");
  assert.match(failures[0], /Conflict.*discarded/);
});
test("queued writes use returned versions; pending refresh cannot overwrite drafts", async () => {
  const initial = state();
  const saved: any[] = [];
  let finish!: () => void;
  const wait = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const sync = new AdminSync(
    initial,
    async (key, record) => {
      saved.push(record);
      if (saved.length === 1) await wait;
      return { value: record.value, version: "v" + saved.length };
    },
    () => {},
    () => {},
  );
  sync.write("settings", { brandName: "First" });
  sync.write("settings", { brandName: "Second" });
  sync.refresh(state());
  finish();
  await tick();
  assert.deepEqual(
    saved.map((s) => s.version),
    ["initial", "v1"],
  );
  assert.equal(saved[1].value.brandName, "Second");
});
test("failed writes roll back confirmed state and lock further writes; logout ignores late results", async () => {
  const applied: any = {};
  const sync = new AdminSync(
    state(),
    async () => {
      throw Error("Offline");
    },
    (key, value) => {
      applied[key] = value;
    },
    () => {},
  );
  sync.write("settings", { brandName: "Unsaved" });
  await tick();
  assert.equal(applied.settings.brandName, "Original");
  assert.throws(() => sync.write("settings", {}), /closed/);
  let finish!: (data: any) => void;
  let statuses = 0;
  const late = new AdminSync(
    state(),
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
    () => {},
    () => {
      statuses++;
    },
  );
  late.write("settings", {});
  late.stop();
  const before = statuses;
  finish({ value: {}, version: "late" });
  await tick();
  assert.equal(statuses, before);
});
test("resource validation rejects credentials, unsafe money, malformed records and medical claims", () => {
  assert.equal(validAdminResource("settings", { brandName: "Name" }), false);
  for (const value of [
    { passwordHash: "secret" },
    { key: Infinity },
    { key: "a".repeat(30001) },
  ])
    assert.equal(validAdminResource("settings", value), false);
  assert.equal(
    validAdminResource("reviews", [
      { id: "review", isApproved: true, hasMedicalClaims: true },
    ]),
    false,
  );
  assert.equal(
    validAdminResource("payouts", [
      { id: "payout", amount: -1, referenceId: "bank" },
    ]),
    false,
  );
  assert.equal(validAdminResource("services", []), false);
  assert.throws(
    () => requireSharedProject({ projectId: "other" }, "website"),
    /website Firebase project/,
  );
  requireSharedProject({ projectId: "website" }, "website");
});

test("explicit draft revision survives background refresh and rejects overwrite; save completion is awaitable", async () => {
  const initial = state();
  const draftVersion = initial.settings.version;
  const remote = state();
  remote.settings = {
    value: { brandName: "Other administrator" },
    version: "new",
  };
  const sync = new AdminSync(
    initial,
    async (key, record) => {
      if (record.version !== remote[key].version) throw Error("Draft conflict");
      return record;
    },
    () => {},
    () => {},
  );
  sync.refresh(remote);
  assert.equal(sync.getVersion("settings"), "new");
  sync.write("settings", { brandName: "Old draft" }, draftVersion);
  await assert.rejects(sync.whenIdle(), /Draft conflict/);
});

test("shared validators accept existing defaults and reject malformed catalog tiers and missing content", async () => {
  const { DEMO_SERVICES, DEMO_SETTINGS } = await import("../services/demoData");
  assert.equal(validAdminResource("settings", DEMO_SETTINGS), true);
  assert.equal(validAdminResource("services", DEMO_SERVICES), true);
  for (const patch of [
    { discounted: -1 },
    { original: "799" },
    { activeTier: "unknown" },
    { unexpectedNestedField: "forged" },
  ]) {
    const services = structuredClone(DEMO_SERVICES);
    Object.assign(services[0].visionPricing!, patch);
    assert.equal(validAdminResource("services", services), false);
  }
  assert.equal(
    validAdminResource("settings", {
      ...DEMO_SETTINGS,
      contactPhone: "x".repeat(41),
    }),
    false,
  );
});

test('failed central writes retain recovery drafts without publishing or persisting them', async () => {
  const sync = new AdminSync(state(), async () => { throw Error('Conflict'); }, () => {}, () => {});
  sync.write('settings', { brandName: 'Recover me' }, 'initial');
  await assert.rejects(sync.whenIdle(), /Conflict/);
  assert.deepEqual(sync.getRecoveryDrafts(), [{ key: 'settings', value: { brandName: 'Recover me' }, expectedVersion: 'initial' }]);
  const copy = sync.getRecoveryDrafts();
  (copy[0].value as any).brandName = 'Mutated copy';
  assert.equal((sync.getRecoveryDrafts()[0].value as any).brandName, 'Recover me');
  sync.stop();
  assert.deepEqual(sync.getRecoveryDrafts(), []);
});

test('future theme selections isolate application preferences from shared branding', async () => {
  const { themeForApplication } = await import('../shared/adminThemes');
  const config = { schemaVersion: 1 as const, globalBrand: { accent: '#e3c27f' }, website: { themeId: 'celestial', version: 1 }, studio: { templateId: 'compact', version: 2 } };
  assert.deepEqual(themeForApplication(config, 'website').selection, config.website);
  config.studio.templateId = 'future-template';
  assert.deepEqual(themeForApplication(config, 'website').selection, { themeId: 'celestial', version: 1 });
  assert.equal(themeForApplication(config, 'studio').brand.accent, '#e3c27f');
});


test('preview projects are explicit and isolated from production and demo', async () => {
  const { previewFirebaseConfig } = await import('../../studio/config');
  const config = { apiKey: 'public', appId: 'preview-app', projectId: 'approved-staging' };
  assert.equal(previewFirebaseConfig(undefined, undefined, 'production-project'), null);
  assert.throws(() => previewFirebaseConfig('production', JSON.stringify(config), 'production-project'), /only be used in preview/);
  assert.throws(() => previewFirebaseConfig('preview', undefined, 'production-project'), /configuration is required/);
  for (const projectId of ['production-project', 'demo-preview']) assert.throws(() => previewFirebaseConfig('preview', JSON.stringify({ ...config, projectId }), 'production-project'), /separate, non-demo/);
  assert.equal(previewFirebaseConfig('preview', JSON.stringify(config), 'production-project')?.projectId, 'approved-staging');
});
