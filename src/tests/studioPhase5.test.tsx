import { test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StudioNavigation } from "../../studio/src/Navigation";
import { safeBuildId } from "../../studio/src/version";
import { AccountMenu } from "../../studio/src/AccountMenu";

test("mobile navigation has precisely the five approved destinations in order", () => {
  const html = renderToStaticMarkup(<StudioNavigation active="home" />);
  assert.deepEqual(
    [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]),
    ["#/home", "#/bookings", "#/messages", "#/workspace"],
  );
  assert.match(html, /<span>Admin<\/span>/);
  assert.equal((html.match(/aria-current="page"/g) || []).length, 1);
});
test("Settings never highlights an unrelated mobile destination and remains in desktop navigation", () => {
  assert.doesNotMatch(
    renderToStaticMarkup(<StudioNavigation active="settings" />),
    /aria-current/,
  );
  const desktop = renderToStaticMarkup(
    <StudioNavigation active="settings" desktop />,
  );
  assert.match(desktop, /href="#\/settings" aria-current="page"/);
});
test("profile disclosure begins closed with no account details exposed", () => {
  const html = renderToStaticMarkup(
    <AccountMenu
      user={{
        uid: "synthetic",
        name: "Synthetic Admin",
        email: "synthetic@example.test",
      }}
      onSignOut={async () => {}}
    />,
  );
  assert.match(html, /aria-expanded="false"/);
  assert.doesNotMatch(html, /synthetic@example.test|Account information|href=/);
});
test("public build identifier rejects credential-like, markup, whitespace and excessive input", () => {
  for (const value of [
    undefined,
    "",
    "<script>",
    "secret/token",
    "token=value",
    "a".repeat(49),
    "release\nkey",
  ])
    assert.equal(safeBuildId(value), "unversioned");
  assert.equal(safeBuildId("release-a96f5e3.1"), "release-a96f5e3.1");
});
