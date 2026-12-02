export type TPagination = { page: number; limit: number; skip: number };

export const getPagination = (
  query: Record<string, unknown>,
  defaultLimit = 10,
  maxLimit = 100,
): TPagination => {
  const page = Math.max(1, parseInt(String(query.page ?? 1), 10) || 1);
  const limit = Math.min(
    maxLimit,
    Math.max(1, parseInt(String(query.limit ?? defaultLimit), 10) || defaultLimit),
  );
  return { page, limit, skip: (page - 1) * limit };
};

export const buildMeta = (p: TPagination, total: number) => ({
  page: p.page,
  limit: p.limit,
  total,
  totalPage: Math.ceil(total / p.limit),
});

/** reads the `{ data, total }` shape produced by a $facet stage */
export const facetPage = (p: TPagination) => ({
  $facet: {
    data: [{ $skip: p.skip }, { $limit: p.limit }],
    total: [{ $count: 'count' }],
  },
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const readFacet = <T = any>(agg: any[], p: TPagination) => {
  const total: number = agg?.[0]?.total?.[0]?.count ?? 0;
  return { meta: buildMeta(p, total), data: (agg?.[0]?.data ?? []) as T[] };
};

/** escape user input before using it inside a RegExp */
export const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const searchRegex = (value: unknown) =>
  typeof value === 'string' && value.trim()
    ? new RegExp(escapeRegex(value.trim()), 'i')
    : null;
