import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";

const web = () => Boolean((window as any).__FOCUS_WEB__);

export async function ensureNotificationPermission(): Promise<boolean> {
  try {
    if (web()) {
      if (!("Notification" in window)) return false;
      if (Notification.permission === "granted") return true;
      if (Notification.permission === "denied") return false;
      return (await Notification.requestPermission()) === "granted";
    }
    if (await isPermissionGranted()) return true;
    return (await requestPermission()) === "granted";
  } catch {
    return false;
  }
}

export async function notify(title: string, body: string): Promise<boolean> {
  try {
    if (!(await ensureNotificationPermission())) return false;
    if (web()) {
      // Su iPhone le notifiche passano dal service worker (app aggiunta alla Home).
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) await reg.showNotification(title, { body, icon: "/icon-192.png" });
      else new Notification(title, { body });
      return true;
    }
    sendNotification({ title, body });
    return true;
  } catch (e) {
    console.error("Notifica non inviata", e);
    return false;
  }
}

let ctx: AudioContext | null = null;

/** Suono morbido generato al volo (nessun file audio necessario). */
export function chime(kind: "end" | "start" = "end") {
  try {
    ctx ??= new AudioContext();
    const notes = kind === "end" ? [659.25, 783.99, 1046.5] : [523.25, 659.25];
    notes.forEach((freq, i) => {
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const t = ctx!.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(t);
      osc.stop(t + 1.2);
    });
  } catch {
    /* audio non disponibile */
  }
}
