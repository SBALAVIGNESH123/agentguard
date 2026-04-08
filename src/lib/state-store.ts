// ============================================================================
// AgentGuard — State Store (Enterprise)
// TTL-based key-value store for sessions, lockouts, and token revocation.
// In-memory with automatic expiry. Swap for Redis in production.
// ============================================================================

import { logger } from './logger';

interface StoreEntry<T = unknown> {
  value: T;
  expiresAt: number; // Unix timestamp in ms, 0 = never
}

class StateStore {
  private store = new Map<string, StoreEntry>();
  private cleanupInterval: ReturnType<typeof setInterval>;

  constructor() {
    // Periodic cleanup every 60 seconds
    this.cleanupInterval = setInterval(() => this.cleanup(), 60_000);
    // Prevent Node.js from holding process open for this timer
    if (this.cleanupInterval.unref) this.cleanupInterval.unref();
  }

  /** Get a value by key. Returns null if not found or expired. */
  async get<T>(key: string): Promise<T | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt > 0 && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value as T;
  }

  /** Set a value with optional TTL in milliseconds. */
  async set<T>(key: string, value: T, ttlMs?: number): Promise<void> {
    this.store.set(key, {
      value,
      expiresAt: ttlMs ? Date.now() + ttlMs : 0,
    });
  }

  /** Delete a key. */
  async delete(key: string): Promise<boolean> {
    return this.store.delete(key);
  }

  /** Check if a key exists and is not expired. */
  async has(key: string): Promise<boolean> {
    const value = await this.get(key);
    return value !== null;
  }

  /** Get total number of non-expired entries. */
  size(): number {
    return this.store.size;
  }

  /** Remove all expired entries. */
  private cleanup(): void {
    const now = Date.now();
    let evicted = 0;
    for (const [key, entry] of this.store) {
      if (entry.expiresAt > 0 && now > entry.expiresAt) {
        this.store.delete(key);
        evicted++;
      }
    }
    if (evicted > 0) {
      logger.debug('State store cleanup', { evicted, remaining: this.store.size });
    }
  }

  /** Destroy the store and cleanup timer. */
  destroy(): void {
    clearInterval(this.cleanupInterval);
    this.store.clear();
  }
}

// Singleton
const globalState = globalThis as unknown as { __agStateStore?: StateStore };
if (!globalState.__agStateStore) {
  globalState.__agStateStore = new StateStore();
}
export const stateStore: StateStore = globalState.__agStateStore;
