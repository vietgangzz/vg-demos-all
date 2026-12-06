/// <reference types="bun" />
import {chmod} from "node:fs/promises";

const project = await Bun.file("./supabase/project.json").json() as {project_ref: string};
const secretsPath = "./.env.infrastructure.local";
const secrets = await Bun.file(secretsPath).text();
const dbPassword = secrets.match(/^SUPABASE_DB_PASSWORD=(.+)$/m)?.[1];
if (!dbPassword) throw new Error("Missing local database credential.");
const valuesToRedact = [dbPassword];

async function cli(args: string[]) {
  const child = Bun.spawn(["bunx", "supabase", ...args], {
    stdout: "pipe", stderr: "pipe", stdin: "ignore", env: {...process.env, SUPABASE_DB_PASSWORD: dbPassword},
  });
  const [stdout, stderr, exitCode] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  if (exitCode !== 0) {
    let message = `${stderr}\n${stdout}`;
    for (const secret of valuesToRedact) message = message.replaceAll(secret, "[REDACTED]");
    throw new Error(message);
  }
  return stdout;
}

await cli(["link", "--project-ref", project.project_ref, "--yes"]);
console.log("Linked the CardMap POC project.");
await cli(["db", "push", "--linked", "--yes"]);
console.log("Applied pending migrations.");
await cli(["config", "push", "--project-ref", project.project_ref, "--yes"]);
console.log("Pushed Auth configuration with email confirmation enabled.");
const keys = JSON.parse(await cli(["projects", "api-keys", "--project-ref", project.project_ref, "--output", "json"])) as {name: string; api_key: string}[];
const anon = keys.find(key => key.name === "anon")?.api_key;
const service = keys.find(key => key.name === "service_role")?.api_key;
if (!anon || !service) throw new Error("The project did not return both required keys.");
valuesToRedact.push(anon, service);
await Bun.write("./.env.local", `PUBLIC_SUPABASE_URL=https://${project.project_ref}.supabase.co\nPUBLIC_SUPABASE_KEY=${anon}\n`);
await chmod("./.env.local", 0o600);
await Bun.write(secretsPath, `SUPABASE_DB_PASSWORD=${dbPassword}\nSUPABASE_SERVICE_ROLE_KEY=${service}\n`);
await chmod(secretsPath, 0o600);
console.log("Saved the public app configuration and private infrastructure credential separately. No keys printed.");
