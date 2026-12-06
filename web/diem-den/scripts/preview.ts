const server = Bun.serve({
  hostname: "127.0.0.1", port: Number(process.env.PORT ?? 4178),
  async fetch(request) {
    const pathname = new URL(request.url).pathname;
    if (pathname.includes("..") || !/^\/[\w./-]*$/.test(pathname)) return new Response("Not found", {status: 404});
    const file = Bun.file(`./dist${pathname === "/" ? "/index.html" : pathname}`);
    if (!(await file.exists())) return new Response("Not found", {status: 404});
    return new Response(file, {headers: {"X-Content-Type-Options": "nosniff"}});
  },
});
console.log(`Điểm đến POC: http://${server.hostname}:${server.port}`);
