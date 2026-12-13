/** Starter email bodies. Inline CSS only, 600px max: they render in Gmail/Outlook. The footer with unsubscribe is added at send time. */

export const STARTERS: { key: string; name: string; subject: string; html: string }[] = [
  {
    key: "oac-event",
    name: "OAC event announcement",
    subject: "You're invited: {{event}}",
    html: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EDECE8;font-family:'Space Grotesk',Arial,sans-serif;color:#0A0A0A">
  <tr><td style="padding:24px 24px 8px">
    <a href="https://ottawaadclub.ca"><img src="https://ottawaadclub.ca/images/Untitled.png" alt="Ottawa Ad Club" width="160" style="display:block;max-width:160px;border:0"></a>
    <p style="margin:8px 0 0;font-size:12px;color:#444444">Presented by Locala</p>
  </td></tr>
  <tr><td style="padding:16px 24px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FFFFFF;border-radius:12px">
      <tr><td style="padding:28px">
        <p style="margin:0 0 8px;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#2E5E96">Ottawa Ad Club presents</p>
        <h1 style="margin:0 0 16px;font-size:28px;line-height:1.2">Event title</h1>
        <p style="margin:0 0 4px;font-size:15px"><strong>Wednesday, April 29, 2026</strong></p>
        <p style="margin:0 0 20px;font-size:15px;color:#444444">Club SAW, Ottawa · 6:00 PM</p>
        <p style="margin:0 0 20px;font-size:15px;line-height:1.6">Hi {{first_name | there}}, lead with who's speaking and why it's worth the evening.</p>
        <a href="https://ottawaadclub.ca" style="display:inline-block;background:#0A0A0A;color:#F7F6F3;padding:12px 28px;border-radius:24px;text-decoration:none;font-weight:600">Reserve your spot</a>
      </td></tr>
    </table>
  </td></tr>
  <tr><td style="padding:8px 24px 24px;font-size:14px;line-height:1.6;color:#444444">See you there,<br>Aaron Foley, Founder</td></tr>
</table>`,
  },
  {
    key: "newsletter",
    name: "Simple newsletter",
    subject: "",
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#222">
  <h1 style="font-size:24px;margin:0 0 16px">Headline</h1>
  <p>Hi {{first_name | there}},</p>
  <p>Short opening paragraph.</p>
  <h2 style="font-size:18px;margin:24px 0 8px">Section</h2>
  <p>Keep paragraphs short and scannable.</p>
  <p><a href="https://example.com" style="display:inline-block;background:#111;color:#fff;padding:10px 22px;border-radius:24px;text-decoration:none">Call to action</a></p>
  <p>Thanks,<br>Aaron</p>
</div>`,
  },
  {
    key: "plain",
    name: "Plain personal note",
    subject: "",
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#222">
  <p>Hi {{first_name | there}},</p>
  <p>…</p>
  <p>Aaron</p>
</div>`,
  },
];
