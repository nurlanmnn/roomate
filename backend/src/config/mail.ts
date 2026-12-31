import { safeError } from '../utils/safeError';
import { config } from './env';
import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import type { ReportReason } from '../models/Report';

let transporter: Transporter | null = null;

const getTransporter = (): Transporter | null => {
  if (transporter) return transporter;

  const user = config.brevoSmtpUser?.trim();
  const pass = config.brevoSmtpPass?.trim();

  if (!user || !pass) {
    return null;
  }

  const port = Number(config.brevoSmtpPort || 587);
  transporter = nodemailer.createTransport({
    host: config.brevoSmtpHost,
    port: Number.isFinite(port) ? port : 587,
    secure: port === 465, // true for 465, false for other ports (STARTTLS)
    auth: { user, pass },
  });

  return transporter;
};

export interface EmailOptions {
  to: string;
  subject: string;
  html: string;
  /** Plain copy of a code email. Gmail and iPhone look for the code to offer "Copy code" or fill it in. */
  text?: string;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Absolute, because mail apps load it from outside. Served by `/email/icon.png` in app.ts.
const DEFAULT_LOGO_URL = 'https://roomate-api.vercel.app/email/icon.png';
const SUPPORT_URL = 'https://roomate-api.vercel.app/legal/support';

// The app's own colours (mobile/src/theme/colors.ts). Mail apps ignore most stylesheets, so the
// light colours are inline and the dark ones are overrides for the apps that do read them.
const TEXT = '#10151F';
const TEXT_SECONDARY = '#535B6B';
const PRIMARY = '#1D3BA8';
const BORDER = '#E4E7EE';
const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";

const heading = (text: string): string =>
  `<h1 class="text" style="${FONT}font-size:28px;font-weight:700;letter-spacing:-0.02em;line-height:1.2;color:${TEXT};margin:0 0 12px;">${text}</h1>`;

const paragraph = (html: string): string =>
  `<p class="soft" style="${FONT}font-size:16px;line-height:1.5;color:${TEXT_SECONDARY};margin:0 0 12px;">${html}</p>`;

/**
 * Large and plain, like the invite code on Home. Mail can't run a copy button, so one tap selects
 * the whole code instead. Inline, because Gmail drops `user-select` from stylesheets. The code sits
 * in its own box so nothing around it gets selected too.
 */
const codeBlock = (otp: string): string =>
  `<div style="margin:28px 0;"><span class="text" style="${FONT}display:inline-block;font-size:48px;font-weight:700;letter-spacing:0.04em;line-height:1.1;color:${TEXT};-webkit-user-select:all;user-select:all;">${escapeHtml(otp)}</span></div>`;

const codeText = (otp: string, next: string): string =>
  `Your Roomate verification code is ${otp}\n\n${next} It works for 10 minutes.\n\nIf you didn't ask for this, you can ignore this email.\nNeed help? ${SUPPORT_URL}\n`;

function wrapEmailHtml(bodyInner: string, footer: string): string {
  const logo = escapeHtml(config.emailLogoUrl?.trim() || DEFAULT_LOGO_URL);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>Roomate</title>
  <style>
    :root { color-scheme: light dark; }
    @media (prefers-color-scheme: dark) {
      .page { background: #0D1122 !important; }
      .text { color: #FFFFFF !important; }
      .soft { color: #AAB3D3 !important; }
      .link { color: #93A8FF !important; }
      .rule { border-color: #2B3352 !important; }
    }
  </style>
</head>
<body class="page" style="margin:0;padding:0;background:#FFFFFF;">
  <table role="presentation" class="page" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#FFFFFF;">
    <tr>
      <td align="center" style="padding:40px 24px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:480px;">
          <tr>
            <td align="left" style="padding:0 0 32px;">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td style="padding:0 12px 0 0;"><img src="${logo}" alt="" width="40" height="40" style="display:block;border:0;border-radius:10px;" /></td>
                  <td class="text" style="${FONT}font-size:20px;font-weight:700;letter-spacing:-0.02em;color:${TEXT};">Roomate</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td align="left" style="padding:0 0 28px;">
              ${bodyInner}
            </td>
          </tr>
          <tr>
            <td class="rule soft" align="left" style="${FONT}border-top:1px solid ${BORDER};padding:20px 0 0;font-size:13px;line-height:1.5;color:${TEXT_SECONDARY};">
              ${footer}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

const link = (url: string, text: string): string =>
  `<a class="link" href="${url}" style="color:${PRIMARY};">${text}</a>`;

const HELP = `Need help? ${link(SUPPORT_URL, 'Contact support')}`;

export const sendEmail = async (options: EmailOptions): Promise<void> => {
  const tx = getTransporter();
  if (!tx) {
    console.warn('Brevo SMTP not configured; email was not sent.');
    return;
  }

  if (!config.emailFrom) {
    throw new Error('EMAIL_FROM environment variable is required');
  }

  try {
    await tx.sendMail({ from: config.emailFrom, ...options });
    console.log('Email sent successfully');
  } catch (error: any) {
    console.error('Error sending email:', safeError(error));
    throw error;
  }
};

export const sendReportEmail = async (report: {
  reportId: string;
  reason: ReportReason;
  note?: string;
  reporter: { id: string; name: string; email: string };
  reported: { id: string; name: string };
  household: { id: string; name: string };
}): Promise<void> => {
  const { reportId, reason, note, reporter, reported, household } = report;
  await sendEmail({
    to: config.supportEmail,
    subject: `Report: ${reason} (${reportId})`,
    html: wrapEmailHtml(
      [
        heading('Member report'),
        ...[
          ['Report', reportId],
          ['Reason', reason],
          ['Reporter', `${reporter.name} (${reporter.id}), ${reporter.email}`],
          ['Reported user', `${reported.name} (${reported.id})`],
          ['Household', `${household.name} (${household.id})`],
          ['Note', note || ''],
        ].map(([label, value]) => paragraph(`${label}: ${escapeHtml(value)}`)),
      ].join('\n'),
      'Sent from the report form in the app.',
    ),
  });
};

export const sendVerificationEmail = async (
  email: string,
  name: string,
  otp: string
): Promise<void> => {
  await sendEmail({
    to: email,
    subject: `${otp} is your Roomate verification code`,
    text: codeText(otp, 'Enter it in the app to confirm your email.'),
    html: wrapEmailHtml(
      heading(`Welcome, ${escapeHtml(name)}`)
        + paragraph('Your verification code is below. Enter it in the app to confirm your email.')
        + codeBlock(otp)
        + paragraph('It works for 10 minutes.'),
      `If you didn't sign up for Roomate, you can ignore this email. ${HELP}`,
    ),
  });
};

export const sendEmailChangeVerificationEmail = async (
  email: string,
  name: string,
  otp: string
): Promise<void> => {
  await sendEmail({
    to: email,
    subject: `${otp} is your Roomate verification code`,
    text: codeText(otp, 'Enter it in the app to use this address for your Roomate account.'),
    html: wrapEmailHtml(
      heading('Confirm your new email')
        + paragraph(`Hi ${escapeHtml(name)}, your verification code is below. Enter it in the app to use this address for your Roomate account.`)
        + codeBlock(otp)
        + paragraph('It works for 10 minutes. Until you confirm, your current email stays in place.'),
      `If you didn't ask for this, you can ignore this email and nothing will change. ${HELP}`,
    ),
  });
};

/** Tells the old address, so nobody can quietly take over an account from an unlocked phone. */
export const sendEmailChangedNotice = async (email: string, name: string): Promise<void> => {
  await sendEmail({
    to: email,
    subject: 'Your Roomate email was changed',
    html: wrapEmailHtml(
      heading('Your email was changed')
        + paragraph(`Hi ${escapeHtml(name)}, your Roomate account now uses a different email address. This one no longer works for logging in.`)
        + paragraph(`If you didn't change it, ${link(SUPPORT_URL, 'contact us right away')}.`),
      'Sent to your old address to keep your account safe.',
    ),
  });
};

export const sendPasswordResetEmail = async (
  email: string,
  name: string,
  otp: string
): Promise<void> => {
  await sendEmail({
    to: email,
    // No code here: a subject can show on a locked phone, and this one opens the account.
    subject: 'Your Roomate password reset code',
    text: codeText(otp, 'Enter it in the app to choose a new password.'),
    html: wrapEmailHtml(
      heading('Reset your password')
        + paragraph(`Hi ${escapeHtml(name)}, your verification code is below. Enter it in the app to choose a new password.`)
        + codeBlock(otp)
        + paragraph('It works for 10 minutes.'),
      `If you didn't ask for this, you can ignore this email. Your password stays the same. ${HELP}`,
    ),
  });
};
