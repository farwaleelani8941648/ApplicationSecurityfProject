# End-to-end encryption

FolderSecure encrypts medical files **in the browser** before upload and decrypts them only in the
browser after download. The server stores ciphertext blobs and encrypted metadata, plus
per-device-wrapped keys — it can never derive plaintext. This document describes exactly what is
and isn't encrypted, the key hierarchy, and where keys live.

Primary sources: [client/src/crypto/file.ts](../../client/src/crypto/file.ts),
[client/src/crypto/jwk.ts](../../client/src/crypto/jwk.ts),
[client/src/crypto/prf.ts](../../client/src/crypto/prf.ts),
[record.handlers.ts](../../server/src/handlers/record.handlers.ts),
[crypto-validation.ts](../../server/src/utils/crypto-validation.ts).

---

## 1. What is and isn't end-to-end encrypted

| Data | Encrypted E2E? | How |
|------|----------------|-----|
| File **content** | ✅ | AES-256-GCM under the record DEK ([encryptFileForUpload](../../client/src/crypto/file.ts#L170-L208)) |
| File **name** | ✅ | AES-256-GCM under the DEK (`encryptText`) |
| File **metadata** (examination date, MIME, size, mtime) | ✅ | AES-256-GCM under the DEK |
| The **DEK** itself | ✅ (wrapped) | RSA-OAEP-2048 to each authorised device's public key (`encrypted_dek`) |
| Device **private keys** (RSA, ECDSA) | ✅ at rest | AES-256-GCM under a WebAuthn-PRF-derived key, stored as ciphertext in `webauthn_credentials` |
| File **integrity** fields: `iv`, `contentHash` (SHA-256 of ciphertext), `cipherVersion`, `sizeBytes`, ECDSA `signature` | ❌ (cleartext) | Needed by the server to validate/route; reveal nothing about plaintext |
| `Record`/`Files`/`Device` row IDs, timestamps, ownership graph | ❌ | Relational metadata the server must operate on |
| Audit log fields | ❌ | Deliberately readable; encrypted material is excluded ([hmac-logging.md](hmac-logging.md)) |

So the server sees: *who* owns *which* record, *when* files were added, their ciphertext size and
hash, and which devices can decrypt — but never file contents, names, or descriptive metadata.

---

## 2. Key hierarchy

```
WebAuthn authenticator (per device)
        │  PRF extension eval(prfSalt)  → 32-byte secret
        ▼  HKDF-SHA256 (salt=zero32, info="prf-aes-encryption-v1")
   AES-256-GCM  WRAP KEY  (non-extractable, in memory)
        │  wraps / unwraps
        ▼
Device key pair (generated client-side, stored ENCRYPTED on server):
   • RSA-OAEP-2048   (key transport)   → public JWK stored cleartext, private JWK AES-GCM-encrypted
   • ECDSA P-256     (file signing)    → public JWK stored cleartext, private JWK AES-GCM-encrypted
        │
        │  RSA-OAEP wraps the DEK per device → permissions_access.encrypted_dek (256 bytes)
        ▼
Record DEK  (AES-256-GCM, 32 bytes, generated client-side per record)
        │  encrypts
        ▼
File content + file name + file metadata
```

- **PRF → wrap key:** [deriveKeyFromPrf](../../client/src/crypto/prf.ts) imports the 32-byte PRF
  output as HKDF material and derives a non-extractable AES-256-GCM key. The PRF salt is generated
  by the server per credential and stored in `webauthn_credentials.prf_salt`.
- **Device keys:** generated in [generateCryptoMaterial](../../client/src/crypto/jwk.ts#L24-L62)
  (`RSA-OAEP` 2048/SHA-256 and `ECDSA` P-256). Private JWKs are AES-GCM-encrypted with the wrap key
  before they ever leave the browser; the server persists only the ciphertext
  (`encrypted_rsa_private_key`, `encrypted_signing_key`).
- **Record DEK:** a random 32-byte AES-256-GCM key created in the browser
  ([generateWrappedRecordDek](../../client/src/crypto/file.ts#L24-L46)); the raw bytes are zeroised
  (`rawDek.fill(0)`) after use.

---

## 3. "Key exchange" model

There is **no interactive key-agreement** (no ECDH/X3DH). Distribution is **wrap-to-public-key**:

- When a patient creates a record, the DEK is wrapped (RSA-OAEP) to the **creating device's** RSA
  public key and stored as `permissions_access.encrypted_dek`
  ([createRecordHandler](../../server/src/handlers/record.handlers.ts#L468-L534)).
- Adding another of the patient's own devices: the patient unwraps the DEK on a trusted device and
  re-wraps it to the new device's public key
  ([syncRecordDeviceAccessHandler](../../server/src/handlers/record.handlers.ts#L884-L1054)).
- Sharing with a doctor: the patient fetches the doctor's active device public keys
  (`getDoctorShareTargetHandler`), wraps the DEK to **every** active doctor device, and posts the
  per-device map. The server enforces that the supplied set covers **exactly all** active doctor
  devices ([validateDeviceAccessCoverage](../../server/src/handlers/sharing.handlers.ts#L302-L330)).

The server validates every wrapped DEK is exactly **256 bytes** (RSA-2048 ciphertext) before
storing it ([isValidEncryptedDekCiphertext](../../server/src/handlers/record.handlers.ts#L86-L99),
[validateEncryptedDekForRsa2048](../../server/src/utils/crypto-validation.ts#L247-L257)), and it
validates registered public JWKs are genuinely RSA-OAEP-2048 / ECDSA-P-256 with safe `key_ops`
([validateRsaOaepPublicJwk](../../server/src/utils/crypto-validation.ts#L126-L185),
[validateEcdsaP256PublicJwk](../../server/src/utils/crypto-validation.ts#L187-L245)).

---

## 4. Encryption algorithms

| Purpose | Algorithm | Detail |
|---------|-----------|--------|
| File content, name, metadata | **AES-256-GCM** | 12-byte random IV per operation, IV prepended to ciphertext (`bytesToBase64(concat(iv, ct))`); `cipherVersion = "aes-256-gcm:v1"`. |
| DEK wrapping | **RSA-OAEP** (2048, SHA-256) | 256-byte ciphertext, validated server-side. |
| Device private-key wrapping at rest | **AES-256-GCM** | key = HKDF(PRF output). |
| File authorship signature | **ECDSA P-256 / SHA-256** | over a canonical JSON of metadata + `recordId` ([canonicalFilePayload](../../client/src/crypto/file.ts#L134-L144)). |
| Integrity of ciphertext | **SHA-256** | `contentHash`; server recomputes during streaming upload and rejects mismatches. |

---

## 5. Upload / download integrity

On upload the browser signs `{encryptedName, encryptedMetadata, cipherVersion, iv, sizeBytes,
contentHash, recordId}` with the device ECDSA key. The server streams the ciphertext to disk,
computes SHA-256 on the fly, and **rejects** the upload if the byte count ≠ `sizeBytes` or the hash
≠ declared `contentHash` ([streamMultipartToDisk](../../server/src/handlers/record.handlers.ts#L337-L464)).
The signature and signer's public key are returned to clients so a downloading device can verify
**who** produced a file ([verifyFileSignature](../../client/src/crypto/file.ts#L158-L168)) — important
because doctors can author files (via approved file actions) into a patient's record.

---

## 6. Where keys live

| Key | Client | Server |
|-----|--------|--------|
| WebAuthn passkey private key | In the authenticator/secure element | Never (only public key + counter) |
| PRF-derived wrap key | In memory (non-extractable CryptoKey) | Never |
| Device RSA/ECDSA **private** keys | In memory after PRF-unwrap | Only as AES-GCM ciphertext in `webauthn_credentials` |
| Device RSA/ECDSA **public** keys | — | Cleartext JWK in `devices` |
| Record DEK | In memory (non-extractable for use; extractable only transiently for re-wrap) | Only RSA-wrapped, in `permissions_access` |
| DPoP session key | In memory (non-extractable) | Never (thumbprint `jkt` only) |
| Doctor mTLS cert **private** key | Encrypted in IndexedDB (PBKDF2 passphrase) | Never |

---

## 7. Key rotation

- **Device-level:** revoking a device (`DELETE /api/devices/:id`) revokes its `PermissionsAccess`
  rows and refresh tokens in a serializable transaction
  ([device.handlers.ts:90-206](../../server/src/handlers/device.handlers.ts#L90-L206)); a new device
  is enrolled with fresh RSA/ECDSA keys and the DEK is re-wrapped to it.
- **Per-record access revocation:** revoking a share marks the doctor's `permissions_access`
  `revokedAt`, so the wrapped DEK can no longer be fetched and future ciphertext stays inaccessible
  to that doctor. Access distribution is wrap-to-public-key (no interactive re-keying step).
- **Doctor certificate rotation:** independent of file encryption; see [pki-mtls.md](pki-mtls.md).

---

## 8. What the server can and cannot read

**Cannot:** file contents, file names, descriptive metadata, the DEK, any device/DPoP/doctor
private key.

**Can:** the existence and ownership of records; ciphertext size and SHA-256; which devices hold a
wrapped DEK; doctor↔record share status; audit events; all public keys.

The doctor mTLS private key is held client-side encrypted in IndexedDB under a PBKDF2-derived key
(210k iterations, [pki-storage.ts](../../client/src/crypto/pki-storage.ts)); the DPoP and device
keys are non-extractable / PRF-wrapped.
