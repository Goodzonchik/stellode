export const dependsVisibilityClause = (): string =>
  `(coalesce(a.unitId, '') = coalesce(b.unitId, '') OR b.isPublic = true)`;

export const dependsMatchForCvSet = (): string =>
  `MATCH (a:ComponentVersion)-[r:DEPENDS_ON]->(b:ComponentVersion)
      WHERE (a.id IN $ids OR b.id IN $ids)
        AND ${dependsVisibilityClause()}`;

export const dependsMatchForFeatureVersion = (): string =>
  `MATCH (a:ComponentVersion)-[r:DEPENDS_ON]->(b:ComponentVersion)
      WHERE a.id IN $ids
        AND r.consumerFeatureVersionId = $featureVersionId
        AND ${dependsVisibilityClause()}`;
