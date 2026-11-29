import {
  toFeatureVersionSelectOption,
  toNamedSelectOptions,
} from './feature-version-select-option';

describe('feature-version-select-option', () => {
  it('formats feature version label', () => {
    expect(toFeatureVersionSelectOption({ id: 'fv1', version: 3, status: 'draft' })).toEqual({
      value: 'fv1',
      label: 'v3 (draft)',
    });
  });

  it('maps named rows to select options', () => {
    expect(toNamedSelectOptions([{ id: 'a', name: 'Alpha' }])).toEqual([
      { value: 'a', label: 'Alpha' },
    ]);
  });
});
