"use client";

import {
  Alert,
  Button,
  Chip,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  Select,
  Switch,
  TextArea,
  TextField,
} from "@heroui/react";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useTheme } from "next-themes";
import {
  CircleAlert,
  DoorOpen,
  KeyRound,
  Loader2,
  LockKeyhole,
  MessageSquareText,
  Moon,
  Radio,
  Send,
  ShieldCheck,
  Sun,
  UsersRound,
} from "lucide-react";
import { shortHash } from "@/lib/chat-codec";
import { useSecureChat } from "@/lib/use-secure-chat";
import type { ChatMessage, ChatStatus, Participant, ProtocolEvent } from "@/types/chat";

type MobileView = "room" | "chat" | "protocol";

const statusLabels: Record<ChatStatus, string> = {
  idle: "Не подключено",
  "generating-key": "Генерация ключа",
  "key-exchange": "KEY handshake",
  joining: "Вход в комнату",
  connected: "Подключено",
  reconnecting: "Переподключение",
  leaving: "Выход",
  error: "Ошибка",
};

const statusTone: Record<ChatStatus, string> = {
  idle: "default",
  "generating-key": "warning",
  "key-exchange": "warning",
  joining: "warning",
  connected: "success",
  reconnecting: "warning",
  leaving: "default",
  error: "danger",
};

const keySizeOptions = [
  { id: "256", label: "256 bit legacy default" },
  { id: "512", label: "512 bit" },
  { id: "1024", label: "1024 bit" },
];

