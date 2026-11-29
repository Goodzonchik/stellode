import { Injectable } from '@nestjs/common';
import type { ArchitectureGraph } from '@stellode/models';
import { Neo4jService } from '../neo4j/neo4j.service';
import { loadComponentDiagram } from './queries/component-diagram.cypher';
import {
  loadCrossUnitBridgeDiagram,
  loadCrossUnitDiagram,
} from './queries/cross-unit.cypher';
import { loadFeatureVersionDiagram } from './queries/feature-diagram.cypher';
import {
  enrichServiceIntegrationsDiagram,
  loadServiceDiagram,
} from './queries/service-diagram.cypher';
import { loadTeamDiagram } from './queries/team-diagram.cypher';
import { loadUnitDiagram } from './queries/unit-diagram.cypher';

@Injectable()
export class DiagramService {
  constructor(private readonly neo4jService: Neo4jService) {}

  async getCrossUnitBridgeDiagram(unitIdA: string, unitIdB: string): Promise<ArchitectureGraph> {
    return loadCrossUnitBridgeDiagram(this.neo4jService, unitIdA, unitIdB);
  }

  async getCrossUnitDiagram(centerUnitId: string): Promise<ArchitectureGraph> {
    return loadCrossUnitDiagram(this.neo4jService, centerUnitId);
  }

  async getUnitDiagram(unitId: string): Promise<ArchitectureGraph> {
    return loadUnitDiagram(this.neo4jService, unitId);
  }

  async getTeamDiagram(teamId: string): Promise<ArchitectureGraph> {
    return loadTeamDiagram(this.neo4jService, teamId);
  }

  async getFeatureVersionDiagram(id: string): Promise<ArchitectureGraph> {
    return loadFeatureVersionDiagram(this.neo4jService, id);
  }

  async getServiceDiagram(
    serviceId: string,
    projection: 'on-prod' | 'draft' = 'on-prod',
  ): Promise<ArchitectureGraph> {
    return loadServiceDiagram(this.neo4jService, serviceId, projection);
  }

  async getServiceIntegrationsDiagram(
    serviceId: string,
    projection: 'on-prod' | 'draft' = 'on-prod',
  ): Promise<ArchitectureGraph> {
    const base = await this.getServiceDiagram(serviceId, projection);
    return enrichServiceIntegrationsDiagram(this.neo4jService, serviceId, projection, base);
  }

  async getComponentDiagram(id: string): Promise<ArchitectureGraph> {
    return loadComponentDiagram(this.neo4jService, id);
  }
}
