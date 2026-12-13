// Wording a person has edited and saved. Every place that shows or sends a drafted message reads it from here,
// so a saved change applies on Today, the claim page, the pop-up and quotes alike.
import { extra, note, save } from "../store";

const kept = (): Record<string, string> => (extra.wording ??= {});
export const wording = (key: string, fallback: string) => kept()[key] ?? fallback;
export const edited = (key: string) => key in kept();
export function keep(key: string, text: string) { kept()[key] = text; note("Message wording saved."); save(); }
export function restore(key: string) { delete kept()[key]; save(); }
/** Fill {name} and the like. A placeholder with no value is left as it is, so a mistake is visible. */
export const fill = (template: string, values: Record<string, string>) => template.replace(/\{(\w+)\}/g, (all, k) => values[k] ?? all);
