import { DurableObject } from "cloudflare:workers";

const MAX_CHUNK_CHARS = 400_000;

export class PayloadUploadCoordinator extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS payload_upload_lock (
          singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
          upload_id TEXT NOT NULL,
          phase TEXT NOT NULL,
          metadata TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        )
      `);
      ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS payload_upload_chunks (
          upload_id TEXT NOT NULL,
          kind TEXT NOT NULL,
          chunk_index INTEGER NOT NULL,
          data TEXT NOT NULL,
          PRIMARY KEY (upload_id, kind, chunk_index)
        )
      `);
    });
  }

  getStatus() {
    const row = this.ctx.storage.sql.exec(
      "SELECT upload_id, phase, metadata, updated_at FROM payload_upload_lock WHERE singleton = 1"
    ).toArray()[0];
    if (!row) return null;
    return {
      uploadId: row.upload_id,
      phase: row.phase,
      metadata: JSON.parse(row.metadata),
      updatedAt: row.updated_at,
    };
  }

  begin(uploadId, metadata) {
    const current = this.getStatus();
    if (current) return { ok: false, activeUploadId: current.uploadId, phase: current.phase, updatedAt: current.updatedAt };
    this.ctx.storage.sql.exec(
      "INSERT INTO payload_upload_lock (singleton, upload_id, phase, metadata, updated_at) VALUES (1, ?, 'staging', ?, ?)",
      uploadId, JSON.stringify(metadata || {}), Date.now()
    );
    return { ok: true };
  }

  touch(uploadId) {
    const result = this.ctx.storage.sql.exec(
      "UPDATE payload_upload_lock SET updated_at = ? WHERE singleton = 1 AND upload_id = ?",
      Date.now(), uploadId
    );
    return result.rowsWritten === 1;
  }

  update(uploadId, phase, metadata) {
    const result = this.ctx.storage.sql.exec(
      "UPDATE payload_upload_lock SET phase = ?, metadata = ?, updated_at = ? WHERE singleton = 1 AND upload_id = ?",
      phase, JSON.stringify(metadata || {}), Date.now(), uploadId
    );
    return result.rowsWritten === 1;
  }

  putChunk(uploadId, kind, index, data) {
    if (!/^[a-z][a-z0-9_-]{0,31}$/.test(kind) ||
        !Number.isSafeInteger(index) || index < 0 ||
        typeof data !== "string" || data.length > MAX_CHUNK_CHARS)
      throw new Error("Invalid recovery chunk");
    const active = this.getStatus();
    if (!active || active.uploadId !== uploadId) throw new Error("Upload lock not owned");
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO payload_upload_chunks (upload_id, kind, chunk_index, data) VALUES (?, ?, ?, ?)",
      uploadId, kind, index, data
    );
    this.touch(uploadId);
    return true;
  }

  getChunk(uploadId, kind, index) {
    const row = this.ctx.storage.sql.exec(
      "SELECT data FROM payload_upload_chunks WHERE upload_id = ? AND kind = ? AND chunk_index = ?",
      uploadId, kind, index
    ).toArray()[0];
    return row ? row.data : null;
  }

  release(uploadId) {
    const active = this.getStatus();
    if (!active || active.uploadId !== uploadId) return false;
    this.ctx.storage.sql.exec("DELETE FROM payload_upload_chunks WHERE upload_id = ?", uploadId);
    this.ctx.storage.sql.exec("DELETE FROM payload_upload_lock WHERE singleton = 1 AND upload_id = ?", uploadId);
    return true;
  }
}
