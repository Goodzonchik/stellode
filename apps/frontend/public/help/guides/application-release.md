# Релиз приложения

**Релиз приложения** фиксирует, какие версии компонентов реально входят в единицу развёртывания и с каким прикладным статусом (`active` / `deprecated`). Черновика версии приложения нет: выпуск идёт только через визард **«Новый релиз»**.

Статья опирается на сценарий [быстрого старта](../quick-start.md) (CRUD уведомлений: **WebApp**, **NotificationBell**, **NotificationPage**) и на то, как тот же состав читается на [диаграммах](./diagrams.md).

## Предусловия

- Для демо CoolUnit: основной юнит — **CoolUnit**, данные не менялись (`npm run db:reset`, если граф уже правили). Удобно смотреть **WebApp** и **BackNotificationService**.
- Для сквозного CRUD-примера ниже: юнит и сущности из [быстрого старта](../quick-start.md) (после шагов 1–8).

## Модель релиза

У приложения история версий линейна. Состав релиза — рёбра `HAS_COMPONENT` от `ApplicationVersion` к `ComponentVersion`; на ребре хранится прикладной статус строки.

```mermaid
flowchart TB
  App((Приложение<br/>WebApp))
  AV(("ApplicationVersion<br/>1.0.0 · current"))
  Bell((NotificationBell))
  BellV(("Bell 1.0.0<br/>active"))
  App -->|HAS_VERSION| AV
  Bell -->|HAS_VERSION| BellV
  AV -->|"HAS_COMPONENT {active}"| BellV
  classDef application fill:#E6FFFB,stroke:#13C2C2,color:#08979C,stroke-width:2px
  classDef component fill:#E6F4FF,stroke:#1677FF,color:#1677FF,stroke-width:2px
  classDef active fill:#F6FFED,stroke:#52C41A,color:#389E0D,stroke-width:2px
  class App,AV application
  class Bell component
  class BellV active
```

Ключевые правила:

| Правило | Смысл |
| --- | --- |
| Нет `HAS_DRAFT` у приложения | Нельзя «сохранить черновик релиза»; есть только выпущенные `ApplicationVersion` |
| Ровно одна `current` | Либо версий ещё нет, либо одна текущая; остальные — `previous` |
| Состав только своего юнита | Чужой компонент в `HAS_COMPONENT` запрещён; межюнит — через `DEPENDS_ON` |
| Пустой релиз недопустим | В первом релизе нужна минимум одна строка состава |
| Прикладной vs глобальный статус | На ребре — статус в этом приложении; глобальный статус CV пересчитывается после релиза/отката |

Подробнее про статусы компонента — в [Компонент и версии](./components.md).

### Статусы версии приложения

```mermaid
stateDiagram-v2
  [*] --> current: первый релиз
  current --> previous: новый релиз или откат<br/>(прежняя current)
  [*] --> current: новый релиз / откат<br/>(новая версия)
```

- **`current`** — актуальный прод-снимок приложения.
- **`previous`** — любой выпущенный, но уже не текущий релиз (история).

Цепочка истории — ребро `INHERITED` от новой версии к предыдущей:

```mermaid
flowchart LR
  AV2(("1.1.0 · current")) -->|INHERITED| AV1(("1.0.0 · previous"))
  classDef application fill:#E6FFFB,stroke:#13C2C2,color:#08979C,stroke-width:2px
  classDef previous fill:#F5F5F5,stroke:#8C8C8C,color:#8C8C8C,stroke-width:2px
  class AV2 application
  class AV1 previous
```

## Список приложений

1. Откройте **«Приложения»**.
2. В колонке **«Версия»** — метка текущего релиза. Если текущей нет, но история есть, показывается последняя метка с пометкой **«Неактивна»**. У только что созданного приложения колонка пуста, пока не выполнен визард.
3. В строке есть **«Новый релиз»** и **«Состав»**.
4. Жёлтый треугольник у названия значит: в текущем релизе есть устаревшая строка состава или на приложение ссылается неактивная версия компонента. Клик открывает подробности. Подробнее — в [диаграммах](./diagrams.md).

![Список приложений CoolUnit](../images/application-release-list.png)

