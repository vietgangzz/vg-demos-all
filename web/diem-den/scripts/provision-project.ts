/// <reference types="bun" />
import {chmod} from "node:fs/promises";

const organization = "fcqzezlqayvosotavlyq";
const metadataFile = Bun.file("./supabase/project.json");
const credentialsFile = Bun.file("./.env.infrastructure.local");

async function cli(args: string[]) {
  const child = Bun.spawn(["bunx", "supabase", ...args], {stdout: "pipe", stderr: "pipe", stdin: "ignore"});
  const [stdout, stderr, exitCode] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  return {stdout, stderr, exitCode};
}

const listing = await cli(["projects", "list", "--output", "json"]);
if (listing.exitCode !== 0) throw new Error("Cannot list projects with the existing Supabase CLI session.");
const projects = JSON.parse(listing.stdout) as {ref?: string; id: string; name: string; organization_id: string; region: string; status: string}[];
let project = projects.find(project => project.organization_id === organization && project.name === "CardMap POC");
if (!project) {
  const password = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
  await Bun.write(credentialsFile, `SUPABASE_DB_PASSWORD=${password}\n`);
  await chmod(credentialsFile.name!, 0o600);
  // A fresh organization uses Free; omit paid compute-size selections entirely.
  const creation = await cli(["projects", "create", "CardMap POC", "--org-id", organization, "--region", "ap-southeast-1", "--db-password", password, "--output", "json"]);
  if (creation.exitCode !== 0) {
    console.error(creation.stderr.replaceAll(password, "[REDACTED]"));
    process.exit(1);
  }
  const json = creation.stdout.match(/\{[\s\S]*\}/)?.[0];
  if (!json) throw new Error("Creation returned no project object; inspect the project list before retrying.");
  project = JSON.parse(json);
}
if (!project) throw new Error("Project creation did not return a usable project.");
const metadata = {project_ref: project.ref ?? project.id, organization_id: organization, project_name: "CardMap POC", region: "ap-southeast-1"};
await Bun.write(metadataFile, `${JSON.stringify(metadata, null, 2)}\n`);
console.log(JSON.stringify({...metadata, status: project.status, credentials: "Saved locally in ignored .env.infrastructure.local (0600); not printed."}));
