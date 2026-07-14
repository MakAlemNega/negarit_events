/**
 * email.service.js — Nodemailer Transporter & Auth Email Senders
 *
 * Responsibilities:
 *  - Creates and exports a single reusable Nodemailer transporter
 *  - Provides purpose-specific send functions for every auth email:
 *      sendVerificationEmail   → welcome + email verify link
 *      sendPasswordResetEmail  → password reset link
 *      sendPasswordChangedEmail → security alert after successful reset
 *
 * Design decisions:
 *  - All email HTML uses inline styles so it renders correctly in
 *    every email client without an external CSS dependency.
 *  - Raw token goes into the URL; only the SHA-256 hash is stored in DB.
 *  - Errors are logged but NOT re-thrown — a failed email must never
 *    crash a registration or reset flow. The controller decides whether
 *    to surface the failure to the user.
 *  - In development, if no SMTP credentials are configured the transporter
 *    silently skips delivery and logs the link to the console instead,
 *    so developers can complete auth flows without a real mail server.
 */

import nodemailer from 'nodemailer';
import {
  EMAIL_HOST,
  EMAIL_PORT,
  EMAIL_SECURE,
  EMAIL_USER,
  EMAIL_PASS,
  EMAIL_FROM_NAME,
  EMAIL_FROM_ADDRESS,
  NODE_ENV,
  CLIENT_ORIGINS,
} from '../config/env.js';
import logger from '../utils/logger.js';

// ── Transporter ───────────────────────────────────────────────────────────────

const transporter = nodemailer.createTransport({
  host:   EMAIL_HOST,
  port:   EMAIL_PORT,
  secure: EMAIL_SECURE,
  auth: {
    user: EMAIL_USER,
    pass: EMAIL_PASS,
  },
  // Fail fast in development rather than hanging for 30 s
  connectionTimeout: NODE_ENV === 'development' ? 5_000 : 30_000,
});

// Verify SMTP connection once at startup (non-fatal — just logs the result)
if (NODE_ENV !== 'test') {
  transporter.verify((err) => {
    if (err) {
      logger.warn(`Email transporter not ready: ${err.message}`);
    } else {
      logger.info(`Email transporter ready (${EMAIL_HOST}:${EMAIL_PORT})`);
    }
  });
}

// ── Base client URL ───────────────────────────────────────────────────────────

// Use the first allowed client origin as the base for email links
const CLIENT_URL = CLIENT_ORIGINS[0] ?? 'http://localhost:3000';

// ── Shared send wrapper ───────────────────────────────────────────────────────

/**
 * Sends an email via the transporter.
 * Logs the action and swallows errors (caller handles degraded UX).
 *
 * In development, if the transporter is not configured, it prints
 * the full mail options to the console so the link is still accessible.
 *
 * @param {nodemailer.SendMailOptions} mailOptions
 * @returns {Promise<boolean>}  true if sent, false if failed
 */
const sendEmail = async (mailOptions) => {
  try {
    const info = await transporter.sendMail({
      from: `"${EMAIL_FROM_NAME}" <${EMAIL_FROM_ADDRESS}>`,
      ...mailOptions,
    });
    logger.info(`Email sent to ${mailOptions.to} [${info.messageId}]`);
    return true;
  } catch (err) {
    logger.error(`Failed to send email to ${mailOptions.to}: ${err.message}`);

    // DX helper: print the link to the console in development
    if (NODE_ENV === 'development') {
      logger.warn('─── DEV EMAIL PREVIEW ───────────────────────');
      logger.warn(`To:      ${mailOptions.to}`);
      logger.warn(`Subject: ${mailOptions.subject}`);
      // Extract the first URL from the text body for quick copy-paste
      const urlMatch = mailOptions.text?.match(/https?:\/\/\S+/);
      if (urlMatch) logger.warn(`Link:    ${urlMatch[0]}`);
      logger.warn('─────────────────────────────────────────────');
    }
    return false;
  }
};

// ── Shared HTML shell ─────────────────────────────────────────────────────────

const emailShell = (title, bodyHtml) => `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:40px 0;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0"
               style="background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08);">

          <!-- Header -->
          <tr>
            <td style="background:#4f46e5;padding:32px 40px;text-align:center;">
              <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:700;letter-spacing:-0.5px;">
                Negarit Events
              </h1>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:40px;">
              ${bodyHtml}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background:#f9fafb;padding:24px 40px;border-top:1px solid #e5e7eb;">
              <p style="margin:0;color:#9ca3af;font-size:12px;text-align:center;line-height:1.5;">
                You received this email because an action was taken on your
                Negarit Events account.<br />
                If you did not request this, please ignore this email or
                <a href="mailto:${EMAIL_FROM_ADDRESS}" style="color:#4f46e5;">contact support</a>.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

// ── CTA button snippet ────────────────────────────────────────────────────────

const ctaButton = (href, label) => `
<div style="text-align:center;margin:32px 0;">
  <a href="${href}"
     style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;
            padding:14px 32px;border-radius:6px;font-size:15px;font-weight:600;">
    ${label}
  </a>
