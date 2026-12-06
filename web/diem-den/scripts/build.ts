/// <reference types="bun" />
export {};
// Bun loads .env.local for this build; only these public values are bundled.
const key = process.env.PUBLIC_SUPABASE_KEY ?? "";
let keyRole = "";
if (key.split(".").length === 3) {
  try { keyRole = JSON.parse(atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).role; }
  catch { throw new Error("PUBLIC_SUPABASE_KEY is not a valid public JWT key."); }
}
if (key.startsWith("sb_secret_") || keyRole === "service_role") {
  throw new Error("Refusing to bundle a secret/service_role key. Use a publishable or anon key.");
}
if (Boolean(process.env.PUBLIC_SUPABASE_URL) !== Boolean(key)) {
  throw new Error("Set both PUBLIC_SUPABASE_URL and PUBLIC_SUPABASE_KEY, or leave both empty for demo mode.");
}
const result = await Bun.build({
  entrypoints: ["./index.html"], outdir: "./dist", target: "browser", minify: true,
  define: Object.fromEntries([
    "PUBLIC_SUPABASE_URL", "PUBLIC_SUPABASE_KEY",
  ].map(name => [`process.env.${name}`, JSON.stringify(process.env[name] ?? "")])),
});
if (!result.success) { console.error(result.logs); process.exit(1); }
for await (const path of new Bun.Glob("**/*").scan("./public")) await Bun.write(`./dist/${path}`, Bun.file(`./public/${path}`));
console.log("Built web/diem-den/dist");
