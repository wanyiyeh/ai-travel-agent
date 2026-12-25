// PLAN-014 (#549): the vectors of one knowledge file (or, later, a place
// file), made by one embedder. Kept apart from the text so a new embedder
// needs only a new index. The index names the file version and embedder it
// was built from, and a reader refuses any other: mixing an old index with
// new text would quote the wrong piece. Where indexes are stored (R2 like
// the place files, or pgvector) waits for #546's ADR; this is only the format.

import { brotliCompressSync, brotliDecompressSync, constants } from "zlib";

import { z } from "zod";

export const VECTOR_INDEX_FORMAT = 1;

const sourceSchema = z.object({
  kind: z.enum(["knowledge", "places"]),
  country: z.string().regex(/^[a-z]{2}$/),
  version: z.string().min(1),
});
export type IndexSource = z.infer<typeof sourceSchema>;

const indexFileSchema = z.object({
  format: z.literal(VECTOR_INDEX_FORMAT),
  embedder: z.string().min(1),
  dims: z.number().int().positive(),
  source: sourceSchema,
  ids: z.array(z.string().min(1)),
  /** Float32, little-endian, ids.length × dims, base64. */
  vectors: z.string(),
});

export interface VectorIndex {
  embedder: string;
  dims: number;
  source: IndexSource;
  ids: string[];
  /** Row i is the unit vector of ids[i]. */
  matrix: Float32Array;
}

export class IndexMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IndexMismatchError";
  }
}

export function indexFileName(source: IndexSource, embedder: string): string {
  const prefix = source.kind === "knowledge" ? "kb" : "places";
  return `${prefix}-${source.country}-${source.version}.${embedder}.vec.br`;
}

export function buildVectorIndex(
  embedder: string,
  source: IndexSource,
  rows: readonly { id: string; vector: Float32Array }[],
): VectorIndex {
  const dims = rows[0]?.vector.length ?? 0;
  if (!dims) throw new Error("An index needs at least one vector");
  const matrix = new Float32Array(rows.length * dims);
  rows.forEach(({ vector }, i) => {
    if (vector.length !== dims) throw new Error("Vectors differ in size");
    matrix.set(vector, i * dims);
  });
  return { embedder, dims, source, ids: rows.map((r) => r.id), matrix };
}

export function vectorAt(index: VectorIndex, row: number): Float32Array {
  return index.matrix.subarray(row * index.dims, (row + 1) * index.dims);
}

export function encodeVectorIndex(index: VectorIndex): Buffer {
  const bytes = Buffer.alloc(index.matrix.length * 4);
  index.matrix.forEach((v, i) => bytes.writeFloatLE(v, i * 4));
  const file = indexFileSchema.parse({
    format: VECTOR_INDEX_FORMAT,
    embedder: index.embedder,
    dims: index.dims,
    source: index.source,
    ids: index.ids,
    vectors: bytes.toString("base64"),
  });
  return brotliCompressSync(Buffer.from(JSON.stringify(file)), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
  });
}

export function decodeVectorIndex(data: Buffer): VectorIndex {
  const file = indexFileSchema.parse(
    JSON.parse(brotliDecompressSync(data).toString("utf8")),
  );
  const bytes = Buffer.from(file.vectors, "base64");
  if (bytes.length !== file.ids.length * file.dims * 4)
    throw new Error("Index vectors don't match its ids and size");
  const matrix = new Float32Array(file.ids.length * file.dims);
  for (let i = 0; i < matrix.length; i++) matrix[i] = bytes.readFloatLE(i * 4);
  return {
    embedder: file.embedder,
    dims: file.dims,
    source: file.source,
    ids: file.ids,
    matrix,
  };
}

/** Throws unless the index was built from this source by this embedder. */
export function assertIndexMatches(
  index: VectorIndex,
  expected: { embedder: string; source: IndexSource },
): void {
  if (index.embedder !== expected.embedder)
    throw new IndexMismatchError(
      `Index built by ${index.embedder}, not ${expected.embedder}`,
    );
  const a = index.source;
  const b = expected.source;
  if (a.kind !== b.kind || a.country !== b.country || a.version !== b.version)
    throw new IndexMismatchError(
      `Index built from ${a.kind} ${a.country} ${a.version}, not ${b.version}`,
    );
}