## Состав текущего релиза

1. В строке приложения нажмите **«Состав»**.
2. Откроется таблица: компонент, команда, версия, статус в этом релизе (`active` или `deprecated`).
3. Таблица только для просмотра. Добавление и снятие строк — в визарде нового релиза.

![Состав текущего релиза WebApp](../images/application-release-composition.png)

На диаграмме юнита и команды в контейнере приложения видны именно компоненты **текущего** релиза (не история `previous`).

```mermaid
flowchart TB
  subgraph WebApp["WebApp · 1.0.0"]
    Bell["NotificationBell · 1.0.0"]
  end
  subgraph Backend["NotificationBackend · 1.0.0"]
    Sender["NotificationSender · 1.0.0"]
  end
  Bell -->|DEPENDS_ON| Sender
  classDef application fill:#E6FFFB,stroke:#13C2C2,color:#08979C,stroke-width:2px
  classDef component fill:#E6F4FF,stroke:#1677FF,color:#1677FF,stroke-width:2px
  class WebApp,Backend application
  class Bell,Sender component
```

## Страница версий

1. Откройте приложение по названию (например **WebApp**).
2. В шапке — **«Новый релиз»**.
3. У строки со статусом **current**, если версий больше одной, есть **«Откат к предыдущему релизу»**.
4. В ячейке версии у **current** — карандаш **«Переименовать версию»**. У прошлых релизов карандаша нет.
5. **«Состав»** в строке открывает состав именно этой версии.

![Версии WebApp](../images/application-release-versions.png)

## Визард нового релиза

```mermaid
flowchart TD
  start["Новый релиз"] --> step1["Шаг 1. Состав релиза"]
  step1 --> step2["Шаг 2. Последствия"]
  step2 --> ack{"Есть последствия?"}
  ack -->|да| check["Чекбокс «Я понимаю последствия»"]
  ack -->|нет| step3["Шаг 3. Подтверждение"]
  check --> step3
  step3 --> release["Выпустить"]
  release --> newAv["Новая ApplicationVersion · current"]
  release --> shift["Прежняя current → previous<br/>(если уже был релиз)"]
  release --> edges["HAS_COMPONENT для нового состава"]
  release --> recalc["Пересчёт глобальных статусов CV<br/>(в т.ч. draft → active)"]
```

1. Нажмите **«Новый релиз»**.
2. Шаг **«Состав релиза»**: строки текущего релиза (или пустая таблица при первом релизе), фильтры по имени и команде, выбор более новой версии компонента, статус в приложении, **«Убрать»**, **«Добавить компоненты»**.
3. Шаг последствий показывает, что изменится в этом приложении и глобально. Если есть последствия, для перехода дальше нужен чекбокс **«Я понимаю последствия»**.
4. На подтверждении задаётся метка версии и сводка. Кнопка **«Выпустить»** создаёт новый текущий релиз и переводит предыдущий в историю.

На демо визард можно открыть и посмотреть шаг состава, не нажимая **«Выпустить»**.

![Визард релиза, шаг состава](../images/application-release-wizard.png)

### Что можно менять в составе

| Действие | Правило |
| --- | --- |
| Добавить компонент впервые | Любая CV в статусе `active`, `deprecated` или `draft`; `unactive` при первом вводе запрещён |
| Поднять версию уже входящего компонента | Только вперёд по цепочке `INHERITED` (перескок промежуточных версий допустим) |
| Несколько строк одного компонента | Миграция: например v1 `deprecated` и v2 `active` в одном релизе |
| Убрать строку | Версия может стать глобально `unactive`, если её больше нет ни в одном `current` |
| Статус строки | `active` или `deprecated` на ребре `HAS_COMPONENT`; у `draft` при выпуске всегда публикация в `active` |

## CRUD-пример: два релиза WebApp

Ниже — тот же поток, что в [быстром старте](../quick-start.md) (§9 и §15), с акцентом на граф и диаграммы.

### Исходное состояние

Фича **SendInAppNotification** в черновике `1.0.0` уже собрана на диаграмме версии фичи:

