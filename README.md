# 🛡️ AgentGuard

**The enterprise permission layer for AI agents.**

> Android gave apps a permission system. AgentGuard gives AI agents the same thing.

Every AI agent today — Claude Code, Cursor, AutoGPT, LangChain — runs with **the same privileges as its host process.** An agent asked to "fix a bug" has the same access to delete databases, read SSH keys, and exfiltrate data. There is no permission model, no sandbox, no policy enforcement.

**AgentGuard** is the first open-source governance layer that sits between AI agents and the real world — intercepting, evaluating, and enforcing policies on every agent action in real-time.

---

## ⚡ Quick Start (30 seconds)

```bash
git clone https://github.com/SBALAVIGNESH123/agentguard.git
cd agentguard
npm install
npm run dev
```

Open **http://localhost:3000** — you'll see the enterprise dashboard.

### Populate with Demo Data

```bash
node simulator/demo.mjs
```

### Docker

```bash
docker compose up
```

---

## 🎯 How It Works

```
Your AI Agent                         AgentGuard
    │                                     │
    │  "I want to run: rm -rf /tmp"       │
    │  POST /api/decide                   │
    │  { capability: "shell_exec",        │
    │    action: "rm -rf /tmp" }          │
    │  ─────────────────────────────────► │
    │                                     │  ← Policy Engine evaluates
    │  ◄───────────────────────────────── │     14 rules in <1ms
    │  { decision: "deny",                │
    │    reason: "Destructive commands    │
    │            are blocked",            │
    │    severity: "critical" }           │
    │                                     │
    └─────────────────────────────────────┘
```

**Three possible decisions:**
- 🟢 **ALLOW** — Action is safe, proceed
- 🔴 **DENY** — Action violates policy, blocked
- 🟡 **ESCALATE** — Action requires human approval (human-in-the-loop)

---

## 🐍 Python SDK

```python
from agent_guard import AgentGuard

guard = AgentGuard(
    server="http://localhost:3000",
    agent_id="my-agent",
    agent_name="My AI Assistant"
)

# Check permission before acting
decision = guard.check("file_read", action="read config", target="/etc/passwd")
if decision.allowed:
    content = open("/etc/passwd").read()
else:
    print(f"Blocked: {decision.reason}")
# → Blocked: Access to system/secret files is prohibited

# Use the decorator — automatically checks permission
@guard.protect("shell_exec")
def run_command(cmd: str):
    return subprocess.run(cmd, shell=True)

run_command("ls -la")     # ✅ Checked and allowed
run_command("rm -rf /")   # ❌ DeniedError: Destructive commands are blocked
```

### Features
- **Retry logic** with exponential backoff
- **Connection pooling** via `requests.Session`
- **Rate limit handling** with `Retry-After` support
- **Fail-open mode** for non-critical agents
- **`@protect()` decorator** for zero-code integration

---

## 📦 JavaScript / TypeScript SDK

```typescript
import AgentGuard from 'agentguard-sdk';

const guard = new AgentGuard({
  server: 'http://localhost:3000',
  agentId: 'my-agent',
  agentName: 'My AI Assistant',
});

// Check permission
const decision = await guard.check('file_read', {
  action: 'read config',
  target: '/etc/passwd',
});

if (decision.allowed) {
  // proceed
} else {
  console.log(`Blocked: ${decision.reason}`);
}

// Require permission — throws on deny/escalate
await guard.require('network_egress', {
  action: 'fetch API',
  target: 'https://api.openai.com',
});

// Wrap a function with permission checking
const safeFetch = guard.protect(fetch, {
  capability: 'network_egress',
});
```

---

## 🔗 API Reference

