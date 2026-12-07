import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { signupFailure } from "./account-errors.mjs";
import { inviteEmail } from "./invite-email.mjs";
import { sendSmtp } from "./smtp-mail.mjs";

const url = Deno.env.get("SUPABASE_URL")!;
const key = Object.values(JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}") as Record<string,string>)[0] ?? Deno.env.get("SUPABASE_ANON_KEY")!;
const secret = Object.values(JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}") as Record<string,string>)[0] ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const pepper = Deno.env.get("AUTH_RATE_PEPPER") ?? secret;
const recoveryRedirect = Deno.env.get("ACCOUNT_REDIRECT_URL");
const origins = new Set([new URL(url).origin, ...(Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").filter(Boolean)]);
const resendKey = Deno.env.get("RESEND_API_KEY") ?? "";
const inviteFrom = Deno.env.get("INVITE_FROM") ?? "";
const portalUrl = Deno.env.get("PORTAL_URL") ?? "";
// Parent invitations go through Resend when its key is set, otherwise through a mailbox over SMTP (e.g. Gmail).
const smtp = { host: Deno.env.get("SMTP_HOST") || "smtp.gmail.com", port: Number(Deno.env.get("SMTP_PORT") || 465),
  user: Deno.env.get("SMTP_USER") ?? "", pass: Deno.env.get("SMTP_PASS") ?? "" };
const inviteMail = resendKey && inviteFrom ? "resend" : smtp.user && smtp.pass ? "smtp" : "";
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

Deno.serve(async (request) => {
  const origin = request.headers.get("origin");
  const headers: Record<string,string> = { "Content-Type": "application/json", "Cache-Control": "no-store", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
  if (origin && origins.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (origin && !origins.has(origin)) return reply(403, { error: "Origin not allowed" });
  if (request.method === "OPTIONS") return new Response(null, {status:204,headers});
  if (request.method !== "POST") return reply(405, {error:"POST required"});
  if (!pepper || !recoveryRedirect) return reply(503, {error:"Account gateway needs server configuration"});
  try {
    const raw = await request.text(); if (raw.length > 16384) return reply(413,{error:"Request too large"});
    const body = JSON.parse(raw);
    if (raw.length > 4096 && body.action !== "invite_parents") return reply(413,{error:"Request too large"});
    const auth = createClient(url, key, options), admin = createClient(url, secret, options);
    const handle = String(body.username ?? "").trim().toLowerCase();
    const emailInput = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0] ?? "native";
    const rateKey = await crypto.subtle.importKey("raw",new TextEncoder().encode(pepper),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
    const perLearner = body.action === "student_login" || body.action === "remove_student";
    const firstInvite = body.action === "invite_parents" && Array.isArray(body.items) ? String(body.items[0]?.learner ?? "") : "";
    const accountBucket = handle || emailInput || (perLearner ? String(body.learner ?? "") : firstInvite ? `invite:${firstInvite}` : "");
    for (const [source, shared_network] of [[`ip:${ip}`,true],[`account:${accountBucket}`,false]] as const) {
      const digest = new Uint8Array(await crypto.subtle.sign("HMAC",rateKey,new TextEncoder().encode(source)));
      const bucket = Array.from(digest,x=>x.toString(16).padStart(2,"0")).join("");
      const {data,error} = await admin.rpc("allow_auth",{bucket,shared_network});
      if (error) return reply(503,{error:"Account database setup needs attention"});
      if (!data) return reply(429,{error:"Please wait a minute and try again"});
    }
    if (body.action === "signup") {
      if (body.parentAccepted !== "yes" || !/^[a-z0-9_]{3,24}$/.test(handle) || !emailInput.includes("@") || password.length < 12 || password.length > 128) return reply(400,{error:"Use a parent email, a 3–24 character username and a password of at least 12 characters"});
      const portalRole = ["teacher","parent","both"].includes(body.role) ? body.role : undefined;
      const {data,error} = await auth.auth.signUp({email:emailInput,password,options:{data:{username:handle,portal_account:body.portal === true,portal_role:portalRole},emailRedirectTo:recoveryRedirect}});
      if (error) { const failure = signupFailure(error); return reply(failure.status,{error:failure.error}); }
      return reply(200,{session:data.session,message:"Check the parent's email to confirm the account, then sign in."});
    }
    if (body.action === "login" || body.action === "recover") {
      let email = emailInput;
      if (!email && handle) { const result = await admin.rpc("account_email",{handle}); if(result.error) return reply(503,{error:"Please try again later"}); email = result.data ?? ""; }
      if (body.action === "recover") {
        if (email && !email.endsWith("@students.starfall.invalid")) await auth.auth.resetPasswordForEmail(email,{redirectTo:recoveryRedirect});
        return reply(200,{message:"If this account exists, a recovery email has been sent."});
      }
      const {data,error} = await auth.auth.signInWithPassword({email:email || "unknown@invalid.example",password});
      if (error || !data.session) return reply(401,{error:"Could not sign in. Check the details and confirmation email."});
      return reply(200,{session:data.session});
    }
    if (body.action === "student_login") {
      const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i,"") ?? "";
      const {data: caller, error: loginError} = await auth.auth.getUser(token);
      if (loginError || !caller.user) return reply(401,{error:"Sign in to the portal first"});
      const learner = String(body.learner ?? "");
      if (!/^[\da-f-]{36}$/i.test(learner) || password.length < 12 || password.length > 128)
        return reply(400,{error:"Use a password of 12 to 128 characters"});
      const existing = await admin.rpc("student_provision",{parent:caller.user.id,learner});
      if (existing.error) return reply(existing.error.code === "42501" ? 403 : 503,{error:existing.error.code === "42501" ? "Only the adult who manages this profile can change its student login" : "Student sign-in setup is unavailable. Try again later."});
      if (existing.data) {
        const {error} = await admin.auth.admin.updateUserById(existing.data.id,{password});
        if (error) return reply(400,{error:"Could not reset the password. Choose a different password and try again."});
        return reply(200,{username:existing.data.username,message:"Student password updated"});
      }
      if (!/^[a-z0-9_]{3,24}$/.test(handle)) return reply(400,{error:"Use 3 to 24 letters, numbers or underscores for the username"});
      const {error} = await admin.auth.admin.createUser({
        email:crypto.randomUUID()+"@students.starfall.invalid", password, email_confirm:true,
        user_metadata:{username:handle}, app_metadata:{starfall_learner:learner}
      });
      if (error) return reply(400,{error:"Could not create the login. Try a different username or password."});
      return reply(200,{username:handle,message:"Student login created"});
    }
    if (body.action === "remove_student") {
      const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i,"") ?? "";
      const {data: caller, error: callerError} = await auth.auth.getUser(token);
      if (callerError || !caller.user) return reply(401,{error:"Sign in to the portal first"});
      const learner = String(body.learner ?? "");
      if (!/^[\da-f-]{36}$/i.test(learner)) return reply(400,{error:"Choose a student"});
      const removed = await admin.rpc("student_remove",{adult:caller.user.id,learner});
      if (removed.error) return reply(removed.error.code === "42501" ? 403 : 503,{error:removed.error.code === "42501" ? "Only the teacher who created this account can delete it, before a parent takes it over" : "Could not delete the account. Try again later."});
      if (removed.data) {
        const {error} = await admin.auth.admin.deleteUser(removed.data);
        if (error) return reply(503,{error:"The student was removed, but their game sign-in could not be deleted. Try again later."});
      }
      return reply(200,{message:"Student account deleted"});
    }
    if (body.action === "invite_parents") {
      const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i,"") ?? "";
      const {data: caller, error: callerError} = await auth.auth.getUser(token);
      if (callerError || !caller.user) return reply(401,{error:"Sign in to the portal first"});
      if (!inviteMail || !portalUrl) return reply(503,{error:"Parent emails are not set up yet. Print or copy the parent codes instead."});
      const items = Array.isArray(body.items) ? body.items : [];
      if (items.length < 1 || items.length > 60 || items.some((x: {learner?: unknown}) => !/^[\da-f-]{36}$/i.test(String(x?.learner ?? ""))))
        return reply(400,{error:"Send 1 to 60 invitations at a time"});
      const prepared = await admin.rpc("parent_invites_prepare",{adult:caller.user.id,items:items.map((x: {learner: string, email?: unknown}) => ({learner:x.learner,email:String(x.email ?? "").slice(0,254)}))});
      if (prepared.error) return reply(prepared.error.code === "42501" ? 403 : prepared.error.code === "P0001" ? 429 : 503,
        {error:prepared.error.code === "42501" ? "Only the teacher who created this account can invite its parent" : prepared.error.code === "P0001" ? "Daily invitation limit reached. Try again tomorrow or print the parent codes." : "Could not prepare the invitations. Try again later."});
      const rows = prepared.data as Array<{learner:string, invite?:string, email?:string, nickname?:string, code?:string, room?:string, teacher?:string, error?:string}>;
      const ready = rows.filter(r => r.invite);
      const sent: string[] = [], failed: string[] = [];
      if (ready.length) {
        const emails = ready.map(r => { const mail = inviteEmail({nickname:r.nickname,teacher:r.teacher,room:r.room,code:r.code,portal:portalUrl,lang:body.lang});
          return {to:r.email!,subject:mail.subject,html:mail.html,text:mail.text}; });
        if (inviteMail === "resend") {
          try {
            const response = await fetch("https://api.resend.com/emails/batch",{method:"POST",headers:{Authorization:`Bearer ${resendKey}`,"Content-Type":"application/json"},
              body:JSON.stringify(emails.map(m => ({from:inviteFrom,to:[m.to],subject:m.subject,html:m.html,text:m.text})))});
            (response.ok ? sent : failed).push(...ready.map(r => r.invite!));
          } catch { failed.push(...ready.map(r => r.invite!)); }
        } else {
          try {
            const results = await sendSmtp({...smtp,from:inviteFrom || `Starfall+ <${smtp.user}>`,messages:emails,connect:(o: {hostname: string, port: number}) => Deno.connectTls(o)});
            ready.forEach((r, i) => (results[i] ? sent : failed).push(r.invite!));
          } catch { failed.push(...ready.map(r => r.invite!)); }
        }
        await admin.rpc("parent_invites_mark",{adult:caller.user.id,sent,failed});
      }
      return reply(200,{results:rows.map(r => ({learner:r.learner,status:r.error ? r.error : sent.includes(r.invite!) ? "sent" : "failed"}))});
    }
    if (body.action === "change") {
      const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i,"") ?? "";
      const {data:userData,error:whoError} = await auth.auth.getUser(token);
      if (whoError || !userData.user?.email) return reply(401,{error:"Sign in first"});
      if (password || emailInput && emailInput !== userData.user.email) {
        const {data:reauth,error:reauthError} = await auth.auth.signInWithPassword({email:userData.user.email,password:String(body.currentPassword ?? "")});
        if (reauthError || reauth.user?.id !== userData.user.id) return reply(401,{error:"Current password required. Google-only accounts can use password recovery."});
      }
      if (!/^[a-z0-9_]{3,24}$/.test(handle) || password && (password.length<12 || password.length>128)) return reply(400,{error:"Check username and new password"});
      const user = createClient(url,key,{...options,global:{headers:{Authorization:`Bearer ${token}`}}});
      const rename = await user.rpc("rename_account",{username:handle}); if(rename.error) return reply(400,{error:"Username is unavailable"});
      if (password || emailInput && emailInput !== userData.user.email) { const changed = await auth.auth.updateUser({...password ? {password} : {}, ...emailInput && emailInput !== userData.user.email ? {email:emailInput} : {}}); if(changed.error) return reply(400,{error:"Username saved. Email or password could not be changed; try again."}); }
      return reply(200,{message:"Account updated. Confirm any email change in the confirmation emails."});
    }
    return reply(400,{error:"Unknown account action"});
  } catch { return reply(400,{error:"Could not complete this request"}); }
});