| Компонент | Приложение-контекст | Версия CV |
| --- | --- | --- |
| NotificationBell | WebApp | `1.0.0` draft |
| NotificationSender | NotificationBackend | `1.0.0` draft |
| UserTable, NotificationTable | Postgres | `1.0.0` draft |

У приложений ещё **нет** `current`-релиза. Проверка готовности фичи показывает «нет в релизе»: привязка к приложению есть, факта выката нет.

```mermaid
flowchart TB
  FV(("FV 1.0.0 · draft"))
  BellV(("Bell 1.0.0 · draft"))
  SenderV(("Sender 1.0.0 · draft"))
  WebApp((WebApp<br/>без AV))
  Backend((NotificationBackend<br/>без AV))
  FV -->|"USES … applicationId=WebApp"| BellV
  FV -->|"USES … applicationId=Backend"| SenderV
  BellV -->|DEPENDS_ON| SenderV
  classDef draft fill:#E6F4FF,stroke:#69B1FF,color:#0958D9,stroke-width:2px
  classDef application fill:#E6FFFB,stroke:#13C2C2,color:#08979C,stroke-width:2px
  class FV,BellV,SenderV draft
  class WebApp,Backend application
```

### Первый релиз WebApp `1.0.0`

1. **«Приложения»** → **WebApp** → **«Новый релиз»**.
2. Шаг состава: **«Добавить компоненты»** → NotificationBell `1.0.0`.
3. Шаг последствий: в блоке глобальных изменений — публикация `draft → active` у Bell.
4. Подтверждение с меткой `1.0.0` → **«Выпустить»**.

После выпуска:

```mermaid
flowchart TB
  WebApp((WebApp))
  AV1(("AV 1.0.0 · current"))
  Bell((NotificationBell))
  BellV(("Bell 1.0.0 · active"))
  WebApp -->|HAS_VERSION| AV1
  Bell -->|HAS_VERSION| BellV
  AV1 -->|"HAS_COMPONENT {active}"| BellV
  classDef application fill:#E6FFFB,stroke:#13C2C2,color:#08979C,stroke-width:2px
  classDef component fill:#E6F4FF,stroke:#1677FF,color:#1677FF,stroke-width:2px
  classDef active fill:#F6FFED,stroke:#52C41A,color:#389E0D,stroke-width:2px
  class WebApp,AV1 application
  class Bell component
  class BellV active
```

Аналогично выпускаются **NotificationBackend** и **Postgres**. Только после этого проверка готовности черновика фичи становится положительной, и фичу можно **Активировать** (это уже не релиз приложения: фиксируется снимок `PINNED_TO_APPLICATION_VERSION`).

На **диаграмме юнита** контейнер WebApp начинает показывать Bell; на **диаграмме версии фичи** после пина приложения рисуются с меткой pinned-версии, а не «плавающие» контейнеры без релиза.

### Второй релиз WebApp `1.1.0`

В черновике фичи `1.1.0` появились NotificationPage и Bell `1.1.0`. Пока они не в `current` WebApp, готовность снова «нет в релизе».

1. **WebApp** → **«Новый релиз»**.
2. В составе поднимите NotificationBell до `1.1.0` и добавьте NotificationPage `1.0.0`.
3. Пройдите последствия и подтверждение с меткой `1.1.0` → **«Выпустить»**.

```mermaid
flowchart TB
  WebApp((WebApp))
  AV2(("AV 1.1.0 · current"))
  AV1(("AV 1.0.0 · previous"))
  Bell((NotificationBell))
  BellOld(("Bell 1.0.0"))
  BellNew(("Bell 1.1.0 · active"))
  Page((NotificationPage))
  PageV(("Page 1.0.0 · active"))
  WebApp -->|HAS_VERSION| AV2
  WebApp -->|HAS_VERSION| AV1
  AV2 -->|INHERITED| AV1
  Bell -->|HAS_VERSION| BellOld
  Bell -->|HAS_VERSION| BellNew
  Page -->|HAS_VERSION| PageV
  AV2 -->|"HAS_COMPONENT {active}"| BellNew
  AV2 -->|"HAS_COMPONENT {active}"| PageV
  AV1 -.->|"история состава"| BellOld
  classDef application fill:#E6FFFB,stroke:#13C2C2,color:#08979C,stroke-width:2px
  classDef component fill:#E6F4FF,stroke:#1677FF,color:#1677FF,stroke-width:2px
  classDef active fill:#F6FFED,stroke:#52C41A,color:#389E0D,stroke-width:2px
  classDef previous fill:#F5F5F5,stroke:#8C8C8C,color:#8C8C8C,stroke-width:2px
  class WebApp,AV2 application
  class AV1,BellOld previous
  class Bell,Page component
  class BellNew,PageV active
```

