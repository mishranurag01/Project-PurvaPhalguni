import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveAppRoute } from "../shared/appRoutes";
test("existing Ayurveda and Ram Shalaka routes survive direct/reload/history resolution", () => {
  for (const route of [
    "/ayurveda/kapha",
    "/ayurveda/pitta",
    "/ayurveda/vata",
    "/ram-shalaka",
  ]) {
    assert.equal(resolveAppRoute(route), route);
    assert.equal(resolveAppRoute(route + "/"), route);
    assert.equal(
      resolveAppRoute(
        "/Project-PurvaPhalguni" + route,
        "/Project-PurvaPhalguni/",
      ),
      route,
    );
  }
  assert.equal(resolveAppRoute("/ayurveda/unknown"), "/");
  assert.equal(
    resolveAppRoute(
      "/Project-PurvaPhalguni-wrong/ayurveda/vata",
      "/Project-PurvaPhalguni/",
    ),
    "/",
  );
  for (const [route, expected] of [
    ["/admin", "/admin"],
    ["/client", "/client"],
    ["/affiliate", "/affiliate"],
    ["/affiliated", "/affiliate"],
    ["/login", "/login"],
    ["/policy/privacy", "/policy"],
    ["/", "/"],
  ])
    assert.equal(resolveAppRoute(route), expected);
});