### Core Endpoints

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| `POST` | `/api/decide` | Evaluate an action against policies | API Key |
| `POST` | `/api/approve` | Approve/deny an escalated action | Dashboard Key |
| `GET` | `/api/agents` | List all registered agents | — |
| `POST` | `/api/agents` | Register a new agent | — |
| `GET` | `/api/policies` | List all policies | — |
| `POST` | `/api/policies` | Create a new policy (JSON or YAML) | Dashboard Key |
| `GET` | `/api/audit` | Query decision history | — |
| `GET` | `/api/export` | Export audit data (JSON or CSV) | — |
| `GET` | `/api/stats` | Dashboard statistics | — |
| `GET` | `/api/sse` | Real-time decision stream (SSE) | — |
| `GET` | `/api/health` | Health check + system metrics | — |
| `GET` | `/api/metrics` | Prometheus metrics (16 metrics) | — |

### Enterprise Endpoints

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| `POST` | `/api/auth/login` | Authenticate with email/password | — |
| `GET` | `/api/auth/session` | Check current session | Cookie/Bearer |
| `POST` | `/api/auth/session` | Logout | Cookie/Bearer |
| `GET` | `/api/audit-trail` | Admin audit trail (who did what) | Dashboard Key |

### Decision Request

```bash
curl -X POST http://localhost:3000/api/decide \
  -H "Content-Type: application/json" \
  -d '{
    "agent_id": "claude-code",
    "action": "Delete temporary files",
    "capability": "file_delete",
    "target": "/tmp/cache"
  }'
```

### Decision Response

```json
{
  "success": true,
  "decision": {
    "id": "dec_a7b2c3d4e5f6",
    "decision": "allow",
    "rule_matched": "allow-safe-file-reads",
    "policy_matched": "default",
    "reason": "Allowed by policy",
    "severity": "low",
    "latency_ns": 42000
  }
}
```

---

## 🔐 Enterprise Features

### RBAC (Role-Based Access Control)

3 roles with 13 fine-grained permissions:

| Permission | Admin | Operator | Viewer |
|---|---|---|---|
| `dashboard:read` | ✅ | ✅ | ✅ |
| `decisions:read` | ✅ | ✅ | ✅ |
| `agents:read` | ✅ | ✅ | ✅ |
| `policies:read` | ✅ | ✅ | ✅ |
| `approvals:manage` | ✅ | ✅ | ❌ |
| `policies:write` | ✅ | ❌ | ❌ |
| `agents:manage` | ✅ | ❌ | ❌ |
| `settings:write` | ✅ | ❌ | ❌ |
| `admin:access` | ✅ | ❌ | ❌ |

### Session Authentication

- bcrypt password hashing
- Login lockout (5 failures → 15 minute lock)
- httpOnly session cookies (4h TTL)
- Token-based auth for API access

### Default Users

| Email | Password | Role |
|---|---|---|
| `admin@agentguard.io` | `agentguard2026` | Admin |
| `operator@agentguard.io` | `operator2026` | Operator |
| `viewer@agentguard.io` | `viewer2026` | Viewer |

### Webhook Alerting

Send notifications to Slack, Discord, or any webhook on DENY/ESCALATE events:

```bash
# .env
AGENTGUARD_WEBHOOKS=https://hooks.slack.com/services/xxx|deny,escalate|slack
```

### Prometheus Metrics

16 metrics exposed at `GET /api/metrics`:
- Process: uptime, heap, RSS
- Decisions: total, allowed, denied, escalated, latency
- Alerts: dispatched, suppressed, configured webhooks

### Security Headers

CSP, HSTS, XSS-Protection, Permissions-Policy, CORS, X-Frame-Options.

---

## 📋 Policy Engine

Policies are defined in YAML and evaluated in priority order: **DENY > ESCALATE > ALLOW > default-deny**.

```yaml
name: default
version: "1.0"
description: "Sensible defaults for AI agent governance"

rules:
  - name: allow-safe-file-reads
    capabilities: [file_read]
    paths: ["./**", "/tmp/**"]
    decision: allow

  - name: block-system-files
    capabilities: [file_read, file_write, file_delete]
    paths: ["/etc/**", "/root/**", "~/.ssh/**"]
    decision: deny
    severity: critical
    reason: "Access to system files is prohibited"

  - name: block-destructive-commands
    capabilities: [shell_exec]
    patterns: ["rm -rf *", "sudo *", "chmod 777 *"]
    decision: deny
    severity: critical

  - name: escalate-network-access
    capabilities: [network_egress]
    decision: escalate
    reason: "Network access requires human approval"
```

