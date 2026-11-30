import {
  DocumentReference,
  FieldValue,
  GeoPoint,
  Timestamp,
} from "firebase-admin/firestore";

const FORMAT_VERSION = 1;

function encodeNumber(value) {
  if (Number.isNaN(value)) return ["number", "NaN"];
  if (value === Infinity) return ["number", "Infinity"];
  if (value === -Infinity) return ["number", "-Infinity"];
  if (Object.is(value, -0)) return ["number", "-0"];
  return ["value", value];
}

export function encode(value, depth = 0) {
  if (depth > 100) {
    throw new Error("Maximum serialization depth exceeded.");
  }

  if (value === null) return ["value", null];

  if (typeof value === "string" || typeof value === "boolean") {
    return ["value", value];
  }

  if (typeof value === "number") return encodeNumber(value);

  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) {
      throw new Error("Invalid Date encountered.");
    }
    return ["date", value.toISOString()];
  }

  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return ["bytes", Buffer.from(value).toString("base64")];
  }

  if (
    value &&
    typeof value.toArray === "function" &&
    value.constructor?.name === "VectorValue"
  ) {
    const values = value.toArray();

    if (
      !Array.isArray(values) ||
      !values.every((item) => typeof item === "number" && Number.isFinite(item))
    ) {
      throw new Error("Invalid Firestore vector value.");
    }

    return ["vector", values];
  }

  if (Array.isArray(value)) {
    return ["array", value.map((item) => encode(item, depth + 1))];
  }

  if (value instanceof Timestamp) {
    return ["timestamp", value.seconds, value.nanoseconds];
  }

  if (value instanceof GeoPoint) {
    return ["geopoint", value.latitude, value.longitude];
  }

  if (value instanceof DocumentReference) {
    return ["reference", value.path];
  }

  if (value && typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);

    if (prototype !== Object.prototype && prototype !== null) {
      throw new Error(
        `Unsupported Firestore value class: ${value.constructor?.name || "unknown"}`
      );
    }

    return [
      "map",
      Object.entries(value).map(([key, item]) => [
        key,
        encode(item, depth + 1),
      ]),
    ];
  }

  throw new Error(`Unsupported value type: ${typeof value}`);
}

export function decode(value, db, depth = 0) {
  if (depth > 100) {
    throw new Error("Maximum deserialization depth exceeded.");
  }

  if (!Array.isArray(value) || typeof value[0] !== "string") {
    throw new Error("Invalid encoded Firestore value.");
  }

  const [type, ...parts] = value;

  switch (type) {
    case "value": {
      if (parts.length !== 1) throw new Error("Invalid primitive value.");
      const item = parts[0];

      if (
        item !== null &&
        !["string", "boolean", "number"].includes(typeof item)
      ) {
        throw new Error("Invalid primitive payload.");
      }

      if (typeof item === "number" && !Number.isFinite(item)) {
        throw new Error("Non-finite number must use an explicit number tag.");
      }

      return item;
    }

    case "number": {
      if (parts.length !== 1) throw new Error("Invalid special number.");

      switch (parts[0]) {
        case "NaN": return NaN;
        case "Infinity": return Infinity;
        case "-Infinity": return -Infinity;
        case "-0": return -0;
        default: throw new Error("Unknown special number.");
      }
    }

    case "date": {
      if (parts.length !== 1 || typeof parts[0] !== "string") {
        throw new Error("Invalid date payload.");
      }

      const date = new Date(parts[0]);
      if (!Number.isFinite(date.getTime()) || date.toISOString() !== parts[0]) {
        throw new Error("Invalid ISO date.");
      }
      return date;
    }

    case "bytes": {
      if (parts.length !== 1 || typeof parts[0] !== "string") {
        throw new Error("Invalid binary payload.");
      }

      const base64 = parts[0];
      if (
        base64.length % 4 !== 0 ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)
      ) {
        throw new Error("Invalid base64 binary payload.");
      }

      return Buffer.from(base64, "base64");
    }

    case "array": {
      if (parts.length !== 1 || !Array.isArray(parts[0])) {
        throw new Error("Invalid array payload.");
      }
      return parts[0].map((item) => decode(item, db, depth + 1));
    }

    case "map": {
      if (parts.length !== 1 || !Array.isArray(parts[0])) {
        throw new Error("Invalid map payload.");
      }

      const result = {};

      for (const entry of parts[0]) {
        if (
          !Array.isArray(entry) ||
          entry.length !== 2 ||
          typeof entry[0] !== "string"
        ) {
          throw new Error("Invalid map entry.");
        }

        if (Object.hasOwn(result, entry[0])) {
          throw new Error(`Duplicate map key: ${entry[0]}`);
        }

        Object.defineProperty(result, entry[0], {
          value: decode(entry[1], db, depth + 1),
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }

      return result;
    }

    case "timestamp": {
      if (
        parts.length !== 2 ||
        !Number.isInteger(parts[0]) ||
        !Number.isInteger(parts[1]) ||
        parts[1] < 0 ||
        parts[1] >= 1_000_000_000
      ) {
        throw new Error("Invalid timestamp payload.");
      }

      return new Timestamp(parts[0], parts[1]);
    }

    case "geopoint": {
      if (
        parts.length !== 2 ||
        typeof parts[0] !== "number" ||
        typeof parts[1] !== "number" ||
        !Number.isFinite(parts[0]) ||
        !Number.isFinite(parts[1]) ||
        parts[0] < -90 ||
        parts[0] > 90 ||
        parts[1] < -180 ||
        parts[1] > 180
      ) {
        throw new Error("Invalid GeoPoint payload.");
      }

      return new GeoPoint(parts[0], parts[1]);
    }

    case "vector": {
      if (
        parts.length !== 1 ||
        !Array.isArray(parts[0]) ||
        !parts[0].every(
          (item) => typeof item === "number" && Number.isFinite(item)
        )
      ) {
        throw new Error("Invalid vector payload.");
      }

      return FieldValue.vector(parts[0]);
    }

    case "reference": {
      if (
        parts.length !== 1 ||
        typeof parts[0] !== "string" ||
        !parts[0].trim() ||
        parts[0].startsWith("/") ||
        parts[0].split("/").length % 2 !== 0
      ) {
        throw new Error("Invalid document reference path.");
      }

      if (!db || typeof db.doc !== "function") {
        throw new Error("Firestore instance required to decode references.");
      }

      return db.doc(parts[0]);
    }

    default:
      throw new Error(`Unknown serialized Firestore type: ${type}`);
  }
}

export function encodeDocument(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Firestore document data must be a map.");
  }

  return {
    formatVersion: FORMAT_VERSION,
    data: encode(data),
  };
}

export function decodeDocument(record, db) {
  if (
    !record ||
    record.formatVersion !== FORMAT_VERSION ||
    !Array.isArray(record.data)
  ) {
    throw new Error("Unsupported or invalid document format.");
  }

  const result = decode(record.data, db);

  if (!result || typeof result !== "object" || Array.isArray(result)) {
    throw new Error("Decoded document root is not a map.");
  }

  return result;
}
