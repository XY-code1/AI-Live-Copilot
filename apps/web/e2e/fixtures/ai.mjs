import { createServer } from "node:http";

// Only used by the Playwright web servers. Never calls a model provider.
createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") return res.end("ok");
  if (req.method !== "POST" || req.url !== "/chat/completions") {
    res.writeHead(404).end();
    return;
  }
  let body = "";
  for await (const chunk of req) body += chunk;
  const { messages } = JSON.parse(body);
  const text = messages.at(-1).content;
  const isVerification = messages[0].content.includes("unsupported_claim");
  const content = isVerification
    ? text.includes("赠送直升机")
      ? { summary: "原文未提及赠品", issues: [{ section_index: 0, type: "unsupported_claim", severity: "high", message: "赠送直升机缺少依据", source_reference: "线路说明" }] }
      : { summary: "核验通过", issues: [] }
    : { sections: [
      { kind: "opening", title: "开场", content: "今天介绍川西五日游，赠送直升机。" },
      { kind: "risk", title: "出行提示", content: "出行安排以实际合同为准。" },
    ] };
  res.writeHead(200, { "Content-Type": "application/json" })
    .end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }));
}).listen(18001, "127.0.0.1");
