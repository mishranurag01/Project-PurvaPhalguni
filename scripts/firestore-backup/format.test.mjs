import test, { after } from "node:test";
import assert from "node:assert/strict";
import { initializeApp } from "firebase-admin/app";
import {
  FieldValue,
  getFirestore,
  GeoPoint,
  Timestamp,
} from "firebase-admin/firestore";
import {
  encode,
  decode,
  encodeDocument,
  decodeDocument,
} from "./format.mjs";

const app = initializeApp({
  projectId: "demo-purvaphalguni",
}, "backup-format-tests");

const db = getFirestore(app);

after(async () => {
  await app.delete();
});

test("round-trips supported Firestore values", () => {
  const reference = db.doc("users/example");
  const original = {
    string: "PurvaPhalguni",
    boolean: true,
    nullValue: null,
    integer: 42,
    negativeZero: -0,
    nan: NaN,
    positiveInfinity: Infinity,
    negativeInfinity: -Infinity,
    date: new Date("2026-11-27T12:00:00.000Z"),
    timestamp: new Timestamp(1700000000, 123456789),
    geopoint: new GeoPoint(19.076, 72.8777),
    reference,
    buffer: Buffer.from([0, 1, 2, 127, 255]),
    typedArray: new Uint8Array([3, 4, 5]),
    vector: FieldValue.vector([0.25, -0.5, 0.75, 1.0]),
    nested: {
      array: [1, "two", null, { enabled: false }],
    },
  };

  const encoded = encodeDocument(original);
  const restored = decodeDocument(encoded, db);

  assert.equal(restored.string, original.string);
  assert.equal(restored.boolean, true);
  assert.equal(restored.nullValue, null);
  assert.equal(restored.integer, 42);
  assert.ok(Object.is(restored.negativeZero, -0));
  assert.ok(Number.isNaN(restored.nan));
  assert.equal(restored.positiveInfinity, Infinity);
  assert.equal(restored.negativeInfinity, -Infinity);
  assert.equal(restored.date.toISOString(), original.date.toISOString());
  assert.ok(restored.timestamp.isEqual(original.timestamp));
  assert.equal(restored.geopoint.latitude, original.geopoint.latitude);
  assert.equal(restored.geopoint.longitude, original.geopoint.longitude);
  assert.equal(restored.reference.path, reference.path);
  assert.deepEqual(restored.buffer, original.buffer);
  assert.deepEqual(restored.typedArray, Buffer.from(original.typedArray));
  assert.deepEqual(restored.nested, original.nested);
    assert.deepEqual(
    restored.vector.toArray(),
    original.vector.toArray()
  );
});

test("preserves special object keys without prototype mutation", () => {
  const source = {};
  Object.defineProperty(source, "__proto__", {
    value: "safe-value",
    enumerable: true,
  });
  source.constructor = "ordinary-data";

  const restored = decode(encode(source), db);

  assert.equal(Object.hasOwn(restored, "__proto__"), true);
  assert.equal(restored.__proto__, "safe-value");
  assert.equal(restored.constructor, "ordinary-data");
  assert.equal(Object.getPrototypeOf(restored), Object.prototype);
});

test("rejects unsupported JavaScript values", () => {
  assert.throws(() => encode(undefined), /Unsupported value type/);
  assert.throws(() => encode(() => {}), /Unsupported value type/);
  assert.throws(() => encode(new Map()), /Unsupported Firestore value class/);
  assert.throws(() => encode(new Date("invalid")), /Invalid Date/);
});

test("rejects malformed serialized values", () => {
  assert.throws(() => decode(["unknown", 1], db), /Unknown serialized/);
  assert.throws(() => decode(["number", "not-a-number"], db), /Unknown special number/);
  assert.throws(() => decode(["bytes", "not base64!"], db), /Invalid base64/);
  assert.throws(() => decode(["timestamp", 1, 1000000000], db), /Invalid timestamp/);
  assert.throws(() => decode(["geopoint", 91, 0], db), /Invalid GeoPoint/);
  assert.throws(() => decode(["reference", "users"], db), /Invalid document reference/);
});

test("rejects duplicate map keys", () => {
  assert.throws(
    () => decode(["map", [["a", ["value", 1]], ["a", ["value", 2]]]], db),
    /Duplicate map key/
  );
});

test("rejects unsupported document format versions", () => {
  assert.throws(
    () => decodeDocument({ formatVersion: 999, data: ["map", []] }, db),
    /Unsupported or invalid document format/
  );
});

test("rejects a non-map document root", () => {
  assert.throws(
    () => encodeDocument([1, 2, 3]),
    /document data must be a map/
  );
});

test("rejects malformed vector values", () => {
  assert.throws(
    () => decode(["vector", ["not-a-number"]], db),
    /Invalid vector payload/
  );
});
