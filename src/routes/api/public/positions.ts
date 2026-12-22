import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute('/api/public/positions')({
  server: { handlers: {
    GET: async () => {
      const { handlePositionsGet } = await import('@/lib/positions-handler.server');
      return handlePositionsGet();
    },
    POST: async ({ request }) => {
      const { handlePositionsPost } = await import('@/lib/positions-handler.server');
      return handlePositionsPost(request);
    },
  } },
});
