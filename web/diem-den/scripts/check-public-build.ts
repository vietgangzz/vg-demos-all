/// <reference types="bun" />
export {};
const secrets: string[] = [];
for (const path of ["./.env.infrastructure.local", "./.env.admin.local"]) {
  const file = Bun.file(path);
  if (!(await file.exists())) continue;
  for (const line of (await file.text()).split("\n")) {
    const match = line.match(/^(?:SUPABASE_DB_PASSWORD|SUPABASE_SERVICE_ROLE_KEY|ADMIN_PASSWORD)=(.+)$/);
    if (match) secrets.push(match[1]);
  }
}
let files = 0;
for await (const path of new Bun.Glob("./dist/*.{js,html,css}").scan(".")) {
  const text = await Bun.file(path).text();
  if (secrets.some(secret => text.includes(secret))) throw new Error(`A private credential was found in ${path}; do not serve this build.`);
  files++;
}
console.log(`Checked ${files} public build files: no private database, service-role or admin-password values embedded.`);
