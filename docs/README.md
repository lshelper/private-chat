# chat.capitalist.net research

Дата исследования: 2026-05-19.

Цель: зафиксировать публично наблюдаемое устройство `chat.capitalist.net` без локальных исходников. Исследование было пассивным: HTML, публичные JS/CSS assets, HTTP-заголовки и один минимальный `KEY` handshake. Вход в существующие комнаты, подбор паролей, отправка сообщений и обход авторизации не выполнялись.

## Краткий вывод

`chat.capitalist.net` - старый SecureChat фронт 2014/2015 года за Cloudflare. Клиентская логика находится в публичных JS assets на `staticchat.capitalist.net`.

Основной API - один endpoint:

```text
POST https://chat.capitalist.net/room
```

Подробный контракт всех `type`-операций и `.http` примеры вынесены в [`endpoints.md`](./endpoints.md).

Дополнительный разбор legacy backend jar, включая lifecycle комнат, скрытые операции `JOIN`/`CHECKALIVE` и подтвержденную server-side crypto-логику, вынесен в [`investchat-jar-analysis.md`](./investchat-jar-analysis.md).

Операция выбирается JSON-полем `type`. WebSocket не обнаружен: клиент использует обычный HTTP polling через jQuery `$.post`.

Заявленное end-to-end шифрование реализовано клиентским RSA: браузер генерирует RSA-ключ, сервер возвращает свой public key, пароль комнаты шифруется серверным public key, сообщения шифруются отдельно public key каждого получателя.

## Планируемый UI stack

Для статического UI-прототипа в этом репозитории выбран современный Next.js stack:

- Next.js через `create-next-app@latest`, App Router, TypeScript.
- Static export через `output: "export"`; проект не должен зависеть от backend/API routes.
- React актуальной стабильной ветки, устанавливается и фиксируется вместе с Next.js.
- Tailwind CSS для layout, spacing, typography, responsive states и визуальной системы.
- HeroUI для базовых controls, темизации и доступных интерактивных элементов.
- `next-themes` для переключения светлой/темной темы через class strategy.
- `lucide-react` для иконок.
- Framer Motion только для сдержанных transitions: вход сообщений, переключение protocol inspector, изменение статуса сессии.
- Без shadcn/ui и тяжелого UI-kit на старте; интерфейс собирается как кастомная рабочая поверхность чата.

Версии библиотек должны ставиться как latest на момент реализации и фиксироваться lockfile. Перед сдачей UI-проекта нужно проверить установленные версии и выполнить production build.

Криптография в UI:

- UI должен повторять backend-compatible legacy protocol: `RSA + PKCS#1 v1.5`, direct RSA message blocks, client key size `256`, server key size `1024`.
- Шифрование не меняется, так как backend остается прежним. Современные схемы вроде `RSA-OAEP + AES-GCM` можно упоминать только в документации рисков/рекомендаций, но не реализовывать как рабочий режим UI.

Backend target:

- UI должен сразу отправлять реальные запросы в backend `chat.capitalist.net`.
- По умолчанию browser-клиент ходит на same-origin endpoint `/room`, без домена.
- В `next dev` endpoint `/room` проксируется на `CHAT_DEV_PROXY_TARGET`, по умолчанию `https://chat.capitalist.net`.
- Это позволяет спокойно тестировать локально без browser CORS.
- Для статического production export можно задать `NEXT_PUBLIC_CHAT_API_ORIGIN`, если deployed origin не предоставляет собственный `/room` proxy.
- Для локальных/тестовых стендов backend target можно переопределить через env без изменения кода.

Фактически установленные версии UI stack:

```text
next: 16.2.6
react: 19.2.6
react-dom: 19.2.6
tailwindcss: 4.3.0
@heroui/react: 3.0.5
@heroui/styles: 3.0.5
next-themes: 0.4.6
framer-motion: 12.39.0
lucide-react: 1.16.0
node-forge: 1.4.0
typescript: 6.0.3
eslint: 10.4.0
```

## Публичные assets

Главная страница:

```text
https://chat.capitalist.net/
```

Статика:

```text
https://staticchat.capitalist.net/js/CryptoChat.lib2.min.js
https://staticchat.capitalist.net/js/CryptoChat.min.js
https://staticchat.capitalist.net/js/mobileconfig.js
https://staticchat.capitalist.net/js/main.js
https://staticchat.capitalist.net/lib/jquery-1.11.1.min.js
https://staticchat.capitalist.net/lib/jquery.mobile/jquery.mobile-1.4.2.min.css
https://staticchat.capitalist.net/lib/jquery.mobile/jquery.mobile-1.4.2.min.js
https://staticchat.capitalist.net/css/jqm.css
```