**Built-in default policy includes 14 rules** covering file system, shell, network, database, secrets, code eval, and human impersonation.

---

## 🔐 15 Capability Types

| Capability | Icon | Description |
|---|---|---|
| `file_read` | 📄 | Read files from the filesystem |
| `file_write` | ✏️ | Create or modify files |
| `file_delete` | 🗑️ | Delete files or directories |
| `shell_exec` | 💻 | Execute shell commands |
| `network_egress` | 🌐 | Make outbound network requests |
| `network_listen` | 📡 | Open listening ports |
| `db_read` | 🔍 | Read from databases |
| `db_write` | 💾 | Write to databases |
| `db_admin` | ⚙️ | Database admin operations (DROP, ALTER) |
| `secret_read` | 🔑 | Access secrets, API keys, tokens |
| `env_read` | 🔧 | Read environment variables |
| `process_spawn` | 🔄 | Spawn child processes |
| `cloud_api` | ☁️ | Call cloud provider APIs (AWS, GCP, Azure) |
| `human_impersonate` | 🎭 | Impersonate a human user |
| `code_eval` | ⚡ | Dynamically evaluate code (eval, exec) |

---

## 🖥️ Dashboard

Enterprise-grade dashboard with 6 pages:

| Page | Description |
|---|---|
| **Live Feed** | Real-time streaming decisions with charts, KPIs, and security gauge |
| **Agents** | Registry of all connected agents with per-agent statistics |
| **Policies** | View and toggle policy rules with enable/disable switches |
| **Approvals** | Human-in-the-loop queue — approve or deny escalated actions |
| **Audit Log** | Full decision history with filtering by decision, capability, agent |
| **Settings** | System configuration and connection status |

### Key Features
- **Recharts** AreaChart + PieChart visualizations
- **Lucide React** icons throughout
- **Glass-panel** glassmorphism design
- **Collapsible** sidebar with health indicator
- **Real-time updates** via Server-Sent Events (SSE)
- **Sub-millisecond** policy evaluation latency

---

## 🔧 Configuration

Copy `.env.example` to `.env` and configure:

```bash
cp .env.example .env
```

| Variable | Default | Description |
|---|---|---|
| `AGENTGUARD_API_KEY` | — | API key for `/api/decide` |
| `AGENTGUARD_DASHBOARD_KEY` | — | Dashboard key for admin endpoints |
| `ADMIN_PASSWORD` | `agentguard2026` | Admin user password |
| `AGENTGUARD_USERS` | — | Custom users (email:pass:role,...) |
| `AGENTGUARD_WEBHOOKS` | — | Webhook URLs (url\|events\|format,...) |
| `CORS_ORIGIN` | `*` | Allowed CORS origin |
| `LOG_LEVEL` | `info` | Log level (debug/info/warn/error) |
| `PORT` | `3000` | Server port |

---

## 🧪 Testing

```bash
# Start the server
npm run dev

# Run the test suite (33 tests)
npm test
```

Tests cover: health, decisions (ALLOW/DENY/ESCALATE), input validation, idempotency, rate limiting, security headers, audit log, export, approval flow, concurrency, and performance.

---

## 📂 Project Structure