export default function Home() {
  const chat = useSecureChat();
  const [username, setUsername] = useState(() => `Гость${Math.floor(Math.random() * 9999)}`);
  const [room, setRoom] = useState("");
  const [password, setPassword] = useState("");
  const [keySize, setKeySize] = useState("256");
  const [draft, setDraft] = useState("");
  const [mobileView, setMobileView] = useState<MobileView>("room");
  const [autoScroll, setAutoScroll] = useState(true);
  const busy =
    chat.status === "generating-key" ||
    chat.status === "key-exchange" ||
    chat.status === "joining" ||
    chat.status === "leaving";

  const canLogin = username.trim() && room.trim() && !busy && !chat.connected;

  useEffect(() => {
    if (chat.connected) {
      setMobileView("chat");
    }
  }, [chat.connected]);

  function submitLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canLogin) {
      return;
    }

    chat.login({
      username: username.trim(),
      room: room.trim(),
      password,
      keySize: Number(keySize),
    });
  }

  async function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();

    if (!text) {
      return;
    }

    try {
      await chat.publish(text);
      setDraft("");
    } catch {
      // useSecureChat records the publish error; keep the draft so it can be retried.
    }
  }

  return (
    <main className="app-shell" data-mobile-view={mobileView}>
      <MobileNavigation
        activeView={mobileView}
        connected={chat.connected}
        onChange={setMobileView}
        protocolCount={chat.events.length}
      />

      <aside className="panel sidebar-panel flex flex-col gap-6 p-5">
        <header className="space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-lg bg-emerald-900 text-white">
              <LockKeyhole size={20} />
            </div>
            <div>
              <h1 className="text-xl font-black tracking-normal">SecureChat</h1>
              <p className="text-sm text-[var(--muted)]">Capitalist legacy client</p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <Chip
              color={statusTone[chat.status] as "default" | "warning" | "success" | "danger"}
              size="sm"
              variant="soft"
            >
              {busy ? <Loader2 className="animate-spin" size={14} /> : <Radio size={14} />}
              {statusLabels[chat.status]}
            </Chip>
            <ThemeToggle />
          </div>
        </header>

        <form className="space-y-4" onSubmit={submitLogin}>
          <TextField fullWidth variant="secondary">
            <Label>Ваше имя</Label>
            <Input
              autoComplete="username"
              className="h-9 min-h-9"
              fullWidth
              variant="secondary"
              value={username}
              disabled={chat.connected || busy}
              onChange={(event) => setUsername(event.target.value)}
            />
          </TextField>

          <TextField fullWidth variant="secondary">
            <Label>Комната</Label>
            <Input
              autoComplete="off"
              className="h-9 min-h-9"
              fullWidth
              variant="secondary"
              value={room}
              disabled={chat.connected || busy}
              onChange={(event) => setRoom(event.target.value)}
              placeholder="support-room"
            />
          </TextField>

          <TextField fullWidth variant="secondary">
            <Label>Пароль</Label>
            <Input
              autoComplete="current-password"
              className="h-9 min-h-9"
              fullWidth
              variant="secondary"
              value={password}
              disabled={chat.connected || busy}
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              placeholder="Опционально"
            />
          </TextField>

          <div className="space-y-1.5">
            <Label className="block w-full text-sm font-medium">RSA key size</Label>
            <Select
              aria-label="RSA key size"
              fullWidth
              isDisabled={chat.connected || busy}
              selectedKey={keySize}
              variant="secondary"
              onSelectionChange={(key) => {
                if (key !== null) {
                  setKeySize(String(key));
                }
              }}
            >
              <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
              </Select.Trigger>
              <Select.Popover>
                <ListBox>
                  {keySizeOptions.map((option) => (
                    <ListBoxItem key={option.id} id={option.id} textValue={option.label}>
                      {option.label}
                    </ListBoxItem>
                  ))}
                </ListBox>
              </Select.Popover>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button fullWidth isDisabled={!canLogin} type="submit" variant="primary">
              <KeyRound size={16} />
              Войти
            </Button>
            <Button
              fullWidth
              isDisabled={!chat.connected && chat.status !== "error"}
              type="button"
              variant="outline"
              onPress={chat.leave}
            >
              <DoorOpen size={16} />
              Выйти
            </Button>
          </div>
        </form>

        <section className="space-y-3 border-t border-[var(--line)] pt-5 text-sm">
          <InfoRow label="Backend" value={chat.apiOrigin || "same-origin proxy"} />
          <InfoRow label="Endpoint" value="/room" />
          <InfoRow label="Session" value={chat.sessionId || "none"} />
          <InfoRow label="Server key" value={shortHash(chat.serverPublicKey, 14, 8)} />
        </section>

        {chat.error ? (
          <Alert status="danger">
            <Alert.Indicator>
              <CircleAlert size={16} />
            </Alert.Indicator>
            <Alert.Description>{chat.error}</Alert.Description>
          </Alert>
        ) : null}
      </aside>

      <section className="chat-panel flex min-h-[60svh] flex-col">
        <header className="flex min-h-16 items-center justify-between gap-4 border-b border-[var(--line)] bg-[color:var(--panel)]/80 px-5 backdrop-blur">
          <div>
            <p className="text-xs font-bold uppercase text-[var(--muted)]">Room</p>
            <h2 className="text-lg font-black">{chat.activeRoom || "Комната не выбрана"}</h2>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3 text-sm text-[var(--muted)]">
            <Switch
              aria-label={autoScroll ? "Выключить автоскролл сообщений" : "Включить автоскролл сообщений"}
              isSelected={autoScroll}
              size="sm"
              onChange={setAutoScroll}
            >
              Автоскролл
            </Switch>
            <Chip color={autoScroll ? "success" : "default"} size="sm" variant="soft">
              {autoScroll ? "Вкл" : "Выкл"}
            </Chip>
            <span className="flex items-center gap-2">
              <ShieldCheck size={16} />
              RSA PKCS#1 v1.5
            </span>
          </div>
        </header>

        <ChatTranscript autoScroll={autoScroll} messages={chat.messages} />

        <form className="shrink-0 border-t border-[var(--line)] bg-[color:var(--panel)]/80 px-4 pt-4 pb-6" onSubmit={submitMessage}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-stretch gap-2">
            <TextArea
              className="h-11 max-h-11 min-h-11 resize-none overflow-y-auto"
              fullWidth
              rows={1}
              style={{ height: 44, maxHeight: 44, minHeight: 44 }}
              value={draft}
              disabled={!chat.connected}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              placeholder={chat.connected ? "Сообщение" : "Войдите в комнату"}
            />
            <Button className="h-11 min-h-11" isDisabled={!chat.connected || !draft.trim()} type="submit" variant="primary">
              <Send size={17} />
              <span className="hidden sm:inline">Отправить</span>
            </Button>
          </div>
        </form>
      </section>

      <aside className="panel right-panel flex flex-col overflow-hidden">
        <ParticipantsPanel activeUsername={chat.activeUsername} participants={chat.participants} />
        <ProtocolInspector autoScroll={autoScroll} events={chat.events} />
      </aside>
    </main>
  );
}

