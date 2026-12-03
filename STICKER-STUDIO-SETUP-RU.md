# Sticker Studio — установка и переделка Cherry Spins

## Что лежит в этом архиве

Это модифицированная копия загруженного `cherry-spins-main.zip`. Исходный Cherry Spins сохранён в основе; его прежняя главная страница доступна как `/cherry-spins-legacy.html`.

Добавлено:
- `character-server.js` — API персонажей, SQLite-таблицы, серверная генерация WebP и публикация тестового стикера в Telegram.
- `public/studio.css`, `public/studio.js` — новый премиальный интерфейс редактора.
- `public/assets/manifest.json` и `public/assets/parts/*.svg` — демонстрационная библиотека оригинальных SVG-частей.
- `server.js` подключает новые маршруты.
- `package.json` добавляет `sharp`.

## Требования

- Node.js 20+ (рекомендуется Node.js 22).
- HTTPS-домен для Telegram Mini App.
- Telegram Bot Token и username бота.
- На Render нужен Persistent Disk, смонтированный так, чтобы папка `data/` сохранялась между деплоями.

## Локальная установка

1. Сделайте резервную копию текущего репозитория и базы данных.
2. Распакуйте этот архив.
3. Перейдите в папку `source/cherry-spins-main`.
4. Скопируйте `.env.example` в `.env`.
5. Заполните:
   - `BOT_TOKEN` — токен бота.
   - `BOT_USERNAME` — username без `@`.
   - `WEBAPP_URL` — HTTPS URL Mini App.
   - `ADMIN_TOKEN` — длинный случайный секрет.
   - `DEV_AUTH=true` только для локальной разработки.
6. Установите зависимости: `npm install`.
7. Запустите: `npm start`.
8. Откройте приложение через Telegram или локально с `DEV_AUTH=true`.

Не включайте `DEV_AUTH=true` в production. Не отправляйте `.env` в GitHub и никому не передавайте токен бота.

## Деплой на Render

1. Сначала сделайте backup существующей SQLite базы.
2. В Render откройте существующий Web Service.
3. Убедитесь, что Root Directory указывает на `source/cherry-spins-main` (или переместите содержимое этой папки в корень репозитория).
4. Build Command: `npm install`.
5. Start Command: `npm start`.
6. Добавьте Persistent Disk и настройте путь хранения базы данных. В текущем исходном проекте SQLite создаётся в `data/game.sqlite`, поэтому диск должен сохранять именно эту папку.
7. Добавьте переменные окружения из `.env.example`.
8. Запустите Deploy.
9. В BotFather проверьте URL Mini App / Menu Button.

## Что уже реализовано

- Каталог графических частей загружается с сервера.
- Сохранение и загрузка персонажей пользователя.
- Проверка выбранных частей на сервере по manifest.
- Серверный рендер в WebP 512x512 через Sharp.
- Публикация одного статического WebP-стикера в новый Telegram sticker set.
- История персонажей пользователя.

## Честные ограничения этой версии

Это рабочий стартовый редактор, но это ещё НЕ полный аналог EmoteLab:
- В архиве только демонстрационный SVG-набор: базовое тело, лицо, глаза, рот и волосы.
- В редакторе пока нет drag/scale/rotate, полноценной системы слоёв, undo/redo и сложных эмоций.
- Публикуется один статический стикер на набор. Мультистикерные наборы и анимированные WEBM/TGS ещё нужно разработать.
- В проекте пока нет полноценной системы Stars, заказов, возвратов и коммерческого каталога.
- SVG-заготовки — технические placeholders. Для премиального результата нужны оригинальные художественные ассеты, нарисованные в единой сетке и с точной совместимостью.
- `sharp` требует совместимого бинарного пакета для целевой платформы. На Render используйте актуальную Node.js среду и проверьте build logs.

## Как добавлять новые детали

1. Положите SVG-файл в `public/assets/parts/`.
2. В `public/assets/manifest.json` добавьте категорию или option с уникальным `id`, именем файла и z-порядком.
3. Для перекрашиваемого SVG используйте `currentColor` в fill/stroke и `"colorable": true`.
4. Убедитесь, что viewBox каждого SVG равен `0 0 512 512`, чтобы слои совпадали.
5. Перезапустите сервер и проверьте генерацию.

Для коммерческой библиотеки храните исходные файлы отдельно, фиксируйте лицензию и право использования каждого ассета.

## Диагностика сообщения «обновление рендера»

В предоставленном ZIP исходный `README.md` описывает Cherry Spins как колесо призов и мини-игру. В исходных `server.js`, `package.json` и `public/app.js` нет отдельного рендер-движка, очереди рендеринга или кода уведомления «обновление рендера». Поэтому его источник не подтверждён этим архивом. Это сообщение может приходить из другого бота/сервиса/Render deployment, но это нужно подтвердить логами.

Проверить:
- Render → Events: нет ли частых Deploy/Restart.
- Render → Logs: искать `Starting`, `exited`, `crash`, `Deploy`, `health check`.
- Render → Settings: Auto-Deploy, Branch, Build/Start Command.
- Telegram Bot: нет ли второго процесса, который одновременно отвечает тем же токеном.
- Сохранность `data/` после перезапуска.

Не удаляйте существующий сервис и не меняйте production BOT_TOKEN, пока не сделан backup и не проверен тестовый деплой.

## API маршруты

- `GET /api/studio/catalog`
- `GET /api/studio/characters`
- `POST /api/studio/characters`
- `GET /api/studio/characters/:id`
- `PUT /api/studio/characters/:id`
- `DELETE /api/studio/characters/:id`
- `POST /api/studio/characters/:id/render`
- `GET /api/studio/renders/:jobId`
- `POST /api/studio/characters/:id/publish`
- `GET /api/studio/packs`

Все маршруты требуют проверенной Telegram Mini App авторизации (или локального `DEV_AUTH`).
