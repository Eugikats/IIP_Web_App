// Speaking and listening. On claude.ai the page uses Claude's voice and dictation; elsewhere the browser's own, where
// it has them. Where neither is there, everything still works by typing and tapping.
type Dictation = { start(): Promise<void>; stop(): Promise<void>; onPartial(f: (e: { text: string }) => void): void; onFinal(f: (e: { text: string }) => void): void; onState(f: (e: { state: string; reason?: string }) => void): void };
type Speech = { speak(text: string, options?: unknown): Promise<void>; stop(): void };

let dictation: Dictation | null = null;
let speech: Speech | null = null;
let handlers: { partial(t: string): void; done(t: string): void; state(on: boolean): void; problem(t: string): void } | null = null;
let heard = "";
let browserEar: any = null;

const finish = () => { const text = heard.trim(); heard = ""; handlers?.state(false); if (text) handlers?.done(text); };

/** Ask for the voice tools early, because listening has to start in the same moment as the tap. */
export async function prepareVoice(changed: () => void) {
  const claude = (window as any).claude;
  if (!claude?.use) return;
  void claude.use("tts").then((t: Speech | null) => { speech = t; changed(); }).catch(() => undefined);
  void claude.use("dictation").then((d: Dictation | null) => {
    if (!d) return;
    dictation = d;
    d.onPartial(({ text }) => handlers?.partial(`${heard} ${text}`.trim()));
    d.onFinal(({ text }) => { heard = `${heard} ${text}`.trim(); handlers?.partial(heard); });
    d.onState(({ state }) => { if (state === "idle") finish(); else handlers?.state(true); });
    changed();
  }).catch(() => undefined);
}

const Ear = () => (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
export const canListen = () => !!dictation || !!Ear();
export const canSpeak = () => !!speech || typeof window.speechSynthesis !== "undefined";

export function listen(h: NonNullable<typeof handlers>) {
  handlers = h;
  heard = "";
  hush();
  if (dictation) {
    dictation.start().catch((e: any) => { h.state(false); h.problem(e?.code === "not_granted" ? "The microphone is off for this page. You can type instead." : "I could not start listening. Try again, or type."); });
    return;
  }
  browserEar = new (Ear())();
  browserEar.lang = "en-GB";
  browserEar.interimResults = true;
  browserEar.onresult = (e: any) => { heard = [...e.results].map((r: any) => r[0].transcript).join(" "); h.partial(heard); };
  browserEar.onerror = (e: any) => { h.problem(e.error === "no-speech" ? "I did not hear anything. Tap the microphone and try again." : "The microphone is not available here. You can type instead."); };
  browserEar.onend = finish;
  try { browserEar.start(); h.state(true); } catch { h.problem("The microphone is not available here. You can type instead."); }
}
export function stopListening() { if (dictation) void dictation.stop().catch(() => undefined); else browserEar?.stop(); }

export function say(text: string) {
  hush();
  if (speech) { speech.speak(text.slice(0, 1900), { language: "en" }).catch(() => undefined); return; }
  if (typeof window.speechSynthesis === "undefined") return;
  const line = new SpeechSynthesisUtterance(text);
  line.lang = "en-GB";
  window.speechSynthesis.speak(line);
}
export function hush() { try { speech?.stop(); window.speechSynthesis?.cancel(); } catch { /* nothing was being said */ } }
