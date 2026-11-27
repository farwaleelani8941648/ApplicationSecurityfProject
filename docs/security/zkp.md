# Zero-knowledge proofs

**Not implemented — no corresponding code found in this codebase.**

There is no zero-knowledge proof protocol in FolderSecure: no NIZK, no zk-SNARK/STARK, no Schnorr/
Sigma-protocol, and no SRP/PAKE. A repository-wide search for the usual building blocks (SRP,
`snarkjs`, `circom`, `bulletproofs`, Pedersen commitments, Fiat–Shamir, etc.) returns nothing, and
no dependency in [server/package.json](../../server/package.json) or
[client/package.json](../../client/package.json) provides them.

This is by design. The platform's confidentiality goals are met with **end-to-end encryption**
(the server never holds plaintext or decryption keys) and its authentication goals with
**public-key proof-of-possession**, which solve the practical "prove without revealing the secret"
problem here without a ZKP system.

---

## Closest analogues actually present (for orientation)

These are **not** zero-knowledge proofs, but they are the mechanisms by which a client proves
control of a secret without transmitting it:

| Mechanism | What is proven | Secret never sent | Code |
|-----------|----------------|-------------------|------|
| **WebAuthn assertion** (challenge–response) | Possession of the passkey private key, with user verification | Authenticator private key stays in the secure element | [loginCompleteHandler](../../server/src/handlers/webauthn.handlers.ts#L602-L882) |
| **DPoP proof** (RFC 9449) | Possession of the session's EC P-256 private key, bound to method+URL+time | Non-extractable `CryptoKey` never leaves the browser | [verifyDpopProof](../../server/src/utils/dpop.ts#L84-L164), [client dpop.ts](../../client/src/crypto/dpop.ts) |
| **mTLS handshake** | Possession of the doctor's certificate private key | Private key stays client-side | [pki-mtls.md](pki-mtls.md) |
| **File signature** | A specific device authored a file's metadata | ECDSA signing key wrapped at rest | [signFilePayload](../../client/src/crypto/file.ts#L146-L156) |
| **WebAuthn PRF → key wrap** | Knowledge of the authenticator-bound PRF secret unlocks the device keys | PRF output derived inside the authenticator; only ciphertext stored | [e2e-encryption.md](e2e-encryption.md) |

These are standard public-key / challenge–response constructions. They reveal the *public* key and
a signature; a true zero-knowledge proof would reveal neither. If a ZKP requirement arises (e.g.
proving an attribute such as "is a licensed doctor" without disclosing identity), it would be new
work — none of the current flows depend on or implement one.
