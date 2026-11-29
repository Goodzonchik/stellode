import { useMemo, useState } from 'react';
import { Select, Space, Typography } from 'antd';
import { edgeApi } from '../../api/edge-api';
import type { CreateDependsOnFromFeatureVersionsDto } from '@stellode/models';
import { getErrorMessage } from '../../utils/axios-error';
import { ToastVariant, useToast } from '../../hooks/useToast';
import type { CrossUnitComponentVersionLite } from './cross-unit-depends-on-cascade';
import { DependsOnModalShell } from './depends-on/DependsOnModalShell';
import { useCrossUnitUnitPick } from './depends-on/useCrossUnitUnitPick';
import { useProviderCompositionPick } from './depends-on/useProviderCompositionPick';
import { useServiceFeatureVersionCascade } from './depends-on/useServiceFeatureVersionCascade';
import { useUnitCatalog } from './depends-on/useUnitCatalog';
import './CrossUnitDependsOnDialog.css';

type CrossUnitDependsOnDialogProps = {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly excludeUnitIds: ReadonlyArray<string>;
  readonly sourceComponentVersionId: string | null;
  readonly consumerFeatureVersionId: string | null;
  readonly consumerApplicationId: string | null;
  readonly onCompleted: () => void | Promise<void>;
};

export function CrossUnitDependsOnDialog(props: CrossUnitDependsOnDialogProps) {
  const { showToast } = useToast();
  const [submitting, setSubmitting] = useState(false);

  const unitPick = useCrossUnitUnitPick({
    enabled: props.isOpen,
    excludeUnitIds: props.excludeUnitIds,
    autoSelectSingle: true,
  });

  const catalog = useUnitCatalog(
    unitPick.pickUnitId ?? undefined,
    props.isOpen && unitPick.pickUnitId !== null,
  );

  const cascade = useServiceFeatureVersionCascade({
    enabled: props.isOpen && unitPick.pickUnitId !== null,
    services: catalog.services,
    features: catalog.features,
    autoSelectSingle: true,
    resetKey: unitPick.pickUnitId,
  });

  const selectedFeatureVersion = cascade.featureVersions.find(
    (featureVersion) => featureVersion.id === cascade.featureVersionId,
  );
  const composition = useMemo(
    () =>
      (selectedFeatureVersion?.componentVersions ??
        []) as ReadonlyArray<CrossUnitComponentVersionLite>,
    [selectedFeatureVersion?.componentVersions],
  );

  const compositionPick = useProviderCompositionPick({
    composition,
    featureVersionId: cascade.featureVersionId,
    autoSelectSingle: true,
  });

  const dismiss = (): void => {
    unitPick.reset();
    cascade.reset();
    compositionPick.reset();
    props.onClose();
  };

  const submit = async (): Promise<void> => {
    const srcCv = props.sourceComponentVersionId;
    const cfv = props.consumerFeatureVersionId;
    const consumerApp = props.consumerApplicationId;
    const tgtCv = compositionPick.pickTargetCvId;
    const pfv = cascade.featureVersionId;
    const providerApp = compositionPick.pickProviderApplicationId;

    unitPick.clearError();
    if (!srcCv?.trim()) {
      unitPick.setError('Не выбрана исходная версия компонента');
      return;
    }
    if (!cfv?.trim()) {
      unitPick.setError('Не задан черновик FeatureVersion для контекста связи');
      return;
    }
    if (!consumerApp?.trim()) {
      unitPick.setError('Нужна привязка к приложению потребителя');
      return;
    }
    if (!pfv?.trim()) {
      unitPick.setError('Выберите версию фичи поставщика');
      return;
    }
    if (!providerApp?.trim()) {
      unitPick.setError('Выберите Application поставщика');
      return;
    }
    if (!tgtCv?.trim()) {
      unitPick.setError('Выберите публичную версию компонента-поставщика');
      return;
    }

    const dto: CreateDependsOnFromFeatureVersionsDto = {
      sourceComponentVersionId: srcCv,
      targetComponentVersionId: tgtCv,
      consumerFeatureVersionId: cfv,
      providerFeatureVersionId: pfv,
      consumerApplicationId: consumerApp,
      providerApplicationId: providerApp,
    };

    setSubmitting(true);
    try {
      await edgeApi.createDependsOnFromFeatureVersions(dto);
      showToast('DEPENDS_ON создана', ToastVariant.Success);
      await Promise.resolve(props.onCompleted());
      dismiss();
    } catch (err: unknown) {
      const msg = getErrorMessage(err);
      unitPick.setError(msg);
      showToast(msg, ToastVariant.Error);
    } finally {
      setSubmitting(false);
    }
  };

  const readyForSubmit =
    unitPick.pickUnitId &&
    cascade.serviceId &&
    cascade.featureId &&
    cascade.featureVersionId &&
    compositionPick.pickProviderApplicationId &&
    compositionPick.pickTargetCvId &&
    props.sourceComponentVersionId &&
    props.consumerFeatureVersionId &&
    props.consumerApplicationId;

  const error = unitPick.error ?? catalog.error;

  return (
    <DependsOnModalShell
      open={props.isOpen}
      title="Связь с другим юнитом (DEPENDS_ON)"
      error={error}
      onClearError={() => {
        unitPick.clearError();
        catalog.clearError();
      }}
      onCancel={dismiss}
      submitLabel="Создать связь"
      submitDisabled={!readyForSubmit || submitting}
      submitLoading={submitting}
      onSubmit={() => void submit()}
    >
      <Typography.Paragraph type="secondary">
        Выберите контракт-поставщик в другом юните. Источник — текущая нода версии компонента в
        черновике фичи.
      </Typography.Paragraph>

      <Space direction="vertical" className="cross-unit-depends-on__stack" size={12}>
        <div>
          <Typography.Text>Unit поставщика</Typography.Text>
          <Select
            allowClear={unitPick.unitOptions.length !== 1}
            disabled={unitPick.unitOptions.length === 1}
            className="cross-unit-depends-on__field-select"
            placeholder="Выберите юнит"
            optionFilterProp="label"
            showSearch
            options={[...unitPick.unitOptions]}
            value={unitPick.pickUnitId}
            onChange={(value: string | null) => unitPick.setPickUnitId(value)}
          />
        </div>

        <div>
          <Typography.Text>Service</Typography.Text>
          <Select
            allowClear={cascade.serviceOptions.length !== 1}
            disabled={unitPick.pickUnitId === null || cascade.serviceOptions.length === 1}
            className="cross-unit-depends-on__field-select"
            placeholder="Выберите услугу"
            optionFilterProp="label"
            showSearch
            options={[...cascade.serviceOptions]}
            value={cascade.serviceId}
            onChange={(value: string | null) => cascade.setServiceId(value)}
          />
        </div>

        <div>
          <Typography.Text>Feature</Typography.Text>
          <Select
            allowClear={cascade.featureOptions.length !== 1}
            disabled={cascade.serviceId === null || cascade.featureOptions.length === 1}
            className="cross-unit-depends-on__field-select"
            placeholder="Выберите фичу"
            optionFilterProp="label"
            showSearch
            options={[...cascade.featureOptions]}
            value={cascade.featureId}
            onChange={(value: string | null) => cascade.setFeatureId(value)}
          />
        </div>

        <div>
          <Typography.Text>FeatureVersion</Typography.Text>
          <Select
            allowClear={cascade.fvOptions.length !== 1}
            disabled={cascade.featureId === null || cascade.fvOptions.length === 1}
            className="cross-unit-depends-on__field-select"
            placeholder="Выберите версию фичи"
            optionFilterProp="label"
            showSearch
            options={[...cascade.fvOptions]}
            value={cascade.featureVersionId}
            onChange={(value: string | null) => cascade.setFeatureVersionId(value)}
          />
        </div>

        <div>
          <Typography.Text>Application поставщика</Typography.Text>
          <Select
            allowClear={compositionPick.providerApplicationOptions.length !== 1}
            disabled={
              cascade.featureVersionId === null ||
              compositionPick.providerApplicationOptions.length === 1
            }
            className="cross-unit-depends-on__field-select"
            placeholder="Выберите приложение из состава фичи"
            optionFilterProp="label"
            showSearch
            options={[...compositionPick.providerApplicationOptions]}
            value={compositionPick.pickProviderApplicationId}
            onChange={(value: string | null) =>
              compositionPick.setPickProviderApplicationId(value)
            }
          />
          {compositionPick.emptyAppHint ? (
            <Typography.Paragraph className="cross-unit-depends-on__error-text" type="danger">
              {compositionPick.emptyAppHint}
            </Typography.Paragraph>
          ) : null}
        </div>

        <div>
          <Typography.Text>Компонент (isPublic)</Typography.Text>
          <Select
            allowClear={compositionPick.publicCvOptions.length !== 1}
            disabled={
              compositionPick.pickProviderApplicationId === null ||
              compositionPick.publicCvOptions.length === 1
            }
            className="cross-unit-depends-on__field-select"
            placeholder="Выберите ComponentVersion-поставщик"
            optionFilterProp="label"
            showSearch
            options={[...compositionPick.publicCvOptions]}
            value={compositionPick.pickTargetCvId}
            onChange={(value: string | null) => compositionPick.setPickTargetCvId(value)}
          />
          {compositionPick.emptyCvHint ? (
            <Typography.Paragraph className="cross-unit-depends-on__error-text" type="danger">
              {compositionPick.emptyCvHint}
            </Typography.Paragraph>
          ) : null}
        </div>
      </Space>
    </DependsOnModalShell>
  );
}
