import nodemailer from 'nodemailer';
import { config } from '../config.js';

export function isSmtpConfigured() {
  return Boolean(config.smtp.host && config.smtp.user && config.smtp.pass);
}

/**
 * Sends a 6-digit password reset verification code to the user's email via Nodemailer SMTP,
 * or falls back cleanly to dev-mode logging when SMTP credentials are not configured.
 */
export async function sendPasswordResetEmail({ toEmail, userName, code }) {
  if (!isSmtpConfigured()) {
    console.log(`[DEV EMAIL] Password reset code for ${toEmail}: ${code}`);
    return {
      sentVia: 'dev-preview',
      smtpConfigured: false,
    };
  }

  const transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: {
      user: config.smtp.user,
      pass: config.smtp.pass,
    },
  });

  await transporter.sendMail({
    from: config.smtp.from,
    to: toEmail,
    subject: 'NIAT Prep-map — Password Reset Verification Code',
    text: `Hello ${userName || 'Student'},\n\nYour NIAT Prep-map password reset code is: ${code}\n\nThis code expires in 15 minutes. If you did not request a password reset, you can safely ignore this email.`,
    html: `
      <div style="font-family: Inter, Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px; background: #ffffff;">
        <h2 style="margin: 0 0 8px; color: #0f172a;">NIAT Prep-map</h2>
        <p style="margin: 0 0 16px; color: #475569; font-size: 14px;">Hello ${userName || 'there'}, use the 6-digit code below to reset your password:</p>
        <div style="margin: 20px 0; padding: 16px; text-align: center; border-radius: 12px; background: #eef2ff; border: 1px solid #c7d2fe;">
          <span style="font-family: monospace; font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #4f46e5;">${code}</span>
        </div>
        <p style="margin: 0; color: #64748b; font-size: 12px;">This code is valid for 15 minutes. If you didn't request this, ignore this email.</p>
      </div>
    `,
  });

  return {
    sentVia: 'smtp',
    smtpConfigured: true,
  };
}
