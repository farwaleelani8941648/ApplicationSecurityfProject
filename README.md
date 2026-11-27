
# FolderSecure — Secure Medical Records Platform

![React](https://img.shields.io/badge/React-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-5-000000?style=for-the-badge&logo=fastify&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-6-2D3748?style=for-the-badge&logo=prisma&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white)
![Traefik](https://img.shields.io/badge/Traefik-v3-24A1C1?style=for-the-badge&logo=traefikproxy&logoColor=white)
![Nginx](https://img.shields.io/badge/Nginx-009639?style=for-the-badge&logo=nginx&logoColor=white)
![Grafana](https://img.shields.io/badge/Grafana-F46800?style=for-the-badge&logo=grafana&logoColor=white)
![WebAuthn](https://img.shields.io/badge/WebAuthn-Passwordless_Authentication-673AB7?style=for-the-badge)
![Encryption](https://img.shields.io/badge/Encryption-AES--GCM-228B22?style=for-the-badge)
![DPoP](https://img.shields.io/badge/Security-DPoP-1565C0?style=for-the-badge)
![mTLS](https://img.shields.io/badge/Security-mTLS-00695C?style=for-the-badge)
![PKI](https://img.shields.io/badge/Infrastructure-PKI-455A64?style=for-the-badge)
![Team Project](https://img.shields.io/badge/Development-Collaborative_Team_Project-555555?style=for-the-badge)

**FolderSecure**, also known as Care Folder, is a full-stack medical records management and sharing platform designed around end-to-end encryption, passwordless authentication, device-based access control, and tamper-evident audit logging.

The platform enables patients to manage encrypted medical documents, authorize certified healthcare professionals, control access at the device level, and approve requested modifications to their medical records.

Developed as a collaborative team project, FolderSecure demonstrates practical application security engineering, applied cryptography, secure software architecture, full-stack development, identity and access management, public key infrastructure, and containerized security infrastructure.

> This project is a technical demonstration of security-focused healthcare software architecture. It has not been independently certified or validated for clinical production use.

---

## Table of Contents

- [Project Overview](#project-overview)
- [Project Objectives](#project-objectives)
- [Team Collaboration](#team-collaboration)
- [Key Features](#key-features)
- [User Roles](#user-roles)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Project Structure](#project-structure)
- [Security Architecture](#security-architecture)
- [Passwordless Authentication](#passwordless-authentication)
- [DPoP and Token Binding](#dpop-and-token-binding)
- [End-to-End Encryption](#end-to-end-encryption)
- [Cryptographic Key Management](#cryptographic-key-management)
- [Public Key Infrastructure and mTLS](#public-key-infrastructure-and-mtls)
- [Medical Records Management](#medical-records-management)
- [Secure Record Sharing](#secure-record-sharing)
- [Device Management](#device-management)
- [Session Management](#session-management)
- [Tamper-Evident Audit Logging](#tamper-evident-audit-logging)
- [Security Monitoring](#security-monitoring)
- [Network Security](#network-security)
- [Zero-Knowledge Proof Considerations](#zero-knowledge-proof-considerations)
- [Database Management](#database-management)
- [Prerequisites](#prerequisites)
- [Installation and Quick Start](#installation-and-quick-start)
- [Environment Configuration](#environment-configuration)
- [Administrator Initialization](#administrator-initialization)
- [Application Access](#application-access)
- [Docker Lifecycle Management](#docker-lifecycle-management)
- [Testing and Quality Assurance](#testing-and-quality-assurance)
- [Security Considerations](#security-considerations)
- [Documentation Index](#documentation-index)
- [Future Improvements](#future-improvements)
- [Technical Skills Demonstrated](#technical-skills-demonstrated)
- [Acknowledgments](#acknowledgments)
- [License](#license)

---

## Project Overview

Medical records contain highly sensitive personal information and require careful protection against unauthorized access, disclosure, modification, and misuse.

FolderSecure addresses these challenges through a security-focused application architecture that combines client-side encryption, cryptographic authentication, device-specific authorization, secure network communication, and verifiable audit logging.

Each patient owns an encrypted care folder, represented by a `Record`, containing medical documents uploaded to the platform.

Patients can authorize certified doctors to access their records on a per-device basis. Doctors can request document uploads or modifications, subject to patient approval.

The architecture is designed so that medical file contents are encrypted directly in the browser before being transferred to the backend.

The backend stores ciphertext and encrypted metadata rather than plaintext medical file contents or unwrapped record encryption keys.

The platform integrates multiple complementary security mechanisms rather than relying exclusively on traditional username-and-password authentication.

---

## Project Objectives

- Design a security-focused full-stack healthcare application.
- Protect medical documents through client-side end-to-end encryption.
- Implement passwordless authentication using WebAuthn and passkeys.
- Bind authenticated API requests to cryptographic proof-of-possession keys.
- Reduce token theft and replay risks through DPoP.
- Implement certificate-based authentication for healthcare professionals.
- Manage an internal Public Key Infrastructure.
- Support device-specific medical record access.
- Maintain patient control over medical document sharing.
- Implement patient approval workflows for requested document changes.
- Protect audit log integrity through HMAC chaining.
- Monitor security-relevant events using a dedicated logging infrastructure.
- Isolate application services through Docker networking.
- Document security mechanisms, architecture, and operational procedures.
- Apply collaborative software engineering and application security practices.

---

## Team Collaboration

FolderSecure was developed as a collaborative software engineering and application security project.

The complete platform represents the collective effort of a development team working across frontend development, backend development, cryptographic mechanisms, authentication protocols, secure infrastructure, database management, and security monitoring.

### Collaborative Development Areas

| Area | Scope |
|---|---|
| Frontend Engineering | React interfaces, browser cryptography, authentication, and medical record workflows |
| Backend Engineering | Fastify APIs, authentication handlers, authorization, and application logic |
| Applied Cryptography | File encryption, key wrapping, cryptographic validation, and proof-of-possession |
| Identity and Access Management | WebAuthn, passkeys, DPoP, device management, and session security |
| PKI and Certificate Management | Internal certificate authority and doctor client certificates |
| Database Engineering | PostgreSQL, Prisma models, migrations, and application persistence |
| Security Monitoring | HMAC-chained audit logs, integrity verification, dashboards, and alerts |
| Infrastructure | Docker Compose, Traefik, Nginx, service isolation, and secure networking |
| Technical Documentation | Architecture, security protocols, configuration, and deployment procedures |

### Collaborative Engineering Practices

The project illustrates the integration of multiple technical disciplines within a shared application architecture.

- Shared source code management.
- Modular application development.
- Integration of frontend and backend security mechanisms.
- Coordination between cryptographic and infrastructure components.
- Separation of application responsibilities.
- Collaborative technical documentation.
- Security-focused architectural design.
- Cross-functional technical problem-solving.

The functionality documented in this repository represents shared team work rather than the exclusive contribution of an individual developer.

---

## Key Features

### Passwordless Authentication

- WebAuthn-based authentication.
- Passkey registration and authentication.
- Public-key challenge-response mechanisms.
- Client-side session management.
- Cryptographic device identification.

### Secure API Communication

- Demonstrating Proof of Possession (DPoP).
- Sender-constrained authenticated API requests.
- Cryptographic token binding.
- Replay protection.
- Access and refresh token lifecycle management.

### End-to-End Encryption

- Browser-side medical file encryption.
- AES-GCM authenticated encryption.
- Per-record data-encryption keys.
- Device-specific encryption key wrapping.
- Encrypted document storage.
- Encrypted medical document metadata.

### Medical Records Management

- Patient-specific encrypted care folders.
- Medical file uploads.
- PDF validation functionality.
- Encrypted file retrieval.
- Medical document management.
- Patient-controlled access permissions.

### Secure Medical Record Sharing

- Sharing with certified doctors.
- Device-specific access authorization.
- Wrapped record encryption keys.
- Doctor-initiated file change requests.
- Patient approval workflows.
- Device and access management.

### Public Key Infrastructure

- Internal certificate authority using step-ca.
- Doctor-specific client certificates.
- Certificate signing requests.
- Certificate issuance and revocation.
- Mutual TLS authentication.
- Integration with Traefik.

### Audit Logging and Monitoring

- Security-relevant event logging.
- HMAC-chained audit records.
- Tamper-evident logging.
- Custom integrity verification service.
- Grafana Alloy log collection.
- Loki log storage.
- Grafana dashboards and alert configuration.

### Secure Infrastructure

- Docker Compose orchestration.
- Traefik reverse proxy.
- Nginx frontend and API proxy.
- Separate application and logging networks.
- Restricted Docker API access.
- HTTPS communication.
- PostgreSQL persistence.

---

## User Roles

FolderSecure provides specialized workflows for patients, doctors, and administrators.

| Role | Main Responsibilities |
|---|---|
| Patient | Manage encrypted medical records, authorize devices, share records, and approve requested changes |
| Doctor | Register as a healthcare professional, obtain authorized credentials, access shared medical documents, and request changes |
| Administrator | Manage administrative initialization and doctor registration approval workflows |

### Patient

Patients retain control over access to their encrypted medical records.

Patient-related functionality includes:

- Passwordless account authentication.
- Medical document management.
- Encrypted file uploads.
- Medical record sharing.
- Device registration and management.
- Authorization of healthcare professionals.
- Approval of requested medical record changes.

### Doctor

Doctors participate in an additional security workflow based on professional registration and client certificates.

Doctor-related functionality includes:

- Doctor registration.
- Administrative registration approval.
- Certificate-based authentication.
- Access to authorized shared records.
- Requests to upload or modify medical documents.
- Device-specific cryptographic access.

### Administrator

Administrators support application initialization and healthcare professional approval workflows.

Administrator-related functionality includes:

- Secure bootstrap initialization.
- Administrator passkey enrollment.
- Doctor registration review.
- Doctor registration approval management.

Administrative privileges should not be interpreted as unrestricted access to decrypted medical file contents.

---

## Technology Stack

### Frontend

| Technology | Version | Purpose |
|---|---|---|
| React | 19 | Component-based user interfaces |
| TypeScript | Project-defined | Typed application development |
| Vite | Project-defined | Frontend development and build tooling |
| Zustand | 5 | Application state management |
| React Router | 7 | Application navigation |
| SimpleWebAuthn Browser | 13 | Browser-side WebAuthn operations |
| node-forge | Project-defined | CSR and PKCS#12-related cryptographic operations |
| jose | Project-defined | JOSE and JWT-related operations |
| Web Crypto API | Browser-provided | Client-side cryptographic functionality |

### Backend

| Technology | Version | Purpose |
|---|---|---|
| Node.js | 22 | Backend runtime |
| Fastify | 5 | HTTP API framework |
| TypeScript | Project-defined | Backend application development |
| tsx | Project-defined | TypeScript execution |
| Prisma ORM | 6 | Database access and data modeling |
| PostgreSQL | 18 | Relational data persistence |
| jose | 6 | JWT and JOSE-related operations |
| SimpleWebAuthn Server | 13 | Server-side WebAuthn verification |

### Security Technologies

| Technology | Purpose |
|---|---|
| WebAuthn | Passwordless public-key authentication |
| Passkeys | Cryptographic authentication credentials |
| DPoP | Sender-constrained OAuth-style token usage |
| AES-GCM | Authenticated encryption |
| DEK | Per-record data-encryption key |
| JWK | JSON-based cryptographic key representation |
| JWT | Token-based authentication mechanisms |
| HMAC | Audit log integrity protection |
| PKI | Certificate-based trust infrastructure |
| mTLS | Mutual certificate-based authentication |
| step-ca | Internal certificate authority |
| CSR | Certificate signing request |
| PKCS#12 | Certificate and private-key packaging |

### Infrastructure and Observability

| Technology | Purpose |
|---|---|
| Docker | Application containerization |
| Docker Compose | Multi-service orchestration |
| Traefik v3 | Reverse proxy, TLS termination, and mTLS routing |
| Nginx | SPA serving, API proxying, and encrypted blob delivery |
| Docker Socket Proxy | Restricted Docker API access |
| Grafana Alloy | Log collection and forwarding |
| Loki | Log aggregation and storage |
| Grafana | Security dashboards and alerts |
| Custom Log Verifier | HMAC-chain integrity verification |
| pnpm | Package and dependency management |
| Git | Source code version control |

Exact dependency versions and container configurations are maintained in the project manifests, lock files, Dockerfiles, and Docker Compose configuration.

---

## System Architecture

FolderSecure uses a containerized architecture that separates frontend presentation, backend services, encrypted storage, relational database management, certificate infrastructure, and security monitoring.

The following conceptual diagram summarizes the application architecture.

```mermaid
flowchart TD
    U[Patient / Doctor / Administrator] --> T[Traefik v3]

    T -->|HTTPS| N[Nginx]
    T -->|HTTPS and doctor mTLS| B[Fastify 5 Backend]

    N --> F[React 19 SPA]
    N -->|API Proxy| B

    F -.->|Browser-side Cryptography| C[Encryption and Key Management]

    B --> A[Authentication and Authorization]
    B --> D[DPoP Verification]
    B --> P[Prisma ORM]

    P --> DB[(PostgreSQL 18)]

    B --> S[(Encrypted File Storage)]
    N -->|X-Accel-Redirect| S

    B -->|Certificate Operations| CA[step-ca Internal PKI]

    T --> SP[Restricted Docker Socket Proxy]

    B -->|Audit Events| AL[Grafana Alloy]
    AL --> V[HMAC Integrity Verifier]
    V --> L[Loki]
    L --> G[Grafana Dashboards and Alerts]
```

### Architecture Layers

| Layer | Responsibility |
|---|---|
| Presentation Layer | React-based patient, doctor, and administrator interfaces |
| Client Cryptography Layer | Browser-side encryption, key handling, and proof generation |
| API Layer | Fastify routes, request handling, and application logic |
| Authentication Layer | WebAuthn verification, sessions, JWTs, and DPoP |
| Authorization Layer | Device-specific access and medical record permissions |
| Persistence Layer | PostgreSQL, Prisma, and encrypted file storage |
| Trust Layer | Internal certificate authority and doctor client certificates |
| Networking Layer | Traefik, Nginx, TLS, mTLS, and Docker networks |
| Observability Layer | Audit events, HMAC verification, Loki, and Grafana |

Detailed architecture documentation:

[System Architecture](docs/architecture.md)

---

## Project Structure

The following structure highlights the main application directories and selected source files.

```text
FolderSecure/
│
├── client/
│   ├── public/
│   ├── src/
│   │   ├── api/
│   │   │   ├── admin.ts
│   │   │   ├── client.ts
│   │   │   ├── devices.ts
│   │   │   ├── records.ts
│   │   │   ├── sharing.ts
│   │   │   └── webauthn.ts
│   │   │
│   │   ├── components/
│   │   │   ├── devices/
│   │   │   ├── records/
│   │   │   ├── LoginForm.tsx
│   │   │   ├── RegisterForm.tsx
│   │   │   ├── DoctorRegisterForm.tsx
│   │   │   └── WebAuthnRegisterButton.tsx
│   │   │
│   │   ├── crypto/
│   │   │   ├── base64.ts
│   │   │   ├── csr.ts
│   │   │   ├── dpop.ts
│   │   │   ├── file.ts
│   │   │   ├── jwk.ts
│   │   │   ├── keys.ts
│   │   │   ├── pki-storage.ts
│   │   │   └── prf.ts
│   │   │
│   │   ├── hooks/
│   │   ├── pages/
│   │   ├── store/
│   │   ├── utils/
│   │   ├── App.tsx
│   │   └── main.tsx
│   │
│   ├── package.json
│   ├── pnpm-lock.yaml
│   └── vite.config.ts
│
├── server/
│   ├── prisma/
│   │   ├── migrations/
│   │   └── schema.prisma
│   │
│   ├── src/
│   │   ├── handlers/
│   │   ├── plugins/
│   │   ├── routes/
│   │   ├── schemas/
│   │   ├── scripts/
│   │   │   └── seed-admin.ts
│   │   │
│   │   ├── utils/
│   │   │   ├── audit-logger.ts
│   │   │   ├── crypto-validation.ts
│   │   │   ├── dpop-replay.ts
│   │   │   ├── dpop.ts
│   │   │   ├── jwt.ts
│   │   │   ├── pki.ts
│   │   │   └── token.ts
│   │   │
│   │   └── app.ts
│   │
│   ├── Dockerfile
│   ├── entrypoint.sh
│   ├── package.json
│   └── prisma.config.ts
│
├── logging/
│   ├── alloy/
│   │   └── config.alloy
│   ├── grafana/
│   │   ├── dashboards/
│   │   └── provisioning/
│   ├── loki/
│   │   └── loki-config.yaml
│   └── verifier/
│       ├── src/
│       │   └── index.ts
│       ├── Dockerfile
│       └── package.json
│
├── nginx/
│   └── nginx.conf
│
├── step-ca/
│   ├── certs/
│   └── templates/
│       └── doctor-client.tpl
│
├── traefik/
│   └── dynamic/
│       └── mtls.yml
│
├── docs/
│   ├── architecture.md
│   ├── getting-started.md
│   ├── admin-bootstrap.md
│   └── security/
│       ├── README.md
│       ├── authentication.md
│       ├── e2e-encryption.md
│       ├── hmac-logging.md
│       ├── networking.md
│       ├── pki-mtls.md
│       ├── sessions.md
│       └── zkp.md
│
├── .env.example
├── .gitattributes
├── .gitignore
├── docker-compose.yml
├── package.json
└── README.md
```

### Directory Responsibilities

| Directory | Responsibility |
|---|---|
| `client/` | Frontend application and browser-side cryptography |
| `server/` | Backend APIs, security validation, and application logic |
| `server/prisma/` | Database schema and migration management |
| `logging/` | Audit log collection, verification, storage, and monitoring |
| `nginx/` | Frontend serving, API proxying, and encrypted file delivery |
| `step-ca/` | Internal PKI configuration and certificate templates |
| `traefik/` | Reverse proxy and mutual TLS configuration |
| `docs/` | Architecture, security, and operational documentation |

Sensitive runtime storage, private keys, generated certificates, local environment files, and database data are intentionally excluded from version control where appropriate.

---

## Security Architecture

FolderSecure combines multiple security mechanisms within a defense-in-depth architecture.

Each mechanism addresses a different aspect of application security.

| Security Mechanism | Security Objective |
|---|---|
| WebAuthn | Reduce reliance on reusable passwords |
| DPoP | Reduce misuse of stolen authenticated tokens |
| Replay Protection | Detect repeated proof usage |
| End-to-End Encryption | Protect medical document confidentiality |
| AES-GCM | Provide authenticated encryption |
| Device-Specific Key Wrapping | Limit decryption access to authorized devices |
| PKI | Establish certificate-based trust |
| mTLS | Authenticate certified doctor client connections |
| Patient Approval | Maintain patient control over requested modifications |
| Session Management | Manage token lifecycle and revocation |
| HMAC Chaining | Detect audit log integrity violations |
| Network Segmentation | Reduce unnecessary service exposure |
| Docker Socket Proxy | Restrict Docker API access |

### Conceptual Defense-in-Depth Architecture

```mermaid
flowchart TD
    A[Network Access] --> B[HTTPS and TLS]

    B --> C[WebAuthn Authentication]
    C --> D[DPoP Token Binding]

    D --> E[Session and Device Validation]
    E --> F[Role and Record Authorization]

    F --> G[Patient-Controlled Permissions]
    G --> H[Encrypted Medical Records]

    H --> I[Device-Specific Decryption]

    C -.-> J[Security Audit Events]
    D -.-> J
    E -.-> J
    F -.-> J
    G -.-> J

    J --> K[HMAC Integrity Verification]
    K --> L[Security Monitoring]
```

Security mechanisms reduce specific risks but do not independently guarantee complete application security.

For detailed security documentation:

[Security Model Overview](docs/security/README.md)

---

## Passwordless Authentication

FolderSecure implements passwordless authentication using WebAuthn and passkeys.

WebAuthn uses public-key credentials to authenticate users without transmitting reusable account passwords.

### Authentication Components

- SimpleWebAuthn Browser.
- SimpleWebAuthn Server.
- Browser-supported authenticators.
- Passkey registration.
- Cryptographic challenge-response verification.
- Authentication-related session management.

### Conceptual Registration Workflow

```mermaid
sequenceDiagram
    participant U as User
    participant C as React Client
    participant A as Authenticator
    participant B as Fastify Backend

    U->>C: Request account registration
    C->>B: Request registration options
    B-->>C: Registration challenge

    C->>A: Create WebAuthn credential
    A-->>C: Public credential information

    C->>B: Submit registration response
    B->>B: Verify registration response

    B-->>C: Registration result
```

### Conceptual Authentication Workflow

```mermaid
sequenceDiagram
    participant U as User
    participant C as Browser Client
    participant A as Authenticator
    participant B as Backend

    U->>C: Request login
    C->>B: Request authentication challenge

    B-->>C: WebAuthn challenge

    C->>A: Request credential assertion
    A->>A: Sign authentication challenge

    A-->>C: Signed assertion
    C->>B: Submit authentication response

    B->>B: Verify assertion

    B-->>C: Authentication result
```

Private WebAuthn credential keys are managed by the authenticator rather than being transmitted to the application backend.

Detailed documentation:

[Authentication and WebAuthn](docs/security/authentication.md)

---

## DPoP and Token Binding

FolderSecure uses Demonstrating Proof of Possession (DPoP) to sender-constrain authenticated API requests.

DPoP associates token usage with a cryptographic key pair controlled by the client.

This design reduces the usefulness of a stolen access token when the attacker does not possess the corresponding private key.

### DPoP Security Objectives

- Bind token usage to a client-controlled key.
- Verify cryptographic proof of possession.
- Associate proofs with HTTP requests.
- Reduce unauthorized token reuse.
- Detect replayed proofs.
- Support device-oriented authentication mechanisms.

### Conceptual DPoP Request Workflow

```mermaid
sequenceDiagram
    participant C as Authorized Client
    participant B as Backend API
    participant V as DPoP Verification

    C->>C: Generate signed DPoP proof
    C->>B: Request with token and DPoP proof

    B->>V: Validate token and proof
    V->>V: Verify cryptographic signature
    V->>V: Check request binding
    V->>V: Check freshness and replay state

    alt Valid proof and authorized request
        V-->>B: Verification successful
        B-->>C: Authorized API response
    else Invalid or replayed proof
        V-->>B: Verification failed
        B-->>C: Request rejected
    end
```

### Related Source Modules

```text
client/src/crypto/dpop.ts

server/src/utils/dpop.ts
server/src/utils/dpop-replay.ts
server/src/utils/jwt.ts
server/src/utils/token.ts
```

The exact validation rules, token claims, replay windows, and endpoint requirements are defined in the implementation.

Detailed documentation:

- [Authentication](docs/security/authentication.md)
- [Session Management](docs/security/sessions.md)

---

## End-to-End Encryption

End-to-end encryption is a central design objective of FolderSecure.

Medical file contents are encrypted in the browser before being transmitted to the backend.

The application uses a per-record Data Encryption Key (DEK), which is wrapped to the public keys of authorized devices.

The backend is designed to store ciphertext blobs, encrypted metadata, and wrapped key material without possessing the unwrapped keys needed to decrypt medical documents.

### Encryption Components

| Component | Purpose |
|---|---|
| AES-GCM | Authenticated encryption of protected data |
| Data Encryption Key | Encrypt record-related content |
| Device Public Key | Support device-specific key wrapping |
| Device Private Key | Enable authorized key recovery |
| Wrapped DEK | Encrypted representation of the record key |
| Ciphertext | Encrypted medical document content |
| Encrypted Metadata | Protected record-related metadata |

### Conceptual File Encryption Workflow

```mermaid
flowchart TD
    A[Patient Selects Medical Document] --> B[Browser-side Encryption]

    K[Record Data Encryption Key] --> B

    B --> C[Encrypted File]
    B --> D[Encrypted Metadata]

    C --> E[Upload to Backend]
    D --> E

    E --> F[(Encrypted Storage)]

    K --> G[Device-Specific Key Wrapping]
    P[Authorized Device Public Key] --> G

    G --> H[Wrapped Record Key]
    H --> I[(Backend Key Metadata Storage)]
```

### Conceptual File Decryption Workflow

```mermaid
flowchart TD
    A[Authorized Device] --> B[Request Encrypted Document]

    B --> C[Retrieve Ciphertext]
    B --> D[Retrieve Wrapped Record Key]

    E[Authorized Device Private Key] --> F[Unwrap Record Key]
    D --> F

    F --> G[Recovered Data Encryption Key]

    C --> H[Browser-side Decryption]
    G --> H

    H --> I[Readable Medical Document]
```

### Backend Data Visibility

Under the intended encryption architecture:

| Data Category | Backend Visibility |
|---|---|
| Plaintext medical file content | Not intended to be available |
| Unwrapped record encryption key | Not intended to be available |
| Encrypted file content | Stored and managed |
| Wrapped encryption keys | Stored and managed |
| Encrypted metadata | Stored and managed |
| Authorization relationships | Available as required |
| Operational request metadata | May remain visible |
| File sizes and access patterns | May remain observable |

End-to-end encryption does not automatically conceal all application metadata or protect against compromised client devices.

Detailed documentation:

[End-to-End Encryption](docs/security/e2e-encryption.md)

---

## Cryptographic Key Management

FolderSecure uses cryptographic keys to support authentication, document encryption, device-specific authorization, and certificate-based trust.

Different key types serve different security purposes.

### Key Responsibilities

| Key Type | Responsibility |
|---|---|
| WebAuthn Credential Key | Passwordless authentication |
| DPoP Key Pair | Cryptographic proof of possession |
| Record DEK | Medical record encryption |
| Device Encryption Key Pair | Authorized record key access |
| TLS Certificate Key | Secure server communication |
| Doctor Client Certificate Key | Mutual TLS authentication |
| HMAC Key | Audit log integrity verification |
| JWT Signing Key or Secret | Token signing and verification |

### Device-Specific Key Wrapping

A record encryption key is wrapped separately for each authorized device.

```mermaid
flowchart TD
    A[Record DEK] --> B[Wrap for Device A]
    A --> C[Wrap for Device B]
    A --> D[Wrap for Doctor Device]

    P1[Device A Public Key] --> B
    P2[Device B Public Key] --> C
    P3[Doctor Device Public Key] --> D

    B --> W1[Wrapped DEK A]
    C --> W2[Wrapped DEK B]
    D --> W3[Wrapped DEK C]

    W1 --> S[(Backend Storage)]
    W2 --> S
    W3 --> S
```

Each authorized device uses its corresponding private key to recover the wrapped record key.

### Key Management Modules

```text
client/src/crypto/
├── keys.ts
├── file.ts
├── jwk.ts
├── prf.ts
├── csr.ts
├── pki-storage.ts
├── dpop.ts
└── base64.ts
```

The project also includes a WebAuthn PRF-related module. Its exact key derivation behavior and authenticator compatibility requirements are described by the source implementation.

Key storage, rotation, recovery, and device revocation should be reviewed as part of any production security assessment.

---

## Public Key Infrastructure and mTLS

FolderSecure integrates an internal Public Key Infrastructure using smallstep step-ca.

The PKI provides certificate-related functionality for secure application communication and certified doctor authentication.

### PKI Components

- Internal root certificate authority.
- Intermediate certificate authority.
- Server TLS certificates.
- Doctor client certificates.
- Certificate signing requests.
- Certificate issuance.
- Certificate revocation operations.
- Traefik mutual TLS configuration.

### Conceptual Certificate Trust Hierarchy

```mermaid
flowchart TD
    R[Root Certificate Authority] --> I[Intermediate Certificate Authority]

    I --> S[Server TLS Certificate]
    I --> D[Doctor Client Certificate]

    S --> T[Traefik HTTPS]
    D --> M[Doctor mTLS Authentication]
```

### Doctor Certificate Workflow

```mermaid
flowchart TD
    A[Doctor Registration] --> B[Administrative Review]

    B --> C{Registration Approved?}

    C -->|No| D[Approval Required]
    C -->|Yes| E[Certificate Enrollment]

    E --> F[Certificate Signing Request]
    F --> G[Internal step-ca Authority]
    G --> H[Doctor Client Certificate]

    H --> I[Mutual TLS Connection]
    I --> J[Additional Application Authorization]
```

This diagram represents the conceptual certificate enrollment workflow. Exact endpoint ordering and approval behavior depend on the implementation.

### Mutual TLS

Standard TLS authenticates the server and encrypts the connection.

Mutual TLS additionally enables certificate-based authentication of the client.

FolderSecure uses doctor client certificates as an additional security factor alongside application authentication and authorization.

### Related Infrastructure Files

```text
step-ca/templates/doctor-client.tpl

traefik/dynamic/mtls.yml

server/src/utils/pki.ts

client/src/crypto/csr.ts
client/src/crypto/pki-storage.ts
```

Certificate private keys and sensitive CA runtime data must not be included in a public source code repository.

Detailed documentation:

[PKI and Mutual TLS](docs/security/pki-mtls.md)

---

## Medical Records Management

FolderSecure organizes patient medical documents within encrypted care folders.

Each care folder is represented by a `Record` and contains the patient's uploaded medical files.

### Medical Record Functionality

- Patient-specific medical records.
- Medical document uploads.
- Browser-side document encryption.
- Encrypted file storage.
- Authorized document retrieval.
- Document sharing.
- Patient approval of requested changes.

### File Validation

The client includes PDF validation functionality.

Related source files:

```text
client/src/utils/validatePdf.ts
client/src/utils/validatePdf.test.ts
```

Frontend file validation must not be treated as a replacement for appropriate server-side request and file-handling controls.

### Record-Related Frontend Modules

```text
client/src/api/records.ts

client/src/components/records/FileList.tsx
client/src/components/records/FileUploadForm.tsx

client/src/pages/MedicalRecordsPage.tsx
```

### Record-Related Backend Modules

```text
server/src/handlers/record.handlers.ts
server/src/routes/record.routes.ts
server/src/schemas/record.schemas.ts
```

### Encrypted File Storage

The platform uses encrypted blob storage for medical document content.

Nginx supports encrypted blob delivery using `X-Accel-Redirect`, as configured by the application.

Runtime medical file storage is excluded from the source code repository.

---

## Secure Record Sharing

FolderSecure supports patient-controlled medical record sharing with certified doctors.

Record access is granted on a per-device basis.

Authorized devices receive wrapped record encryption keys rather than unrestricted access to plaintext medical file contents.

### Conceptual Sharing Workflow

```mermaid
sequenceDiagram
    participant P as Patient
    participant B as Backend
    participant D as Authorized Doctor Device

    P->>B: Select doctor and authorized device
    B-->>P: Device public key information

    P->>P: Wrap record encryption key
    P->>B: Submit access grant and wrapped key

    D->>B: Request shared medical record
    B->>B: Validate identity and permissions

    B-->>D: Encrypted file and wrapped key

    D->>D: Recover authorized record key
    D->>D: Decrypt file locally
```

### Patient Approval Workflow

Doctors can request document uploads or changes.

The patient retains control over the approval of these requests.

```mermaid
flowchart TD
    A[Doctor Requests File Change] --> B[Pending Request]

    B --> C[Patient Reviews Request]
    C --> D{Patient Decision}

    D -->|Approve| E[Authorized Change Workflow]
    D -->|Reject| F[Request Rejected]

    E --> G[Updated Record State]
```

### Security Objectives

- Maintain patient-controlled authorization.
- Limit access to authorized devices.
- Prevent unauthorized document modifications.
- Protect medical file confidentiality.
- Separate record ownership from professional access.
- Record security-relevant sharing events.

### Related Source Modules

```text
client/src/api/sharing.ts

server/src/handlers/sharing.handlers.ts
server/src/routes/sharing.routes.ts
server/src/schemas/sharing.schemas.ts
```

Revocation can prevent future authorized retrieval, but it cannot guarantee the deletion of information already decrypted or retained by a previously authorized recipient.

---

## Device Management

Device management is an important component of the application's authorization model.

Record access is associated with authorized devices rather than relying exclusively on user identity.

### Device-Related Functionality

- Device registration.
- Device identification.
- Device-specific cryptographic keys.
- Device-related access management.
- Device listing.
- Device security workflows.
- Device-related session and token binding.

### Conceptual Device Access Model

```mermaid
flowchart TD
    U[Authenticated User] --> D1[Registered Device A]
    U --> D2[Registered Device B]

    D1 --> K1[Device Key A]
    D2 --> K2[Device Key B]

    K1 --> W1[Wrapped Record Key A]
    K2 --> W2[Wrapped Record Key B]

    W1 --> R[Authorized Record Access]
    W2 --> R
```

### Related Source Modules

```text
client/src/api/devices.ts
client/src/components/devices/DeviceList.tsx
client/src/pages/DevicesPage.tsx

server/src/handlers/device.handlers.ts
server/src/routes/device.routes.ts
server/src/schemas/device.schemas.ts
```

Device access and revocation behavior should be validated against the implemented key and token lifecycle rules.

---

## Session Management

FolderSecure includes access and refresh token lifecycle management with DPoP-related token binding.

### Session Security Objectives

- Authenticate legitimate application sessions.
- Associate authenticated requests with cryptographic client keys.
- Manage access token usage.
- Manage refresh token usage.
- Reduce unauthorized token replay.
- Support token and session revocation.

### Conceptual Session Lifecycle

```mermaid
flowchart TD
    A[WebAuthn Authentication] --> B[Authenticated Session]

    B --> C[Access Token]
    B --> D[Refresh Token]

    C --> E[DPoP-Protected API Request]

    E --> F{Token Valid?}

    F -->|Yes| G[Authorized Operation]
    F -->|Expired| H[Refresh Workflow]
    F -->|Invalid| I[Request Rejected]

    D --> H

    H --> J[Token and DPoP Validation]
    J --> K[Updated Access Token]
    K --> E

    B --> L[Session Revocation]
```

Exact expiration times, refresh behavior, binding rules, and revocation mechanisms are defined in the application configuration and session documentation.

Detailed documentation:

[Session and Token Management](docs/security/sessions.md)

---

## Tamper-Evident Audit Logging

FolderSecure uses HMAC-chained audit logging to support integrity verification of security-relevant events.

The objective is to detect unauthorized modifications to recorded audit data.

### HMAC Chaining

Conceptually, each audit record is authenticated using a secret HMAC key and data associated with the previous record.

This creates a cryptographic relationship between consecutive audit events.

### Conceptual HMAC Chain

```mermaid
flowchart LR
    A[Audit Event 1] --> H1[HMAC 1]

    H1 --> B[Audit Event 2]
    B --> H2[HMAC 2]

    H2 --> C[Audit Event 3]
    C --> H3[HMAC 3]

    H3 --> D[Audit Event 4]
    D --> H4[HMAC 4]

    K[Protected HMAC Key] -.-> H1
    K -.-> H2
    K -.-> H3
    K -.-> H4
```

### Conceptual Integrity Calculation

```text
HMAC_i = HMAC(
    secret_key,
    encoded_event_i || previous_HMAC
)
```

Where:

- `secret_key` is the protected integrity key.
- `encoded_event_i` represents the current serialized audit event.
- `previous_HMAC` represents the previous chain value.
- `||` represents conceptual concatenation.

This expression illustrates HMAC chaining rather than reproducing the exact event encoding used by the source implementation.

### Integrity Verification

```mermaid
flowchart TD
    A[Receive Audit Event] --> B[Read Chain Information]
    B --> C[Recalculate Expected HMAC]

    C --> D{Integrity Check Valid?}

    D -->|Yes| E[Verified Audit Event]
    D -->|No| F[Integrity Failure]

    E --> G[Log Storage]
    F --> H[Security Monitoring and Alerts]
```

### Related Source Modules

```text
server/src/plugins/audit.ts
server/src/utils/audit-logger.ts

logging/verifier/src/index.ts
```

### Security Properties and Limitations

HMAC chaining supports tamper detection when the verification key and trusted chain state remain protected.

It does not make logs physically immutable.

Detection of truncation, complete log replacement, or forgery after HMAC key compromise depends on additional trust and storage assumptions.

Detailed documentation:

[HMAC Audit Logging](docs/security/hmac-logging.md)

---

## Security Monitoring

FolderSecure includes a dedicated logging and monitoring pipeline.

Security-relevant events emitted by the backend are collected, verified, stored, and presented through monitoring services.

### Logging Pipeline

```mermaid
flowchart LR
    A[Fastify Backend stdout] --> B[Grafana Alloy]

    B --> C[Custom HMAC Verifier]

    C --> D[Loki]

    D --> E[Grafana Dashboards]
    E --> F[Alert Configuration]
```

### Monitoring Components

| Component | Responsibility |
|---|---|
| Backend Audit Logger | Generate application audit events |
| Grafana Alloy | Collect and forward log events |
| Custom Verifier | Validate HMAC-chain integrity |
| Loki | Store and aggregate log events |
| Grafana | Display monitoring dashboards and support alerts |

### Logging Infrastructure

```text
logging/
├── alloy/
│   └── config.alloy
├── grafana/
│   ├── dashboards/
│   │   └── integrity.json
│   └── provisioning/
│       ├── alerting/
│       ├── dashboards/
│       └── datasources/
├── loki/
│   └── loki-config.yaml
└── verifier/
    ├── Dockerfile
    ├── package.json
    └── src/
        └── index.ts
```

### Monitoring Objectives

- Observe security-relevant application events.
- Verify audit log integrity.
- Identify integrity verification failures.
- Support operational visibility.
- Centralize log-related information.
- Provide dashboards and alert configuration.

Medical file plaintext, private keys, authentication secrets, and unnecessary personal data should never be included in audit logs.

---

## Network Security

FolderSecure separates application services and logging infrastructure using Docker networks.

### Network Segmentation

| Docker Network | Purpose |
|---|---|
| `folder_secure_network` | Application services, database, reverse proxy, and PKI |
| `logs_network` | Audit verification, log storage, and security monitoring |

Grafana Alloy bridges the application and logging networks according to the documented architecture.

### Conceptual Network Architecture

```mermaid
flowchart TD
    U[Browser / External Client] --> T[Traefik HTTPS]

    subgraph APP[folder_secure_network]
        T --> N[Nginx]
        T --> B[Fastify Backend]
        T --> SP[Docker Socket Proxy]

        B --> DB[(PostgreSQL)]
        B --> CA[step-ca]
    end

    B --> A[Grafana Alloy - Network Bridge]

    subgraph LOGS[logs_network]
        V[Integrity Verifier] --> L[Loki]
        L --> G[Grafana]
    end

    A --> V
```

### Public Network Exposure

The documented architecture uses Traefik as the primary public entry point.

| Port | Purpose |
|---|---|
| 80 | HTTP entry point and HTTPS redirection |
| 443 | HTTPS application access |

Additional ports may be published in the development configuration for local access to infrastructure services.

These development ports should be reviewed and restricted before production deployment.

### Reverse Proxy Responsibilities

#### Traefik

- HTTPS entry point.
- TLS termination.
- Hostname-based routing.
- Mutual TLS configuration.
- Integration with Docker service discovery.

#### Nginx

- React single-page application serving.
- API proxying.
- Internal encrypted blob delivery.
- `X-Accel-Redirect` integration.

### Docker Socket Protection

The deployment uses a Docker Socket Proxy to restrict Docker API access.

The proxy reduces direct exposure of the Docker daemon API compared with an unrestricted Docker socket mount.

Exact permitted Docker API operations are defined by the infrastructure configuration.

Detailed documentation:

[Network Security](docs/security/networking.md)

---

## Zero-Knowledge Proof Considerations

The project includes documentation addressing zero-knowledge proofs and the cryptographic proof-of-possession mechanisms used within the application.

WebAuthn and DPoP demonstrate possession of cryptographic credentials through signed challenges or proofs.

However, these mechanisms should not automatically be classified as general-purpose formal zero-knowledge proof protocols.

The project's security architecture distinguishes between:

- Public-key challenge-response authentication.
- Cryptographic proof of possession.
- Sender-constrained token usage.
- Client-side encryption.
- Formal zero-knowledge proof systems.

For the project's documented implementation status and technical distinctions, refer to:

[Zero-Knowledge Proof Documentation](docs/security/zkp.md)

No unsupported claim of a formal zero-knowledge proof implementation is made in this README.

---

## Database Management

FolderSecure uses PostgreSQL 18 and Prisma ORM 6 for relational data management.

The database supports application identity, authorization, authentication-related state, device management, medical record relationships, and encrypted key metadata.

### Database Technologies

- PostgreSQL.
- Prisma ORM.
- Prisma Client.
- SQL migrations.
- Persistent Docker volumes.

### Database Resources

```text
server/prisma/
├── schema.prisma
├── migrations/
└── migration_lock.toml
```

The migration lock file is maintained within the migrations directory.

### Migration Development Areas

The existing migration history includes work related to:

- Initial database schema.
- Administrator and doctor approval.
- Mutual TLS integration.
- Device management security.
- DPoP replay protection.
- Medical record sharing and file actions.
- Refresh token DPoP binding.

### Database Security Model

The relational database is intended to manage application state without requiring plaintext medical document storage.

Encrypted document blobs are maintained through the application's encrypted storage infrastructure.

The exact database schema and relationships are defined in:

[Prisma Database Schema](server/prisma/schema.prisma)

---

## Prerequisites

Before running FolderSecure, ensure that the required software is installed.

### Containerized Deployment

- Docker Engine 28 or later, as specified by the original project documentation.
- Docker Compose v2.
- A Docker-compatible operating environment.
- Sufficient CPU, memory, and disk resources.

The documented Traefik configuration requires a compatible Docker API version.

### Local Development

- Node.js 22 or later.
- pnpm 9 or later.
- Git.
- A modern browser supporting WebAuthn.
- Compatible authentication and cryptographic capabilities.

Node.js and pnpm are required for native frontend and backend development workflows but are not necessarily required on the host when running the complete containerized stack.

### Verify Installed Tools

```bash
docker --version
docker compose version
node --version
pnpm --version
git --version
```

### Package Manager Setup

Where Corepack is available:

```bash
corepack enable
```

Alternatively:

```bash
npm install -g pnpm@9
```

Consult the package manifests for exact dependency and package manager requirements.

---

## Installation and Quick Start

The recommended startup method uses Docker Compose to run the integrated application infrastructure.

### 1. Clone the Repository

Copy the HTTPS repository URL from the GitHub Code button.

```bash
git clone <repository-url> FolderSecure
cd FolderSecure
```

Replace `<repository-url>` with the actual repository HTTPS URL.

### 2. Configure Environment Variables

On Linux or macOS:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Open the copied `.env` file and configure the required credentials and application settings.

Generate unique, secure values for authentication secrets, database passwords, audit integrity keys, and administrator bootstrap credentials.

### 3. Configure Local Hostnames

The deployment uses local application and API hostnames.

```text
127.0.0.1 app.foldersecure.local api.foldersecure.local
```

On Linux or macOS, add the mapping to `/etc/hosts`:

```bash
echo "127.0.0.1 app.foldersecure.local api.foldersecure.local" | sudo tee -a /etc/hosts
```

On Windows, open a text editor with administrator permissions and update:

```text
C:\Windows\System32\drivers\etc\hosts
```

Add the hostname mapping only if it is not already present.

If running the application on a remote server, use the appropriate server address and hostname configuration instead.

### 4. Validate Docker Compose Configuration

```bash
docker compose config --quiet
```

### 5. Build and Start the Application

```bash
docker compose up --build
```

To run the application in detached mode:

```bash
docker compose up -d --build
```

### 6. Verify Service Status

```bash
docker compose ps
```

### 7. Inspect Application Logs

```bash
docker compose logs -f
```

Additional startup and troubleshooting instructions are available in:

[Getting Started Guide](docs/getting-started.md)

---

## Environment Configuration

FolderSecure uses environment variables for sensitive application and infrastructure configuration.

The repository provides an example environment file:

```text
.env.example
```

### Important Environment Variables

| Variable | Purpose |
|---|---|
| `POSTGRES_PASSWORD` | PostgreSQL database authentication |
| `JWT_SECRET` | Application token signing configuration |
| `LOG_HMAC_KEY` | Audit log integrity key |
| `ADMIN_BOOTSTRAP_TOKEN` | Initial administrator enrollment authorization |
| `ADMIN_EMAIL` | Administrator bootstrap account identifier |

The complete environment variable definitions are documented in the configuration files and getting-started documentation.

### Generate Secure Random Values

Where OpenSSL is available:

```bash
openssl rand -base64 32
```

Generate separate random values for each independent secret.

Ensure that generated values satisfy the application's expected formats and validation requirements.

### Environment Security Rules

- Do not commit the real `.env` file.
- Do not publish actual administrator identifiers.
- Do not reuse secrets across independent security mechanisms.
- Do not commit database credentials.
- Do not commit authentication or audit integrity keys.
- Do not publish certificate private keys.
- Use placeholder values in public example configuration files.

---

## Administrator Initialization

The initial backend startup is designed to apply database migrations and prepare the bootstrap administrator account.

The administrator must enroll a passkey through the dedicated setup workflow.

### Administrator Enrollment

After the application starts, navigate to:

```text
https://app.foldersecure.local/admin/setup
```

Use the locally configured administrator account identifier and bootstrap token to complete the enrollment process.

### Conceptual Bootstrap Workflow

```mermaid
flowchart TD
    A[Configure Bootstrap Credentials] --> B[Start Application]

    B --> C[Database Migrations]
    C --> D[Bootstrap Administrator Account]

    D --> E[Administrator Setup Interface]

    E --> F[Validate Bootstrap Credentials]
    F --> G[Enroll Administrator Passkey]

    G --> H[Administrator Access]
```

Protect bootstrap credentials and review their lifecycle and rotation requirements before deploying the application.

Detailed documentation:

[Administrator Bootstrap Guide](docs/admin-bootstrap.md)

---

## Application Access

Once the application services are running, access the configured interfaces.

| Service | Address | Purpose |
|---|---|---|
| Frontend | `https://app.foldersecure.local` | React web application |
| API | `https://api.foldersecure.local` | Fastify backend API |
| Administrator Setup | `https://app.foldersecure.local/admin/setup` | Initial administrator enrollment |
| Grafana | `http://localhost:3200` | Security monitoring dashboards |
| step-ca | `https://localhost:9000` | Internal certificate authority development access |

These addresses reflect the documented local development configuration.

Actual availability depends on Docker Compose settings, hostname configuration, certificates, and published ports.

### Local Certificate Trust

The application's development TLS certificate is issued by the internal step-ca certificate authority.

Browsers may initially reject the certificate because the internal CA is not trusted by the operating system.

For a controlled local development environment:

- Obtain the correct public root CA certificate from the configured step-ca storage.
- Verify the certificate's identity before importing it.
- Configure trust using the appropriate operating system or browser procedure.
- Keep all certificate private keys confidential.

The original deployment documentation references the `stepca_data` volume for internal CA resources.

Do not disable certificate verification globally or trust an unknown certificate authority.

For native localhost development and alternative WebAuthn testing workflows, refer to:

[Getting Started Guide](docs/getting-started.md)

---

## Docker Lifecycle Management

### Start the Application

```bash
docker compose up -d
```

### Rebuild and Start

```bash
docker compose up -d --build
```

### Stop the Application

```bash
docker compose down
```

This normally preserves named persistent volumes.

### Restart Services

```bash
docker compose restart
```

### Check Service Status

```bash
docker compose ps
```

### List Configured Services

```bash
docker compose config --services
```

### View Application Logs

```bash
docker compose logs
```

### Follow Logs

```bash
docker compose logs -f
```

### View Backend Logs

```bash
docker compose logs -f backend
```

### View Recent Logs

```bash
docker compose logs --tail=100
```

### Inspect Docker Networks

```bash
docker network ls
```

### Inspect Docker Volumes

```bash
docker volume ls
```

### Monitor Container Resource Usage

```bash
docker stats
```

### Update Available Container Images

```bash
docker compose pull
docker compose up -d --build
```

Review image compatibility, database migration requirements, backup procedures, and configuration changes before updating an existing environment.

> [!CAUTION]
> Avoid removing persistent Docker volumes unless the associated data is disposable or properly backed up. Volume removal may permanently delete medical records, certificate authority data, database records, and security logs.

---

## Testing and Quality Assurance

FolderSecure includes frontend PDF validation tests, cryptographic application modules, request schemas, and security-related infrastructure configuration.

### Existing Test Resource

```text
client/src/utils/validatePdf.test.ts
```

### Security Validation Areas

The following areas are important for evaluating the application.

| Area | Validation Objective |
|---|---|
| WebAuthn | Registration and authentication response verification |
| DPoP | Proof validation and replay protection |
| Sessions | Access and refresh token lifecycle |
| Encryption | Encryption and decryption correctness |
| Key Wrapping | Authorized device-specific key recovery |
| Access Control | Prevention of unauthorized record access |
| Medical Record Sharing | Correct authorization and approval behavior |
| PKI | Certificate issuance, validation, and revocation |
| mTLS | Doctor client certificate authentication |
| Audit Logging | Detection of invalid HMAC-chain records |
| Network Security | Service isolation and restricted exposure |
| File Validation | Handling of valid and invalid document inputs |

These are recommended validation areas and should not be interpreted as a claim that automated tests exist for every security mechanism.

### Frontend Development Commands

After installing the client dependencies:

```bash
cd client
pnpm install
pnpm run
```

Use the scripts listed in `client/package.json` to execute available development, build, lint, or testing commands.

### Backend Development Commands

From the project root:

```bash
cd server
pnpm install
pnpm run
```

Use the scripts defined in `server/package.json`.

Additional database and development configuration is described in the getting-started documentation.

### Security Verification

Before production deployment, the application should undergo:

- Independent security assessment.
- Authentication and authorization testing.
- Cryptographic implementation review.
- Dependency vulnerability assessment.
- Infrastructure configuration review.
- Data protection assessment.
- Backup and recovery testing.

No claim of complete test coverage, successful penetration testing, or independent security certification is made.

---

## Security Considerations

FolderSecure incorporates multiple security-focused design mechanisms.

Nevertheless, the presence of cryptographic protocols and secure infrastructure configuration does not establish that the application is free from vulnerabilities.

### Confidentiality

The application is designed to protect medical document contents using browser-side encryption.

Confidentiality depends on correct implementation, secure client execution, appropriate key handling, and trustworthy application delivery.

### Authentication

WebAuthn reduces reliance on reusable passwords.

Authentication security also depends on registration workflows, credential verification, session handling, and recovery procedures.

### Authorization

Every sensitive backend operation should independently validate user, device, and record permissions.

Frontend navigation restrictions must not replace backend authorization checks.

### Cryptographic Security

The following areas require careful review:

- Secure random number generation.
- Encryption nonce uniqueness.
- Authentication tag verification.
- Cryptographic key separation.
- Device key storage.
- Key wrapping correctness.
- Key recovery and rotation.
- Protection against client-side script compromise.
- Public key authenticity.

### Certificate Infrastructure

- Protect root and intermediate CA private keys.
- Restrict certificate issuance permissions.
- Review certificate revocation behavior.
- Protect doctor client certificate private keys.
- Review certificate expiration and renewal procedures.
- Validate trusted CA configuration.

### Audit Log Integrity

HMAC chaining is intended to make unauthorized modifications detectable.

Protect the HMAC key, verifier configuration, trusted chain state, and log storage infrastructure.

Audit logs must not contain unnecessary sensitive medical or authentication data.

### Network Security

- Minimize unnecessary public service exposure.
- Restrict development-only infrastructure ports.
- Protect the Docker API.
- Review network isolation.
- Review reverse proxy headers and trust boundaries.
- Enforce appropriate TLS configuration.
- Review rate-limiting behavior.

### Data Protection

- Use synthetic medical documents for demonstrations.
- Do not include real patient information.
- Do not upload genuine medical records to the public repository.
- Exclude private documents and identifiers.
- Review metadata exposure.
- Protect persistent volumes and backups.

### Healthcare Compliance

FolderSecure is a technical security-focused software project.

It is not represented as a certified medical information system.

No claim of GDPR, HIPAA, clinical, or regulatory compliance is made.

Any real-world healthcare deployment would require independent legal, privacy, security, operational, and regulatory assessment.

### Responsible Vulnerability Reporting

Potential vulnerabilities should be reported through an appropriate private disclosure channel.

Avoid publishing sensitive vulnerability details, cryptographic secrets, or real medical information in public issue discussions.

---

## Version Control and Sensitive Data

The repository is intended to contain source code, configuration templates, and technical documentation.

Sensitive runtime artifacts should remain outside version control.

Examples include:

```gitignore
.env
.env.*
!.env.example

*.key
*.pem
*.p12
*.pfx
*.jks
*.keystore

step-ca/secrets/
step-ca/db/
secure_storage/
acme.json

node_modules/
dist/
coverage/

.idea/
.vscode/
.claude/

*.log
*.db
*.sqlite
*.dump
*.backup
```

These are illustrative exclusions. Refer to the repository's actual `.gitignore` configuration.

Public certificate files should be distinguished from private keys and sensitive certificate authority data.

Adding files to `.gitignore` does not remove previously committed information from Git history.

---

## Documentation Index

FolderSecure includes detailed documentation covering application architecture, security mechanisms, configuration, and operational workflows.

### General Documentation

| Document | Contents |
|---|---|
| [Architecture](docs/architecture.md) | Service architecture, ports, routing, data flows, and database design |
| [Getting Started](docs/getting-started.md) | Environment variables, installation, startup, troubleshooting, and development configuration |
| [Administrator Bootstrap](docs/admin-bootstrap.md) | Initial administrator enrollment, capabilities, credentials, and bootstrap lifecycle |

### Security Documentation

| Document | Contents |
|---|---|
| [Security Overview](docs/security/README.md) | Security architecture and documentation index |
| [Authentication](docs/security/authentication.md) | WebAuthn, DPoP, token handling, and authentication middleware |
| [End-to-End Encryption](docs/security/e2e-encryption.md) | Record DEKs, AES-GCM, key wrapping, and backend visibility |
| [Session Management](docs/security/sessions.md) | Access tokens, refresh tokens, DPoP binding, replay protection, and revocation |
| [PKI and Mutual TLS](docs/security/pki-mtls.md) | Internal certificate authority, doctor certificates, Traefik mTLS, and certificate lifecycle |
| [HMAC Logging](docs/security/hmac-logging.md) | Audit events, HMAC chaining, integrity verification, and monitoring |
| [Network Security](docs/security/networking.md) | Docker networks, service exposure, proxy headers, and infrastructure security |
| [Zero-Knowledge Proofs](docs/security/zkp.md) | Implementation status and distinction between formal ZKPs and proof-of-possession mechanisms |

### Configuration Resources

- [Docker Compose Configuration](docker-compose.yml)
- [Environment Configuration Example](.env.example)
- [Database Schema](server/prisma/schema.prisma)
- [Nginx Configuration](nginx/nginx.conf)
- [Traefik mTLS Configuration](traefik/dynamic/mtls.yml)
- [Doctor Certificate Template](step-ca/templates/doctor-client.tpl)
- [Grafana Alloy Configuration](logging/alloy/config.alloy)
- [Loki Configuration](logging/loki/loki-config.yaml)

---

## Future Improvements

The following enhancements are proposed as potential future development directions.

### Application Security

- [ ] Conduct an independent application security assessment.
- [ ] Expand automated authentication and authorization tests.
- [ ] Introduce additional security regression tests.
- [ ] Review cryptographic implementation correctness.
- [ ] Expand threat modeling documentation.
- [ ] Review client-side content security policies.
- [ ] Introduce automated dependency vulnerability scanning.

### Cryptographic Key Management

- [ ] Evaluate improved key rotation workflows.
- [ ] Review secure account recovery procedures.
- [ ] Expand device revocation testing.
- [ ] Evaluate secure record rekeying after access revocation.
- [ ] Review key storage protection.
- [ ] Expand cryptographic interoperability testing.

### Authentication and Authorization

- [ ] Expand WebAuthn compatibility testing.
- [ ] Review account enrollment and recovery processes.
- [ ] Expand DPoP replay protection tests.
- [ ] Review session revocation behavior.
- [ ] Expand authorization regression testing.

### PKI and Infrastructure

- [ ] Automate certificate renewal workflows.
- [ ] Review certificate lifecycle and revocation enforcement.
- [ ] Evaluate stronger certificate authority isolation.
- [ ] Introduce additional container security controls.
- [ ] Define separate production and development configurations.
- [ ] Review restricted Docker API permissions.

### Audit Logging and Monitoring

- [ ] Expand integrity verification testing.
- [ ] Evaluate externally anchored audit chain checkpoints.
- [ ] Review audit log retention policies.
- [ ] Expand security alert configuration.
- [ ] Evaluate protected long-term audit storage.
- [ ] Improve incident response documentation.

### Healthcare Application Features

- [ ] Expand accessibility support.
- [ ] Improve medical record organization.
- [ ] Enhance patient consent management interfaces.
- [ ] Improve security-related user feedback.
- [ ] Expand device management interfaces.
- [ ] Improve responsive application layouts.

### DevSecOps

- [ ] Introduce GitHub Actions workflows.
- [ ] Automate frontend and backend security checks.
- [ ] Integrate secret scanning.
- [ ] Introduce software composition analysis.
- [ ] Generate software bills of materials.
- [ ] Integrate container vulnerability scanning.
- [ ] Automate reproducible container builds.

### Operational Security

- [ ] Document secure backup and restoration workflows.
- [ ] Evaluate disaster recovery requirements.
- [ ] Review privacy and regulatory requirements.
- [ ] Introduce formal security incident response procedures.
- [ ] Evaluate production monitoring and availability requirements.

These items describe proposed improvements rather than completed functionality.

---

## Technical Skills Demonstrated

FolderSecure collectively demonstrates practical software engineering and cybersecurity capabilities across multiple technical domains.

### Application Security Engineering

- Defense-in-depth architecture.
- Secure application design.
- Authentication and authorization.
- Device-specific access control.
- Cryptographic security mechanisms.
- Session lifecycle management.
- Replay protection.
- Secure medical data handling.
- Security-focused infrastructure configuration.

### Applied Cryptography

- Authenticated encryption using AES-GCM.
- Public-key cryptography.
- Per-record data-encryption keys.
- Device-specific key wrapping.
- Cryptographic proof of possession.
- JWT and JOSE-related operations.
- JSON Web Key representation.
- HMAC-based integrity verification.
- Certificate signing requests.
- Cryptographic key lifecycle considerations.

### Identity and Access Management

- WebAuthn authentication.
- Passkey integration.
- Sender-constrained tokens.
- DPoP verification.
- Device management.
- Access and refresh token handling.
- Patient-controlled authorization.
- Healthcare professional approval workflows.

### Public Key Infrastructure

- Internal certificate authority configuration.
- Root and intermediate trust hierarchy.
- Client certificate management.
- Mutual TLS integration.
- Certificate issuance and revocation operations.
- Certificate lifecycle management.
- TLS trust configuration.

### Frontend Engineering

- React 19.
- TypeScript.
- Vite.
- Zustand state management.
- React Router.
- Browser-side cryptography.
- Medical record management interfaces.
- WebAuthn browser integration.
- Device management interfaces.
- Frontend and backend API integration.

### Backend Engineering

- Fastify 5.
- Node.js 22.
- TypeScript.
- Modular API routing.
- Application request schemas.
- Authentication middleware.
- Cryptographic verification.
- Medical record sharing workflows.
- Backend authorization.
- Audit event generation.

### Database Engineering

- PostgreSQL.
- Prisma ORM.
- Relational database modeling.
- SQL migrations.
- Application data persistence.
- Authentication-related data management.
- Device and authorization relationships.
- Encrypted key metadata management.

### DevOps and DevSecOps

- Docker containerization.
- Docker Compose orchestration.
- Secure service configuration.
- Traefik reverse proxy.
- Nginx configuration.
- Docker network segmentation.
- Restricted Docker API integration.
- Environment-based secret configuration.
- TLS and mutual TLS infrastructure.

### Security Monitoring and Observability

- HMAC-chained audit logs.
- Log integrity verification.
- Grafana Alloy.
- Loki log aggregation.
- Grafana dashboard configuration.
- Security alert configuration.
- Security event monitoring.
- Container-based logging infrastructure.

### Collaborative Software Development

- Team-based security engineering.
- Shared codebase management.
- Integration of independently organized components.
- Technical coordination.
- Modular software architecture.
- Collaborative problem-solving.
- Security and infrastructure documentation.

---

## Project Status

FolderSecure presents an implementation of a security-focused medical records management platform developed through collaborative software engineering.

The repository demonstrates the project's application architecture, cryptographic mechanisms, authentication workflows, infrastructure configuration, and technical documentation.

Production readiness, security assurance, clinical suitability, and regulatory compliance require additional independent assessment.

---

## Acknowledgments

FolderSecure was developed through a collaborative team effort.

Acknowledgment is given to all project contributors for their collective work in application development, security engineering, applied cryptography, authentication, database management, infrastructure, monitoring, and technical documentation.

The project also utilizes technologies maintained by the open-source software community.

- [React](https://react.dev/)
- [TypeScript](https://www.typescriptlang.org/)
- [Node.js](https://nodejs.org/)
- [Fastify](https://fastify.dev/)
- [Prisma](https://www.prisma.io/)
- [PostgreSQL](https://www.postgresql.org/)
- [SimpleWebAuthn](https://simplewebauthn.dev/)
- [Vite](https://vite.dev/)
- [Zustand](https://zustand.docs.pmnd.rs/)
- [Docker](https://www.docker.com/)
- [Traefik](https://traefik.io/)
- [Nginx](https://nginx.org/)
- [Smallstep](https://smallstep.com/)
- [Grafana](https://grafana.com/)
- [Grafana Alloy](https://grafana.com/oss/alloy/)
- [Grafana Loki](https://grafana.com/oss/loki/)
- [pnpm](https://pnpm.io/)

---

## License

This repository presents a collaborative software development project.

No additional open-source license is granted through this README.

Use, modification, publication, and redistribution of the source code remain subject to the applicable rights, existing licenses, and permissions of the project contributors.

Third-party libraries, software components, documentation, images, and infrastructure resources remain subject to their respective licenses.

---

<p align="center">
  <strong>FolderSecure — Secure Medical Records Platform</strong>
</p>

<p align="center">
  Application Security · Applied Cryptography · End-to-End Encryption
</p>

<p align="center">
  WebAuthn · DPoP · PKI · Mutual TLS · Secure Infrastructure
</p>

<p align="center">
  Full-Stack Development · DevSecOps · Security Monitoring
</p>

<p align="center">
  Developed through collaborative teamwork.
</p>
