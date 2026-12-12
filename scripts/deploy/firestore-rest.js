// Reading Firestore at deploy, for the steps that need uploaded games, brackets or lineups.
// Firestore REST: every document of a collection under scrimLeague/data, as plain values.
const BASE = "https://firestore.googleapis.com/v1/projects/pistachio-kitchen/databases/(default)/documents/scrimLeague/data";
const plain = (v) => {
  if (!v || typeof v !== "object") return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return new Date(v.timestampValue);
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values ?? []).map(plain);
  if ("mapValue" in v) return fields(v.mapValue.fields);
  return null;
};
const fields = (f) => Object.fromEntries(Object.entries(f ?? {}).map(([k, v]) => [k, plain(v)]));
export async function listAll(collectionId) {
  const docs = [];
  let token = "";
  do {
    const r = await fetch(`${BASE}/${collectionId}?pageSize=300${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`);
    if (!r.ok) throw new Error(`${collectionId}: ${r.status}`);
    const j = await r.json();
    for (const d of j.documents ?? []) docs.push({ id: d.name.split("/").pop(), ...fields(d.fields) });
    token = j.nextPageToken ?? "";
  } while (token);
  return docs;
}
