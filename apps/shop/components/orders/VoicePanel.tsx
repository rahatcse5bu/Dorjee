"use client";

import { KeyboardEvent, useEffect, useRef, useState } from "react";
import { CircleHelp, Mic, MicOff, Undo2, X } from "lucide-react";
import { TranslationKey, useI18n } from "../../lib/i18n";
import { VoiceAction } from "../../lib/voice";
import { btnIcon, btnSecondary, inputClass } from "../ui";

export interface VoiceNote {
  text: string;
  /** false: worth a look (not understood, switched off, needs a tap). */
  ok: boolean;
}

export interface VoiceResult {
  notes: VoiceNote[];
  /** The line changed the form, so it can be undone. */
  undoable: boolean;
}

// The browser's Web Speech API (Chrome, Edge, Safari). lib.dom doesn't type the recognizer itself.
interface Recognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { resultIndex: number; results: SpeechRecognitionResultList }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

function recognizerClass(): (new () => Recognizer) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, (new () => Recognizer) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

// Mobile Chrome repeats earlier words in continuous mode, so phones listen one phrase at a time.
const MOBILE = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const LANG_KEY = "dorjee_voice_lang";
const SILENCE_MS = 90_000;
const PENDING_MS = 10_000;

type SpeechLang = "bn-BD" | "en-IN";
type Status = "idle" | "listening" | "paused" | "unsupported" | "errPermission" | "errMic" | "errNetwork" | "errLanguage" | "errOther";

const ERRORS: Record<string, Status> = {
  "not-allowed": "errPermission",
  "service-not-allowed": "errPermission",
  "audio-capture": "errMic",
  network: "errNetwork",
  "language-not-supported": "errLanguage",
};

/**
 * Listens until stopped. Browsers end a session after each phrase (phones) or after a
 * while (desktop), so it restarts itself; it stops after a long silence, when the page
 * is hidden, or when sessions keep failing straight away.
 */
