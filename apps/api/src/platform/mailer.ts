import type { FastifyBaseLogger } from 'fastify';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

/** Dev/test: keeps mail in memory (tests read tokens from it) and logs the subject, never the body. */
export class MemoryMailer implements Mailer {
  readonly outbox: Mail[] = [];
  constructor(private readonly log?: FastifyBaseLogger) {}
  async send(mail: Mail): Promise<void> {
    this.outbox.push(mail);
    this.log?.info({ subject: mail.subject }, 'mail queued (dev mailer)');
    if (process.env.NODE_ENV === 'development') {
      // Local only: print the link so the developer can click it.
      console.info(`\n[dev mail] ${mail.subject}\n${mail.text}\n`);
    }
  }
  last(to: string): Mail | undefined {
    return [...this.outbox].reverse().find((m) => m.to === to);
  }
}

/** Resend (Blueprint §4). Used whenever RESEND_API_KEY is set. */
export class ResendMailer implements Mailer {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
  ) {}
  async send(mail: Mail): Promise<void> {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${this.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: this.from,
        to: mail.to,
        subject: mail.subject,
        text: mail.text,
      }),
    });
    if (!res.ok) throw new Error(`Resend failed with ${res.status}`);
  }
}
