/**
 * Dettatura vocale per il Brain Dump, solo su telefono.
 * - APK Android: riconoscimento vocale di Android (plugin "speech").
 * - Web app (iPhone/Android nel browser): Web Speech API del browser.
 * - PC: non disponibile.
 */
import { addPluginListener, invoke, type PluginListener } from "@tauri-apps/api/core";

export type DictationKind = "android" | "web" | null;

type SR = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

const isWeb = () => Boolean((window as any).__FOCUS_WEB__);
const isPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
const webSR = (): (new () => SR) | null => (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition ?? null;

export function dictationKind(): DictationKind {
  if (!isWeb()) return /Android/i.test(navigator.userAgent) ? "android" : null;
  return isPhone() && webSR() ? "web" : null;
}

/** Vero su un telefono che non ha la dettatura del browser (per mostrare un suggerimento). */
export const phoneWithoutDictation = () => isPhone() && dictationKind() === null;

export interface DictationHandlers {
  onPartial: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}

const MESSAGES: Record<string, string> = {
  permission: "Consenti l'uso del microfono e tocca di nuovo il pulsante.",
  "not-allowed": "Consenti l'uso del microfono nelle impostazioni e riprova.",
  "service-not-allowed": "La dettatura non è disponibile in questo browser.",
  unavailable: "Il riconoscimento vocale non è disponibile su questo telefono (serve l'app Google).",
  network: "Serve internet per la dettatura.",
  "audio-capture": "Microfono non disponibile.",
};
const message = (code: string) => MESSAGES[code] ?? "La dettatura si è interrotta. Riprova.";

/** Avvia la dettatura; restituisce la funzione per fermarla. */
export async function startDictation(h: DictationHandlers): Promise<() => void> {
  const kind = dictationKind();
  if (kind === "android") return startAndroid(h);
  if (kind === "web") return startWeb(h);
  h.onError("Dettatura non disponibile su questo dispositivo.");
  h.onEnd();
  return () => {};
}

async function startAndroid(h: DictationHandlers): Promise<() => void> {
  let active = true;
  let listener: PluginListener | null = null;
  try {
    listener = await addPluginListener("speech", "partial", (e: { text: string }) => active && h.onPartial(e.text));
  } catch {
    /* senza testo parziale si va avanti lo stesso */
  }
  const end = () => {
    if (!active) return;
    active = false;
    void listener?.unregister();
    h.onEnd();
  };
  (async () => {
    // Android ascolta una frase alla volta: si ricomincia finché il microfono è acceso.
    while (active) {
      try {
        const r = await invoke<{ text: string }>("plugin:speech|start", { lang: "it-IT" });
        if (active && r.text.trim()) h.onFinal(r.text.trim());
      } catch (e) {
        const code = String(e);
        if (code !== "cancelled" && active) h.onError(message(code));
        break;
      }
    }
    end();
  })();
  return () => {
    active = false;
    void invoke("plugin:speech|stop").catch(() => {});
    void listener?.unregister();
    h.onEnd();
  };
}

function startWeb(h: DictationHandlers): () => void {
  const Ctor = webSR()!;
  let active = true;
  let rec: SR | null = null;

  const begin = () => {
    rec = new Ctor();
    rec.lang = "it-IT";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          const t = r[0].transcript.trim();
          if (t) h.onFinal(t);
        } else interim += r[0].transcript;
      }
      h.onPartial(interim.trim());
    };
    rec.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      active = false;
      h.onError(message(e.error));
    };
    // Safari e Chrome si fermano dopo un po' di silenzio: si riparte finché il microfono è acceso.
    rec.onend = () => {
      if (active) {
        try {
          begin();
        } catch {
          active = false;
          h.onEnd();
        }
      } else h.onEnd();
    };
    rec.start();
  };

  try {
    begin();
  } catch {
    h.onError(message("unknown"));
    h.onEnd();
  }
  return () => {
    active = false;
    rec?.stop();
  };
}