HTML главной страницы отдает `Last-Modified: Tue, 13 Oct 2015 10:08:21 GMT`. `CryptoChat.min.js` отдает `Last-Modified: Tue, 13 Oct 2015 10:08:16 GMT`.

## HTTP и TLS

Наблюдаемые заголовки главной страницы:

```text
HTTP/2 200
server: cloudflare
content-type: text/html; charset=utf-8
strict-transport-security: max-age=31536000; includeSubDomains
cf-cache-status: DYNAMIC
```

Сертификат:

```text
issuer: C=US, O=Google Trust Services, CN=WE1
subject: CN=capitalist.net
SAN: DNS:capitalist.net, DNS:*.capitalist.net
validity: 2026-04-09 .. 2026-07-08
```

`GET /room` и `OPTIONS /room` возвращали `403` с HTML главной страницы. Рабочий API ожидает `POST` с JSON body.

## Endpoint /room

Клиент задает базовый URL так:

```javascript
window.location.protocol + "//" + window.location.host + "/room"
```

Все операции отправляются как `POST /room`:

```javascript
var q = function(type, payload) {
  var body = $.toJSON($.extend(payload, { type: type }));
  return $.post(k.url, body);
};
```

### KEY

Назначение: установить сессию и получить server public key.

Request:

```json
{
  "type": "KEY",
  "publicKey": "<client_modulus>*<client_exponent>"
}
```

Observed response shape:

```json
{
  "success": true,
  "operation": {
    "type": "KEY",
    "publicKey": "<server_modulus>|10001",
    "sessionId": "<numeric_session_id>"
  }
}
```

В клиенте символ `|` в server public key заменяется на `*`.

### CREATE

Назначение: создать комнату или войти в комнату.

Request:

```json
{
  "type": "CREATE",
  "room": "<base64-room-with-padding-count>",
  "roomEncryptedPassword": "<rsa-encrypted-room-password>",
  "userName": "<base64-username-with-padding-count>",
  "publicKey": "<client_modulus>*<client_exponent>",
  "sessionId": "<session_id>"
}
```

Из клиентской обработки видно, что ошибка неверного пароля/недоступной комнаты возвращается как:

```text
NO_SUCH_ROOM_AVAILABLE
```

### GET

Назначение: polling новых событий и сообщений комнаты.

Request:

```json
{
  "type": "GET",
  "room": "<base64-room-with-padding-count>",
  "roomEncryptedPassword": "<rsa-encrypted-room-password>",
  "publicKey": "<client_modulus>*<client_exponent>",
  "sessionId": "<session_id>"
}
```

Клиент опрашивает сервер примерно раз в 5 секунд:

```text
updateInterval: 5000 ms
```

Response обрабатывается как:

```json
{
  "success": true,
  "operation": {
    "messages": []
  }
}
```

Известные `messageType`:

```text
USER_CONNECTED
USER_DISCONNECTED
STANDART
PUBLIC_KEYS
```

Важно: в клиенте написано `STANDART`, не `STANDARD`.

### PUBLISH

Назначение: публикация пользовательских или служебных сообщений.

Request:

```json
{
  "type": "PUBLISH",
  "room": "<base64-room-with-padding-count>",
  "roomEncryptedPassword": "<rsa-encrypted-room-password>",
  "messages": [
    {
      "roomName": "<plain_room_name>",
      "publicKey": "<recipient_public_key>",
      "encryptedMessage": "<message>",
      "date": "<iso_datetime>"
    }
  ],
  "sessionId": "<session_id>"
}
```

Обычное пользовательское сообщение шифруется отдельно для каждого `publicKey` пользователя в комнате.

Служебные сообщения:

```text
user:typing
user:avatar:<avatar_number>
```

Они отправляются через поле `encryptedMessage`, но по клиентскому коду не проходят RSA-шифрование.

### LEFT

Назначение: выход из комнаты или переподключение.

Request:

```json
{
  "type": "LEFT",
  "room": "<base64-room-with-padding-count>",
  "roomEncryptedPassword": "<rsa-encrypted-room-password>",
  "publicKey": "<client_modulus>*<client_exponent>",
  "sessionId": "<session_id>"
}
```

## Кодирование room и username

Комната и имя пользователя кодируются нестандартной base64-оберткой:

```javascript
encodeUnsafe: function(value) {
  var encoded = $.base64.encode(value);
  var padding = encoded.match(/([\=]*)$/);
  return encoded.replace(/([\=]*)$/, padding[1].length);
}
```

То есть `=` padding заменяется цифрой с количеством padding-символов.

