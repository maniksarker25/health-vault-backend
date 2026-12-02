/* eslint-disable no-console */
import nodemailer from 'nodemailer';
import config from '../config';

const transporter = nodemailer.createTransport({
  host: config.smtp.host,
  port: config.smtp.port,
  secure: config.smtp.port === 465,
  auth:
    config.smtp.user && config.smtp.pass
      ? { user: config.smtp.user, pass: config.smtp.pass }
      : undefined,
});

/**
 * Sends an email. Never throws: a failing mail server must not crash
 * the request or the process. Returns true when the mail was accepted.
 */
export const emailSender = async (
  to: string,
  html: string,
  subject = 'Health Vault',
): Promise<boolean> => {
  if (!config.smtp.user || !config.smtp.pass) {
    console.warn(`[email] SMTP not configured, skipped mail to ${to}`);
    return false;
  }
  try {
    await transporter.sendMail({ from: config.smtp.from, to, subject, html });
    return true;
  } catch (error) {
    console.error('[email] failed to send:', (error as Error).message);
    return false;
  }
};

export const otpEmailTemplate = (title: string, otp: string) => `
  <div style="font-family: Arial, sans-serif; padding: 20px; color:#222">
    <h2>${title}</h2>
    <p>Use the following code. It is valid for 10 minutes.</p>
    <div style="background:#f4f4f4;padding:15px;border-radius:6px;text-align:center;margin:20px 0">
      <h1 style="letter-spacing:6px;margin:0">${otp}</h1>
    </div>
    <p>If you did not request this, you can ignore this email.</p>
    <p style="color:#888;font-size:12px">Health Vault – automated message, please do not reply.</p>
  </div>`;
