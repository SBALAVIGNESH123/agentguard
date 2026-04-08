// ============================================================
// AgentGuard — JavaScript/TypeScript SDK
// ============================================================

export interface Decision {
  id: string;
  decision: 'allow' | 'deny' | 'escalate';
  allowed: boolean;
  rule_matched?: string;
  reason: string;
  severity?: string;
  latency_ms: number;
}

export interface AgentGuardOptions {
  server?: string;
  agentId: string;
  agentName?: string;
  apiKey?: string;
  timeout?: number;
  failOpen?: boolean;
}

export class DeniedError extends Error {
  decision: Decision;
  constructor(decision: Decision) {
    super(`AgentGuard DENIED: ${decision.reason} (rule: ${decision.rule_matched})`);
    this.name = 'DeniedError';
    this.decision = decision;
  }
}

export class EscalatedError extends Error {
  decision: Decision;
  constructor(decision: Decision) {
    super(`AgentGuard ESCALATED: ${decision.reason} — waiting for human approval`);
    this.name = 'EscalatedError';
    this.decision = decision;
  }
}

export class AgentGuard {
  private server: string;
  private agentId: string;
  private agentName: string;
  private apiKey?: string;
  private timeout: number;
  private failOpen: boolean;

  constructor(options: AgentGuardOptions) {
    this.server = (options.server || 'http://localhost:3000').replace(/\/$/, '');
    this.agentId = options.agentId;
    this.agentName = options.agentName || options.agentId;
    this.apiKey = options.apiKey;
    this.timeout = options.timeout || 5000;
    this.failOpen = options.failOpen || false;

    // Register agent
    this._register().catch(() => {});
  }

  private async _register(): Promise<void> {
    try {
      await fetch(`${this.server}/api/agents`, {
        method: 'POST',
        headers: this._headers(),
        body: JSON.stringify({ id: this.agentId, name: this.agentName }),
        signal: AbortSignal.timeout(this.timeout),
      });
    } catch { /* non-critical */ }
  }

  private _headers(): Record<string, string> {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) h['X-API-Key'] = this.apiKey;
    return h;
  }

  /**
   * Check if an action is permitted by policy.
   */
  async check(
    capability: string,
    options?: { action?: string; target?: string; context?: Record<string, unknown> }
  ): Promise<Decision> {
    try {
      const response = await fetch(`${this.server}/api/decide`, {
        method: 'POST',
        headers: this._headers(),
        body: JSON.stringify({
          agent_id: this.agentId,
          action: options?.action || capability,
          capability,
          target: options?.target,
          context: options?.context || {},
        }),
        signal: AbortSignal.timeout(this.timeout),
      });

      if (!response.ok) {
        if (response.status === 429) {
          const retryAfter = response.headers.get('Retry-After');
          throw new Error(`Rate limited. Retry after ${retryAfter}s`);
        }
        throw new Error(`Server error: ${response.status}`);
      }

      const data = await response.json();
      const d = data.decision;
      return {
        id: d.id,
        decision: d.decision,
        allowed: d.decision === 'allow',
        rule_matched: d.rule_matched,
        reason: d.reason,
        severity: d.severity,
        latency_ms: d.latency_ns / 1_000_000,
      };
    } catch (error) {
      if (this.failOpen) {
        return {
          id: 'fallback',
          decision: 'allow',
          allowed: true,
          reason: 'Server unreachable — fail-open mode',
          latency_ms: 0,
        };
      }
      throw error;
    }
  }

  /**
   * Check permission and throw if denied or escalated.
   */
  async require(
    capability: string,
    options?: { action?: string; target?: string; context?: Record<string, unknown> }
  ): Promise<Decision> {
    const decision = await this.check(capability, options);
    if (decision.decision === 'deny') throw new DeniedError(decision);
    if (decision.decision === 'escalate') throw new EscalatedError(decision);
    return decision;
  }

  /**
   * Wrap a function with permission checking.
   */
  protect<T extends (...args: unknown[]) => unknown>(
    fn: T,
    options: { capability: string; action?: string }
  ): (...args: Parameters<T>) => Promise<ReturnType<T>> {
    return async (...args: Parameters<T>): Promise<ReturnType<T>> => {
      const action = options.action || `${fn.name}(${args.map(String).join(', ')})`;
      const target = args[0] ? String(args[0]) : undefined;
      await this.require(options.capability, { action, target });
      return fn(...args) as ReturnType<T>;
    };
  }
}

export default AgentGuard;
