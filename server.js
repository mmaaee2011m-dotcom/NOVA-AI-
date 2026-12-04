// NOVA AI - lightweight Node.js server (no extra dependencies)
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PORT || 3000);
const ROOT = path.join(__dirname, "public");
const API_KEY = process.env.OPENAI_API_KEY;
const MODEL = process.env.OPENAI_MODEL || "gpt-4.1-mini";
const API_URL = process.env.OPENAI_API_URL || "https://api.openai.com/v1/responses";

const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon"
};

function send(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 100_000) {
        reject(new Error("الرسالة كبيرة جدًا"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try { resolve(JSON.parse(body || "{}")); }
      catch { reject(new Error("صيغة الطلب غير صحيحة")); }
    });
    req.on("error", reject);
  });
}

function getOutputText(data) {
  if (typeof data.output_text === "string" && data.output_text.trim()) return data.output_text.trim();
  const pieces = [];
  for (const item of (data.output || [])) {
    for (const part of (item.content || [])) {
      if (part.type === "output_text" && part.text) pieces.push(part.text);
    }
  }
  return pieces.join("\n").trim();
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (req.method === "GET" && url.pathname === "/api/status") {
    return send(res, 200, { ok: true, configured: Boolean(API_KEY), model: MODEL });
  }

  if (req.method === "POST" && url.pathname === "/api/chat") {
    try {
      if (!API_KEY) {
        return send(res, 503, {
          error: "الموقع جاهز، لكن لم يتم إعداد مفتاح خدمة الذكاء الاصطناعي على الخادم بعد."
        });
      }
      const body = await readBody(req);
      const messages = Array.isArray(body.messages) ? body.messages.slice(-16) : [];
      if (!messages.length) return send(res, 400, { error: "اكتب رسالة أولًا." });

      const clean = messages.map(m => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: String(m.content || "").slice(0, 6000)
      })).filter(m => m.content.trim());

      const response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: MODEL,
          instructions: "أنت NOVA AI، مساعد ذكي ودود. أجب باللغة العربية الواضحة ما لم يطلب المستخدم لغة أخرى. كن دقيقًا ومختصرًا، وصرّح بوضوح عندما لا تعرف الإجابة.",
          input: clean
        })
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message = data.error?.message || "تعذر الاتصال بخدمة الذكاء الاصطناعي.";
        return send(res, 502, { error: message });
      }
      const answer = getOutputText(data);
      if (!answer) return send(res, 502, { error: "وصل رد فارغ من الخدمة. جرّب مرة أخرى." });
      return send(res, 200, { answer });
    } catch (err) {
      return send(res, 500, { error: err.message || "حدث خطأ غير متوقع." });
    }
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405); return res.end("Method Not Allowed");
  }

  let pathname = decodeURIComponent(url.pathname);
  if (pathname === "/") pathname = "/index.html";
  const filePath = path.resolve(ROOT, "." + pathname);
  if (!filePath.startsWith(ROOT + path.sep) && filePath !== path.join(ROOT, "index.html")) {
    res.writeHead(403); return res.end("Forbidden");
  }
  fs.readFile(filePath, (err, content) => {
    if (err) { res.writeHead(404); return res.end("Not Found"); }
    res.writeHead(200, {
      "Content-Type": mime[path.extname(filePath)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff"
    });
    if (req.method === "HEAD") return res.end();
    res.end(content);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`NOVA AI running on port ${PORT}`);
});
