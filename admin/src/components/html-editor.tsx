"use client";

import { useState } from "react";

const SAMPLE: Record<string, string> = { first_name: "Alex", last_name: "Sample", email: "alex@example.com", unsubscribe_url: "#" };

function preview(html: string) {
  const body = html.replace(/\{\{\s*(\w+)(?:\s*\|\s*([^}]*))?\s*\}\}/g, (_, k: string, f?: string) => SAMPLE[k] ?? f?.trim() ?? "");
  return `<!DOCTYPE html><html><body style="margin:0;background:#fff"><div style="max-width:600px;margin:0 auto;padding:16px">${body}
<p style="margin-top:32px;border-top:1px solid #ddd;padding-top:12px;font:12px Arial;color:#888;text-align:center">[Sender identification and unsubscribe link are added here automatically]</p></div></body></html>`;
}

export function HtmlEditor({ name, defaultValue, disabled }: { name: string; defaultValue: string; disabled?: boolean }) {
  const [html, setHtml] = useState(defaultValue);
  return (
    <div className="grid gap-3 xl:grid-cols-2">
      <div>
        <textarea
          name={name} value={html} onChange={(e) => setHtml(e.target.value)} disabled={disabled}
          rows={24} spellCheck={false} className="input font-mono text-xs"
          placeholder="Paste or write the email HTML. Merge tags: {{first_name}}, {{first_name | there}}, {{last_name}}, {{email}}"
        />
        <p className="mt-1 text-xs text-muted">Inline CSS only, 600px wide. Tip: design in Canva or Brevo's editor, export HTML, paste here.</p>
      </div>
      <iframe title="Preview" srcDoc={preview(html)} className="h-[560px] w-full rounded-md border border-line bg-white" sandbox="" />
    </div>
  );
}
