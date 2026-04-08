"""
AgentGuard — Python SDK (Production-Grade)
The permission layer for AI agents.

Usage:
    from agent_guard import AgentGuard

    guard = AgentGuard(server="http://localhost:3000")

    # Check before acting
    decision = guard.check("file_read", action="read config", target="/etc/passwd")
    if decision.allowed:
        do_the_thing()
    else:
        print(f"Blocked: {decision.reason}")

    # Or use the decorator
    @guard.protect("shell_exec")
    def run_command(cmd: str):
        return subprocess.run(cmd, shell=True)
"""

import time
import requests
import functools
from dataclasses import dataclass
from typing import Optional, Dict, Any


@dataclass
class Decision:
    """Result of a policy evaluation."""
    id: str
    decision: str  # 'allow', 'deny', 'escalate'
    allowed: bool
    rule_matched: Optional[str]
    reason: str
    severity: Optional[str]
    latency_ms: float

    @classmethod
    def from_response(cls, data: dict) -> "Decision":
        d = data.get("decision", data)
        return cls(
            id=d.get("id", ""),
            decision=d.get("decision", "deny"),
            allowed=d.get("decision") == "allow",
            rule_matched=d.get("rule_matched"),
            reason=d.get("reason", ""),
            severity=d.get("severity"),
            latency_ms=d.get("latency_ns", 0) / 1_000_000,
        )


class DeniedError(Exception):
    """Raised when an agent action is denied by policy."""
    def __init__(self, decision: Decision):
        self.decision = decision
        super().__init__(f"AgentGuard DENIED: {decision.reason} (rule: {decision.rule_matched})")


class EscalatedError(Exception):
    """Raised when an agent action requires human approval."""
    def __init__(self, decision: Decision):
        self.decision = decision
        super().__init__(f"AgentGuard ESCALATED: {decision.reason} — waiting for human approval")


class RateLimitedError(Exception):
    """Raised when the agent has exceeded rate limits."""
    def __init__(self, retry_after: float):
        self.retry_after = retry_after
        super().__init__(f"AgentGuard rate limited. Retry after {retry_after}s")


