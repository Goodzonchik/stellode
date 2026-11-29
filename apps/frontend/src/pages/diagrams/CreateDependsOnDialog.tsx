import { useEffect, useMemo, useState } from 'react';
import { Button, Divider, Form, Input, Select, Space, Typography } from 'antd';
import { componentVersionsApi } from '../../api/component-versions-api';
import { edgeApi } from '../../api/edge-api';
import type { ApplicationEntity, DependsOnContextDto } from '@stellode/models';
import { ToastVariant, useToast } from '../../hooks/useToast';
import { getErrorMessage } from '../../utils/axios-error';
import { ApplicationCreateDialog } from '../applications/ApplicationCreateDialog';
import type { DependsOnConnection } from './depends-on-connection';
import { ContextSideFields } from './depends-on/ContextSideFields';
import { DependsOnModalShell } from './depends-on/DependsOnModalShell';
import { featuresForService } from './depends-on/features-for-service';
import { useFeatureVersions } from './depends-on/useFeatureVersions';
import { useUnitCatalog } from './depends-on/useUnitCatalog';

export type DependsOnCvOption = { readonly id: string; readonly label: string };

export interface CreateDependsOnDialogProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly connection: DependsOnConnection | null;
  readonly unitId: string | undefined;
  readonly onSuccess: () => void | Promise<void>;
  readonly providerCvOptions?: readonly DependsOnCvOption[];
}

type DependsOnFormValues = {
  consumerCvId: string;
  providerCvId: string;
  consumerServiceId: string;
  consumerApplicationId: string;
  consumerFeatureId: string;
  consumerFeatureVersionId: string;
  providerServiceId: string;
  providerApplicationId: string;
  providerFeatureId: string;
  providerFeatureVersionId: string;
};

