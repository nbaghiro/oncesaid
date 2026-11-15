import nodemailer from "nodemailer";

import { isProduction, log } from "./http.ts";

/**
 * Sign-in emails. With SMTP_URL set they go out through it. Without it, outside production, the
 * development transport writes the message to the API's log, so a local sign-in reads its code
 * there. Production refuses to start without SMTP_URL.
 */

export type Mail = { to: string; subject: string; text: string };

const from = process.env.MAIL_FROM ?? "Oncesaid <hello@oncesaid.app>";
const smtp = process.env.SMTP_URL ? nodemailer.createTransport(process.env.SMTP_URL) : null;

async function send(message: Mail): Promise<void> {
    if (smtp) {
        await smtp.sendMail({ from, ...message });
        return;
    }
    if (isProduction) throw new Error("SMTP_URL is not set");
    log("info", "development email", { to: message.to, subject: message.subject });
}

/** Replaceable so tests can read what would be sent and fail a send. */
export const mail = { send };
