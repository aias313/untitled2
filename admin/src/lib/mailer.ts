import nodemailer, { type Transporter } from "nodemailer";

let transport: Transporter | null = null;

export function mailMode(): "smtp" | "log" {
  return process.env.SMTP_URL ? "smtp" : "log";
}

export interface OutgoingMail {
  from: string;
  to: string; // always exactly one recipient: never put several people in one message
  replyTo?: string | null;
  subject: string;
  html: string;
  text?: string;
  headers?: Record<string, string>;
}

export async function sendMail(mail: OutgoingMail) {
  if (mail.to.includes(",") || mail.to.includes(";")) {
    throw new Error("Refusing to send one message to several recipients; each person gets their own email.");
  }
  if (mailMode() === "log") {
    console.log(`[mail:log] to=${mail.to} subject=${JSON.stringify(mail.subject)} (${mail.html.length} bytes html)`);
    return { messageId: `log-${Date.now()}` };
  }
  transport ??= nodemailer.createTransport(process.env.SMTP_URL!);
  const info = await transport.sendMail({
    from: mail.from,
    to: mail.to,
    replyTo: mail.replyTo ?? undefined,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    headers: mail.headers,
  });
  return { messageId: info.messageId };
}

export function formatFrom(name: string | null | undefined, email: string) {
  return name ? `"${name.replace(/"/g, "")}" <${email}>` : email;
}
