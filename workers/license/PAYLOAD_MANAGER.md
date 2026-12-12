# Two-version payload manager

## Scope

This design applies only to Worker `dg`, R2 bucket `dynamon-mods`, KV namespace `DG`, and the Royal Void payload uploader. It does not change the Supabase schema or existing client payload wire format.

## Production R2 layout

The published payload namespace is strictly:

- `payload-X.Y.Z.json` — at most two objects.
- `payload_manifest.json` — one metadata object, not counted as a payload.

The legacy `active_payload` object remains readable until a versioned upload commits. The upload flow backs it up and removes it as part of the first successful versioned publication.

## Coordination and durable recovery

A single named SQLite-backed Durable Object (`payload-manager`) serializes admin uploads. It stores a durable upload journal and base64-encoded 192 KiB chunks for the candidate and backups. This avoids the SQLite 8 MiB per-row limit and keeps recovery data separate from the published R2 payload keys.

Phases:

1. `staging`: no production R2 mutation has started. A stale staging record can be discarded safely.
2. `ready`: candidate and every affected production object are backed up; production is still unchanged.
3. `mutating`: R2 keys may have changed. Recovery restores target, removed, legacy, and manifest backups.
4. `committed`: read-back, hash, manifest and inventory checks passed. Recovery only releases the completed journal.

The Worker exposes authenticated `POST /admin/recover-payload`. It refuses to recover a recently touched upload (10-minute lease window) so it cannot race an active request. After a runtime interruption, rerun the Termux uploader after the lease expires; it invokes recovery before starting a new upload.

## Commit order and failure semantics

The upload validates the candidate, stages it, backs up all affected objects, removes the object that will leave the two-version set, writes the new versioned object, reads it back and verifies SHA-256/size/metadata, then writes the manifest last. It verifies the final inventory before marking the journal committed.

R2 operations are individually strongly consistent, but this sequence is not a multi-object transaction. During the mutation window, a reader may briefly observe the old manifest while the previous object has been removed. If the request fails or the Worker restarts, the durable journal enables compensating rollback. A rollback can itself fail; in that case the journal and lock remain, and the authenticated recovery endpoint can retry. No system can honestly guarantee atomic multi-object publication on R2.

The hard limit applies to published versioned payload keys. Candidate and backups are stored in Durable Object storage, not in the production R2 bucket. At no point does the upload create a third `payload-X.Y.Z.json` object.

## Version policy

The manager retains the two numerically highest accepted X.Y.Z versions. A version below both retained versions is rejected. A version between latest and previous is accepted as PREVIOUS (for example, 1.13.69 after 1.13.70 and 1.13.68). Re-uploading either retained version replaces that version's payload without adding a slot.

## Compatibility

- `GET /payload` defaults to latest.
- `GET /payload?slot=previous` returns previous.
- `GET /payload?version=X.Y.Z` returns that retained version; malformed versions return HTTP 400.
- Existing `client=3` and `client=4` response shapes are unchanged.
- Existing legacy `active_payload`, `ct:`, `key:`, and KV fallback reads remain available until a successful versioned upload completes.
- `/admin/list` reports manifest and R2 inventory consistency.
- Admin recovery is authenticated with the existing `X-Admin` secret.

## Limits

Durable Object SQLite rows are limited to 8 MiB. Staged bytes are chunked into 192 KiB source chunks and stored as base64 strings well below that limit. The existing Worker limits combined serialized legacy/split payload size to 10,000,000 bytes. A single global Durable Object is intentional because payload publication is a low-frequency singleton operation, not a high-throughput per-user workload.
