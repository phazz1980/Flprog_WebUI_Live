# Flprog WebUI Live

Автономное runtime-приложение:

- подключение к ESP по IP;
- polling состояния (`/state`);
- отправка действий (`/set`) и отображение live-виджетов.

## Запуск

```bash
npm install
npm start
```

## Сборка

```bash
npm run build
```

## Публикация на GitHub Pages

```bash
npm run deploy
```

Страница будет доступна по адресу: `https://phazz1980.github.io/Flprog_WebUI_Live`

## Android-приложение

Приложение упаковано в нативную оболочку Android с помощью [Capacitor](https://capacitorjs.com).

### Готовый APK (без Android Studio)

При каждом push GitHub Actions собирает APK (workflow `Android APK`):

1. Откройте вкладку **Actions** в репозитории → последний запуск **Android APK**.
2. Скачайте артефакт `flprog-webui-live-apk` (zip с `flprog-webui-live.apk`).
3. Скопируйте APK на телефон и установите (разрешите установку из неизвестных источников).

При push тега вида `v1.0.0` APK также прикрепляется к GitHub Release.

### Локальная сборка

Нужны Node.js 22, JDK 21 и Android SDK (или Android Studio).

```bash
npm install
npm run build:android      # сборка React + копирование в android/
cd android && ./gradlew assembleDebug
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```

Или открыть проект в Android Studio: `npm run android:open`.

### Особенности

- Разрешён HTTP-трафик (`usesCleartextTraffic`), т.к. ESP работает по `http://`.
- Телефон должен быть в той же Wi-Fi сети, что и ESP.
- IP/порт сохраняются между запусками.
