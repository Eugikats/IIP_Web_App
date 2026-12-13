// What the customer sees when they open the secure link on their phone.
import { useState } from "react";
import * as d from "../domain";
import { save, useActivity } from "../store";
import * as form from "./form";

export default function SecureForm({ id, close }: { id: string; close: () => void }) {
  useActivity();
  const [values, setValues] = useState<Record<string, string>>({});
  const [true_, setTrue] = useState(false);
  if (!d.claim(id)) return null;
  const done = form.filled(id);
  const questions = form.questions(id);
  const files = d.missingDocuments(id).filter((m) => m.documentType !== "ClaimForm");
  const set = (key: string, value: string) => setValues({ ...values, [key]: value });

  return (
    <div className="tw-form" role="dialog" aria-label="Claim form on the secure link">
      <header>
        <div><strong>Claim {d.ref(id)}</strong><span>Secure link, works once for 24 hours (simulated)</span></div>
        <button type="button" onClick={close}>Close</button>
      </header>
      <div className="tw-fields">
        {done ? (
          <p className="tw-ok" role="status">We have your claim form. You do not need to do it again.</p>
        ) : (
          <>
            <h3>We already have this</h3>
            <dl>{form.onFile(id).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            <p className="tw-soft">Something wrong? Tell us on WhatsApp and a person will correct it.</p>
            <form onSubmit={(e) => {
              e.preventDefault();
              form.submit(id, questions.map((q) => [q.label, values[q.key]?.trim() || "Not given"]));
            }}>
              <h3>We still need</h3>
              {questions.map((q) => (
                <label key={q.key}>
                  <span>{q.label}{q.optional ? " (if you know)" : ""}</span>
                  {q.type === "yesno" ? (
                    <select required value={values[q.key] ?? ""} onChange={(e) => set(q.key, e.target.value)}><option value="">Choose</option><option>Yes</option><option>No</option><option>Not sure</option></select>
                  ) : q.type === "long" ? (
                    <textarea required={!q.optional} rows={3} value={values[q.key] ?? ""} onChange={(e) => set(q.key, e.target.value)} />
                  ) : (
                    <input required={!q.optional} type={q.type === "date" ? "date" : "text"} inputMode={q.type === "amount" ? "numeric" : undefined} value={values[q.key] ?? ""} onChange={(e) => set(q.key, e.target.value)} />
                  )}
                </label>
              ))}
              <label className="tw-check"><input type="checkbox" required checked={true_} onChange={(e) => setTrue(e.target.checked)} /><span>What I have said is true.</span></label>
              <button type="submit" className="tw-primary">Send claim form</button>
            </form>
          </>
        )}
        {files.length > 0 && (
          <>
            <h3>Documents still needed</h3>
            {files.map((m) => (
              <button key={m.documentType} type="button" className="tw-add" onClick={() => { d.addDocument(id, m.documentType, `${m.documentType}.${/photo/i.test(m.documentType) ? "jpg" : "pdf"}`, "secure link"); save(); }}>
                Add {m.label} (specimen)
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
