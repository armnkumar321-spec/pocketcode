_Draft for the public beta. Last updated: 29 October 2026._

PocketCode is a code editor that works on your device first. This policy explains what we store, why, and how you control it. It is written to follow India's Digital Personal Data Protection Act, 2023.

## Without an account

Your projects, files and problem drafts stay in your browser on this device. We never see them. When you press **Run**, the code and input are sent to our servers, run once in an isolated sandbox and **not stored**. We keep a random device id and the run's result (output, time, memory) for 7 days, to apply fair-use limits.

## With an account

We store:

- your email, an optional display name, and a password hash (Argon2id; we never store or see your password)
- the projects and files you sync, so they reach your other devices
- your problem submissions (source code and verdict) and your progress
- your editor settings
- sign-in sessions (a hashed token, the browser name, and a hashed IP address), for 30 days after last use

## What we don't do

- No ads, no selling or sharing of your data for marketing.
- We don't log your code or your email in server logs; logs contain ids only.
- Security records keep a hashed IP, never the address itself.

## Services we use

- **Hosting** in India (Mumbai region) for the app, database and code sandbox. **Cloudflare** delivers the app and passes your requests on to those servers.
- **Error reporting (Sentry)**: when the app or our server hits an unexpected error, a report with the error message, the page or route, and the browser and app version. It never includes your code, program input or output, email, cookies or IP address. Reports are stored outside India and kept for up to 90 days.
- **Email delivery**, only to send verification and password-reset links.
- **Have I Been Pwned**: when you pick a password, only the first 5 characters of its SHA-1 hash are sent, to check it hasn't leaked. The password never leaves our server.

## How long we keep data

- Run results: 7 days.
- Deleted files and projects: removed for good 30 days after deletion.
- Your account data: until you delete the account.
- Backups roll over within 7 days, so deleted data leaves them by then.

## Your rights

In **Settings → Account** you can:

- **Download my data**: a JSON file with your account, projects, files, submissions and settings.
- **Delete account**: erases your account and everything in it from our servers at once, and the synced copies on that device.

You can also ask us to correct your data or raise a grievance by writing to the contact below. We reply within 30 days.

## Children

PocketCode is meant for students. If you are under 18, use it with the consent of a parent or guardian.

## Contact

Grievance officer: **[name, email — to be filled before launch]**

We will post changes to this policy here and show the new date at the top.