function MobileNavigation({
  activeView,
  connected,
  onChange,
  protocolCount,
}: {
  activeView: MobileView;
  connected: boolean;
  onChange: (view: MobileView) => void;
  protocolCount: number;
}) {
  return (
    <nav className="mobile-nav border-b border-[var(--line)] bg-[color:var(--panel)] p-3">
      <div className="grid grid-cols-3 gap-2">
        <Button
          size="sm"
          type="button"
          variant={activeView === "room" ? "primary" : "outline"}
          onPress={() => onChange("room")}
        >
          <KeyRound size={15} />
          Room
        </Button>
        <Button
          size="sm"
          type="button"
          variant={activeView === "chat" ? "primary" : "outline"}
          onPress={() => onChange("chat")}
        >
          <MessageSquareText size={15} />
          Chat
        </Button>
        <Button
          size="sm"
          type="button"
          variant={activeView === "protocol" ? "primary" : "outline"}
          onPress={() => onChange("protocol")}
        >
          <Radio size={15} />
          {connected ? protocolCount : "Log"}
        </Button>
      </div>
    </nav>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = resolvedTheme === "dark";

  return (
    <Button
      aria-label={mounted && isDark ? "Включить светлую тему" : "Включить темную тему"}
      isIconOnly
      size="sm"
      type="button"
      variant="outline"
      onPress={() => setTheme(isDark ? "light" : "dark")}
    >
      {mounted && isDark ? <Sun size={16} /> : <Moon size={16} />}
    </Button>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[78px_minmax(0,1fr)] gap-2">
      <span className="text-[var(--muted)]">{label}</span>
      <span className="mono truncate font-semibold">{value}</span>
    </div>
  );
}

function ChatTranscript({ autoScroll, messages }: { autoScroll: boolean; messages: ChatMessage[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const latestMessageId = messages.at(-1)?.id;

  useEffect(() => {
    if (!autoScroll || !scrollRef.current) {
      return;
    }

    const frameId = window.requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: messages.length > 1 ? "smooth" : "auto",
      });
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [autoScroll, latestMessageId, messages.length]);

  return (
    <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
      {messages.length === 0 ? (
        <div className="flex h-full min-h-72 items-center justify-center text-center text-[var(--muted)]">
          <div>
            <LockKeyhole className="mx-auto mb-3" size={24} />
            <p className="font-bold text-[var(--foreground)]">Готов к legacy handshake</p>
            <p className="mt-1 text-sm">KEY, CREATE и polling будут видны в protocol inspector.</p>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <AnimatePresence initial={false}>
            {messages.map((message) => (
              <motion.div
                key={message.id}
                animate={{ opacity: 1, y: 0 }}
                className={`flex ${message.me ? "justify-end" : "justify-start"}`}
                initial={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.18 }}
              >
                {message.system ? (
                  <div className="rounded-full bg-[color:var(--line)] px-3 py-1 text-xs font-bold text-[color:var(--muted)]">
                    {message.text}
                  </div>
                ) : (
                  <div
                    className={`max-w-[74%] rounded-lg border px-3 py-2 ${
                      message.me
                        ? "border-emerald-700 bg-emerald-700 text-white"
                        : "border-[var(--line)] bg-[color:var(--panel)]"
                    }`}
                  >
                    <div className="mb-1 flex items-center gap-2 text-xs font-bold opacity-75">
                      <span>{message.username}</span>
                      <span>{new Date(message.at).toLocaleTimeString()}</span>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-sm">{message.text}</p>
                  </div>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

function ParticipantsPanel({
  activeUsername,
  participants,
}: {
  activeUsername: string;
  participants: Participant[];
}) {
  const total = activeUsername ? participants.length + 1 : participants.length;

  return (
    <section className="border-b border-[var(--line)] p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase">
          <UsersRound size={16} />
          Участники
        </h3>
        <span className="rounded-full bg-[color:var(--foreground)] px-2 py-0.5 text-xs font-bold text-[color:var(--background)]">
          {total}
        </span>
      </div>

      <div className="space-y-2">
        {activeUsername ? (
          <ParticipantRow name={activeUsername} suffix="Вы" />
        ) : (
          <p className="text-sm text-[var(--muted)]">Нет активной комнаты</p>
        )}
        {participants.map((participant) => (
          <ParticipantRow
            key={participant.publicKey}
            name={participant.name}
            suffix={shortHash(participant.publicKey, 8, 5)}
          />
        ))}
      </div>
    </section>
  );
}

function ParticipantRow({ name, suffix }: { name: string; suffix: string }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-[color:var(--panel)] px-3 py-2 text-sm">
      <span className="truncate font-bold">{name}</span>
      <span className="mono shrink-0 text-xs text-[var(--muted)]">{suffix}</span>
    </div>
  );
}

function ProtocolInspector({ autoScroll, events }: { autoScroll: boolean; events: ProtocolEvent[] }) {
  const scrollRef = useRef<HTMLElement>(null);
  const latest = useMemo(() => events.slice(0, 24), [events]);
  const latestEventId = latest[0]?.id;

  useEffect(() => {
    if (!autoScroll || !scrollRef.current) {
      return;
    }

    const frameId = window.requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({
        top: 0,
        behavior: latest.length > 1 ? "smooth" : "auto",
      });
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [autoScroll, latest.length, latestEventId]);

  return (
    <section ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto p-5">
      <h3 className="mb-4 flex items-center gap-2 text-sm font-black uppercase">
        <Radio size={16} />
        Protocol
      </h3>

      <div className="space-y-3">
        {latest.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Запросы появятся после входа в комнату.</p>
        ) : (
          latest.map((event) => (
            <details key={event.id} className="rounded-lg border border-[var(--line)] bg-[color:var(--panel)] p-3 text-sm">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                <span className="flex items-center gap-2 font-black">
                  <span
                    className={`size-2 rounded-full ${event.ok === false ? "bg-red-500" : "bg-emerald-600"}`}
                  />
                  {event.type}
                </span>
                <span className="text-xs text-[var(--muted)]">{new Date(event.at).toLocaleTimeString()}</span>
              </summary>
              <pre className="mono mt-3 max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-zinc-950 p-3 text-xs text-zinc-100">
                {JSON.stringify(
                  {
                    request: event.request,
                    response: event.response,
                    error: event.error,
                  },
                  null,
                  2,
                )}
              </pre>
            </details>
          ))
        )}
      </div>
    </section>
  );
}
