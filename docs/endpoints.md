# chat.capitalist.net endpoints

Документ описывает публично наблюдаемый HTTP-контракт legacy-чата. Исходников backend нет, поэтому поля и семантика ниже восстановлены по production frontend assets, пассивным HTTP-проверкам и текущей реализации клиента.

## Общая схема

У backend фактически один рабочий endpoint:

```http
POST https://chat.capitalist.net/room
Content-Type: application/json
```

`GET /room` и `OPTIONS /room` в ходе исследования возвращали `403`; рабочая маршрутизация multiplexed через JSON-поле `type`.

Для локальной разработки этот проект ходит на same-origin `/room`, а `next dev` проксирует запросы на `CHAT_DEV_PROXY_TARGET`, по умолчанию `https://chat.capitalist.net`.

## Форматы данных

### Public key

Клиент отправляет public key как строку:

```text
<client_public_key_hex>*010001
```

Production backend в `KEY` response возвращает server public key как:

```text
<server_modulus_hex>|10001
```

Клиент нормализует `|` в `*` перед шифрованием.

### room и userName

`room` и `userName` кодируются через нестандартную base64-обертку:

1. UTF-8 строка кодируется в base64.
2. Финальные `=` удаляются.
3. Вместо них в конец добавляется цифра с количеством удаленного padding.

Пример:

```text
support -> c3VwcG9ydA2
```

### roomEncryptedPassword

`roomEncryptedPassword` - RSA PKCS#1 v1.5 encryption server public key-ом от строки:

```text
capitalist:<plain_room_name>:<plain_room_password>
```

Результат возвращается hex-строкой. Если plaintext длиннее RSA block limit, блоки соединяются через `<b>`.

### encryptedMessage

Обычный текст сообщения сначала base64-кодируется, затем RSA PKCS#1 v1.5 шифруется public key-ом конкретного получателя. Результат - base64, блоки соединяются через `<b>`.

Служебные payload вроде `user:typing` и `user:avatar:<number>` в legacy frontend отправлялись через `encryptedMessage`, но без RSA-шифрования.

## KEY

Назначение: открыть server-side session и получить server public key.

Request:

```json
{
  "type": "KEY",
  "publicKey": "<client_public_key_hex>*010001"
}
```

Observed response:

```json
{
  "success": true,
  "operation": {
    "type": "KEY",
    "publicKey": "<server_modulus_hex>|10001",
    "sessionId": "<numeric_session_id>"
  }
}
```

Ошибки:

```json
{
  "success": false,
  "errorMessage": "<message>"
}
```

## CREATE

Назначение: создать комнату или войти в существующую комнату.

Request:

```json
{
  "type": "CREATE",
  "room": "<encoded_room>",
  "roomEncryptedPassword": "<encrypted_capitalist_room_password>",
  "userName": "<encoded_user_name>",
  "publicKey": "<client_public_key_hex>*010001",
  "sessionId": "<session_id_from_KEY>"
}
```

Observed success response shape:

```json
{
  "success": true,
  "operation": {
    "messages": []
  }
}
```

Known error:

```json
{
  "success": false,
  "errorMessage": "NO_SUCH_ROOM_AVAILABLE"
}
```

В клиенте это трактуется как неверный пароль или недоступная комната.

## GET

Назначение: long-polling-like опрос новых событий и сообщений комнаты. Legacy frontend опрашивал примерно раз в 5 секунд.

Request:

```json
{
  "type": "GET",
  "room": "<encoded_room>",
  "roomEncryptedPassword": "<encrypted_capitalist_room_password>",
  "publicKey": "<client_public_key_hex>*010001",
  "sessionId": "<session_id_from_KEY>"
}
```

Observed success response shape:

```json
{
  "success": true,
  "operation": {
    "messages": [
      {
        "messageType": "PUBLIC_KEYS",
        "plainMessage": "<encoded_user_name>=<public_key>|..."
      }
    ]
  }
}
```

Known `messageType` values:

```text
USER_CONNECTED
USER_DISCONNECTED
STANDART
PUBLIC_KEYS
```

Важно: legacy protocol пишет `STANDART`, не `STANDARD`.

Message payloads:

```json
{
  "messageType": "USER_CONNECTED",
  "plainMessage": "<encoded_user_name>=<public_key>"
}
```

```json
{
  "messageType": "USER_DISCONNECTED",
  "plainMessage": "<encoded_user_name>=<public_key>"
}
```

```json
{
  "messageType": "PUBLIC_KEYS",
  "plainMessage": "<encoded_user_name>=<public_key>|<encoded_user_name>=<public_key>"
}
```

```json
{
  "messageType": "STANDART",
  "userName": "<encoded_sender_name>",
  "publicKey": "<sender_public_key>",
  "encryptedMessage": "<rsa_encrypted_message_or_service_payload>"
}
```

Known error:

```json
{
  "success": false,
  "errorMessage": "NO_SUCH_ROOM_AVAILABLE"
}
```

Клиент трактует это как истекшую или потерянную комнатную сессию и переходит в reconnecting-состояние.

## PUBLISH

Назначение: отправить пользовательское сообщение или служебное событие в комнату.

Request:

```json
{
  "type": "PUBLISH",
  "room": "<encoded_room>",
  "roomEncryptedPassword": "<encrypted_capitalist_room_password>",
  "messages": [
    {
      "roomName": "<plain_room_name>",
      "publicKey": "<recipient_public_key>",
      "encryptedMessage": "<recipient_specific_encrypted_message>",
      "date": "2026-05-19T10:00:00.000Z"
    }
  ],
  "sessionId": "<session_id_from_KEY>"
}
```

Обычное сообщение отправляется отдельным элементом `messages[]` для каждого получателя, потому что шифруется public key-ом конкретного участника.

Observed success response shape:

```json
{
  "success": true,
  "operation": {}
}
```

Known service payloads:

```text
user:typing
user:avatar:<avatar_number>
```

## LEFT

Назначение: выйти из комнаты и закрыть участие текущего session/public key.

Request:

```json
{
  "type": "LEFT",
  "room": "<encoded_room>",
  "roomEncryptedPassword": "<encrypted_capitalist_room_password>",
  "publicKey": "<client_public_key_hex>*010001",
  "sessionId": "<session_id_from_KEY>"
}
```

Observed success response shape:

```json
{
  "success": true,
  "operation": {}
}
```

## .http примеры

Готовые REST Client примеры лежат в [`docs/http/chat-room.http`](./http/chat-room.http). Они намеренно используют плейсхолдеры для ключей, session id и encrypted payloads: валидные значения нужно получать через legacy RSA helper или через сам UI, потому что backend не принимает plain text вместо зашифрованных полей.