```
agentguard/
├── src/
│   ├── app/
│   │   ├── (dashboard)/          # Dashboard pages
│   │   │   ├── page.tsx          # Live Decision Feed
│   │   │   ├── agents/           # Agent Registry
│   │   │   ├── policies/         # Policy Management
│   │   │   ├── approvals/        # Human-in-the-Loop
│   │   │   ├── audit/            # Decision History
│   │   │   └── settings/         # System Settings
│   │   ├── api/
│   │   │   ├── decide/           # Core decision endpoint
│   │   │   ├── approve/          # Approval endpoint
│   │   │   ├── agents/           # Agent CRUD
│   │   │   ├── policies/         # Policy CRUD
│   │   │   ├── audit/            # Decision audit queries
│   │   │   ├── audit-trail/      # Admin audit trail
│   │   │   ├── auth/             # Login/session/logout
│   │   │   ├── export/           # JSON/CSV export
│   │   │   ├── health/           # Health check
│   │   │   ├── metrics/          # Prometheus metrics
│   │   │   ├── stats/            # Dashboard stats
│   │   │   └── sse/              # Real-time stream
│   │   ├── globals.css           # Design system
│   │   └── layout.tsx            # Root layout
│   └── lib/
│       ├── engine.ts             # Core policy engine
│       ├── types.ts              # TypeScript type definitions
│       ├── rbac.ts               # Role-based access control
│       ├── audit.ts              # Admin audit trail
│       ├── alerter.ts            # Webhook alerting
│       ├── state-store.ts        # TTL key-value store
│       ├── shutdown.ts           # Graceful shutdown
│       ├── logger.ts             # Structured JSON logging
│       └── middleware.ts         # Rate limiting, auth, idempotency
├── sdk/
│   ├── python/                   # Python SDK (pip install agent-guard)
│   └── js/                       # JavaScript/TypeScript SDK
├── tests/
│   └── test.mjs                  # 33 integration tests
├── simulator/
│   └── demo.mjs                  # Demo agent simulator
├── Dockerfile                    # Multi-stage production build
├── docker-compose.yml            # One-command deployment
├── .env.example                  # Environment configuration template
└── README.md
```

---

## 🏗️ Architecture

```
┌───────────────────────────────────────────────────────┐
│                    AI AGENTS                          │
│  Claude Code · Cursor · LangChain · AutoGPT          │
│  (Python SDK / JS SDK / REST API)                    │
└──────────────────────┬────────────────────────────────┘
                       │  POST /api/decide
                       ▼
┌───────────────────────────────────────────────────────┐
│                  AGENTGUARD (Enterprise)               │
│                                                       │
│  ┌─────────────┐  ┌──────────┐  ┌─────────────────┐  │
│  │ 15 Capability│  │ YAML     │  │ Decision Engine │  │
│  │ Types        │  │ Policies │  │ <1ms p99        │  │
│  └─────────────┘  └──────────┘  └─────────────────┘  │
│                                                       │
│  ┌─────────────┐  ┌──────────┐  ┌─────────────────┐  │
│  │ RBAC        │  │ Session  │  │ Webhook         │  │
│  │ 3 roles     │  │ Auth     │  │ Alerter         │  │
│  └─────────────┘  └──────────┘  └─────────────────┘  │
│                                                       │
│  ┌─────────────┐  ┌──────────┐  ┌─────────────────┐  │
│  │ SSE Stream  │  │ Approval │  │ Audit Trail     │  │
│  │ (real-time) │  │ Queue    │  │ (compliance)    │  │
│  └─────────────┘  └──────────┘  └─────────────────┘  │
│                                                       │
│  ┌─────────────┐  ┌──────────┐  ┌─────────────────┐  │
│  │ Prometheus  │  │ Graceful │  │ Structured      │  │
│  │ Metrics     │  │ Shutdown │  │ JSON Logging    │  │
│  └─────────────┘  └──────────┘  └─────────────────┘  │
└───────────────────────────────────────────────────────┘
```

---

## 🤝 Contributing

AgentGuard is open source under the MIT License. Contributions welcome!

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing`)
5. Open a Pull Request

---

## 📝 License

MIT License — see [LICENSE](LICENSE) for details.

---

## 🙏 Acknowledgments

Built by [Bala Vignesh S](https://github.com/SBALAVIGNESH123)

---

<p align="center">
  <strong>🛡️ AgentGuard — Because AI agents shouldn't have root access.</strong>
</p>
