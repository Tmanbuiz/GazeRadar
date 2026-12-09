// Outgoing GazeRadar email: Cloudflare Email Service when its binding and sender are configured,
// otherwise the existing Zoho adapter. Sending to any address with Email Service needs Workers Paid
// and a sending domain onboarded to Email Service.
import {normalizeEmail} from './login.ts';
import {loginMessage,sendMail as sendZoho,zohoConfigured,type MailMessage,type ZohoEnv} from './zoho-mail.ts';
export type EmailBinding={send(message:Record<string,unknown>):Promise<unknown>};
export type MailerEnv=ZohoEnv&{EMAIL?:EmailBinding;ALERT_EMAIL_FROM?:string};
export const emailServiceReady=(env:MailerEnv)=>typeof env.EMAIL?.send==='function'&&!!normalizeEmail(env.ALERT_EMAIL_FROM);
export const mailerConfigured=(env:MailerEnv)=>emailServiceReady(env)||zohoConfigured(env);

export async function sendAppMail(env:MailerEnv,db:D1Database,f:typeof fetch,to:string,message:MailMessage,now=Date.now()):Promise<void>{
 if(emailServiceReady(env)){
  const address=normalizeEmail(to);if(!address)throw new Error('Email address is invalid.');
  try{await env.EMAIL!.send({to:address,from:{email:normalizeEmail(env.ALERT_EMAIL_FROM)!,name:'GazeRadar'},subject:message.subject,text:message.content});}
  catch(e){
   // Log only the provider's error code, never addresses or content.
   const code=e&&typeof e==='object'&&'code' in e&&typeof (e as {code:unknown}).code==='string'?(e as {code:string}).code.slice(0,60):'unknown';
   console.error('gazeradar.mail.failure',{stage:'email_service',code});
   throw new Error('Email Service send failed.');
  }
  return;
 }
 return sendZoho(env,db,f,to,message,now);
}
export const sendAppLoginCode=(env:MailerEnv,db:D1Database,f:typeof fetch,to:string,code:string,now=Date.now())=>sendAppMail(env,db,f,to,loginMessage(code),now);