Обратное декодирование:

```javascript
decodeUnsafe: function(value) {
  var padding = value.match(/([\d])$/);
  return $.base64.decode(value.replace(/([\d])$/, new Array(parseInt(padding[1]) + 1).join("=")));
}
```

## Шифрование

Клиент использует RSA из старых JS-библиотек:

```text
JSEncrypt
jsbn / RSAKey
PKCS#1 v1.5 padding
```

AES или другой симметричный алгоритм для сообщений в клиентской логике не обнаружен.

### Клиентский ключ

В JS есть значение:

```text
keySize: 1024
```

Но на форме также есть hidden input:

```html
<input type="hidden" id="rc-security-level" value="256"/>
```

При входе значение hidden input передается в `JSEncrypt({ default_key_size: k.keySize })`. Поэтому по умолчанию фронт пытается генерировать 256-bit RSA key. Это криптографически небезопасно.

### Server public key

Один минимальный `KEY` handshake вернул server public key в формате:

```text
<hex_modulus>|10001
```

Размер наблюдаемого server modulus: 1024-bit RSA. Exponent: `0x10001`.

### Пароль комнаты

Пароль комнаты шифруется server public key:

```javascript
"capitalist:" + roomName + ":" + roomPassword
```

Клиентская функция:

```javascript
getRoomEncryptedPassword: function(force) {
  return this.serverPublicKey
    ? this.encrypt(this.serverPublicKey, "capitalist:" + k.room.name + ":" + k.room.password, false)
    : "";
}
```

### Сообщения

Перед RSA-шифрованием текст сообщения base64-кодируется:

```javascript
encryptMessage: function(publicKey, message, useJsEncrypt) {
  return this.encrypt(publicKey, $.base64.encode(message), useJsEncrypt);
}
```

Расшифровка:

```javascript
decryptMessage: function(privateKey, encryptedMessage) {
  return $.base64.decode(this.decrypt(privateKey, encryptedMessage));
}
```

Большие сообщения режутся на RSA-блоки. Размер блока вычисляется как:

```javascript
Math.floor(modulusHex.length / 8) - 11
```

Блоки склеиваются разделителем:

```text
<b>
```

## Риски и наблюдения

- Клиентский RSA key по умолчанию выглядит как 256-bit из-за `#rc-security-level`.
- Server RSA key наблюдался как 1024-bit.
- Используется RSA PKCS#1 v1.5 padding, а не современная гибридная схема с AEAD.
- Сообщения шифруются RSA напрямую, с ручной нарезкой на блоки.
- Нет WebSocket; доставка сообщений зависит от polling.
- Служебные `typing` и `avatar` сообщения не шифруются прикладным RSA.
- Endpoint multiplexed через поле `type`, поэтому серверная маршрутизация, вероятно, внутри одного handler-а `/room`.

## Проверочные команды

Снять заголовки главной:

```bash
curl -I -L --max-time 20 https://chat.capitalist.net
```

Скачать HTML:

```bash
curl -L --max-time 20 https://chat.capitalist.net -o /tmp/chat_capitalist_index.html
```

Скачать ключевые JS assets:

```bash
mkdir -p /tmp/chat_capitalist_assets
curl -L --max-time 20 https://staticchat.capitalist.net/js/mobileconfig.js -o /tmp/chat_capitalist_assets/mobileconfig.js
curl -L --max-time 20 https://staticchat.capitalist.net/js/main.js -o /tmp/chat_capitalist_assets/main.js
curl -L --max-time 20 https://staticchat.capitalist.net/js/CryptoChat.min.js -o /tmp/chat_capitalist_assets/CryptoChat.min.js
curl -L --max-time 20 https://staticchat.capitalist.net/js/CryptoChat.lib2.min.js -o /tmp/chat_capitalist_assets/CryptoChat.lib2.min.js
```

Проверить TLS-сертификат:

```bash
openssl s_client -connect chat.capitalist.net:443 -servername chat.capitalist.net </dev/null 2>/dev/null \
  | openssl x509 -noout -issuer -subject -dates -ext subjectAltName
```

Минимальный `KEY` handshake без входа в комнату:

```bash
tmp=/tmp/chat_key.pem
openssl genrsa -out "$tmp" 1024 >/dev/null 2>&1
modulus=$(openssl rsa -in "$tmp" -noout -modulus 2>/dev/null | sed 's/^Modulus=//' | tr 'A-F' 'a-f')
payload=$(printf '{"publicKey":"%s*010001","type":"KEY"}' "$modulus")
curl -i --max-time 20 -H 'Content-Type: application/json' --data "$payload" https://chat.capitalist.net/room
```
