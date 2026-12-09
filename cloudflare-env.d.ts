declare namespace Cloudflare {
 interface Env {
  DB?:D1Database;CF_ACCESS_TEAM_DOMAIN?:string;CF_ACCESS_AUD?:string;
  AUTH_SECRET?:string;TURNSTILE_SITE_KEY?:string;TURNSTILE_SECRET?:string;
  ZOHO_CLIENT_ID?:string;ZOHO_CLIENT_SECRET?:string;ZOHO_REFRESH_TOKEN?:string;ZOHO_ACCOUNT_ID?:string;
  ZOHO_FROM?:string;ZOHO_ACCOUNTS_URL?:string;ZOHO_MAIL_URL?:string;
  GROQ_API_KEY?:string;
  APP_URL?:string;MAIL_TOKEN_KEY?:string;
  WATCH_UNLIMITED_EMAIL_HASHES?:string;ALERT_EMAIL_ALLOWLIST?:string;
  GOOGLE_MAIL_CLIENT_ID?:string;GOOGLE_MAIL_CLIENT_SECRET?:string;
  MICROSOFT_MAIL_CLIENT_ID?:string;MICROSOFT_MAIL_CLIENT_SECRET?:string;
  FCM_PROJECT_ID?:string;FCM_CLIENT_EMAIL?:string;FCM_PRIVATE_KEY?:string;
  APNS_KEY_ID?:string;APNS_TEAM_ID?:string;APNS_PRIVATE_KEY?:string;APNS_BUNDLE_ID?:string;
  AI?:{run(model:string,inputs:Record<string,unknown>):Promise<unknown>};AI_DAILY_LIMIT?:string;
  BROWSER?:{quickAction?(action:string,options:Record<string,unknown>):Promise<Response>};RENDER_DAILY_LIMIT?:string;
  CHECK_QUEUE?:{sendBatch(messages:{body:unknown}[]):Promise<unknown>};
  EMAIL?:{send(message:Record<string,unknown>):Promise<unknown>};ALERT_EMAIL_FROM?:string;ALERT_EMAIL_DAILY_LIMIT?:string;
  INBOUND_EMAIL_DOMAIN?:string;INBOUND_EMAIL_LOCAL?:string;ORS_API_KEY?:string;
 }
}
