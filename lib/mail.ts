import nodemailer from "nodemailer";

// la URL sale de la configuracion y no del encabezado Host, que lo puede falsificar quien hace la peticion
function appUrl(): string {
  const url = process.env.APP_URL;
  if (url) return url.replace(/\/+$/, "");
  if (process.env.NODE_ENV === "production") throw new Error("Falta APP_URL");
  return "http://localhost:3000";
}

export async function sendVerificationEmail(to: string, token: string, hours: number): Promise<void> {
  const link = `${appUrl()}/verificar?token=${token}`;
  const host = process.env.SMTP_HOST;
  if (!host) {
    if (process.env.NODE_ENV === "production" && process.env.MAIL_TO_CONSOLE !== "true") {
      throw new Error("Falta SMTP_HOST");
    }
    console.log(`[correo] Enlace de activación para ${to}: ${link}`);
    return;
  }
  const port = Number(process.env.SMTP_PORT || 465);
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: true,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  await transport.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to,
    subject: "Activa tu cuenta de Cafetería Tec",
    text: `Para activar tu cuenta abre este enlace (vence en ${hours} horas):\n\n${link}\n\nSi no creaste una cuenta, ignora este correo.`,
    html: `<p>Para activar tu cuenta da clic aquí (el enlace vence en ${hours} horas):</p>
<p><a href="${link}">Activar mi cuenta</a></p>
<p>Si no creaste una cuenta, ignora este correo.</p>`,
  });
}