</div>
<p style="color:#6b7280;font-size:13px;text-align:center;margin-top:12px;">
  Or copy this link into your browser:<br />
  <a href="${href}" style="color:#4f46e5;word-break:break-all;">${href}</a>
</p>
<p style="color:#9ca3af;font-size:12px;text-align:center;margin-top:8px;">
  This link expires in <strong>1 hour</strong>.
</p>`;

// ── Auth email senders ────────────────────────────────────────────────────────

/**
 * Sends a welcome email containing the email-verification link.
 *
 * @param {{ name: string, email: string, rawToken: string }} options
 * @returns {Promise<boolean>}
 */
export const sendVerificationEmail = ({ name, email, rawToken }) => {
  const verifyUrl = `${CLIENT_URL}/verify-email?token=${rawToken}`;

  const html = emailShell(
    'Verify your email address',
    `<h2 style="color:#111827;font-size:20px;margin:0 0 16px;">Welcome to Negarit Events, ${name}! 🎉</h2>
     <p style="color:#374151;line-height:1.6;margin:0 0 8px;">
       Thanks for signing up. Please verify your email address to unlock all features.
     </p>
     ${ctaButton(verifyUrl, 'Verify Email Address')}`
  );

  return sendEmail({
    to:      email,
    subject: 'Verify your Negarit Events account',
    text:    `Welcome to Negarit Events, ${name}!\n\nVerify your email: ${verifyUrl}\n\nThis link expires in 1 hour.`,
    html,
  });
};

/**
 * Sends a password-reset link to the user's email.
 *
 * @param {{ name: string, email: string, rawToken: string }} options
 * @returns {Promise<boolean>}
 */
export const sendPasswordResetEmail = ({ name, email, rawToken }) => {
  const resetUrl = `${CLIENT_URL}/reset-password/${rawToken}`;

  const html = emailShell(
    'Reset your password',
    `<h2 style="color:#111827;font-size:20px;margin:0 0 16px;">Reset your password</h2>
     <p style="color:#374151;line-height:1.6;margin:0 0 8px;">
       Hi ${name}, we received a request to reset the password for your account.
     </p>
     ${ctaButton(resetUrl, 'Reset Password')}
     <p style="color:#6b7280;font-size:13px;text-align:center;">
       If you did not request a password reset, no action is needed.
       Your password will remain unchanged.
     </p>`
  );

  return sendEmail({
    to:      email,
    subject: 'Reset your Negarit Events password',
    text:    `Hi ${name},\n\nReset your password: ${resetUrl}\n\nThis link expires in 1 hour.\n\nIf you did not request this, ignore this email.`,
    html,
  });
};

/**
 * Sends a security alert after a successful password change.
 * Lets the user know immediately if their account was accessed unexpectedly.
 *
 * @param {{ name: string, email: string }} options
 * @returns {Promise<boolean>}
 */
export const sendPasswordChangedEmail = ({ name, email }) => {
  const supportUrl = `mailto:${EMAIL_FROM_ADDRESS}`;

  const html = emailShell(
    'Your password was changed',
    `<h2 style="color:#111827;font-size:20px;margin:0 0 16px;">Password changed successfully</h2>
     <p style="color:#374151;line-height:1.6;margin:0 0 8px;">
       Hi ${name}, your Negarit Events password was just changed.
     </p>
     <p style="color:#374151;line-height:1.6;margin:0 0 24px;">
       If this was you, no action is needed.
       If you did not make this change, your account may be compromised —
       please <a href="${supportUrl}" style="color:#4f46e5;">contact support</a> immediately.
     </p>
     <div style="background:#fef3c7;border:1px solid #fde68a;border-radius:6px;padding:16px;">
       <p style="margin:0;color:#92400e;font-size:13px;">
         🔒 <strong>Security tip:</strong> Never share your password with anyone.
         Negarit Events staff will never ask for your password.
       </p>
     </div>`
  );

  return sendEmail({
    to:      email,
    subject: 'Your Negarit Events password was changed',
    text:    `Hi ${name},\n\nYour Negarit Events password was just changed.\nIf this was not you, contact support at ${EMAIL_FROM_ADDRESS} immediately.`,
    html,
  });
};