export function CreateDependsOnDialog({
  isOpen,
  onClose,
  connection,
  unitId,
  onSuccess,
  providerCvOptions,
}: CreateDependsOnDialogProps) {
  const { showToast } = useToast();
  const [form] = Form.useForm<DependsOnFormValues>();
  const [cvOptions, setCvOptions] = useState<Array<{ id: string; label: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createAppField, setCreateAppField] = useState<
    'consumerApplicationId' | 'providerApplicationId' | null
  >(null);

  const catalog = useUnitCatalog(unitId, isOpen && Boolean(unitId));

  useEffect(() => {
    if (!isOpen || !connection) return;
    setError(null);
    const hintFv =
      connection.consumerFeatureVersionIdHint ??
      (connection.contextHint?.nodeType === 'featureVersion'
        ? connection.contextHint.id
        : undefined);
    form.setFieldsValue({
      consumerCvId: connection.consumerComponentVersionId ?? '',
      providerCvId: connection.providerComponentVersionId ?? '',
      consumerFeatureVersionId: hintFv ?? '',
    });
  }, [isOpen, connection, form]);

  useEffect(() => {
    if (!isOpen || !unitId) return;
    void componentVersionsApi
      .forUnit(unitId)
      .then((rows) => {
        const normalized = Array.isArray(rows) ? rows : [];
        const flat: Array<{ id: string; label: string }> = [];
        for (const row of normalized) {
          const comp = row?.component as { name?: string } | undefined;
          const versions = Array.isArray(row?.versions) ? row.versions : [];
          for (const version of versions) {
            if (version?.id && typeof version.id === 'string') {
              flat.push({
                id: version.id,
                label: `${comp?.name ?? '—'} v${version.version ?? ''} (${version.status ?? ''})`,
              });
            }
          }
        }
        setCvOptions(flat);
      })
      .catch(() => setCvOptions([]));
  }, [isOpen, unitId]);

  const consumerFeatureId = Form.useWatch('consumerFeatureId', form);
  const providerFeatureId = Form.useWatch('providerFeatureId', form);
  const consumerServiceId = Form.useWatch('consumerServiceId', form);
  const providerServiceId = Form.useWatch('providerServiceId', form);

  const consumerVersions = useFeatureVersions(consumerFeatureId, isOpen);
  const providerVersions = useFeatureVersions(providerFeatureId, isOpen);

  const consumerFeatureOptions = useMemo(
    () =>
      featuresForService(catalog.features, consumerServiceId).map((feature) => ({
        value: feature.id,
        label: feature.name,
      })),
    [catalog.features, consumerServiceId],
  );
  const providerFeatureOptions = useMemo(
    () =>
      featuresForService(catalog.features, providerServiceId).map((feature) => ({
        value: feature.id,
        label: feature.name,
      })),
    [catalog.features, providerServiceId],
  );

  const close = () => {
    form.resetFields();
    setError(null);
    setCreateAppField(null);
    onClose();
  };

  const onApplicationCreated = (application: ApplicationEntity) => {
    catalog.appendApplication({ id: application.id, name: application.name });
    if (createAppField) form.setFieldValue(createAppField, application.id);
    setCreateAppField(null);
  };

  const contextComplete = (values: DependsOnFormValues): DependsOnContextDto | null => {
    const ctx: DependsOnContextDto = {
      consumerServiceId: values.consumerServiceId?.trim(),
      consumerApplicationId: values.consumerApplicationId?.trim(),
      consumerFeatureId: values.consumerFeatureId?.trim(),
      consumerFeatureVersionId: values.consumerFeatureVersionId?.trim(),
      providerServiceId: values.providerServiceId?.trim(),
      providerApplicationId: values.providerApplicationId?.trim(),
      providerFeatureId: values.providerFeatureId?.trim(),
      providerFeatureVersionId: values.providerFeatureVersionId?.trim(),
    };
    const required = [
      ctx.consumerServiceId,
      ctx.consumerApplicationId,
      ctx.consumerFeatureId,
      ctx.consumerFeatureVersionId,
      ctx.providerServiceId,
      ctx.providerApplicationId,
      ctx.providerFeatureId,
      ctx.providerFeatureVersionId,
    ];
    if (required.some((value) => !value)) return null;
    return ctx;
  };

  const submit = async (values: DependsOnFormValues) => {
    if (submitting) return;
    setError(null);
    if (!connection) return setError('Нет данных соединения');
    const consumer = values.consumerCvId.trim();
    const provider = values.providerCvId.trim();
    if (!consumer) return setError('Выберите версию компонента-потребителя');
    if (!provider) return setError('Выберите версию компонента-поставщика');
    if (consumer === provider) {
      return setError('Потребитель и поставщик контракта должны быть разными версиями');
    }
    const context = contextComplete(values);
    if (!context) {
      return setError(
        'Заполните контекст consumer и provider: service, application, feature, feature version',
      );
    }
    setSubmitting(true);
    try {
      await edgeApi.create({
        source: consumer,
        target: provider,
        context,
      });
      await Promise.resolve(onSuccess());
      showToast('Зависимость DEPENDS_ON создана', ToastVariant.Success);
      close();
    } catch (err: unknown) {
      const msg = getErrorMessage(err, 'Не удалось создать DEPENDS_ON');
      setError(msg);
      showToast(msg, ToastVariant.Error);
    } finally {
      setSubmitting(false);
    }
  };

  const needsPickConsumer = connection && connection.consumerComponentVersionId === null;
  const needsPickProvider = connection && connection.providerComponentVersionId === null;
  const selectCvOptions = cvOptions.map((option) => ({
    value: option.id,
    label: option.label,
  }));
  const selectProviderOptions =
    providerCvOptions !== undefined
      ? providerCvOptions.map((option) => ({ value: option.id, label: option.label }))
      : selectCvOptions;
  const labelForCv = (id: string | undefined): string => {
    if (!id) return '—';
    const fromProvider = providerCvOptions?.find((option) => option.id === id)?.label;
    if (fromProvider) return fromProvider;
    return cvOptions.find((option) => option.id === id)?.label ?? id;
  };
  const fixedConsumerId = connection?.consumerComponentVersionId ?? undefined;
  const fixedConsumerLabel = labelForCv(fixedConsumerId);
  const fixedProviderId = connection?.providerComponentVersionId ?? undefined;
  const fixedProviderLabel = labelForCv(fixedProviderId);

  return (
    <>
      <DependsOnModalShell
        open={isOpen && createAppField === null}
        title="Зависимость контракта (DEPENDS_ON)"
        error={error}
        onClearError={() => setError(null)}
        onCancel={close}
        width={640}
        hideFooter
      >
        <Form<DependsOnFormValues> form={form} layout="vertical" onFinish={(values) => void submit(values)}>
          {needsPickConsumer ? (
            <Form.Item
              name="consumerCvId"
              label="Версия компонента-потребителя"
              rules={[{ required: true, message: 'Выберите версию' }]}
            >
              <Select
                placeholder="— выберите —"
                options={selectCvOptions}
                showSearch
                optionFilterProp="label"
                allowClear
              />
            </Form.Item>
          ) : (
            <>
              <Form.Item label="Потребитель (ComponentVersion)">
                <Typography.Text type="secondary">{fixedConsumerLabel}</Typography.Text>
              </Form.Item>
              <Form.Item name="consumerCvId" hidden>
                <Input />
              </Form.Item>
            </>
          )}
          {needsPickProvider ? (
            <Form.Item
              name="providerCvId"
              label="Версия компонента-поставщика"
              rules={[{ required: true, message: 'Выберите версию' }]}
            >
              <Select
                placeholder="— выберите —"
                options={selectProviderOptions}
                showSearch
                optionFilterProp="label"
                allowClear
              />
            </Form.Item>
          ) : (
            <>
              <Form.Item label="Поставщик (ComponentVersion)">
                <Typography.Text type="secondary">{fixedProviderLabel}</Typography.Text>
              </Form.Item>
              <Form.Item name="providerCvId" hidden>
                <Input />
              </Form.Item>
            </>
          )}

          <Divider titlePlacement="start">Потребитель</Divider>
          <ContextSideFields
            side="consumer"
            serviceOptions={catalog.serviceOptions}
            applicationOptions={catalog.applicationOptions}
            featureOptions={consumerFeatureOptions}
            fvOptions={consumerVersions.fvOptions}
            serviceId={consumerServiceId}
            featureId={consumerFeatureId}
            onCreateApplication={() => setCreateAppField('consumerApplicationId')}
            onServiceChange={() => {
              form.setFieldValue('consumerFeatureId', undefined);
              form.setFieldValue('consumerFeatureVersionId', undefined);
            }}
            onFeatureChange={() => form.setFieldValue('consumerFeatureVersionId', undefined)}
          />

          <Divider titlePlacement="start">Поставщик</Divider>
          <ContextSideFields
            side="provider"
            serviceOptions={catalog.serviceOptions}
            applicationOptions={catalog.applicationOptions}
            featureOptions={providerFeatureOptions}
            fvOptions={providerVersions.fvOptions}
            serviceId={providerServiceId}
            featureId={providerFeatureId}
            onCreateApplication={() => setCreateAppField('providerApplicationId')}
            onServiceChange={() => {
              form.setFieldValue('providerFeatureId', undefined);
              form.setFieldValue('providerFeatureVersionId', undefined);
            }}
            onFeatureChange={() => form.setFieldValue('providerFeatureVersionId', undefined)}
          />

          <Form.Item className="entity-modal-form__footer">
            <Space className="entity-modal-form__actions">
              <Button onClick={close}>Отмена</Button>
              <Button type="primary" htmlType="submit" disabled={!unitId} loading={submitting}>
                Создать
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </DependsOnModalShell>
      <ApplicationCreateDialog
        open={createAppField !== null}
        unitId={unitId}
        onCancel={() => setCreateAppField(null)}
        onCreated={onApplicationCreated}
      />
    </>
  );
}
