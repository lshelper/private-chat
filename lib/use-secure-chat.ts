"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { decodeUnsafe, encodeUnsafe, redactPayload } from "@/lib/chat-codec";
import { getChatApiOrigin, postRoom } from "@/lib/chat-api";
import {
  decryptMessage,
  encryptMessage,
  encryptRoomPassword,
  generateLegacyKeyPair,
  normalizeServerPublicKey,
  type LegacyKeyPair,
} from "@/lib/legacy-crypto";
import type {
  ChatMessage,
  ChatStatus,
  Participant,
  ProtocolEvent,
  RoomRequest,
  ServerMessage,
} from "@/types/chat";

type KeyResponse = {
  success: boolean;
  errorMessage?: string;
  operation?: {
    type: "KEY";
    publicKey: string;
    sessionId: string;
  };
};

type GenericResponse = {
  success: boolean;
  errorMessage?: string;
  operation?: {
    messages?: ServerMessage[];
  };
};

export type LoginInput = {
  username: string;
  room: string;
  password: string;
  keySize: number;
};

export function useSecureChat() {
  const [status, setStatus] = useState<ChatStatus>("idle");
  const [error, setError] = useState<string>("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [events, setEvents] = useState<ProtocolEvent[]>([]);
  const [sessionId, setSessionId] = useState<string>("");
  const [serverPublicKey, setServerPublicKey] = useState<string>("");
  const [activeRoom, setActiveRoom] = useState<string>("");
  const [activeUsername, setActiveUsername] = useState<string>("");
  const [keySize, setKeySize] = useState(256);

  const keyPairRef = useRef<LegacyKeyPair | null>(null);
  const roomRef = useRef("");
  const passwordRef = useRef("");
  const usernameRef = useRef("");
  const sessionIdRef = useRef("");
  const serverPublicKeyRef = useRef("");
  const pollingRef = useRef<number | null>(null);
  const knownMessageIdsRef = useRef<Set<string>>(new Set());

  const connected = status === "connected" || status === "reconnecting";

  const addSystemMessage = useCallback((text: string) => {
    setMessages((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        at: Date.now(),
        username: "system",
        text,
        system: true,
      },
    ]);
  }, []);

  const logEvent = useCallback((event: Omit<ProtocolEvent, "id" | "at">) => {
    setEvents((current) =>
      [
        {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          ...event,
          request: redactPayload(event.request),
        },
        ...current,
      ].slice(0, 80),
    );
  }, []);

  const send = useCallback(
    async <T,>(payload: RoomRequest): Promise<T> => {
      try {
        const response = await postRoom<T>(payload);
        logEvent({ type: payload.type, request: payload, response, ok: true });
        return response;
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : "Unknown request error";
        logEvent({ type: payload.type, request: payload, error: message, ok: false });
        throw caught;
      }
    },
    [logEvent],
  );

  const stopPolling = useCallback(() => {
    if (pollingRef.current !== null) {
      window.clearTimeout(pollingRef.current);
      pollingRef.current = null;
    }
  }, []);

  const buildRoomAuth = useCallback(() => {
    const keyPair = keyPairRef.current;
    const session = sessionIdRef.current;
    const serverKey = serverPublicKeyRef.current;

    if (!keyPair || !session || !serverKey) {
      throw new Error("Chat session is not initialized");
    }

    return {
      room: encodeUnsafe(roomRef.current),
      roomEncryptedPassword: encryptRoomPassword(serverKey, roomRef.current, passwordRef.current),
      publicKey: keyPair.publicKeyString,
      sessionId: session,
    };
  }, []);

  const processServerMessage = useCallback(
    (message: ServerMessage) => {
      const fingerprint = JSON.stringify(message);
      if (knownMessageIdsRef.current.has(fingerprint)) {
        return;
      }
      knownMessageIdsRef.current.add(fingerprint);

      switch (message.messageType) {
        case "USER_CONNECTED": {
          const [nameRaw, publicKey] = (message.plainMessage || "").split("=");
          const participant = { name: decodeUnsafe(nameRaw), publicKey };

          if (participant.publicKey !== keyPairRef.current?.publicKeyString) {
            setParticipants((current) =>
              current.some((item) => item.publicKey === participant.publicKey)
                ? current
                : [...current, participant],
            );
            addSystemMessage(`${participant.name} вошел в комнату`);
          }
          break;
        }
        case "USER_DISCONNECTED": {
          const [nameRaw, publicKey] = (message.plainMessage || "").split("=");
          const name = decodeUnsafe(nameRaw);

          setParticipants((current) => current.filter((item) => item.publicKey !== publicKey));
          addSystemMessage(`${name} вышел из комнаты`);
          break;
        }
        case "PUBLIC_KEYS": {
          const users = (message.plainMessage || "")
            .split("|")
            .filter(Boolean)
            .map((item) => {
              const [nameRaw, publicKey] = item.split("=");
              return { name: decodeUnsafe(nameRaw), publicKey };
            })
            .filter((item) => item.publicKey && item.publicKey !== keyPairRef.current?.publicKeyString);

          setParticipants(users);
          break;
        }
        case "STANDART": {
          const encrypted = message.encryptedMessage || "";
          const service = encrypted.match(/^(user):(.*?)(?::(.*))?$/);
          const username = decodeUnsafe(message.userName);

          if (service?.[2] === "typing") {
            addSystemMessage(`${username} печатает`);
            return;
          }

          if (service?.[2] === "avatar") {
            setParticipants((current) =>
              current.map((item) =>
                item.name === username ? { ...item, avatar: service[3] || item.avatar } : item,
              ),
            );
            return;
          }

          if (!keyPairRef.current || !encrypted) {
            return;
          }

          const text = decryptMessage(keyPairRef.current.privateKey, encrypted);
          setMessages((current) => [
            ...current,
            {
              id: crypto.randomUUID(),
              at: Date.now(),
              username,
              text,
              publicKey: message.publicKey,
            },
          ]);
          break;
        }
      }
    },
    [addSystemMessage],
  );

  const poll = useCallback(async () => {
    if (!keyPairRef.current || !sessionIdRef.current) {
      return;
    }

    try {
      const response = await send<GenericResponse>({
        type: "GET",
        ...buildRoomAuth(),
      });

      if (response.success) {
        response.operation?.messages?.forEach(processServerMessage);
        setStatus("connected");
      } else if (response.errorMessage === "NO_SUCH_ROOM_AVAILABLE") {
        setStatus("reconnecting");
        addSystemMessage("Сессия истекла, нужна повторная попытка входа");
      }
    } catch (caught) {
      setStatus("reconnecting");
      setError(caught instanceof Error ? caught.message : "Polling failed");
    } finally {
      pollingRef.current = window.setTimeout(poll, 5000);
    }
  }, [addSystemMessage, buildRoomAuth, processServerMessage, send]);

  const login = useCallback(
    async (input: LoginInput) => {
      stopPolling();
      setError("");
      setMessages([]);
      setParticipants([]);
      setEvents([]);
      knownMessageIdsRef.current = new Set();
      setKeySize(input.keySize);
      setActiveRoom(input.room);
      setActiveUsername(input.username);
      roomRef.current = input.room;
      passwordRef.current = input.password;
      usernameRef.current = input.username;

      try {
        setStatus("generating-key");
        addSystemMessage("Генерация legacy RSA ключа");
        const keyPair = await generateLegacyKeyPair(input.keySize);
        keyPairRef.current = keyPair;

        setStatus("key-exchange");
        const keyResponse = await send<KeyResponse>({
          type: "KEY",
          publicKey: keyPair.publicKeyString,
        });

        if (!keyResponse.success || !keyResponse.operation) {
          throw new Error(keyResponse.errorMessage || "KEY failed");
        }

        const normalizedServerKey = normalizeServerPublicKey(keyResponse.operation.publicKey);
        serverPublicKeyRef.current = normalizedServerKey;
        sessionIdRef.current = keyResponse.operation.sessionId;
        setServerPublicKey(normalizedServerKey);
        setSessionId(keyResponse.operation.sessionId);

        setStatus("joining");
        const createResponse = await send<GenericResponse>({
          type: "CREATE",
          ...buildRoomAuth(),
          userName: encodeUnsafe(input.username),
        });

        if (!createResponse.success) {
          throw new Error(
            createResponse.errorMessage === "NO_SUCH_ROOM_AVAILABLE"
              ? "Не удалось войти в комнату. Неверный пароль."
              : createResponse.errorMessage || "CREATE failed",
          );
        }

        setStatus("connected");
        addSystemMessage(`Вход в комнату ${input.room}`);
        poll();
      } catch (caught) {
        setStatus("error");
        const message =
          caught instanceof TypeError && caught.message === "Failed to fetch"
            ? "Failed to fetch. Проверьте CORS для выбранного backend origin."
            : caught instanceof Error
              ? caught.message
              : "Login failed";
        setError(message);
        addSystemMessage(message);
      }
    },
    [addSystemMessage, buildRoomAuth, poll, send, stopPolling],
  );

  const publish = useCallback(
    async (text: string) => {
      if (!text.trim() || !keyPairRef.current || !connected) {
        return;
      }

      if (participants.length === 0) {
        const message = "Некому отправить сообщение: в комнате нет других участников";
        setError(message);
        addSystemMessage(message);
        throw new Error(message);
      }

      try {
        const response = await send<GenericResponse>({
          type: "PUBLISH",
          room: encodeUnsafe(roomRef.current),
          roomEncryptedPassword: encryptRoomPassword(
            serverPublicKeyRef.current,
            roomRef.current,
            passwordRef.current,
          ),
          messages: participants.map((participant) => ({
            roomName: roomRef.current,
            publicKey: participant.publicKey,
            encryptedMessage: encryptMessage(participant.publicKey, text),
            date: new Date().toISOString(),
          })),
          sessionId: sessionIdRef.current,
        });

        if (!response.success) {
          throw new Error(response.errorMessage || "PUBLISH failed");
        }

        setError("");
        setMessages((current) => [
          ...current,
          {
            id: crypto.randomUUID(),
            at: Date.now(),
            username: usernameRef.current,
            text,
            me: true,
          },
        ]);
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : "PUBLISH failed";
        setError(message);
        addSystemMessage(message);
        throw caught;
      }
    },
    [addSystemMessage, connected, participants, send],
  );

  const leave = useCallback(async () => {
    stopPolling();

    if (!sessionIdRef.current || !keyPairRef.current) {
      setStatus("idle");
      return;
    }

    setStatus("leaving");

    try {
      await send<GenericResponse>({
        type: "LEFT",
        ...buildRoomAuth(),
      });
    } catch {
      // Leaving should not trap the user in an active state.
    } finally {
      keyPairRef.current = null;
      sessionIdRef.current = "";
      serverPublicKeyRef.current = "";
      setSessionId("");
      setServerPublicKey("");
      setParticipants([]);
      setStatus("idle");
      addSystemMessage("Вы вышли из комнаты");
    }
  }, [addSystemMessage, buildRoomAuth, send, stopPolling]);

  useEffect(() => {
    return () => {
      stopPolling();
    };
  }, [stopPolling]);

  return useMemo(
    () => ({
      activeRoom,
      activeUsername,
      apiOrigin: getChatApiOrigin(),
      connected,
      error,
      events,
      keySize,
      leave,
      login,
      messages,
      participants,
      publish,
      serverPublicKey,
      sessionId,
      status,
    }),
    [
      activeRoom,
      activeUsername,
      connected,
      error,
      events,
      keySize,
      leave,
      login,
      messages,
      participants,
      publish,
      serverPublicKey,
      sessionId,
      status,
    ],
  );
}
