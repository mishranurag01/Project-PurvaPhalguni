import { once } from "node:events";
import { encodeDocument } from "./format.mjs";

const MAX_DEPTH = 100;

async function writeLine(stream, record) {
  if (!stream.write(`${JSON.stringify(record)}\\n`)) {
    await once(stream, "drain");
  }
}

async function exportCollection(collection, output, stats, visited, depth = 0) {
  if (depth > MAX_DEPTH) {
    throw new Error(`Maximum collection depth exceeded: ${collection.path}`);
  }

  if (visited.has(collection.path)) return;
  visited.add(collection.path);
  stats.collections++;

  const refs = await collection.listDocuments();
  for (const ref of refs) {
    const snapshot = await ref.get();
    if (snapshot.exists) {
      await writeLine(output, {
        kind: "document",
        path: ref.path,
        collection: collection.path,
        ...encodeDocument(snapshot.data()),
      });
      stats.documents++;
    } else {
      await writeLine(output, {
        kind: "missing-parent",
        path: ref.path,
        collection: collection.path,
      });
      stats.missingParents++;
    }

    for (const child of await ref.listCollections()) {
      await exportCollection(child, output, stats, visited, depth + 1);
    }
  }
}

export async function exportFirestore(db, output) {
  const stats = { collections: 0, documents: 0, missingParents: 0 };
  const visited = new Set();
  for (const collection of await db.listCollections()) {
    await exportCollection(collection, output, stats, visited);
  }
  return stats;
}