function useSpeech(lang: SpeechLang, onFinal: (alternatives: string[]) => void) {
  const [status, setStatus] = useState<Status>(() => (recognizerClass() ? "idle" : "unsupported"));
  const [interim, setInterim] = useState("");
  const rec = useRef<Recognizer | null>(null);
  const wanted = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const run = useRef({ startedAt: 0, heard: false, lastHeard: 0, quickEnds: 0, restarts: 0, lastFinal: "", lastFinalAt: 0 });
  const latest = useRef({ lang, onFinal });
  latest.current = { lang, onFinal };

  function halt(next: Status) {
    wanted.current = false;
    clearTimeout(timer.current);
    setInterim("");
    setStatus(next);
  }

  function begin() {
    const Cls = recognizerClass();
    if (!Cls || !wanted.current) return;
    if (!rec.current) {
      const r = new Cls();
      r.onresult = (e) => {
        const s = run.current;
        s.heard = true;
        s.lastHeard = Date.now();
        let partial = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const result = e.results[i];
          if (!result.isFinal) {
            partial += result[0]?.transcript ?? "";
            continue;
          }
          const alternatives = Array.from({ length: result.length }, (_, k) => result[k].transcript.trim()).filter(Boolean);
          if (!alternatives.length) continue;
          // Some phones send the same phrase twice.
          if (alternatives[0] === s.lastFinal && Date.now() - s.lastFinalAt < 2000) continue;
          s.lastFinal = alternatives[0];
          s.lastFinalAt = Date.now();
          latest.current.onFinal(alternatives);
        }
        setInterim(partial.trim());
      };
      r.onerror = (e) => {
        if (e.error === "no-speech" || e.error === "aborted") return; // onend restarts
        const next = ERRORS[e.error] ?? "errOther";
        // Safari can refuse a restart that no tap started: that's a pause, not a blocked mic.
        halt(next === "errPermission" && run.current.restarts > 0 ? "paused" : next);
      };
      r.onend = () => {
        setInterim("");
        if (!wanted.current) return;
        const s = run.current;
        const now = Date.now();
        s.quickEnds = now - s.startedAt < 1000 && !s.heard ? s.quickEnds + 1 : 0;
        if (s.quickEnds >= 5) return halt("errOther");
        if (now - s.lastHeard > SILENCE_MS) return halt("paused");
        s.restarts++;
        timer.current = setTimeout(begin, 150);
      };
      rec.current = r;
    }
    const r = rec.current;
    r.lang = latest.current.lang;
    r.continuous = !MOBILE;
    r.interimResults = true;
    r.maxAlternatives = 3;
    run.current.startedAt = Date.now();
    run.current.heard = false;
    try {
      r.start();
    } catch {
      // Still running from before: its end event starts it again.
    }
  }

  function start() {
    if (!recognizerClass()) return;
    Object.assign(run.current, { lastHeard: Date.now(), quickEnds: 0, restarts: 0 });
    wanted.current = true;
    setStatus("listening");
    begin();
  }

  /** finish: let the phrase being spoken arrive; otherwise drop it. */
  function stop(finish = true) {
    halt("idle");
    if (finish) rec.current?.stop();
    else rec.current?.abort();
  }

  // A new language needs a new session: end this one and onend starts the next.
  useEffect(() => {
    if (wanted.current) rec.current?.abort();
  }, [lang]);

  useEffect(() => {
    const onHide = () => {
      if (document.hidden && wanted.current) stop(false);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      wanted.current = false;
      clearTimeout(timer.current);
      rec.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { status, interim, start, stop };
}

/** Prefers the reading that understood most: each action counts for it, each unknown word against. */
function score(actions: VoiceAction[]) {
  return actions.reduce((sum, a) => sum + (a.kind === "unknown" ? -a.text.split(/\s+/).length : a.kind === "pending" ? 0.5 : 2), 0);
}

interface Entry {
  id: number;
  heard: string;
  notes: VoiceNote[];
  undoable: boolean;
  undone: boolean;
}

const chip = (ok: boolean) =>
  `rounded-md px-1.5 py-0.5 text-[11px] font-medium ${ok ? "bg-teal/10 text-teal" : "bg-brass/15 text-[#8a5f28]"}`;

/**
 * Fills the new-order form from speech, or from typed lines where the browser can't
 * listen. Each line is applied as it is heard and can be undone; nothing is saved
 * until the user creates the order.
 */
export function VoicePanel({
  open,
  onOpenChange,
  parse,
  apply,
  undo,
  sample,
  needsCustomer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Reads one line in the context of the item being filled. */
  parse: (text: string) => VoiceAction[];
  /** Puts a line into the form. */
  apply: (actions: VoiceAction[]) => VoiceResult;
  /** Takes back the last line applied; false when there is nothing to take back. */
  undo: () => boolean;
  /** An example line for the item being filled. */
  sample: string;
  /** No customer yet: the first thing to say is their phone number. */
  needsCustomer: boolean;
}) {
  const { t, lang: uiLang } = useI18n();
  const [lang, setLang] = useState<SpeechLang>(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(LANG_KEY);
    } catch {
      // storage blocked
    }
    return saved === "bn-BD" || saved === "en-IN" ? saved : uiLang === "bn" ? "bn-BD" : "en-IN";
  });
  const [entries, setEntries] = useState<Entry[]>([]);
  const [waiting, setWaiting] = useState("");
  const [typed, setTyped] = useState("");
  const [help, setHelp] = useState(false);
  // A name said without its number ("বুক", pause): the next line can finish it.
  const pending = useRef<{ text: string; at: number } | null>(null);
  const ids = useRef(0);
  const mic = useRef<HTMLButtonElement>(null);
  const latest = useRef({ parse, apply, undo });
  latest.current = { parse, apply, undo };
  const speech = useSpeech(lang, (alternatives) => handle(alternatives));

  // The open button is replaced by the panel: keep keyboard focus in it.
  useEffect(() => {
    if (open) mic.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!waiting) return;
    const id = setTimeout(() => setWaiting(""), PENDING_MS);
    return () => clearTimeout(id);
  }, [waiting]);

  function addEntry(entry: Omit<Entry, "id" | "undone">) {
    setEntries((list) => [{ ...entry, id: ++ids.current, undone: false }, ...list].slice(0, 6));
  }

  function takeBack(heard: string) {
    const ok = latest.current.undo();
    setEntries((list) => {
      if (!ok) {
        const note = { text: t("voice.nothingToUndo"), ok: false };
        return [{ id: ++ids.current, heard, notes: [note], undoable: false, undone: false }, ...list.map((e) => ({ ...e, undoable: false }))].slice(0, 6);
      }
      const i = list.findIndex((e) => e.undoable && !e.undone);
      return list.map((e, k) => (k === i ? { ...e, undone: true } : e));
    });
  }

  function handle(alternatives: string[]) {
    const { parse, apply } = latest.current;
    const before = pending.current && Date.now() - pending.current.at < PENDING_MS ? pending.current.text : "";
    pending.current = null;
    const candidates = before ? [...alternatives, ...alternatives.map((a) => `${before} ${a}`)] : alternatives;
    let best = { text: "", actions: [] as VoiceAction[], score: -Infinity };
    for (const text of candidates) {
      const actions = parse(text);
      const s = score(actions);
      if (s > best.score) best = { text, actions, score: s };
    }
    const { text, actions } = best;
    if (!text) return;
    if (actions.length === 1 && actions[0].kind === "undo") {
      setWaiting("");
      takeBack(text);
      return;
    }
    const wait = actions.find((a): a is Extract<VoiceAction, { kind: "pending" }> => a.kind === "pending");
    if (wait) pending.current = { text: wait.text, at: Date.now() };
    setWaiting(wait?.text ?? "");
    const rest = actions.filter((a) => a.kind !== "pending");
    if (rest.length) {
      const result = apply(rest);
      addEntry({ heard: text, notes: result.notes, undoable: result.undoable });
    } else if (!wait) {
      addEntry({ heard: text, notes: [{ text: t("voice.notUnderstood", { text }), ok: false }], undoable: false });
    }
  }

  function submitTyped() {
    const text = typed.trim();
    if (!text) return;
    setTyped("");
    handle([text]);
  }

  function onTypedKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault(); // Enter would otherwise submit the order form around this panel
    submitTyped();
  }

  function chooseLang(next: SpeechLang) {
    setLang(next);
    try {
      window.localStorage.setItem(LANG_KEY, next);
    } catch {
      // storage blocked: the choice lasts until the form closes
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          onOpenChange(true);
          speech.start();
        }}
        className="flex w-full items-center gap-3 rounded-xl border border-dashed border-teal/40 bg-teal/[0.03] px-4 py-3 text-left transition hover:border-teal hover:bg-teal/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/30 lg:col-span-2"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal text-white">
          <Mic className="h-4 w-4" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-teal">{t("voice.button")}</span>
          <span className="block truncate text-xs text-ink/55">{t("voice.buttonHint")}</span>
        </span>
      </button>
    );
  }

  const listening = speech.status === "listening";
  const supported = speech.status !== "unsupported";
  const problem = speech.status === "unsupported" || speech.status.startsWith("err");
  const undoId = entries.find((e) => e.undoable && !e.undone)?.id;

  return (
    <section
      aria-label={t("voice.title")}
      className="sticky top-0 z-20 rounded-xl border border-teal/30 bg-white/95 p-3 shadow-md backdrop-blur lg:col-span-2"
    >
      <div className="flex items-start gap-3">
        <button
          ref={mic}
          type="button"
          onClick={() => (listening ? speech.stop() : speech.start())}
          disabled={!supported}
          aria-pressed={listening}
          aria-label={t(listening ? "voice.stop" : "voice.start")}
          title={t(listening ? "voice.stop" : "voice.start")}
          className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
            listening
              ? "bg-coral text-white focus-visible:ring-coral/40"
              : supported
                ? "bg-teal text-white hover:bg-[#126a74] focus-visible:ring-teal/40"
                : "bg-ink/10 text-ink/40"
          }`}
        >
          {listening && <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-coral/30 motion-reduce:animate-none" />}
          {supported ? <Mic className="relative h-5 w-5" /> : <MicOff className="relative h-5 w-5" />}
        </button>

        <div className="min-w-0 flex-1">
          <p aria-live="polite" className={`text-sm font-semibold ${problem ? "text-[#8a5f28]" : "text-ink"}`}>
            {t(`voice.${speech.status}` as TranslationKey)}
          </p>
          {speech.interim ? (
            <p className="truncate text-xs italic text-ink/55">{speech.interim}</p>
          ) : entries.length === 0 && !waiting ? (
            <p className="truncate text-xs text-ink/50">{needsCustomer ? t("voice.customerFirst") : `${t("voice.try")} ${sample}`}</p>
          ) : null}
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {supported && (
              <div role="radiogroup" aria-label={t("voice.language")} className="inline-flex overflow-hidden rounded-lg ring-1 ring-inset ring-ink/15">
                {(
                  [
                    ["bn-BD", "বাংলা"],
                    ["en-IN", "English"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={lang === value}
                    onClick={() => chooseLang(value)}
                    className={`px-2.5 py-1 text-xs font-semibold transition ${lang === value ? "bg-teal text-white" : "bg-white text-ink/60 hover:text-teal"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => setHelp((v) => !v)}
              aria-expanded={help}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline"
            >
              <CircleHelp className="h-3.5 w-3.5" />
              {t("voice.help")}
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            speech.stop(false);
            onOpenChange(false);
          }}
          className={`${btnIcon} -mr-1 -mt-1`}
          aria-label={t("common.close")}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {help && (
        <div className="mt-2 space-y-1 rounded-lg bg-paper/80 p-3 text-xs text-ink/65">
          {needsCustomer && <p className="font-semibold text-ink/80">{t("voice.exCustomer")}</p>}
          <p>
            {t("voice.exItems")} <span className="font-medium text-ink">{sample}</span>
          </p>
          <p>{t("voice.exPrice")}</p>
          <p>{t("voice.exDate")}</p>
          <p>{t("voice.exMoney")}</p>
          <p>{t("voice.exMore")}</p>
          <p className="pt-1">{t("voice.exFix")}</p>
          <p className="text-ink/50">{t("voice.saved")}</p>
        </div>
      )}

      {(waiting || entries.length > 0) && (
        <ul aria-live="polite" className="mt-2 max-h-28 space-y-1.5 overflow-y-auto border-t border-ink/10 pt-2 sm:max-h-40">
          {waiting && (
            <li>
              <span className={chip(false)}>{t("voice.waiting", { text: waiting })}</span>
            </li>
          )}
          {entries.map((entry) => (
            <li key={entry.id} className={`flex items-start gap-2 ${entry.undone ? "opacity-55" : ""}`}>
              <div className="min-w-0 flex-1">
                {entry.heard && <p className={`truncate text-[11px] text-ink/45 ${entry.undone ? "line-through" : ""}`}>“{entry.heard}”</p>}
                <div className="mt-0.5 flex flex-wrap gap-1">
                  {entry.undone ? (
                    <span className="rounded-md bg-ink/[0.06] px-1.5 py-0.5 text-[11px] font-medium text-ink/55">{t("voice.undone")}</span>
                  ) : (
                    entry.notes.map((note, i) => (
                      <span key={i} className={chip(note.ok)}>
                        {note.text}
                      </span>
                    ))
                  )}
                </div>
              </div>
              {entry.id === undoId && (
                <button
                  type="button"
                  onClick={() => takeBack("")}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-ink/60 transition hover:bg-ink/5 hover:text-ink"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  {t("voice.undo")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-2 flex gap-2">
        <input
          className={`${inputClass} py-2`}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={onTypedKey}
          placeholder={t("voice.typeHint")}
          aria-label={t("voice.typeHint")}
          enterKeyHint="done"
          autoComplete="off"
        />
        <button type="button" onClick={submitTyped} disabled={!typed.trim()} className={`${btnSecondary} shrink-0 py-2`}>
          {t("voice.fill")}
        </button>
      </div>
    </section>
  );
}
