# Royal Void payload uploader (Termux)

This uploader sends the existing unified `DG-ACTIVE-PAYLOAD-1` JSON format to the `dg` Worker. It prompts for the game version on every run and does not save the admin key.

## Install

```sh
pkg update
pkg install python -y
```

## Run

```sh
python rv-payload.py
```

Enter the game version, then the path to the unified payload JSON file. The uploader first asks the Worker to recover an abandoned upload, then submits the new payload and prints the verified LATEST/PREVIOUS result.

Optional environment variables:

- `DG_WORKER_URL`: override the Worker URL (HTTPS required).
- `DG_ADMIN_KEY`: provide the admin key through your protected Termux environment. If unset, the uploader prompts with hidden input.

Do not put admin keys in this directory, command history, or Git.

## Payload input

The file must contain the existing unified format with `format: "DG-ACTIVE-PAYLOAD-1"`, a build ID, and both `variants.legacy` and `variants.split`. The Worker performs authoritative cryptographic and schema validation.

The script does not build APKs, sign payloads, or generate encryption keys.
