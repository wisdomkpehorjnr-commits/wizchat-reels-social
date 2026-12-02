/** Preserve posts submitted while an older feed request was in flight. */
export function mergeFeedResponse<T extends { id: string; createdAt: Date | string }>(
  incoming: T[], current: T[], requestedAt: number,
): T[] {
  const incomingIds = new Set(incoming.map(post => post.id));
  const recent = current.filter(post => !incomingIds.has(post.id) && (
    post.id.startsWith('temp-') || new Date(post.createdAt).getTime() >= requestedAt
  ));
  return [...recent, ...incoming];
}