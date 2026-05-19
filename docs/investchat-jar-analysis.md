# InvestChat.jar analysis

Дата анализа: 2026-05-19.

Источник: runtime-артефакты из `oldsource/chat-main`, в частности `oldsource/chat-main/back/InvestChat.jar`.

## Краткий вывод

Исходник для первичного восстановления backend не обязателен: jar содержит маленький набор Java class-файлов, DTO и business-логику без обфускации. Через `javap` подтверждены endpoint, операции протокола, формат DTO, in-memory модель комнат, session handling и RSA-часть.

`oldsource/` добавлен в `.gitignore`, поэтому jar, bundled libraries и `ssl-*.jks` не должны попадать в git. Это важно: внутри jar лежат keystore/truststore файлы `ssl-certs.jks` и `ssl-keys.jks`.

## Runtime

Manifest:

```text
Main-Class: com.delta.invest.chat.server.ChatServer
Build-Jdk: 1.7.0_55
Created-By: Apache Maven 3.2.1
```

Зависимости из `pom.xml` / manifest classpath:

```text
gson 2.2.4
grizzly-http-server 2.3.7
commons-io 2.4
quartz 2.2.1
quartz-jobs 2.2.1
slf4j-api 1.6.6
c3p0 0.9.1.1 в manifest, но не в pom.xml
```

Запуск ожидает минимум 4 аргумента:

```text
<host> <port> <ssl_store_password> <public_static_dir> [room_identification_strategy]
```

Дополнительная стратегия комнаты:

```text
ONLY_NAME
NAME_AND_PASSWORD
```

По умолчанию используется `ONLY_NAME`.

## HTTP routing

Backend поднимает Grizzly HTTP server с HTTPS listener:

```text
NetworkListener("InvestChatListener", host, port)
listener.setSecure(true)
```

Маршруты:

```text
/     -> StaticHttpHandler(public_static_dir)
/room -> JSON API handler
```

`/room` handler читает raw request body по `Content-Length`, декодирует как UTF-8 и передает строку в `ChatBridge.processRequest(...)`. Если body пустой, возвращает:

```text
Chat Server v. 1.20
```

Ответы пишутся как:

```text
Content-Type: application/json; charset=UTF-8
```

## DTO

`OperationTransferObject`:

```text
type
room
roomEncryptedPassword
userName
publicKey
messages[]
sessionId
```

`MessageTransferObject`:

```text
roomName
userName
publicKey
messageType
encryptedMessage
plainMessage
date
timestamp
```

`ResponseTransferObject`:

```text
success
operation
errorCode
errorMessage
publicKeys
```

`publicKeys` есть в DTO, но в восстановленном control flow для `/room` практически не используется: список участников приходит как `MessageTransferObject` с `messageType=PUBLIC_KEYS` и `plainMessage`.

## Operations

Поддерживаемые `OperationTransferObject.Type`:

```text
KEY
CREATE
JOIN
LEFT
GET
PUBLISH
CHECKALIVE
```

Документированный production frontend использует `KEY`, `CREATE`, `GET`, `PUBLISH`, `LEFT`. Jar также поддерживает `JOIN` и `CHECKALIVE`.

### KEY

Создает server-side session:

```text
sessionId = RandomStringUtils.random(8, clientPublicKey)
sessions[sessionId] = clientPublicKey
```

Возвращает server public key в `operation.publicKey`:

```text
<server_modulus_hex>|<server_exponent_hex>
```

Server RSA keypair генерируется при старте `ChatBridge`:

```text
RSA, 1024 bit
```

### CREATE

Для всех операций кроме `KEY` backend расшифровывает `roomEncryptedPassword` приватным server key. Полученная строка становится `RoomInfo.info`.

При `ONLY_NAME`:

```text
room identity = operation.room
room info = decrypted roomEncryptedPassword
```

При `NAME_AND_PASSWORD`:

```text
room identity = operation.room + decrypted roomEncryptedPassword
room info = decrypted roomEncryptedPassword
```

`CREATE` работает как "создать или войти":

1. Если room не существует, создает `RoomKeeper`.
2. Сравнивает сохраненный `room.info` с текущим decrypted info.
3. Если совпало, добавляет пользователя в комнату.
4. Если не совпало, кидает `NoSuchRoomAvailable`.

### JOIN

Отдельная операция join без create-if-missing:

1. Генерирует новый `sessionId` по `publicKey`.
2. Добавляет пользователя в уже существующую комнату.
3. Если комнаты нет, возвращает ошибку через `NoSuchRoomAvailable`.

### GET

