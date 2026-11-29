import { featuresForService } from './features-for-service';

describe('featuresForService', () => {
  const features = [
    { id: 'f1', name: 'One', services: [{ id: 's1' }] },
    { id: 'f2', name: 'Two', services: [{ id: 's1' }, { id: 's2' }] },
    { id: 'f3', name: 'Three', services: [{ id: 's2' }] },
    { id: 'f4', name: 'Orphan' },
  ];

  it('returns empty when serviceId is missing', () => {
    expect(featuresForService(features, undefined)).toEqual([]);
    expect(featuresForService(features, '')).toEqual([]);
  });

  it('filters features linked to the service', () => {
    expect(featuresForService(features, 's1').map((feature) => feature.id)).toEqual([
      'f1',
      'f2',
    ]);
    expect(featuresForService(features, 's2').map((feature) => feature.id)).toEqual([
      'f2',
      'f3',
    ]);
  });
});
