import { createServerFn } from '@tanstack/react-start';
export const readInitialSnapshot = createServerFn({ method: 'GET' }).handler(async () => {
  const { getPlayerSnapshot } = await import('./positions.server');
  return getPlayerSnapshot();
});