Получает public key по `sessionId`, проверяет комнату и возвращает накопленную очередь сообщений для этого пользователя.

Важная семантика: `GET` очищает очередь пользователя. Внутри `UserKeeper.getMessages()` сообщения извлекаются через `Queue.poll()`, то есть повторный `GET` те же сообщения уже не вернет.

`GET` также обновляет alive marker пользователя.

### PUBLISH

Для каждого элемента `messages[]`:

1. Проверяет, что отправитель существует в комнате по public key из `sessionId`.
2. Берет имя отправителя из room state, а не из request body.
3. Кладет сообщение в очередь пользователя-получателя, указанного в `message.publicKey`.

По умолчанию message type `STANDART`. Если incoming `message.messageType == SERVICE`, сохраняется `SERVICE`.

### LEFT

1. Удаляет `sessionId` из `sessions`.
2. Помечает пользователя как disconnected.
3. Рассылает системное `USER_DISCONNECTED`.
4. Очищает очередь пользователя и удаляет его из комнаты.
5. Если комната стала пустой, удаляет комнату.

### CHECKALIVE

Принудительно вызывает alive-check для пользователя по `sessionId`. Production frontend по текущим наблюдениям вместо этого полагается на регулярный `GET`.

## Room and user lifecycle

Комнаты и пользователи хранятся только в памяти:

```text
ChatKeeper.rooms: ConcurrentMap<String, RoomKeeper>
RoomKeeper.users: ConcurrentMap<String publicKey, UserKeeper>
UserKeeper.messages: ConcurrentLinkedQueue<Message>
```

Периодический Quartz job:

```text
CheckAliveJob каждую 1 минуту -> ChatService.clearRooms()
```

`clearRooms()` удаляет комнаты старше 24 часов:

```text
CHATROOM_LIFETIME = 86400000 ms
```

Alive timeout пользователя:

```text
CHECK_ALIVE_INTERVAL = 60 seconds
```

Пользователь считается живым, если последний `GET` был меньше 60 секунд назад. При cleanup неактивный пользователь удаляется как disconnected.

## System messages

`Message.Type`:

```text
SERVICE
STANDART
USER_CONNECTED
USER_DISCONNECTED
PUBLIC_KEYS
```

При входе пользователя:

1. Всем пользователям рассылается `USER_CONNECTED`.
2. Новому пользователю отдельно отправляется `PUBLIC_KEYS` со списком уже активных участников.

Формат `plainMessage` для системных списков:

```text
<encoded_user_name>=<public_key>|<encoded_user_name>=<public_key>
```

Разделители подтверждены байткодом:

```text
ITEM_SEPARATOR = "|"
KEY_VALUE_SEPARATOR = "="
```

## Crypto confirmed from jar

Server-side crypto:

```text
RSA/ECB/PKCS1Padding
UTF-8
hex encoding for server-side encrypt/decrypt helpers
block delimiter: <b>
```

`roomEncryptedPassword` расшифровывается server private key-ом:

```text
SecurityUtil.decryptData(roomEncryptedPassword, serverPrivateKey, "RSA/ECB/PKCS1Padding")
```

Server public key возвращается как hex modulus/exponent:

```text
RSAPublicKeySpec.getModulus().toString(16)
RSAPublicKeySpec.getPublicExponent().toString(16)
```

Если encrypted string содержит `<b>`, backend разбивает ее на блоки, расшифровывает каждый блок отдельно и конкатенирует plaintext.

## Error handling

Application exceptions возвращаются как:

```json
{
  "success": false,
  "errorCode": "<application_error_code>",
  "errorMessage": "<exception_message>"
}
```

Остальные исключения возвращаются как:

```json
{
  "success": false,
  "errorCode": "SYSTEM_ERROR",
  "errorMessage": "<exception_message>"
}
```

Подтвержденные ошибки/сообщения:

```text
Session not found
No such room available
Room already registered
SYSTEM_ERROR
```

## Что еще нужно для полной Go-реализации

По jar уже можно воспроизвести core backend:

```text
HTTPS/static serving
POST /room JSON multiplexing
RSA KEY handshake
CREATE/JOIN/GET/PUBLISH/LEFT/CHECKALIVE
in-memory rooms/users/message queues
cleanup rooms/users
response/error DTO shapes
```

Остаются зоны, которые стоит проверить integration-тестами против legacy frontend:

```text
точная совместимость frontend RSA/base64 wrappers
поведение при дубликате publicKey/userName
точная форма errorCode у ApplicationException subclasses
Content-Length для multibyte UTF-8: старый код ставит length по Java String.length(), не по byte length
production launch args и room_identification_strategy
```
