# CloudSentinel: A Comprehensive Technical Specification for a Zero-Trust, Confidential-Computing, and Post-Quantum Cryptographic Cloud Security Orchestration Platform

> ## Status: design specification, not an implementation report
>
> This document describes the **target architecture** for CloudSentinel — including
> Go and Python microservices, an Apache Kafka broker, PyTorch models, `liboqs`
> bindings, and attestation quote verification against Intel PCS / AMD KDS.
>
> **The code in this repository implements a subset of it.** Where the two differ,
> the code is the authority. See the capability table in
> [README.md](../README.md) for what actually runs, which is summarised as:
>
> | Described here | Implemented as |
> | --- | --- |
> | PQC via `liboqs` / `pyoqs` | Real ML-KEM-768 and ML-DSA-65 via `@noble/post-quantum` (JS, in-process) |
> | Attestation Engine in Go verifying SEV-SNP quotes | Not implemented. The UI reports "not connected" and never returns a verdict. |
> | PyTorch / reinforcement-learning anomaly detection | A documented rule-based heuristic. No model, no training set, no precision/recall. |
> | Python FastAPI + OPA policy engine | Trust scoring in the Node backend using the weighted formula this document specifies. |
> | Kafka message broker | In-process event bus plus WebSockets. |
> | Multi-language microservices | A single Node/Express service. |
>
> Sections below that describe benchmarks, deployment topologies, or paper-ready
> results refer to the target system and have not been measured against this build.

---

## 1. Project Overview & Research Context

### 1.1 The Research Gap
Traditional cloud security architectures rely on perimeter-based paradigms, assuming that once a user, service, or packet crosses the boundary of a Virtual Private Cloud (VPC), API gateway, or firewalled subnetwork, it is implicitly trusted. In modern cloud ecosystems—characterized by multi-tenancy, serverless computing, dynamic containerization, and distributed API integrations—the perimeter is obsolete. Adversaries routinely exploit lateral movement, credential theft, and misconfigured access rules.

To resolve these vulnerabilities, security researchers and practitioners have proposed three distinct paradigms:
1. **Zero Trust Architecture (ZTA)**: Continuous authentication, authorization, and validation of every transaction.
2. **Confidential Computing (CC)**: Encrypting data during processing using hardware-enforced Trusted Execution Environments (TEEs).
3. **Post-Quantum Cryptography (PQC)**: Mitigating quantum threats by transitioning from classical public-key cryptography (RSA, ECDSA, ECDH) to quantum-resistant lattice-based and hash-based algorithms.

However, a critical **Research Gap** exists in the industry: **these three paradigms are treated as isolated security silos**. Existing platforms implement Zero Trust policy engines that lack visibility into whether a workload is running inside a secure, hardware-verified TEE. PQC migration roadmaps focus purely on transport layer security, ignoring the identity of the entities negotiating those quantum-safe channels. Confidential Computing enclaves verify code measurements at startup but do not dynamically check user session trust scores during runtime operations. 

CloudSentinel addresses this gap. It is an integrated cloud security orchestration platform designed to validate a unified security posture where Zero Trust policies, Confidential Computing attestation metrics, and Post-Quantum cryptographic agility are mutually dependent and continuously verified.

---

### 1.2 Validation of Core Research Questions (SLR Context)
This prototype is designed to operationalize and validate the findings from a Systematic Literature Review (SLR) titled *"Advancing Cloud Security with Zero Trust, Confidential Computing, and Post-Quantum Cryptography"*. It directly addresses the three core research questions:

#### RQ1: What are the major cloud security threats, vulnerabilities, and enduring challenges (2020–2025)?
* **Threat Landscape Mapping**: CloudSentinel simulates and monitors real-world threats including:
  * **Harvest-Now-Decrypt-Later (HNDL)**: Adversaries recording encrypted cloud traffic to decrypt it once cryptanalytically relevant quantum computers (CRQCs) emerge.
  * **Hypervisor Escape / Side-Channel Attacks**: Exploitation of shared hardware in multi-tenant environments to leak keys.
  * **Lateral Movement and Credential Theft**: Exploits where attackers bypass initial perimeters and compromise internal services.
* **Validation Mechanism**: The platform maps active threats to specific mitigation engines. For example, HNDL attacks are quantified by the PQC Migration Engine's Risk Calculator, while hypervisor escapes are mitigated by AMD SEV-SNP/Intel TDX hardware isolation verified by the Attestation Module.

#### RQ2: What state-of-the-art solutions and architectural paradigms (ZTA, CC, PQC) have been proposed?
* **Integration of Paradigms**: The platform implements these state-of-the-art solutions in a single, functional prototype:
  * **ZTA**: Continuous trust verification based on NIST SP 800-207, utilizing context-aware telemetry (geo-velocity, device compliance, user behavior).
  * **CC**: Remote attestation of hardware enclaves (Intel SGX, AMD SEV, Intel TDX) to ensure execution integrity.
  * **PQC**: Implementation of NIST-standardized algorithms (ML-KEM/Kyber, ML-DSA/Dilithium) to secure communication channels.
* **Validation Mechanism**: CloudSentinel demonstrates the feasibility of combining these paradigms. The platform evaluates whether a client is authorized (ZTA) to access a database, requiring the service hosting the database to run inside an attested enclave (CC), and verifying that all data transmission occurs over a quantum-safe channel (PQC).

#### RQ3: What gaps, limitations, and future directions persist?
* **Orchestration Overhead**: The platform measures and documents the performance costs associated with integrating these paradigms. Specifically, it profiles:
  * The computational overhead of hybrid (classical + PQC) TLS handshakes.
  * The latency of continuous remote attestation checks.
  * The processing delays of multi-agent reinforcement learning (MARL) anomaly detection models.
* **Validation Mechanism**: Through real-time telemetry dashboards and benchmarking frameworks, the prototype quantifies these overheads, providing concrete data to answer RQ3.

---

### 1.3 The "Operationalization Gap"
While security standards (such as NIST SP 800-207 for Zero Trust or NIST SP 800-53 for security controls) provide comprehensive theoretical frameworks, organizations face a significant **Operationalization Gap** when deploying them. This gap arises from:
* **Policy Complexity**: Developing and maintaining Open Policy Agent (Rego) policies that accurately represent dynamic trust boundaries without disrupting system availability.
* **Cryptographic Agility Limitations**: The difficulty of migrating legacy applications to new PQC algorithms without breaking interoperability or exceeding network latency budgets.
* **TEE Deployment Friction**: The engineering effort required to refactor applications to run inside hardware enclaves (e.g., managing memory page size limits, system call constraints, and quote generation APIs).

CloudSentinel bridges this gap by providing a **unified orchestration layer**. It abstract the complexities of OPA policy evaluations, hardware attestation, and quantum key exchanges into clear API endpoints, automated workflows, and a visual compliance dashboard, enabling organizations to deploy these advanced security controls.

---

### 1.4 The "Attestation Trust Dilemma"
In traditional cloud environments, clients rely on the Cloud Service Provider (CSP) to maintain host integrity. This introduces the **Attestation Trust Dilemma**: a client must blindly trust that the hypervisor, operating system, and administrative accounts of the provider have not been compromised.

Confidential Computing mitigates this by utilizing hardware-rooted Trusted Execution Environments (TEEs). The hardware CPU acts as an independent root of trust, generating a cryptographic **quote** that contains measurements of the software running inside the TEE. This quote is signed by a private key burned into the processor during manufacturing.

CloudSentinel's Attestation Module solves the Attestation Trust Dilemma by establishing a **Zero-Trust Verification Loop**:
1. The workload requests access to data.
2. The Attestation Module issues a random cryptographic challenge (nonce).
3. The workload's TEE signs the challenge alongside its current memory measurements (MRENCLAVE, MRSIGNER) to generate a quote.
4. The Attestation Module validates the quote using the CPU manufacturer's public certificates (Intel PCS, AMD KDS), verifying host integrity without trusting the CSP's operating system or hypervisor.

```
+--------------------+                 +--------------------+                 +--------------------+
|  Workload (in TEE) |                 | Attestation Module |                 |  Intel/AMD CA      |
+--------------------+                 +--------------------+                 +--------------------+
          |                                       |                                      |
          |----- 1. Request Data Access --------->|                                      |
          |<---- 2. Issue Challenge (Nonce) ------|                                      |
          |                                       |                                      |
          |----- 3. Generate Quote & Sign ------->|                                      |
          |         (Nonce + CPU Measurements)    |                                      |
          |                                       |----- 4. Retrieve Root Certificates ->|
          |                                       |<---- 5. Verify Authenticity ---------|
          |                                       |                                      |
          |                                       |-- 6. Verify Quote Measurements ----->|
          |<---- 7. Access Granted / Denied ------|                                      |
```

---

