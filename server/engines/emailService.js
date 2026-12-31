import nodemailer from 'nodemailer';
import { logger } from '../middleware/logger.js';

export class EmailService {
  constructor(config = {}) {
    this.adminEmail = config.adminEmail || process.env.ADMIN_EMAIL || '';
    this.transporter = null;
    this._init(config);
  }

  async _init(config) {
    const host = config.smtpHost || process.env.SMTP_HOST;
    const port = parseInt(config.smtpPort || process.env.SMTP_PORT || '587');
    const user = config.smtpUser || process.env.SMTP_USER;
    const pass = config.smtpPass || process.env.SMTP_PASS;

    if (host && user && pass) {
      logger.info(`[SMTP] Configuring custom transporter: ${host}:${port}`);
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass }
      });
    } else {
      logger.info('[SMTP] No SMTP credentials. Attempting Ethereal Test Mailer...');
      try {
        const testAccount = await nodemailer.createTestAccount();
        this.transporter = nodemailer.createTransport({
          host: 'smtp.ethereal.email',
          port: 587,
          secure: false,
          auth: {
            user: testAccount.user,
            pass: testAccount.pass
          }
        });
        logger.info('[SMTP] Ethereal test mailer ready. Each alert logs a link to its own preview.');
      } catch (err) {
        logger.error('[SMTP] Failed to initialize Ethereal mailer:', err);
      }
    }
  }

  setAdminEmail(email) {
    this.adminEmail = email;
    logger.info(`[SMTP] Updated recipient admin email to: ${email}`);
  }

  getAdminEmail() {
    return this.adminEmail;
  }

  async sendThreatAlert(threat) {
    if (!this.adminEmail) {
      logger.warn('[SMTP] Alert triggered, but no ADMIN_EMAIL configured. Skipping email.');
      return;
    }
    if (!this.transporter) {
      logger.error('[SMTP] Cannot send alert — transporter not initialized.');
      return;
    }

    // Every value comes from the ingested event. Fields the source did not
    // report are shown as such, and nothing claims an action was taken: this
    // platform alerts, it does not block or revoke anything on its own.
    const show = (v) => (v === null || v === undefined || v === '' ? 'not reported' : String(v));
    const rows = [
      ['Threat', threat.title],
      ['Severity', threat.severity?.toUpperCase()],
      ['Source', threat.source],
      ['Category', threat.category],
      ['Source IP', threat.sourceIp],
      ['Location', [threat.region, threat.country].filter(Boolean).join(', ')],
      ['Risk score', threat.riskScore],
      ['Detected', threat.detectedAt ?? new Date().toISOString()],
    ];
    const severityWord = threat.severity === 'critical' ? 'Critical' : 'High-severity';

    const mailOptions = {
      from: '"CloudSentinel Security" <no-reply@cloudsentinel.local>',
      to: this.adminEmail,
      subject: `[CloudSentinel ALERT] ${severityWord} threat: ${threat.title}`,
      text: [
        'CloudSentinel alert',
        '-------------------',
        ...rows.map(([k, v]) => `${k}: ${show(v)}`),
        '',
        'Description:',
        show(threat.description),
        '',
        'Review and resolve this incident on the CloudSentinel Threats page.',
      ].join('\n'),
      html: `
        <div style="font-family: sans-serif; max-width: 600px; border: 1px solid #1e293b; border-radius: 8px; padding: 20px; background-color: #0f172a; color: #f8fafc;">
          <h2 style="color: #ef4444; border-bottom: 2px solid #ef4444; padding-bottom: 10px; margin-top: 0;">CloudSentinel threat alert</h2>
          <p>A ${escapeHtml(severityWord.toLowerCase())} incident was ingested from ${escapeHtml(show(threat.source))}.</p>
          <table style="width: 100%; border-collapse: collapse; margin: 15px 0;">
            ${rows.map(([k, v]) => `<tr>
              <td style="padding: 6px; font-weight: bold; width: 120px;">${escapeHtml(k)}:</td>
              <td style="padding: 6px; color: #e2e8f0;">${escapeHtml(show(v))}</td>
            </tr>`).join('')}
          </table>
          <div style="background-color: #1e293b; padding: 12px; border-radius: 4px; border-left: 4px solid #ef4444; margin-bottom: 15px;">
            <strong>Details:</strong><br/>
            ${escapeHtml(show(threat.description))}
          </div>
          <p style="font-size: 12px; color: #94a3b8; border-top: 1px solid #334155; padding-top: 10px;">
            Automated alert from CloudSentinel. Review and resolve this incident on the Threats page.
          </p>
        </div>
      `
    };

    try {
      const info = await this.transporter.sendMail(mailOptions);
      logger.info(`[SMTP] Alert email sent successfully: ${info.messageId}`);
      // With the Ethereal test mailer, link straight to this message.
      const preview = nodemailer.getTestMessageUrl(info);
      if (preview) logger.info(`[SMTP] Preview this alert at: ${preview}`);
    } catch (err) {
      logger.error('[SMTP] Failed to dispatch threat alert email:', err);
    }
  }
}

/** Event fields come from external webhooks, so they are escaped before going into HTML. */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
