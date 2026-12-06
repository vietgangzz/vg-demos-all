/// <reference types="bun" />
import {writeFile} from "node:fs/promises";

const email = process.argv[2]?.trim().toLowerCase();
if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Provide the email explicitly selected by the project owner. No password argument is accepted.");
const project = await Bun.file("./supabase/project.json").json() as {project_ref: string; organization_id: string};
if (project.organization_id !== "fcqzezlqayvosotavlyq") throw new Error("Wrong organization; refusing to modify admin access.");
const serviceKey = (await Bun.file("./.env.infrastructure.local").text()).match(/^SUPABASE_SERVICE_ROLE_KEY=(.+)$/m)?.[1];
if (!serviceKey) throw new Error("Missing local project administration key.");
const url = `https://${project.project_ref}.supabase.co`;

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${url}${path}`, {...init, signal: AbortSignal.timeout(20000), headers: {
    apikey: serviceKey!, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json", ...init.headers,
  }});
  if (!response.ok) throw new Error(`Admin setup failed: HTTP ${response.status} at ${path}. Credentials were not printed.`);
  return response.status === 204 ? undefined as T : await response.json() as T;
}

const admins = await api<{user_id: string}[]>("/rest/v1/admins?select=user_id");
if (admins.length) {
  const account = await api<{email: string}>(`/auth/v1/admin/users/${admins[0].user_id}`);
  if (account.email.toLowerCase() !== email) throw new Error("A different admin already exists; refusing to replace it.");
  console.log("The selected account is already the admin. No password was changed.");
  process.exit(0);
}

const accounts = await api<{users: {id: string; email: string; email_confirmed_at?: string}[]}>("/auth/v1/admin/users?page=1&per_page=100");
let account = accounts.users.find(user => user.email?.toLowerCase() === email);
if (account && !account.email_confirmed_at) throw new Error("This email already has an unconfirmed signup. Verify ownership before granting admin access.");
if (!account) {
  if (await Bun.file("./.env.admin.local").exists()) throw new Error("A local admin credential file already exists; refusing to overwrite it.");
  const password = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
  account = await api<{id: string; email: string; email_confirmed_at: string}>("/auth/v1/admin/users", {method: "POST", body: JSON.stringify({email, password, email_confirm: true})});
  await writeFile("./.env.admin.local", `ADMIN_EMAIL=${email}\nADMIN_PASSWORD=${password}\nAPP_URL=http://127.0.0.1:4178\n`, {mode: 0o600, flag: "wx"});
}
await api("/rest/v1/admins", {method: "POST", headers: {Prefer: "return=representation"}, body: JSON.stringify({user_id: account.id})});
console.log("Admin membership assigned. Initial credentials, if created, are in ignored .env.admin.local (0600). No password printed and no email sent.");