### 1.5 The "Regulatory Incommensurability" Problem
Global enterprises must comply with conflicting data protection regulations (e.g., EU's GDPR, US CLOUD Act, HIPAA, and localized data residency laws). A cloud security architecture that is compliant in one jurisdiction may violate laws in another. For example, GDPR mandates that personal data cannot be transferred outside the EU, while the US CLOUD Act permits US law enforcement to demand access to data held by US-based providers, regardless of where it is stored.

This is the **Regulatory Incommensurability** problem. It leads to:
* **Shadow Data**: Encrypted backups or logs residing in unknown geographical regions to bypass local regulations.
* **Compliance Fragmentations**: Separate, siloed applications running in different regions, increasing operational complexity and security risks.

CloudSentinel addresses this problem by combining Confidential Computing and Post-Quantum Cryptography:
* **Confidential Data Processing**: By processing regulatory-sensitive data (e.g., PHI, PII) inside hardware-attested TEEs, the data remains encrypted in memory, ensuring that even if the physical host is accessed under foreign warrants, the data cannot be read in plaintext.
* **Quantum-Resistant Storage & Transport**: Utilizing PQC (ML-KEM, ML-DSA) ensures that intercepted data remains resistant to future cryptanalysis, maintaining long-term compliance with strict data privacy regulations.

---

## 2. System Architecture

CloudSentinel is designed as a distributed microservices platform, utilizing specialized engines to handle Zero Trust policies, hardware attestation, quantum-safe cryptography, and AI threat detection.

### 2.1 ASCII Architecture Diagram

```
                                    +-----------------------+
                                    |    React Frontend     |
                                    | (Zustand/WebSockets)  |
                                    +-----------------------+
                                                |
                                                v (HTTPS / WSS)
                                    +-----------------------+
                                    |   Kong API Gateway    |
                                    |   (JWT & Rate Limit)  |
                                    +-----------------------+
                                                |
        +-----------------------+---------------+-----------------------+-----------------------+
        |                       |                                       |                       |
        v                       v                                       v                       v
+----------------+      +----------------+                      +----------------+      +----------------+
|   ZTA Engine   |      | CC Attestation |                      | PQC Migration  |      |   AI Anomaly   |
| (Python/FastAPI)      |  (Go / SGX)    |                      | Engine (Python)|      | Engine (PyTorch)
+----------------+      +----------------+                      +----------------+      +----------------+
        |                       |                                       |                       |
        | (gRPC / OPA)          | (mTLS Verification)                   | (liboqs / Agility)    | (Model Predict)
        v                       v                                       v                       v
+-------------------------------------------------------------------------------------------------------+
|                                    Apache Kafka Event Stream                                          |
|                (Topics: trust-updates, attestation-events, threat-alerts, pqc-events)                 |
+-------------------------------------------------------------------------------------------------------+
        ^                                       ^                                       ^
        |                                       |                                       |
        v                                       v                                       v
+----------------+                      +----------------+                      +----------------+
|   PostgreSQL   |                      |     Redis      |                      |   InfluxDB     |
| (Relational DB)|                      | (Cache/Token)  |                      | (Time-Series)  |
+----------------+                      +----------------+                      +----------------+
        ^                                                                               ^
        |                                                                               |
        +----------------------------------- Prometheus / ELK Stack --------------------+
```

---

### 2.2 System Components and Technology Stack

#### ZTA Identity Engine (Python/FastAPI)
* **Role**: Orchestrates authorization, computes session trust scores, and evaluates access policies.
* **Core Technologies**: Python 3.11, FastAPI, SQLAlchemy, Open Policy Agent (OPA) client.
* **Responsibilities**:
  * Calculates real-time trust scores based on multi-factor telemetry.
  * Interfaces with OPA to execute policy decisions (Rego).
  * Manages user/device session lifecycles, issuing short-lived JSON Web Tokens (JWTs).

#### CC Attestation Module (Go)
* **Role**: Simulates and verifies remote attestation quotes for Intel SGX, AMD SEV-SNP, and Intel TDX enclaves.
* **Core Technologies**: Go 1.21, `github.com/google/go-sev-guest` (for simulated AMD SEV quote verification), gRPC.
* **Responsibilities**:
  * Simulates enclave quote generation using cryptographic measurements (MRENCLAVE, MRSIGNER).
  * Verifies attestation quotes against manufacturer roots of trust.
  * Implements the "Duet" TEE architecture, exposing APIs for both process-level (SGX) and VM-level (SEV/TDX) attestation.

#### PQC Migration Engine (Python)
* **Role**: Analyzes cryptographic inventories, manages quantum risk profiles, and coordinates PQC algorithm rollouts.
* **Core Technologies**: Python 3.11, `pyoqs` (Python wrapper for `liboqs`), cryptography.io.
* **Responsibilities**:
  * Calculates Harvest-Now-Decrypt-Later (HNDL) risk exposure values.
  * Manages quantum-safe keys (ML-KEM/Kyber, ML-DSA/Dilithium).
  * Operates a hybrid transport simulation, testing dual-key negotiations (ECDH + ML-KEM).

#### AI Anomaly Detection Engine (Python/PyTorch)
* **Role**: Runs reinforcement learning models to detect real-time behavioral anomalies and optimize response actions.
* **Core Technologies**: Python 3.11, PyTorch, Ray/RLlib (Multi-Agent RL), NumPy, Pandas.
* **Responsibilities**:
  * Executes agent actions to mitigate threats (quarantine, block, alert).
  * Utilizes federated learning methods for secure local training, aggregating global updates.
  * Outputs model accuracy metrics and feature importance arrays to the unified dashboard.

#### API Gateway (Kong / Nginx)
* **Role**: Central ingress point for all frontend requests, applying rate limiting and basic authentication verification.
* **Core Technologies**: Kong Gateway, Lua scripts, Redis.
* **Responsibilities**:
  * Validates ingress JWT tokens, cross-referencing blacklists stored in Redis.
  * Applies rate limits (e.g., max 100 requests/minute per API key).
  * Routes requests to back-end microservices.

#### Message Broker (Apache Kafka)
* **Role**: Decentralized event pipeline, facilitating asynchronous communication across microservices.
* **Core Technologies**: Kafka 3.4, Zookeeper.
* **Responsibilities**:
  * Stream trust score fluctuations (`trust-updates`), attestation failures (`attestation-events`), and detected threats (`threat-alerts`).
  * Decouples ingestion from analysis, allowing the AI Anomaly Detection Engine to consume raw telemetry without blocking API responses.

#### Databases
* **PostgreSQL 15**: Serves as the relational store of truth (users, registered devices, security policies, and compliance controls).
* **Redis 7**: High-speed cache storing active sessions, OPA policy evaluation cache, and JWT blacklists.
* **InfluxDB 2**: High-throughput time-series store tracking metric histories (network package sizes, attestation latencies, trust score history).

---

### 2.3 Mermaid Sequence Diagram: Integrated Access Control Flow

This diagram illustrates how ZTA, CC, and PQC are integrated during a single client request.

```mermaid
sequenceDiagram
    autonumber
    actor User as Client (Hybrid TLS)
    participant GW as Kong API Gateway
    participant ZTA as ZTA Engine
    participant CC as CC Attestation
    participant PQC as PQC Migration Engine
    participant AI as AI Anomaly Engine
    participant DB as PostgreSQL

    Note over User, GW: Hybrid Key Exchange (ECDH + ML-KEM)
    User->>GW: POST /api/v1/workload-data (Encrypted with Hybrid Key)
    GW->>PQC: Verify hybrid TLS cipher & key integrity
    PQC-->>GW: Key validated (Quantum-Resistant Session Active)
    
    GW->>ZTA: Authenticate Session (Context: IP, Time, Location)
    ZTA->>DB: Query User & Device Profiles
    DB-->>ZTA: Profile details retrieved
    ZTA->>ZTA: Calculate Trust Score S
    
    alt Trust Score S < 50
        ZTA-->>GW: DENY (Access Denied: Trust Score Too Low)
        GW-->>User: HTTP 403 Forbidden
    else Trust Score S >= 50
        ZTA-->>GW: Access Allowed, Trust Score = S
    end

    GW->>CC: Validate target TEE Attestation (MRENCLAVE)
    CC->>CC: Generate Challenge & Validate Quote
    alt Quote Signature or Hash Mismatch
        CC-->>GW: DENY (Enclave Tampered or Untrusted Platform)
        GW-->>User: HTTP 500 Cryptographic Attestation Failed
    else Quote Validated
        CC-->>GW: TEE Verified (Integrity Confirmed)
    end

    GW->>AI: Predict threat probability based on current payload
    AI-->>GW: Threat Probability = P (Low Risk)
    
    GW->>User: HTTP 200 OK (Payload Processed securely inside TEE)
```

---

## 3. Module-by-Module Specifications

### 3.1 Zero Trust Identity Engine

#### Trust Score Algorithm
The Zero Trust Engine uses a weighted formula to calculate trust scores. Telemetry is evaluated dynamically at every authorization request. The trust score \(S\) is calculated as:

\[ S = w_{I} \cdot I(t) + w_{D} \cdot D(t) + w_{B} \cdot B(t) + w_{N} \cdot N(t) \]

Where the weights are defined as:
* \(w_{I} = 0.30\) (Identity Weight)
* \(w_{D} = 0.25\) (Device Weight)
* \(w_{B} = 0.25\) (Behavioral Weight)
* \(w_{N} = 0.20\) (Network Weight)

The sub-components are evaluated dynamically based on the following metrics:

##### Identity Score (\(I\))
* **MFA Strength**: Password-only = 20%, Password+SMS = 60%, Password+TOTP/FIDO2 = 100%.
* **Role/Privilege**: Higher privilege roles (e.g., Domain Admin) are penalized by 10% to enforce strict verification.
* **Authentication Expiry**: Decreases linearly as session age increases:
  \[ I_{expiry} = 100 - \left( \frac{\text{SessionAge}}{\text{MaxSessionAge}} \times 100 \right) \]

##### Device Score (\(D\))
* **OS Patch Status**: Current = 100%, 1 patch behind = 80%, Outdated = 30%.
* **EDR Agent Status**: Active and reporting = 100%, Disabled = 0%.
* **Disk Encryption**: Enabled = 100%, Disabled = 0%.

##### Behavioral Score (\(B\))
* **Geo-Velocity**: Check if the distance between the current login and the previous login is physically traversable. If velocity \(v > 900 \text{ km/h}\), then \(B_{geo} = 0\), else \(100\).
* **Access Time**: Assessed against historical activity windows. Logins occurring outside standard hours are penalized:
  \[ B_{time} = \begin{cases} 100 & \text{if } t \in [\text{Working Hours}] \\ 50 & \text{otherwise} \end{cases} \]

##### Network Score (\(N\))
* **Network Segment**: Known Internal VPC = 100%, Corporate VPN = 80%, Public Internet = 40%.
* **IP Reputation**: Check against threat intelligence feeds. Blacklisted IP = 0, Clean IP = 100.

#### Open Policy Agent (Rego) Configuration
The engine compiles current telemetry and evaluates access decisions using the following OPA policy:

```rego
package cloudsentinel.authz

default allow = false

# Rules are evaluated to determine if access is permitted
allow {
    input.user.role == "Admin"
    input.session.trust_score >= 75
    input.device.disk_encrypted == true
    input.device.edr_active == true
    not session_expired
}

allow {
    input.user.role == "Analyst"
    input.session.trust_score >= 60
    input.device.edr_active == true
    not session_expired
}

allow {
    input.user.role == "Viewer"
    input.session.trust_score >= 50
    not session_expired
}

# Expiry check
session_expired {
    input.session.age_seconds > 900 # 15 minutes
}
```

#### JWT and Session Lifecycle
* **Access Token**: Short-lived (15 minutes), signed using RS256/ECDSA (or post-quantum Dilithium in hybrid mode). Contains user ID, roles, device ID, and the calculated trust score.
* **Refresh Token**: Long-lived (7 days), stored in HTTPOnly cookies with `Secure`, `SameSite=Strict` flags. Checked against the PostgreSQL database to verify validity.
* **Revocation Strategy**: When a user logs out or a security event occurs, the session is marked as revoked in PostgreSQL. The access token's unique ID (`jti`) is added to the Redis blacklist with a Time-To-Live (TTL) of 15 minutes.

---

### 3.2 Confidential Computing Attestation

#### Supported TEE Architectures

##### Intel SGX (Process-based Enclaves)
Protects specific application functions. The attestation verification process relies on the **Enclave Page Cache (EPC)** and verifies two key cryptographic measurements:
* **MRENCLAVE**: A SHA-256 hash of the enclave's code, data, and stack layout.
* **MRSIGNER**: The public key of the enclave builder, establishing trust in the signing authority.

##### AMD SEV-SNP (VM-based TEE)
Provides memory encryption and directory-level isolation for complete Virtual Machines. Attestation processes verify:
* **VMSA (Virtual Machine Save Area)**: The CPU state measurement at boot time.
* **Reverse Map Table (RMP)**: Ensures physical memory pages are mapped exclusively to a single virtual machine.

##### Intel TDX (Trust Domain Extensions)
Provides hardware-isolated virtual machines called Trust Domains (TDs). The measurement verified is the **TD-Shim** (the system boot component), ensuring the OS kernel and boot process have not been tampered with.

#### Attestation Flow
1. **Challenge Request**: The remote client requests attestation. The platform generates a unique cryptographic nonce (challenge) to prevent replay attacks.
2. **Quote Generation**: The enclave code calls the hardware instruction (e.g., `ENCLU[EGETKEY]` on SGX) to generate an attestation report. The report includes the nonce and the enclave's measurements (MRENCLAVE, MRSIGNER). This report is sent to the local **Quoting Enclave**, which signs it with an Attestation Key, producing a **Quote**.
3. **Verification**: The Quote is sent to CloudSentinel's Attestation Module. The module uses the CPU manufacturer's public key infrastructure (PKI) to verify the quote's signature.
4. **Measurement Comparison**: The module compares the MRENCLAVE and MRSIGNER fields in the quote against the **Golden Measurements** stored in the database.
5. **Continuous Checks**: A lightweight agent inside the TEE sends periodic heartbeats containing runtime integrity metrics. If a heartbeat fails or reports a changed memory measurement, the workload's attestation status is revoked.

```
       +------------------+                    +--------------------+
       |   TEE Workload   |                    | Attestation Engine |
       +------------------+                    +--------------------+
                |                                         |
                |----- 1. Request Attestation Challenge ->|
                |<---- 2. Return Random Nonce (Challenge)-|
                |                                         |
                |-- 3. Run EGETKEY & Generate Report ---->|
                |      (Includes Nonce + Measurements)    |
                |                                         |
                |-- 4. Sign Report with Attestation Key ->|
                |      (Creates Cryptographic Quote)      |
                |                                         |
                |----- 5. Submit Quote for Verification ->|
                |                                         |----- 6. Query Intel/AMD CA for Certs
                |                                         |----- 7. Verify Quote Signature
                |                                         |----- 8. Compare with Golden Measurement
                |<---- 9. Return Verification Result -----|
```

#### "Duet" TEE Architecture
The platform implements a hybrid **Duet TEE Architecture**:
* **VM-Level TEE (AMD SEV-SNP / Intel TDX)**: Runs legacy backend applications and database engines, providing comprehensive isolation for standard components.
* **Process-Level TEE (Intel SGX)**: Runs security-critical functions, such as the OPA policy evaluator and the PQC cryptographic key generation engine, isolating sensitive workloads from potential threats in the parent VM.

---

### 3.3 PQC Migration Engine

#### Cryptographic Agility and Algorithm Inventory
The PQC Migration Engine supports a hybrid environment, allowing systems to use both classical algorithms (for compliance) and quantum-safe algorithms (for long-term security).

| Algorithm | Type | Classical Security | Quantum Security | Key Size (Bytes) | Recommended Use Case |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **RSA-2048** | Classical Signature | 112 bits | 0 bits (Broken) | 256 | Legacy API verification |
| **ECDSA P-256**| Classical Signature | 128 bits | 0 bits (Broken) | 64 | TLS 1.2 / JWT signatures |
| **ML-KEM (Kyber-768)** | Lattice KEM | 192 bits | 192 bits | 1,184 | Post-quantum key exchange (TLS 1.3) |
| **ML-DSA (Dilithium-3)** | Lattice Signature | 192 bits | 192 bits | 1,971 | Post-quantum JWT & certificate signatures |
| **Falcon-512** | Lattice Signature | 128 bits | 128 bits | 897 | Fast signature verification |
| **SLH-DSA (SPHINCS+)**| Hash-based Signature| 128 bits | 128 bits | 8,080 | Long-term code signing (slow) |

#### NIST SP 800-53 Mapping
To meet regulatory requirements, the PQC migration roadmap is mapped to standard NIST SP 800-53 controls:

* **SC-13 (Cryptographic Protection)**: Systematically transition services from classical algorithms (RSA, ECC) to hybrid and quantum-resistant standards (ML-KEM, ML-DSA).
* **RA-3 (Risk Assessment)**: Incorporate Quantum Threat Timelines and data exposure windows into the organization's risk models.
* **CA-2 (Control Assessments)**: Audit key exchange configurations and signature verifications to ensure quantum-safe mechanisms are active.
* **CM-3 (Configuration Change Management)**: Define configuration baselines for PQC migration and control the rollout of quantum-safe certificates.
* **SA-10 (Developer Guidelines)**: Ensure all new internal applications are built using cryptographic agility patterns (e.g., using modular crypto libraries like OpenSSL 3.0 with OQS providers).
* **CP-9 (System Backup)**: Encrypt offline storage using quantum-safe symmetric algorithms (AES-256-GCM) to protect against historical data exposure.
* **IA-5 (Authenticator Management)**: Transition PKI identity keys, user SSH credentials, and access tokens to ML-DSA signatures.

#### Hybrid Mode Implementation
To maintain compatibility with legacy clients and meet current regulatory standards, the platform runs a **Hybrid Cryptographic Layer**:
* **Dual Certificates**: Certificates contain both an ECDSA P-256 public key and an ML-DSA (Dilithium) public key.
* **Parallel Negotiation**: The TLS handshake performs both an ECDHE key exchange and an ML-KEM key exchange. The final session key is derived by combining the shared secrets from both methods:
  \[ K_{session} = \text{HKDF-Extract}(\text{ECDHE-Secret} \parallel \text{ML-KEM-Secret}) \]
  This ensures the connection remains secure even if one of the underlying algorithms is compromised.

#### Quantum Risk Calculator (Harvest-Now-Decrypt-Later)
The risk score \(R\) of an active service is calculated using the following formula:

\[ R = \frac{\text{DataSensitivity} \times D_{retention}}{Q_{timeline}} \]

Where:
* **DataSensitivity**: Scaled value from \(1\) (public data) to \(10\) (state secrets, private health records).
* **\(D_{retention}\)**: The number of years the data must remain confidential.
* **\(Q_{timeline}\)**: The estimated years until a cryptanalytically relevant quantum computer (CRQC) becomes available (default estimate: 10 years).

##### Calculated Risk Scenarios:
1. **Critical Threat (\(R \ge 5.0\))**: High-sensitivity data (e.g., medical history, value 10) with a long retention requirement (10 years) analyzed against a 10-year quantum window (\(R = \frac{10 \times 10}{10} = 10.0\)). This scenario requires immediate migration to PQC.
2. **Medium Threat (\(1.0 \le R < 5.0\))**: Moderate-sensitivity data (e.g., user profiles, value 5) with a 3-year retention requirement (\(R = \frac{5 \times 3}{10} = 1.5\)). This scenario warrants a planned rollout of hybrid mode.
3. **Low Threat (\(R < 1.0\))**: Low-sensitivity data (e.g., public logs, value 2) with a 1-year retention requirement (\(R = \frac{2 \times 1}{10} = 0.2\)). Transition can be deferred.

---

### 3.4 AI Anomaly Detection Engine (Multi-Agent RL)

#### Multi-Agent Architecture
The detection engine runs four specialized agents that interact dynamically to detect anomalies and orchestrate response actions:

```
                  +-------------------------------------------------+
                  |               OrchestratorAgent                 |
                  |  - Receives network, identity, and data states  |
                  |  - Chooses global mitigation action             |
                  |  - Calculates rewards & distributes updates     |
                  +-------------------------------------------------+
                                           ^
                                           | (State Aggregation & Action Selection)
                  +------------------------+------------------------+
                  |                        |                        |
         +-----------------+      +-----------------+      +-----------------+
         |  NetworkAgent   |      |  IdentityAgent  |      |   DataAgent     |
         |  (Flow data,    |      |  (Geo-velocity, |      |  (Read/Write,   |
         |   ports, size)  |      |   MFA, time)    |      |   bytes read)   |
         +-----------------+      +-----------------+      +-----------------+
```

1. **NetworkAgent**: Analyzes network flow records (ports, packet counts, protocol patterns).
2. **IdentityAgent**: Monitors authentication attempts (geo-velocity anomalies, login times, MFA failures).
3. **DataAgent**: Tracks database and storage access rates (file read/write volumes, query frequencies).
4. **OrchestratorAgent**: Aggregates state vectors from the three specialized agents, determines the overall threat classification, and triggers the mitigation action.

#### Reinforcement Learning Framework

##### State Space (\(S\))
A vector containing:
* Network features: `[src_port, dest_port, packet_count, byte_count, protocol_type]`
* Identity features: `[mfa_status, login_hour, geovelocity_violation, auth_failure_count]`
* Data features: `[access_frequency, bytes_read, file_count, sensitive_columns_accessed]`

##### Action Space (\(A\))
Discrete choices made by the OrchestratorAgent:
* `0`: Allow request (No action).
* `1`: Flag alert (Generate notification).
* `2`: Require MFA Challenge (Step-up authentication).
* `3`: Quarantine workload (Apply isolated VPC firewall rules).
* `4`: Terminate session and block IP.

##### Reward Function (\(R\))
The reward is calculated to maximize detection accuracy while minimizing false positives and system disruption:

\[ R = w_{1} \cdot R_{TP} - w_{2} \cdot R_{FP} - w_{3} \cdot R_{disruption} - w_{4} \cdot R_{latency} \]

Where:
* **\(R_{TP}\) (True Positive Bonus)**: \(+100\) if the agent blocks a real threat.
* **\(R_{FP}\) (False Positive Penalty)**: \(-150\) if the agent blocks a legitimate user session.
* **\(R_{disruption}\) (Disruption Penalty)**: Cost of the chosen mitigation. Blocking an IP = \(-50\), step-up MFA = \(-10\), allow = \(0\).
* **\(R_{latency}\) (Response Time)**: \(-1\) for every millisecond of analysis time.

#### Federated Learning Configuration
To protect privacy and avoid sending raw security logs to a central host, agents train locally on separate systems. 
1. **Local Training**: Each host trains its local policy models using Proximal Policy Optimization (PPO).
2. **Secure Aggregation**: Every 24 hours, hosts transmit their model weights (gradients) to a secure central server over mTLS.
3. **Federated Averaging (FedAvg)**: The central server computes the average weights:
   \[ w_{global} = \sum_{k=1}^{K} \frac{n_k}{n} w_{k} \]
4. **Broadcast**: The updated global weights are distributed back to all local hosts.

---

### 3.5 Unified Dashboard

The dashboard provides a central interface for monitoring the security posture of the platform.

```
+---------------------------------------------------------------------------------------+
|  CLOUDSENTINEL | SECURITY ORCHESTRATION PLATFORM                     [ACTIVE] [mTLS]  |
+---------------------------------------------------------------------------------------+
|  [OVERVIEW]   [THREAT MAP]   [ZERO TRUST]   [ATTESTATION]   [PQC AGILITY]   [AI ML]   |
+---------------------------------------------------------------------------------------+
|  CORE POSTURE SCORE: 88/100                                                           |
|                                                                                       |
|  [ TRUST SCORE PROFILE ]        [ ACTIVE ATTESTATION STATUS ]  [ CRYPTO COMPLIANCE ]  |
|  Identity Check: 92%            SGX_Enclave_01: VALID          RSA-2048:  [DEPRECATED]|
|  Device Health:  85%            AMD_Host_12:    VALID          ECDSA P-256: [ACTIVE]  |
|  Network Seg:    90%            TDX_VM_04:      FAIL (ALERT!)  ML-KEM (Kyber):[ACTIVE]|
|                                                                                       |
|  [ REAL-TIME THREAT PIPELINE (WEBSOCKETS) ]                                           |
|  19:04:12 - ALERT - Intel TDX Workload [TDX_VM_04] reported memory measurement mismatch|
|  19:03:45 - INFO  - PQC Key Rotation complete for Service [PaymentProcessor-v2]       |
+---------------------------------------------------------------------------------------+
```

* **Real-Time Threat Map**: Visualizes access requests globally using an interactive map, flagging velocity violations and blocked IPs.
* **ZTA Gauges**: Displays active session scores and sub-component values (identity, device, behavior, network).
* **Attestation Timeline**: Logs the remote attestation history of enclaves, marking failures and quote signatures.
* **PQC Gantt Chart**: Tracks the migration status of services from classical algorithms (RSA, ECC) to quantum-resistant standards.
* **AI Metrics Panel**: Visualizes model performance using confusion matrices, ROC/AUC curves, and feature importance rankings.
* **Compliance Matrix**: Displays compliance levels against GDPR, HIPAA, and NIST SP 800-53 requirements, linking to attestation logs as evidence.

---

## 4. Data Models & Schemas

### 4.1 PostgreSQL Database DDL
```sql
-- PostgreSQL Database Initialization Schema for CloudSentinel
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Users Table
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    username VARCHAR(100) NOT NULL UNIQUE,
    email VARCHAR(255) NOT NULL UNIQUE,
    role VARCHAR(50) NOT NULL CHECK (role IN ('Admin', 'Analyst', 'Viewer')),
    mfa_method VARCHAR(50) DEFAULT 'NONE' CHECK (mfa_method IN ('NONE', 'SMS', 'TOTP', 'FIDO2')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. Devices Table
CREATE TABLE devices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    device_name VARCHAR(100) NOT NULL,
    os_version VARCHAR(100) NOT NULL,
    disk_encrypted BOOLEAN NOT NULL DEFAULT FALSE,
    edr_active BOOLEAN NOT NULL DEFAULT FALSE,
    last_seen TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 3. Trust Sessions Table
CREATE TABLE trust_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    trust_score INT NOT NULL CHECK (trust_score >= 0 AND trust_score <= 100),
    location VARCHAR(100) NOT NULL,
    session_age INT NOT NULL DEFAULT 0, -- in seconds
    policies_applied TEXT[] NOT NULL,
    revoked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 4. TEE Workloads Table
CREATE TABLE tee_workloads (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL,
    type VARCHAR(50) NOT NULL CHECK (type IN ('Intel_SGX', 'AMD_SEV', 'Intel_TDX')),
    attestation_status VARCHAR(50) NOT NULL CHECK (attestation_status IN ('PENDING', 'VALID', 'FAIL')),
    last_attestation TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    runtime_integrity BOOLEAN NOT NULL DEFAULT TRUE,
    golden_hash VARCHAR(64) NOT NULL, -- SHA-256 measurement
    current_hash VARCHAR(64) NOT NULL  -- SHA-256 measurement
);

-- 5. PQC Services Table
CREATE TABLE pqc_services (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL,
    current_algorithm VARCHAR(50) NOT NULL,
    target_algorithm VARCHAR(50) NOT NULL,
    migration_phase VARCHAR(50) NOT NULL CHECK (migration_phase IN ('INVENTORY', 'RISK_ASSESSMENT', 'HYBRID_TESTING', 'MIGRATED')),
    risk_exposure_days INT NOT NULL,
    hybrid_mode BOOLEAN NOT NULL DEFAULT FALSE
);

-- 6. Compliance Controls Table
CREATE TABLE compliance_controls (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    framework VARCHAR(50) NOT NULL CHECK (framework IN ('GDPR', 'HIPAA', 'NIST_SP_800_53')),
    control_id VARCHAR(50) NOT NULL,
    description TEXT NOT NULL,
    status VARCHAR(50) NOT NULL CHECK (status IN ('COMPLIANT', 'PARTIAL', 'NON_COMPLIANT')),
    evidence_url VARCHAR(255),
    owner VARCHAR(100) NOT NULL,
    due_date DATE NOT NULL
);

-- 7. Anomaly Predictions Table
CREATE TABLE anomaly_predictions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    features JSONB NOT NULL,
    predicted_severity VARCHAR(50) NOT NULL CHECK (predicted_severity IN ('LOW', 'MEDIUM', 'HIGH')),
    confidence DECIMAL(5, 4) NOT NULL,
    actual_severity VARCHAR(50) CHECK (actual_severity IN ('LOW', 'MEDIUM', 'HIGH')),
    model_version VARCHAR(50) NOT NULL
);

-- 8. Agent States Table
CREATE TABLE agent_states (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    agent_type VARCHAR(50) NOT NULL CHECK (agent_type IN ('NetworkAgent', 'IdentityAgent', 'DataAgent', 'OrchestratorAgent')),
    status VARCHAR(50) NOT NULL CHECK (status IN ('TRAINING', 'ACTIVE', 'PAUSED')),
    last_action VARCHAR(255) NOT NULL,
    reward_accumulated DECIMAL(10, 2) NOT NULL,
    model_version VARCHAR(50) NOT NULL
);

-- Indexes for performance optimization
CREATE INDEX idx_sessions_user ON trust_sessions(user_id);
CREATE INDEX idx_workloads_status ON tee_workloads(attestation_status);
CREATE INDEX idx_compliance_framework ON compliance_controls(framework);
CREATE INDEX idx_predictions_timestamp ON anomaly_predictions(timestamp);
```

---

### 4.2 TypeScript Interfaces
```typescript
// TypeScript Interfaces for CloudSentinel Models

export interface User {
  id: string;
  username: string;
  email: string;
  role: 'Admin' | 'Analyst' | 'Viewer';
  mfaMethod: 'NONE' | 'SMS' | 'TOTP' | 'FIDO2';
  createdAt: string;
}

export interface Device {
  id: string;
  userId: string;
  deviceName: string;
  osVersion: string;
  diskEncrypted: boolean;
  edrActive: boolean;
  lastSeen: string;
}

export interface TrustSession {
  id: string;
  userId: string;
  deviceId: string;
  trustScore: number; // 0 to 100
  location: string;
  sessionAge: number; // in seconds
  policiesApplied: string[];
  revoked: boolean;
  createdAt: string;
}

export interface TEEWorkload {
  id: string;
  name: string;
  type: 'Intel_SGX' | 'AMD_SEV' | 'Intel_TDX';
  attestationStatus: 'PENDING' | 'VALID' | 'FAIL';
  lastAttestation: string;
  runtimeIntegrity: boolean;
  goldenHash: string;
  currentHash: string;
}

export interface PQCService {
  id: string;
  name: string;
  currentAlgorithm: string;
  targetAlgorithm: string;
  migrationPhase: 'INVENTORY' | 'RISK_ASSESSMENT' | 'HYBRID_TESTING' | 'MIGRATED';
  riskExposureDays: number;
  hybridMode: boolean;
}

export interface ComplianceControl {
  id: string;
  framework: 'GDPR' | 'HIPAA' | 'NIST_SP_800_53';
  controlId: string;
  description: string;
  status: 'COMPLIANT' | 'PARTIAL' | 'NON_COMPLIANT';
  evidenceUrl?: string;
  owner: string;
  dueDate: string;
}

export interface AnomalyPrediction {
  id: string;
  timestamp: string;
  features: Record<string, any>;
  predictedSeverity: 'LOW' | 'MEDIUM' | 'HIGH';
  confidence: number; // 0.0000 to 1.0000
  actualSeverity?: 'LOW' | 'MEDIUM' | 'HIGH';
  modelVersion: string;
}

export interface AgentState {
  id: string;
  agentType: 'NetworkAgent' | 'IdentityAgent' | 'DataAgent' | 'OrchestratorAgent';
  status: 'TRAINING' | 'ACTIVE' | 'PAUSED';
  lastAction: string;
  rewardAccumulated: number;
  modelVersion: string;
}
```

---

## 5. API Specification

Below is the OpenAPI 3.0 specification in YAML format.

```yaml
openapi: 3.0.3
info:
  title: CloudSentinel Security Orchestration API
  description: Rest API specification managing Zero Trust, Confidential Computing, and PQC Migrations.
  version: 1.0.0
servers:
  - url: https://api.cloudsentinel.local/v1
paths:
  /auth/verify:
    post:
      summary: Verify session token and client credentials
      security:
        - BearerAuth: []
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: OBJECT
              properties:
                context:
                  type: object
                  properties:
                    ip_address:
                      type: string
                      example: "198.51.100.42"
                    geo_location:
                      type: string
                      example: "EU-West"
                    device_health:
                      type: boolean
                      example: true
      responses:
        '200':
          description: Session authorized
          headers:
            X-RateLimit-Limit:
              schema:
                type: integer
              description: The maximum number of requests allowed per hour
            X-RateLimit-Remaining:
              schema:
                type: integer
              description: The number of requests remaining in the current window
          content:
            application/json:
              schema:
                type: object
                properties:
                  decision:
                    type: string
                    example: "ALLOW"
                  trust_score:
                    type: integer
                    example: 85
        '403':
          description: Policy evaluation indicates deny
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorResponse'

  /trust-score:
    get:
      summary: Calculate the user's trust score
      security:
        - BearerAuth: []
      responses:
        '200':
          description: Calculated trust score details
          content:
            application/json:
              schema:
                type: object
                properties:
                  score:
                    type: integer
                  sub_scores:
                    type: object
                    properties:
                      identity:
                        type: integer
                      device:
                        type: integer
                      behavior:
                        type: integer
                      network:
                        type: integer

  /attest:
    post:
      summary: Validate a remote attestation quote from a hardware TEE
      security:
        - BearerAuth: []
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required:
                - workload_id
                - quote
                - nonce
              properties:
                workload_id:
                  type: string
                  format: uuid
                quote:
                  type: string
                  description: Base64 encoded attestation quote
                nonce:
                  type: string
      responses:
        '200':
          description: Attestation validation result
          content:
            application/json:
              schema:
                type: object
                properties:
                  status:
                    type: string
                    enum: [VALID, FAIL]
                  measurements:
                    type: object
                    properties:
                      mrenclave:
                        type: string
                      mrsigner:
                        type: string

  /crypto-inventory:
    get:
      summary: Fetch list of services and their cryptographic configurations
      security:
        - BearerAuth: []
      parameters:
        - name: page
          in: query
          required: false
          schema:
            type: integer
            default: 1
        - name: limit
          in: query
          required: false
          schema:
            type: integer
            default: 10
      responses:
        '200':
          description: Paginated cryptography deployment inventory
          content:
            application/json:
              schema:
                type: object
                properties:
                  services:
                    type: array
                    items:
                      type: object
                      properties:
                        name:
                          type: string
                        current_algorithm:
                          type: string
                        target_algorithm:
                          type: string
                        migration_phase:
                          type: string
                  total_pages:
                    type: integer
                  current_page:
                    type: integer

components:
  securitySchemes:
    BearerAuth:
      type: http
      scheme: bearer
      bearerFormat: JWT
  schemas:
    ErrorResponse:
      type: object
      required:
        - error_code
        - message
        - timestamp
      properties:
        error_code:
          type: string
          example: "ACCESS_DENIED_TRUST_LOW"
        message:
          type: string
          example: "Access denied. Calculated trust score falls below safety baseline."
        timestamp:
          type: string
          format: date-time
```

#### WebSocket Event Specs
Clients receive real-time telemetry updates by subscribing to `wss://api.cloudsentinel.local/v1/stream`.

* **`TRUST_SCORE_CHANGE`**: Broadcasts score calculations.
  ```json
  {
    "event": "TRUST_SCORE_CHANGE",
    "timestamp": "2026-06-17T19:08:14Z",
    "data": {
      "session_id": "8b5f63d0-3ccb-4d40-84c1-84ba5458e0a1",
      "old_score": 88,
      "new_score": 45,
      "reason": "Geo-velocity threshold exceeded: Login location changed from Berlin to Tokyo in 10 minutes"
    }
  }
  ```
* **`ATTESTATION_RESULT`**: Notifies on hardware enclave measurement checks.
  ```json
  {
    "event": "ATTESTATION_RESULT",
    "timestamp": "2026-06-17T19:08:14Z",
    "data": {
      "workload_id": "a93bc410-b384-4861-ac09-847289d0c242",
      "workload_name": "AuthServiceEnclave",
      "status": "FAIL",
      "reason": "MRENCLAVE signature mismatch. Golden: e3b0c442... Actual: f3e2d140..."
    }
  }
  ```
* **`THREAT_DETECTED`**: Reports high-severity anomaly classifications.
  ```json
  {
    "event": "THREAT_DETECTED",
    "timestamp": "2026-06-17T19:08:14Z",
    "data": {
      "threat_id": "c10aefde-cd49-43c3-88bb-6bb11f26a100",
      "severity": "HIGH",
      "type": "Data Exfiltration Attempt",
      "source_ip": "198.51.100.56",
      "action_taken": "BLOCK_IP_AND_REVOKE_SESSION"
    }
  }
  ```
* **`PQC_MILESTONE`**: Notifies on transition milestones.
  ```json
  {
    "event": "PQC_MILESTONE",
    "timestamp": "2026-06-17T19:08:14Z",
    "data": {
      "service_name": "PaymentProcessor-v2",
      "phase": "MIGRATED",
      "algorithm": "ML-KEM-768"
    }
  }
  ```

---

## 6. Security Considerations

### 6.1 Platform Zero Trust Architecture
The platform enforces the Zero Trust principles it orchestrates internally:
* **Mutual TLS (mTLS)**: All service-to-service communication is secured via mTLS using **SPIFFE/SPIRE**. This verifies the identity of the calling service before routing any API requests.
* **Least Privilege Access**: Internal services access database tables using restricted roles. For example, the CC Attestation Module has write access to the `tee_workloads` table, but cannot access `users` or `devices` credentials.

---

### 6.2 Secrets Management
* **HashiCorp Vault Integration**: Plaintext database credentials, API keys, and asymmetric signing keys are never stored in configurations or environment variables.
* **Dynamic Database Credentials**: The platform uses Vault's database secrets engine to generate short-lived credentials for database operations.
* **Transit Secrets Engine**: Data is encrypted before being sent to the database. Vault manages the encryption keys, and the database stores only the ciphertexts.

---

### 6.3 Data Encryption (At Rest and In Transit)
* **In Transit**: All HTTP API requests and WebSocket channels enforce TLS 1.3. For secure services, the platform uses hybrid TLS (ECDHE + ML-KEM) to prevent Harvest-Now-Decrypt-Later threats.
* **At Rest**: PostgreSQL databases use Transparent Data Encryption (TDE). Backup volumes are encrypted with AES-256-GCM. The encryption keys are rotated monthly.

---

### 6.4 Role-Based Access Control (RBAC)
User permissions on the dashboard and management APIs are managed through three roles:
* **Admin**: Complete access. Can update OPA policies, rotate cryptographic keys, and modify service compliance rules.
* **Analyst**: Access to log pipelines, threat dashboards, and attestation reports. Can trigger manual attestation refreshes or revoke sessions.
* **Viewer**: Read-only access to compliance matrices, active workloads, and PQC migration Gantt charts.

---

### 6.5 Cryptographic Audit Log (WORM)
* **Write Once Read Many (WORM)**: Security events, policy modifications, and attestation failures are logged to a file structure that is periodically hashed.
* **Hash Chaining**: Each log block contains the SHA-256 hash of the preceding block, creating an immutable audit trail.
* **External Verification**: The log chain's root hash is written to an external storage system every hour, preventing retroactive modification of log files.

---

### 6.6 OWASP Top 10 Mitigations
* **A01:2021-Broken Access Control**: Enforced by OPA validation on every API request.
* **A03:2021-Injection**: Solved by using parameterized SQL queries in SQLAlchemy (Python) and `database/sql` placeholders (Go).
* **A04:2021-Insecure Design**: Validated by running all sensitive processing pipelines (such as key generation and OPA evaluation) inside hardware-attested enclaves.
* **A09:2021-Security Logging and Monitoring Failures**: Addressed by streaming all authorization decisions and integrity failures to the local Kafka broker, which feeds the ELK stack.

---

## 7. Development Roadmap

The development of the CloudSentinel platform is planned as a 16-week project, organized into seven phases:

```
[Week 1-3]    Setup Database Schemas, User Management, and the OPA Engine
    |
[Week 4-5]    Build the TEE Attestation Simulator (SGX/SEV-SNP)
    |
[Week 6-7]    Implement the PQC Migration Engine & Risk Calculator
    |
[Week 8-10]   Train the PyTorch RL Agents and Set Up Federated Learning
    |
[Week 11-12]  Develop React UI Components & Integrate WebSockets
    |
[Week 13-14]  Integrate All Services Using Docker Compose
    |
[Week 15-16]  Perform Performance Benchmarking and Validation Testing
```

### Phase 1: Foundations & ZTA Core (Weeks 1–3)
* **Milestone**: Establish database schemas, user management, and the OPA authorization engine.
* **Deliverables**:
  * PostgreSQL databases initialized with the complete DDL schema.
  * OPA daemon deployed locally, running the Rego authorization policies.
  * FastAPI ZTA Engine implementing user login, token issuance, and trust score calculations.
* **Success Criteria**: Every login request evaluates the trust score formula and registers the session details in the database.

### Phase 2: CC Attestation Module (Weeks 4–5)
* **Milestone**: Build the TEE attestation simulator and verification pipeline.
* **Deliverables**:
  * Go-based attestation service providing mock quote generation for Intel SGX and AMD SEV-SNP.
  * Verification routines matching simulated quotes against golden measurements.
* **Success Criteria**: Tampered quotes (e.g., modified MRENCLAVE hashes) are correctly identified and rejected.

### Phase 3: PQC Migration Engine (Weeks 6–7)
* **Milestone**: Implement PQC key management and the Quantum Risk Calculator.
* **Deliverables**:
  * Integration with the `liboqs` library to support key generation using ML-KEM and ML-DSA.
  * Web API evaluating Harvest-Now-Decrypt-Later (HNDL) risk values based on user inputs.
  * Hybrid TLS simulator demonstrating parallel key negotiation.
* **Success Criteria**: Performance measurements verify that the hybrid TLS handshake successfully completes.

### Phase 4: AI Reinforcement Learning Engine (Weeks 8–10)
* **Milestone**: Train RL agents and establish the federated learning framework.
* **Deliverables**:
  * Local PyTorch models for NetworkAgent, IdentityAgent, and DataAgent.
  * OrchestratorAgent utilizing PPO to select mitigation actions.
  * Local aggregation scripts simulating federated averaging (FedAvg).
* **Success Criteria**: The RL agents achieve greater than 75% accuracy in classifying simulated threat payloads.

### Phase 5: Dashboard UI & WebSockets (Weeks 11–12)
* **Milestone**: Develop frontend components and integrate real-time communications.
* **Deliverables**:
  * React dashboard pages (`/overview`, `/threats`, `/zta`, `/attestation`, `/pqc`, `/compliance`).
  * WebSockets client subscribing to stream telemetry events.
  * Recharts and D3.js visualization panels.
* **Success Criteria**: UI panels update dynamically when mock security events are pushed via WebSockets.

### Phase 6: Service Integration & Docker Compose (Weeks 13–14)
* **Milestone**: Deploy the full-stack system in a local development environment.
* **Deliverables**:
  * Unified `docker-compose.yml` defining all microservices and databases.
  * Nginx/Kong API Gateway configured to route traffic to backend services.
  * Prometheus and Grafana configurations monitoring service metrics.
* **Success Criteria**: The entire system boots and executes the end-to-end access flow successfully.

### Phase 7: Testing, Benchmarking & Documentation (Weeks 15–16)
* **Milestone**: Perform system tests and compile benchmarking data.
* **Deliverables**:
  * k6 load testing scripts profiling API gateway endpoints.
  * Security scans verifying code quality and configuration baselines.
  * final documentation, codebase comments, and setup instructions.
* **Success Criteria**: System performance measurements show the platform handles 1000 req/s under active load.

---

## 8. Testing & Validation Strategy

### 8.1 Unit Testing
* **Backend (pytest)**: Unit tests evaluate individual modules (e.g., checking OPA policy responses, trust score calculations, and risk equations). Mock libraries simulate database connections and external calls.
* **Frontend (Jest / React Testing Library)**: Tests verify component rendering, state changes, and WebSocket connection handlers.
* **Coverage Target**: The CI/CD pipeline requires a minimum of **80% line coverage** for unit tests.

---

### 8.2 Integration Testing
* **Test Environment**: A local environment defined in `docker-compose.test.yml` spins up services, databases, and a simulated network.
* **Test Suites**: Postman/Newman collections run end-to-end integration scenarios, validating the flow: user authentication -> trust score calculation -> attestation check -> data access.

---

### 8.3 Load Testing (k6 Script)
To test performance under load, the platform is evaluated using **k6** scripts.

```javascript
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '30s', target: 200 },  // Ramp up to 200 users
    { duration: '1m', target: 1000 },  // Target 1000 users
    { duration: '30s', target: 0 },     // Ramp down to 0
  ],
  thresholds: {
    http_req_duration: ['p(95)<200'], // 95% of requests must complete under 200ms
    http_req_failed: ['rate<0.01'],   // Request failure rate must be under 1%
  },
};

export default function () {
  const url = 'https://api.cloudsentinel.local/v1/auth/verify';
  const payload = JSON.stringify({
    context: {
      ip_address: '198.51.100.12',
      geo_location: 'US-East',
      device_health: true,
    },
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer test-jwt-token-string',
    },
  };

  const res = http.post(url, payload, params);
  check(res, {
    'status is 200': (r) => r.status === 200,
  });
  sleep(0.1);
}
```

---

### 8.4 Security Testing
* **Bandit**: Scans the Python codebase to detect common security issues (e.g., hardcoded passwords, unsafe imports, or SQL injection vulnerabilities).
* **OWASP ZAP**: Automates dynamic vulnerability scans against the React frontend and Kong API Gateway, searching for cross-site scripting (XSS) and broken access control endpoints.

---

### 8.5 Machine Learning Model Validation
* **Train/Test Split**: RL datasets are split into 80% training and 20% validation sets.
* **Validation Metrics**: Models are evaluated using Confusion Matrices, ROC Curves, and Precision-Recall calculations.
* **Target Metric**: The Orchestrator Agent must maintain a **classification accuracy > 75%** and an **F1-score > 0.70**.

---

### 8.6 Chaos Engineering
To verify system resilience, Chaos Engineering tools inject synthetic failures:
* **Service Failures**: Randomly terminating instances of the CC Attestation or ZTA engine to verify that the API Gateway fails gracefully (returns HTTP 503) and that databases remain consistent.
* **Network Partitions**: Injecting network latency between microservices and Kafka to confirm that background tasks do not block access control checks.

---

## 9. Deployment & Reproducibility

### 9.1 Local Development (docker-compose.yml)
```yaml
version: '3.8'

services:
  postgres:
    image: postgres:15-alpine
    container_name: cloudsentinel_db
    environment:
      POSTGRES_DB: cloudsentinel
      POSTGRES_USER: sentinel_admin
      POSTGRES_PASSWORD: SecretPassword123
    ports:
      - "5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data

  redis:
    image: redis:7-alpine
    container_name: cloudsentinel_cache
    ports:
      - "6379:6379"

  kafka:
    image: confluentinc/cp-kafka:7.3.0
    container_name: cloudsentinel_broker
    ports:
      - "9092:9092"
    environment:
      KAFKA_NODE_ID: 1
      KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: 'CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT,PLAINTEXT_HOST:PLAINTEXT'
      KAFKA_ADVERTISED_LISTENERS: 'PLAINTEXT://kafka:29092,PLAINTEXT_HOST://localhost:9092'
      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1
      KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS: 0
      KAFKA_TRANSACTION_STATE_LOG_MIN_ISR: 1
      KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR: 1
      KAFKA_PROCESS_ROLES: 'broker,controller'
      KAFKA_CONTROLLER_QUORUM_VOTERS: '1@kafka:29093'
      KAFKA_LISTENERS: 'PLAINTEXT://0.0.0.0:29092,CONTROLLER://0.0.0.0:29093,PLAINTEXT_HOST://0.0.0.0:9092'
      KAFKA_INTER_BROKER_LISTENER_NAME: 'PLAINTEXT'
      KAFKA_CONTROLLER_LISTENER_NAMES: 'CONTROLLER'
      KAFKA_LOG_DIRS: '/tmp/kraft-combined-logs'
      CLUSTER_ID: 'MkU3OEVBNTcwNTJENDM2Qk'

  zta-engine:
    build: ./zta-engine
    container_name: cloudsentinel_zta
    environment:
      - DATABASE_URL=postgresql://sentinel_admin:SecretPassword123@postgres:5432/cloudsentinel
      - REDIS_URL=redis://redis:6379/0
      - KAFKA_BOOTSTRAP_SERVERS=kafka:29092
    ports:
      - "8000:8000"
    depends_on:
      - postgres
      - redis
      - kafka

  cc-attestation:
    build: ./cc-attestation
    container_name: cloudsentinel_cc
    environment:
      - KAFKA_BOOTSTRAP_SERVERS=kafka:29092
    ports:
      - "8001:8001"
    depends_on:
      - kafka

  pqc-engine:
    build: ./pqc-engine
    container_name: cloudsentinel_pqc
    ports:
      - "8002:8002"

  ai-anomaly:
    build: ./ai-anomaly
    container_name: cloudsentinel_ai
    environment:
      - KAFKA_BOOTSTRAP_SERVERS=kafka:29092
    ports:
      - "8003:8003"
    depends_on:
      - kafka

volumes:
  pgdata:
```

---

### 9.2 Kubernetes Production Deployment
For production scale, Kubernetes manifests are organized inside Helm charts:
* **Microservice Deployments**: Running replica sets (e.g., 3 pods per service) with horizontal pod autoscalers (HPA) scaling based on CPU utilization.
* **ConfigMaps and Secrets**: Separating runtime configuration from secrets (credentials are loaded from HashiCorp Vault via vault-agent injection sidecars).
* **Ingress Route (Kong)**: Kong Kubernetes Ingress Controller routing HTTP/WSS requests, enforcing TLS terminations and routing to microservices.

---

### 9.3 GitHub Actions CI/CD Pipeline
```yaml
name: CloudSentinel CI/CD Pipeline

on:
  push:
    branches: [ main ]
  pull_request:
    branches: [ main ]

jobs:
  lint-and-test:
    runs-on: ubuntu-latest
    steps:
    - name: Checkout Codebase
      uses: actions/checkout@v3

    # Python validation
    - name: Setup Python environment
      uses: actions/setup-python@v4
      with:
        python-version: '3.11'
    - name: Install Python dependencies
      run: |
        python -m pip install --upgrade pip
        pip install flake8 pytest bandit
    - name: Run Bandit Security Scan
      run: bandit -r ./zta-engine ./pqc-engine ./ai-anomaly
    - name: Run Python Unit Tests
      run: pytest

    # Go validation
    - name: Setup Go environment
      uses: actions/setup-go@v4
      with:
        go-version: '1.21'
    - name: Run Go Unit Tests
      run: |
        cd cc-attestation
        go test -v ./...

    # Frontend validation
    - name: Setup Node.js
      uses: actions/setup-node@v3
      with:
        node-version: '18'
    - name: Install frontend dependencies
      run: |
        npm install
    - name: Run Frontend Tests
      run: npm test

  build-and-push:
    needs: lint-and-test
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main'
    steps:
    - name: Checkout Codebase
      uses: actions/checkout@v3

    - name: Login to DockerHub
      uses: docker/login-action@v2
      with:
        username: ${{ secrets.DOCKER_USERNAME }}
        password: ${{ secrets.DOCKER_PASSWORD }}

    - name: Build and Push ZTA Docker Image
      uses: docker/build-push-action@v4
      with:
        context: ./zta-engine
        push: true
        tags: dockeruser/cloudsentinel-zta:latest
```

---

### 9.4 Code Ocean & Reproducibility
To ensure reproducibility for academic publication, the platform configuration contains metadata mapping:
* **Code Ocean Capsule**: Defined using an Ubuntu base environment with `liboqs`, Go, and PyTorch packages pre-configured. Running `main.sh` executes the complete integration test suite, outputting benchmark metrics.
* **Zenodo Dataset**: Datasets containing simulated access attempts and trained reinforcement learning weights are assigned a DOI and linked in the repository README.

---

## 10. IEEE Publication Alignment

### 10.1 Mapping Components to Paper Sections
* **Section I: Introduction**: Establishes the core problem statement. Explains how perimeter-based systems are failing and introduces the need for an integrated ZTA + CC + PQC approach.
* **Section II: Background & Related Work**: Uses a comparative analysis table to highlight the limitations of existing standalone security solutions compared to CloudSentinel's integrated approach.
* **Section III: Methodology / Architecture**: Provides detail on the system architecture. Explains the "Duet" TEE architecture, the unified trust score algorithm, the hybrid key negotiation process, and the MARL agent framework.
* **Section IV: Implementation**: Documents the technical stack, showcasing how the concepts are implemented in the code (e.g., using FastAPI, Go guest APIs, and PyTorch).
* **Section V: Results & Evaluation**: Presents performance benchmarks. Details data on the latency overhead of hybrid TLS exchanges, remote attestation verifications, and OPA policy evaluations.
* **Section VI: Discussion**: Analyzes how the platform's features address identified research gaps, discussing scalability, real-world deployment challenges, and key tradeoffs.
* **Section VII: Conclusion & Future Work**: Summarizes key findings and proposes future research directions (e.g., standardized governance of multi-agent security systems and automated PQC migration paths).

---

### 10.2 Recommended Figures and Tables to Generate

#### Comparative Methodology Table (Related Work)
Include a comparison table highlighting the integration level of various platforms:

| Metric / Feature | Perimeter-Only | Standalone ZTA | CC Enclaves | Hybrid PQC | **CloudSentinel** |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Continuous Verification | No | Yes | No | No | **Yes** |
| Memory Isolation | No | No | Yes | No | **Yes** |
| Quantum Threat Mitigation | No | No | No | Yes | **Yes** |
| Multi-Agent Anomaly Detection| No | No | No | No | **Yes** |
| Hardware Attestation Checking| No | No | Yes | No | **Yes** |

#### Performance Figures to Plot
1. **Hybrid TLS Handshake Latency**: A bar chart comparing negotiation times for RSA-2048, ECDSA P-256, ML-KEM-768, and hybrid (ECDHE + ML-KEM).
2. **Attestation Overhead**: A line chart showing the time required to complete quote verifications as the number of concurrent workloads scales.
3. **AI Threat Detection Accuracy**: A training epoch chart showing the convergence of RL agents, demonstrating the improvement in classification accuracy (>75%) compared to standard Random Forest models.

---

### 10.3 Implementation Section Draft Template
> "We implement CloudSentinel, a microservices-based orchestration platform designed to validate our integrated security framework. The system consists of four primary engines: (1) a Zero-Trust Engine built in Python (FastAPI) utilizing Open Policy Agent daemon configurations for context-aware access control; (2) an Attestation Engine built in Go that verifies AMD SEV-SNP virtual machine quotes; (3) a Post-Quantum Cryptography migration suite executing hybrid TLS key exchanges (ECDHE + ML-KEM) using the liboqs C library; and (4) an Anomaly Detection engine utilizing PyTorch to train reinforcement learning agents. Communication across services is decoupled through an Apache Kafka message broker. The React client interface displays real-time security events received via WebSockets."

---

### 10.4 Data Availability Statement
> "The datasets representing simulated network, identity, and database access logs, along with the pre-trained weights for our multi-agent reinforcement learning models, are permanently archived on Zenodo at [insert DOI]. The complete code implementation of the CloudSentinel platform is available on GitHub under the MIT License."

---

## 11. Risk Mitigation & Fallbacks

### 11.1 Simulation Strategy for TEE Hardware
* **Risk**: Physical TEE processors (Intel SGX, AMD SEV-SNP) are often unavailable or restricted in standard cloud virtual machines.
* **Mitigation**: The Attestation Engine includes a **Simulation Layer**. When host hardware is missing, the module accesses simulated `/dev/sev-guest` interfaces. These interfaces generate mock quotes signed with local cryptographic keys, mimicking the structure of real hardware signatures.

---

### 11.2 Cryptographic Library Immature Implementations
* **Risk**: PQC algorithms are relatively new, and standard system libraries (like older OpenSSL versions) do not support ML-KEM or ML-DSA.
* **Mitigation**: The platform integrates **liboqs** via Python wrappers. If the library fails, the system automatically falls back to classical algorithms (ECDH / ECDSA) and logs a warning to the dashboard, preventing service disruption.

---

### 11.3 Machine Learning Accuracy Below Target
* **Risk**: Reinforcement learning models can struggle to converge, potentially failing to reach the target 75% accuracy.
* **Mitigation**: If the PPO agents fail to meet accuracy targets during training, the OrchestratorAgent falls back to a **Random Forest / XGBoost Ensemble**. This ensemble analyzes features statically, maintaining baseline protection while the RL models undergo offline hyperparameter tuning.

---

### 11.4 Scope Control (MVP Definition)
* **Risk**: Building all five modules in parallel can lead to integration bottlenecks.
* **Mitigation**: The project prioritizes the **Minimum Viable Product (MVP)**:
  1. The core **ZTA Engine** handles basic user logins.
  2. The **CC Attestation** module verifies mock workload quotes.
  3. The **React Dashboard** displays live threat events.
  More complex features, such as PQC hybrid TLS configurations and RL model retraining, are rolled out in later iterations.

---

## 12. Knowledge Requirements

To develop, deploy, and maintain the CloudSentinel platform, the engineering team must understand the following technical areas:

### 12.1 Zero Trust Architecture
* **Core Concepts**: NIST SP 800-207 guidelines, Policy Decision Points (PDP), Policy Enforcement Points (PEP), and context-aware trust scoring.
* **Learning Resources**:
  * [NIST SP 800-207: Zero Trust Architecture](https://csrc.nist.gov/publications/detail/sp/800-207/final)
  * [Open Policy Agent Documentation](https://www.openpolicyagent.org/docs/latest/)

### 12.2 Confidential Computing
* **Core Concepts**: Remote attestation, enclave memory isolation, MRENCLAVE validation, and AMD SEV guest interactions.
* **Learning Resources**:
  * [Confidential Computing Consortium (CCC) Resources](https://confidentialcomputing.io/)
  * [AMD SEV-SNP Guest API Specifications](https://www.amd.com/en/developer/resources/sev.html)

### 12.3 Post-Quantum Cryptography
* **Core Concepts**: Lattice-based cryptography, NIST PQC standardization, and hybrid TLS configurations.
* **Learning Resources**:
  * [NIST Post-Quantum Cryptography Project](https://csrc.nist.gov/projects/post-quantum-cryptography)
  * [Open Quantum Safe Project (liboqs)](https://openquantumsafe.org/)

### 12.4 Reinforcement Learning & Machine Learning
* **Core Concepts**: Multi-agent systems, PPO algorithms, state/action reward functions, and federated learning methods.
* **Learning Resources**:
  * [Spinning Up in Deep RL (OpenAI)](https://spinningup.openai.com/en/latest/)
  * [Ray/RLlib Multi-Agent Tutorials](https://docs.ray.io/en/latest/rllib/rllib-env.html#multi-agent-environments)

### 12.5 DevOps & Cloud Orchestration
* **Core Concepts**: Kubernetes Helm charts, Docker Compose setups, Prometheus telemetry scraping, and Kafka event routing.
* **Learning Resources**:
  * [Kubernetes Documentation](https://kubernetes.io/docs/home/)
  * [Apache Kafka Documentation](https://kafka.apache.org/documentation/)
  * [Prometheus Operator Guides](https://prometheus-operator.dev/)

### 12.6 Frontend Engineering
* **Core Concepts**: TypeScript generics, Zustand state management, WebSocket communication, and Recharts visualization components.
* **Learning Resources**:
  * [React Documentation](https://react.dev/)
  * [Zustand Guide](https://github.com/pmndrs/zustand)
  * [Tailwind CSS Documentation](https://tailwindcss.com/docs)
