# Stellode

**Stellode** = *stella* (звезда) + *node* (нода) — «созвездие нод».

Приложение для аналитики и визуализации зависимостей между услугами, фичами, командами, компонентами и приложениями.

Пользовательская документация расположена в [`docs/help/README.md`](docs/help/README.md).

## Быстрый старт

```bash
npm install
npm run docker:up
npm run b          # API :3000, префикс /api
npm run f          # Vite frontend
npm run db:reset   # очистка + демо-seed
```

Swagger: `http://localhost:3000/api/docs`.

## Скрипты

| Команда | Назначение |
|---------|------------|
| `npm run b` | backend (`nx serve backend`) |
| `npm run f` | frontend (`nx serve frontend`) |
| `npm run docker:up` / `docker:down` | поднять / остановить Neo4j |
| `npm run db:reset` | очистка и установка тестовых данных в БД |
| `db:clear` | очистка БД |
| `npm run db:seed` | заполнение тестовыми данными БД |
| `npm test` | тесты backend, models, frontend |
| `npm run format` / `format:check` | Prettier |

После изменений в `libs/models` выполните `npx nx run models:build`.

## Структура

```
apps/backend/     — NestJS API
apps/frontend/    — React SPA
libs/models/      — общие TypeScript-типы (@stellode/models)
docs/             — спецификация и API
scripts/          — скрипты для заполнения БД
```

## Документация

- [`docs/index.md`](docs/index.md) — вход в документацию
- [`AGENTS.md`](AGENTS.md) — обзор для агентов и архитектура
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — процесс контрибуции
- Справка в приложении: меню «Справка» → `/help`
