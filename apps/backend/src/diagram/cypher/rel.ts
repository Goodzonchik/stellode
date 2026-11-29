export const rel = (alias: string): string =>
  `{id: ${alias}.id, from: startNode(${alias}).id, to: endNode(${alias}).id, label: type(${alias}), properties: properties(${alias})}`;