Как это видно на диаграммах после второго релиза:

```mermaid
flowchart TB
  subgraph WebApp["WebApp · 1.1.0"]
    Page["NotificationPage · 1.0.0"]
    Bell["NotificationBell · 1.1.0"]
  end
  subgraph Backend["NotificationBackend · 1.0.0"]
    Sender["NotificationSender · 1.0.0"]
  end
  Page -->|DEPENDS_ON| Sender
  Bell -->|DEPENDS_ON| Sender
  classDef application fill:#E6FFFB,stroke:#13C2C2,color:#08979C,stroke-width:2px
  classDef component fill:#E6F4FF,stroke:#1677FF,color:#1677FF,stroke-width:2px
  class WebApp,Backend application
  class Page,Bell,Sender component
```

- **Диаграмма юнита / команды** — в WebApp уже Bell `1.1.0` и Page; старая строка состава `1.0.0` на холсте текущего среза не рисуется.
- **Диаграмма версии фичи (draft 1.1.0)** — готовность к проду опирается на то, что нужные CV есть в `current` приложений.
- **Impact** с ноды команды Frontend затронет WebApp и связанные фичи/услуги после того, как компоненты вошли в релиз.

## Изменение данных

Эти действия меняют граф. Ниже только порядок кнопок, без снимков после изменения.

### Выпустить

Подтверждение на последнем шаге визарда. Создаётся новая `ApplicationVersion(current)`, копируется/задаётся состав, публикуются `draft` из состава, пересчитываются глобальные статусы CV.

### Переименовать версию

Карандаш у **current** → поле **«Версия»** → сохранение в модалке. Меняется только строка метки; `versionNumber`, состав и статус не трогаются.

### Откат к предыдущему релизу

Кнопка у **current** → модалка последствий → подтверждение.

```mermaid
flowchart TD
  cur["AV 1.1.0 · current<br/>Bell 1.1 + Page"] --> revert["Откат"]
  revert --> neu["Новая AV · current<br/>состав = снимок AV 1.0.0"]
  revert --> old["AV 1.1.0 → previous"]
  neu -->|INHERITED| old
  neu --> live["Пересчёт CV:<br/>Bell 1.0 может «ожить»,<br/>Page может стать unactive"]
```

- Создаётся **новая** текущая версия со снимком состава непосредственного предшественника (не «правка» старой ноды).
- Если версия приложения единственная, кнопки отката нет.
- Откат не блокируется глобально `unactive` в снимке; `draft` в снимке предыдущего релиза — аномалия, операция отклоняется.

После таких действий демо возвращается командой `npm run db:reset`.

## Связь с фичей и диаграммами

| Вопрос | Где смотреть |
| --- | --- |
| Какие CV реально в проде приложения | Состав **current** / этот гайд |
| Готов ли черновик фичи к активации | [Фича и состав](./feature.md), «Проверить готовность» |
| Как компоненты связаны между приложениями | Диаграмма версии фичи |
| Что затронет команда / услуга | [Диаграммы и impact](./diagrams.md) |
| Почему жёлтый треугольник у приложения | Предупреждения на списке / составе; см. diagrams |

Публикация фичи (`draft → active`) **не** выпускает приложения: она только фиксирует снимок текущих релизов через `PINNED_TO_APPLICATION_VERSION`. Последующие релизы приложений этот снимок не меняют.

## Связанные статьи

- [Быстрый старт](../quick-start.md)
- [Фича и состав](./feature.md)
- [Компонент и версии](./components.md)
- [Диаграммы и impact](./diagrams.md)
