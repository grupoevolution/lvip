// =========================================
// lib/email.js - Envio de emails via SMTP
// =========================================
const nodemailer = require('nodemailer');

let transporter = null;

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || '587'),
      secure: false,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }
  return transporter;
}

async function sendEmail({ to, subject, html, text }) {
  try {
    const t = getTransporter();
    const info = await t.sendMail({
      from: process.env.EMAIL_FROM,
      to,
      subject,
      html,
      text,
    });
    console.log('✅ Email enviado:', info.messageId);
    return { ok: true, messageId: info.messageId };
  } catch (err) {
    console.error('❌ Falha ao enviar email:', err.message);
    return { ok: false, error: err.message };
  }
}

async function sendMagicLink(email, token) {
  const link = `${process.env.APP_URL}/api/auth/verify?token=${token}`;
  return sendEmail({
    to: email,
    subject: 'Seu acesso ao LVIP 💎',
    html: `
      <div style="font-family: sans-serif; max-width: 500px; margin: 0 auto; padding: 20px;">
        <h2 style="color: #d4af6a;">Bem-vindo ao LVIP</h2>
        <p>Clique no link abaixo pra entrar:</p>
        <p><a href="${link}" style="display: inline-block; background: #d4af6a; color: #000; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold;">Entrar no LVIP</a></p>
        <p style="color: #666; font-size: 12px;">Este link expira em 15 minutos.</p>
      </div>
    `,
  });
}

module.exports = {
  sendEmail,
  sendMagicLink,
};
