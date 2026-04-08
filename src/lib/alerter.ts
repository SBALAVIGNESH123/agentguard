// ============================================================================
// AgentGuard — Webhook Alerter (Enterprise)
// Dispatches notifications when actions are DENIED or ESCALATED.
// Supports Slack, Discord, and generic webhook endpoints.
// ============================================================================

import { logger } from './logger';
import type { DecisionResult } from './types';

export interface WebhookConfig {
  url: string;
  events: ('deny' | 'escalate' | 'approve')[];
  format: 'slack' | 'discord' | 'generic';
  secret?: string;
}

// Cooldown — prevent alert flooding (same agent + rule within 60s)
const alertCooldown = new Map<string, number>();
const COOLDOWN_MS = 60_000;

let webhooks: WebhookConfig[] = [];
let dispatchedCount = 0;
let suppressedCount = 0;

/**
 * Initialize webhooks from environment variable.
 * Format: url|events|format,url|events|format,...
 * Example: https://hooks.slack.com/xxx|deny,escalate|slack
 */
export function initWebhooks(): void {
  const envWebhooks = process.env.AGENTGUARD_WEBHOOKS || '';
  if (!envWebhooks) return;

  webhooks = envWebhooks.split(',').map(entry => {
    const [url, events, format] = entry.trim().split('|');
    return {
      url,
      events: (events || 'deny,escalate').split(',') as WebhookConfig['events'],
      format: (format || 'generic') as WebhookConfig['format'],
    };
  });

  logger.info('Webhooks initialized', { count: webhooks.length });
}

/**
 * Dispatch alert for a decision event.
 */
export async function dispatchAlert(decision: DecisionResult): Promise<void> {
  if (webhooks.length === 0) return;

  const eventType = decision.decision;
  const applicableHooks = webhooks.filter(w => 
    w.events.includes(eventType as 'deny' | 'escalate' | 'approve')
  );

  if (applicableHooks.length === 0) return;

  // Cooldown check
  const cooldownKey = `${decision.agent_id}:${decision.rule_matched || 'default'}`;
  const lastAlert = alertCooldown.get(cooldownKey);
  if (lastAlert && Date.now() - lastAlert < COOLDOWN_MS) {
    suppressedCount++;
    return;
  }
  alertCooldown.set(cooldownKey, Date.now());

  // Dispatch to all applicable webhooks (non-blocking)
  for (const hook of applicableHooks) {
    try {
      const payload = formatPayload(decision, hook.format);
      await fetch(hook.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(5000),
      });
      dispatchedCount++;
      logger.info('Webhook dispatched', {
        event: eventType,
        agent: decision.agent_id,
        url: hook.url.slice(0, 50) + '...',
      });
    } catch (error) {
      logger.error('Webhook dispatch failed', {
        url: hook.url.slice(0, 50) + '...',
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

function formatPayload(decision: DecisionResult, format: string): unknown {
  const emoji = decision.decision === 'deny' ? '🔴' : decision.decision === 'escalate' ? '🟡' : '🟢';
  const title = `${emoji} AgentGuard ${decision.decision.toUpperCase()}`;
  const details = [
    `**Agent:** ${decision.agent_name || decision.agent_id}`,
    `**Action:** ${decision.action}`,
    `**Capability:** ${decision.capability}`,
    decision.target ? `**Target:** ${decision.target}` : '',
    decision.rule_matched ? `**Rule:** ${decision.rule_matched}` : '',
    decision.reason ? `**Reason:** ${decision.reason}` : '',
    `**Severity:** ${decision.severity || 'unknown'}`,
    `**Time:** ${decision.timestamp}`,
  ].filter(Boolean).join('\n');

  switch (format) {
    case 'slack':
      return {
        text: title,
        blocks: [
          {
            type: 'section',
            text: { type: 'mrkdwn', text: `*${title}*\n${details.replace(/\*\*/g, '*')}` },
          },
        ],
      };

    case 'discord':
      return {
        content: title,
        embeds: [{
          title,
          description: details.replace(/\*\*/g, '**'),
          color: decision.decision === 'deny' ? 0xef4444 : decision.decision === 'escalate' ? 0xf59e0b : 0x22c55e,
          timestamp: decision.timestamp,
        }],
      };

    default: // generic
      return {
        event: `decision.${decision.decision}`,
        decision,
        timestamp: decision.timestamp,
      };
  }
}

/** Get alerter stats (for metrics/health) */
export function getAlertStats() {
  return {
    webhooks_configured: webhooks.length,
    dispatched_total: dispatchedCount,
    suppressed_total: suppressedCount,
    cooldown_entries: alertCooldown.size,
  };
}

// Auto-init on module load
initWebhooks();

// Periodic cooldown cleanup
setInterval(() => {
  const now = Date.now();
  for (const [key, time] of alertCooldown) {
    if (now - time > COOLDOWN_MS) alertCooldown.delete(key);
  }
}, 120_000);
