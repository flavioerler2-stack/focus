import { Check, ExternalLink, KeyRound, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import { errorText } from "../lib/api";
import { DEFAULT_MODEL, gemini, openExternal, testGeminiKey } from "../lib/aiPlan";
import { useApp } from "../store";
import { Button, Card, Input, Label } from "./ui";

/** Impostazioni del piano con l'AI. Tutto facoltativo: senza chiave Focus funziona come sempre. */
export function AiSection() {
  const { toast } = useApp();
  const [saved, setSaved] = useState(gemini.key());
  const [key, setKey] = useState("");
  const [model, setModel] = useState(gemini.model() === DEFAULT_MODEL ? "" : gemini.model());
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      await testGeminiKey(key, model.trim() || DEFAULT_MODEL);
      gemini.setKey(key);
      gemini.setModel(model);
      setSaved(gemini.key());
      setKey("");
      toast("Gemini collegato ✨");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    gemini.setKey("");
    setSaved("");
    toast("Chiave Gemini rimossa da questo dispositivo.");
  }

  return (
    <Card className="grid grid-cols-12 gap-6 p-6">
      <div className="col-span-12 lg:col-span-4">
        <div className="flex items-center gap-2 font-semibold">
          <span className="text-accent">
            <Sparkles size={17} />
          </span>
          Piano con l'AI
        </div>
        <p className="mt-1 text-sm text-muted">
          Facoltativo. Con Gemini il Coach verifiche legge le tue fonti (PDF, foto, appunti) e crea un piano con argomenti precisi. NotebookLM non serve configurarlo.
        </p>
      </div>
      <div className="col-span-12 space-y-4 lg:col-span-8">
        {saved ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ok/30 bg-ok/10 px-4 py-3 text-sm">
            <span className="flex items-center gap-2">
              <Check size={16} className="text-ok" /> Gemini collegato · chiave ••••{saved.slice(-4)}
            </span>
            <Button variant="ghost" icon={<Trash2 size={15} />} onClick={remove}>
              Rimuovi
            </Button>
          </div>
        ) : (
          <ol className="list-decimal space-y-1 pl-5 text-sm text-fg-2">
            <li>
              Apri Google AI Studio e accedi con il tuo account Google.{" "}
              <button className="inline-flex items-center gap-1 text-accent hover:underline" onClick={() => void openExternal("https://aistudio.google.com/apikey")}>
                Apri <ExternalLink size={12} />
              </button>
            </li>
            <li>Premi “Create API key” e copia la chiave.</li>
            <li>Incollala qui sotto e premi “Collega”.</li>
          </ol>
        )}
        <div>
          <Label hint="resta solo su questo dispositivo">{saved ? "Sostituisci la chiave" : "Chiave API Gemini"}</Label>
          <div className="flex gap-2">
            <Input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="AIza…" />
            <Button variant="primary" icon={<KeyRound size={15} />} disabled={busy || key.trim().length < 20} onClick={save}>
              {busy ? "Controllo…" : "Collega"}
            </Button>
          </div>
        </div>
        <div>
          <Label hint="lascia vuoto per quello consigliato">Modello</Label>
          <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder={DEFAULT_MODEL} onBlur={() => saved && gemini.setModel(model)} />
        </div>
        <p className="text-xs text-muted">
          La chiave non passa dal server di Focus e non si sincronizza: va inserita su ogni dispositivo. Le fonti vanno direttamente a Google. Con la chiave gratuita Google può usare
          quello che invii per migliorare i suoi servizi: non caricare documenti con dati personali.
        </p>
      </div>
    </Card>
  );
}
