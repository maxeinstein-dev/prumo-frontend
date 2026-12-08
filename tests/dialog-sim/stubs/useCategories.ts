import { useMutation, useQuery } from '@tanstack/react-query';
export function useCategories(params: { householdId?: string | null }) {
  return useQuery({
    queryKey: ['categories', params],
    queryFn: async () => JSON.parse(JSON.stringify((globalThis as any).__categoriesPayload ?? [])),
    enabled: true,
  });
}

// The category picker only creates a category on demand; the confirmation dialog passes allowCreate={false}.
export function useCreateCategory() {
  return useMutation({ mutationFn: async () => { throw new Error('creating a category is not simulated here'); } });
}
