export const activeAggregates = (alias: string): string =>
  `(${alias}.deleted IS NULL OR ${alias}.deleted = false)`;
