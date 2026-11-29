export const bindingUsesBatchQuery = `
  MATCH (fv:FeatureVersion)
  WHERE fv.id IN $ids
  OPTIONAL MATCH (fv)-[uses:USES_COMPONENT_VERSION]->(cv:ComponentVersion)
  OPTIONAL MATCH (c:Component {id: cv.componentId})
  OPTIONAL MATCH (app:Application {id: uses.applicationId})
  OPTIONAL MATCH (app)-[:HAS_VERSION]->(av:ApplicationVersion {status: 'current'})
  OPTIONAL MATCH (av)-[hc:HAS_COMPONENT]->(cv)
  RETURN fv.id AS id,
    fv.status AS status,
    collect(CASE
      WHEN uses IS NULL THEN null
      ELSE {
        applicationId: uses.applicationId,
        applicationName: app.name,
        componentId: cv.componentId,
        componentName: coalesce(c.name, cv.name, ''),
        componentVersionId: cv.id,
        componentVersion: cv.version,
        unitId: coalesce(app.unitId, cv.unitId, ''),
        hasCurrentRelease: av IS NOT NULL,
        statusInRelease: hc.status
      }
    END) AS bindingRows
`;

export const bindingCrossUnitBatchQuery = `
  MATCH (fv:FeatureVersion)
  WHERE fv.id IN $ids
  OPTIONAL MATCH (fv)-[:USES_COMPONENT_VERSION]->(cons:ComponentVersion)
  OPTIONAL MATCH (cons)-[dep:DEPENDS_ON]->(prov:ComponentVersion)
  WHERE cons.unitId IS NOT NULL
    AND prov.unitId IS NOT NULL
    AND cons.unitId <> prov.unitId
  WITH fv, dep, prov,
    CASE
      WHEN dep IS NULL THEN null
      ELSE coalesce(dep.providerApplicationId, '')
    END AS providerApplicationId
  OPTIONAL MATCH (provComp:Component {id: prov.componentId})
  OPTIONAL MATCH (provApp:Application {id: providerApplicationId})
  OPTIONAL MATCH (provApp)-[:HAS_VERSION]->(provAv:ApplicationVersion {status: 'current'})
  OPTIONAL MATCH (provAv)-[provHc:HAS_COMPONENT]->(prov)
  RETURN fv.id AS id,
    collect(DISTINCT CASE
      WHEN dep IS NULL THEN null
      ELSE {
        applicationId: coalesce(providerApplicationId, ''),
        applicationName: coalesce(provApp.name, ''),
        componentId: coalesce(prov.componentId, ''),
        componentName: coalesce(provComp.name, prov.name, ''),
        componentVersionId: prov.id,
        componentVersion: prov.version,
        unitId: coalesce(provApp.unitId, prov.unitId, ''),
        hasCurrentRelease: provAv IS NOT NULL,
        statusInRelease: provHc.status
      }
    END) AS crossUnitBindingRows
`;

export const featureVersionWithRelationsQueryBody = `
  OPTIONAL MATCH (service:Service)-[aggregatesEdge:AGGREGATES]->(feature)
    WHERE coalesce(aggregatesEdge.deleted, false) = false
  WITH fv, collect(DISTINCT CASE
    WHEN service IS NULL THEN NULL
    ELSE {id: service.id, name: service.name}
  END) AS services
  OPTIONAL MATCH (fv)-[:INHERITED]->(inheritedPrev:FeatureVersion)
  WITH fv, services, inheritedPrev.id AS inheritedFromId
  OPTIONAL MATCH (fv)-[uses:USES_COMPONENT_VERSION]->(cv:ComponentVersion)
  OPTIONAL MATCH (app:Application {id: uses.applicationId})
  OPTIONAL MATCH (team:Team)-[:MAINTAINS]->(:Component {id: cv.componentId})
  RETURN fv AS featureVersion,
    services,
    collect(DISTINCT CASE
      WHEN cv IS NULL THEN NULL
      ELSE {
        id: cv.id,
        name: cv.name,
        version: cv.version,
        status: cv.status,
        componentId: cv.componentId,
        isPublic: coalesce(cv.isPublic, false),
        applicationId: uses.applicationId,
        applicationName: app.name,
        edgeId: uses.id
      }
    END) AS componentVersions,
    count(DISTINCT cv.id) AS componentCount,
    count(DISTINCT team.id) AS teamCount,
    inheritedFromId
`;
