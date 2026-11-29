import { Button, Form, Select } from 'antd';
import { shouldDisableEmptyOptionsSelect } from '../../../utils/should-disable-empty-options-select';
import type { SelectOption } from './feature-version-select-option';

export type ContextSide = 'consumer' | 'provider';

export type ContextSideFieldsProps = {
  readonly side: ContextSide;
  readonly serviceOptions: ReadonlyArray<SelectOption>;
  readonly applicationOptions: ReadonlyArray<SelectOption>;
  readonly featureOptions: ReadonlyArray<SelectOption>;
  readonly fvOptions: ReadonlyArray<SelectOption>;
  readonly serviceId: string | undefined;
  readonly featureId: string | undefined;
  readonly onCreateApplication: () => void;
  readonly onServiceChange: () => void;
  readonly onFeatureChange: () => void;
};

const requiredRule = { required: true, message: 'Обязательное поле' };

export function ContextSideFields({
  side,
  serviceOptions,
  applicationOptions,
  featureOptions,
  fvOptions,
  serviceId,
  featureId,
  onCreateApplication,
  onServiceChange,
  onFeatureChange,
}: ContextSideFieldsProps) {
  return (
    <>
      <Form.Item name={`${side}ServiceId`} label="Service" rules={[requiredRule]}>
        <Select
          placeholder="— выберите —"
          options={[...serviceOptions]}
          showSearch
          optionFilterProp="label"
          allowClear
          onChange={onServiceChange}
        />
      </Form.Item>
      <div className="bind-application-pick">
        <Form.Item
          name={`${side}ApplicationId`}
          label="Application (родитель)"
          rules={[requiredRule]}
        >
          <Select
            placeholder="— выберите —"
            options={[...applicationOptions]}
            disabled={shouldDisableEmptyOptionsSelect(applicationOptions.length)}
            showSearch
            optionFilterProp="label"
            allowClear
          />
        </Form.Item>
        <Button htmlType="button" onClick={onCreateApplication}>
          Создать приложение
        </Button>
      </div>
      <Form.Item name={`${side}FeatureId`} label="Feature" rules={[requiredRule]}>
        <Select
          placeholder="— выберите —"
          options={[...featureOptions]}
          showSearch
          optionFilterProp="label"
          allowClear
          disabled={!serviceId}
          onChange={onFeatureChange}
        />
      </Form.Item>
      <Form.Item name={`${side}FeatureVersionId`} label="FeatureVersion" rules={[requiredRule]}>
        <Select
          placeholder="— выберите —"
          options={[...fvOptions]}
          showSearch
          optionFilterProp="label"
          allowClear
          disabled={!featureId}
        />
      </Form.Item>
    </>
  );
}
