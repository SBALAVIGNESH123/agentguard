// ============================================================
// GET /api/sse — Real-time decision stream
// Production-grade: proper cleanup on disconnect
// ============================================================

import { addSSEClient, getStats } from '@/lib/engine';

export async function GET() {
  const encoder = new TextEncoder();

  // Track cleanup handles at stream scope so cancel() can access them
  let removeClient: (() => void) | null = null;
  let statsInterval: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    start(controller) {
      // Send initial stats
      const stats = getStats();
      controller.enqueue(
        encoder.encode(`event: stats\ndata: ${JSON.stringify(stats)}\n\n`)
      );

      // Register SSE client
      removeClient = addSSEClient((event: string, data: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          // Connection closed — clean up
          if (removeClient) removeClient();
          if (statsInterval) clearInterval(statsInterval);
        }
      });

      // Periodic stats update
      statsInterval = setInterval(() => {
        try {
          const s = getStats();
          controller.enqueue(
            encoder.encode(`event: stats\ndata: ${JSON.stringify(s)}\n\n`)
          );
        } catch {
          if (statsInterval) clearInterval(statsInterval);
          if (removeClient) removeClient();
        }
      }, 3000);
    },
    cancel() {
      // Called when client disconnects — prevents memory leak
      if (removeClient) {
        removeClient();
        removeClient = null;
      }
      if (statsInterval) {
        clearInterval(statsInterval);
        statsInterval = null;
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no', // Disable nginx buffering
    },
  });
}