class AgentGuard:
    """
    AgentGuard Python SDK.

    Provides permission checking for AI agent actions against
    configurable security policies.
    """

    def __init__(
        self,
        server: str = "http://localhost:3000",
        agent_id: str = "python-agent",
        agent_name: str = "Python Agent",
        api_key: Optional[str] = None,
        timeout: float = 5.0,
        fail_open: bool = False,
        max_retries: int = 2,
        retry_backoff: float = 1.0,
    ):
        """
        Initialize the AgentGuard client.

        Args:
            server: AgentGuard server URL
            agent_id: Unique identifier for this agent
            agent_name: Human-readable name
            api_key: Optional API key for authentication
            timeout: Request timeout in seconds
            fail_open: If True, allow actions when server is unreachable
            max_retries: Maximum number of retries on transient failures
            retry_backoff: Base backoff time in seconds (doubles per retry)
        """
        self.server = server.rstrip("/")
        self.agent_id = agent_id
        self.agent_name = agent_name
        self.timeout = timeout
        self.fail_open = fail_open
        self.max_retries = max_retries
        self.retry_backoff = retry_backoff
        self.headers = {"Content-Type": "application/json"}
        if api_key:
            self.headers["X-API-Key"] = api_key

        # Session for connection pooling
        self._session = requests.Session()
        self._session.headers.update(self.headers)

        # Register agent
        self._register(agent_name)

    def _register(self, name: str):
        """Register this agent with the server."""
        try:
            self._session.post(
                f"{self.server}/api/agents",
                json={"id": self.agent_id, "name": name},
                timeout=self.timeout,
            )
        except Exception:
            pass  # Non-critical

    def _request_with_retry(self, method: str, url: str, **kwargs) -> requests.Response:
        """Make an HTTP request with retry logic for transient failures."""
        last_exception = None
        
        for attempt in range(self.max_retries + 1):
            try:
                response = self._session.request(method, url, timeout=self.timeout, **kwargs)
                
                # Handle rate limiting
                if response.status_code == 429:
                    retry_after = float(response.headers.get("Retry-After", "5"))
                    if attempt < self.max_retries:
                        time.sleep(retry_after)
                        continue
                    raise RateLimitedError(retry_after)
                
                # Handle server errors with retry
                if response.status_code >= 500 and attempt < self.max_retries:
                    backoff = self.retry_backoff * (2 ** attempt)
                    time.sleep(backoff)
                    continue
                
                return response
                
            except (requests.ConnectionError, requests.Timeout) as e:
                last_exception = e
                if attempt < self.max_retries:
                    backoff = self.retry_backoff * (2 ** attempt)
                    time.sleep(backoff)
                    continue
                raise
        
        raise last_exception  # type: ignore

    def check(
        self,
        capability: str,
        action: str = "",
        target: Optional[str] = None,
        context: Optional[Dict[str, Any]] = None,
    ) -> Decision:
        """
        Check if an action is permitted by policy.

        Args:
            capability: The capability being requested (e.g., 'file_read', 'shell_exec')
            action: Description of the action
            target: Target resource (file path, URL, etc.)
            context: Additional context for policy evaluation

        Returns:
            Decision object with the policy evaluation result
        """
        try:
            response = self._request_with_retry(
                "POST",
                f"{self.server}/api/decide",
                json={
                    "agent_id": self.agent_id,
                    "action": action,
                    "capability": capability,
                    "target": target,
                    "context": context or {},
                },
            )
            response.raise_for_status()
            return Decision.from_response(response.json())
        except RateLimitedError:
            raise  # Propagate rate limit errors
        except requests.RequestException as e:
            if self.fail_open:
                return Decision(
                    id="fallback",
                    decision="allow",
                    allowed=True,
                    rule_matched=None,
                    reason="Server unreachable — fail-open mode",
                    severity=None,
                    latency_ms=0,
                )
            raise ConnectionError(f"AgentGuard server unreachable: {e}")

    def require(
        self,
        capability: str,
        action: str = "",
        target: Optional[str] = None,
        context: Optional[Dict[str, Any]] = None,
    ) -> Decision:
        """
        Check permission and raise an exception if denied or escalated.

        Args:
            Same as check()

        Returns:
            Decision if allowed

        Raises:
            DeniedError: If the action is denied
            EscalatedError: If the action requires human approval
            RateLimitedError: If the agent has exceeded rate limits
        """
        decision = self.check(capability, action, target, context)
        if decision.decision == "deny":
            raise DeniedError(decision)
        if decision.decision == "escalate":
            raise EscalatedError(decision)
        return decision

    def protect(self, capability: str, action: Optional[str] = None):
        """
        Decorator that checks permission before executing a function.

        Usage:
            @guard.protect("shell_exec")
            def run_command(cmd: str):
                return subprocess.run(cmd, shell=True)

            run_command("ls -la")  # ✅ Checked by AgentGuard
            run_command("rm -rf /")  # ❌ DeniedError raised

        Args:
            capability: The capability this function requires
            action: Optional action description (defaults to function name + args)
        """
        def decorator(func):
            @functools.wraps(func)
            def wrapper(*args, **kwargs):
                act = action or f"{func.__name__}({', '.join(str(a) for a in args)})"
                target = str(args[0]) if args else None
                self.require(capability, act, target)
                return func(*args, **kwargs)
            return wrapper
        return decorator

    def close(self):
        """Close the underlying HTTP session."""
        self._session.close()

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()


# ── Convenience ──────────────────────────────────────────────
_default_guard: Optional[AgentGuard] = None


def init(server: str = "http://localhost:3000", agent_id: str = "python-agent", **kwargs):
    """Initialize the default AgentGuard instance."""
    global _default_guard
    _default_guard = AgentGuard(server=server, agent_id=agent_id, **kwargs)
    return _default_guard


def check(capability: str, **kwargs) -> Decision:
    """Check permission using the default instance."""
    if not _default_guard:
        init()
    return _default_guard.check(capability, **kwargs)  # type: ignore


def require(capability: str, **kwargs) -> Decision:
    """Require permission using the default instance."""
    if not _default_guard:
        init()
    return _default_guard.require(capability, **kwargs)  # type: ignore
