#!/usr/bin/env node
// opencode-mock-llm.mjs — OpenAI-compatible mock model for real OpenCode 2.x runtime tests.
//
// Behaviour: the first request with tools emits the tool calls in MOCK_SCRIPT's JSON array [{name, arguments}]
// in one go (read on every request, so tests can swap scripts between `opencode run` calls without restarting;
// a missing file means no tool calls); a request whose messages already contain a tool result replies "done";
// requests without tools (title generation, etc.) reply with a title.
// Every request body is appended to MOCK_LOG (JSONL) so tests can read the tool list and results the model saw.
// After start, the listening port is printed on the first stdout line; MOCK_PORT defaults to 0 (random port).
import fs from "node:fs"
import http from "node:http"

const log = process.env.MOCK_LOG
const script = process.env.MOCK_SCRIPT
const usage = { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }

function scriptedToolCalls() {
  let calls = []
  try {
    calls = JSON.parse(fs.readFileSync(script, "utf8"))
  } catch {}
  return calls.map((call, index) => ({
    id: `call_${index}`,
    type: "function",
    function: { name: call.name, arguments: JSON.stringify(call.arguments ?? {}) },
  }))
}

function chunk(delta, finish = null) {
  return {
    id: "chatcmpl-mock",
    object: "chat.completion.chunk",
    created: Math.floor(Date.now() / 1000),
    model: "probe",
    choices: [{ index: 0, delta, finish_reason: finish }],
  }
}

function reply(res, stream, message, finish) {
  if (stream === false) {
    res.writeHead(200, { "content-type": "application/json" })
    res.end(JSON.stringify({
      id: "chatcmpl-mock",
      object: "chat.completion",
      model: "probe",
      usage,
      choices: [{ index: 0, finish_reason: finish, message: { role: "assistant", ...message } }],
    }))
    return
  }
  const chunks = [chunk({ role: "assistant", content: message.content ?? "" })]
  for (const [index, call] of (message.tool_calls ?? []).entries()) chunks.push(chunk({ tool_calls: [{ index, ...call }] }))
  chunks.push({ ...chunk({}, finish), usage })
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" })
  for (const item of chunks) res.write(`data: ${JSON.stringify(item)}\n\n`)
  res.end("data: [DONE]\n\n")
}

const server = http.createServer((req, res) => {
  let raw = ""
  req.on("data", (data) => (raw += data))
  req.on("end", () => {
    let body = {}
    try {
      body = JSON.parse(raw || "{}")
    } catch {}
    if (log) fs.appendFileSync(log, JSON.stringify({ path: req.url, body }) + "\n")
    if (!req.url.includes("/chat/completions")) {
      res.writeHead(404, { "content-type": "application/json" })
      res.end("{}")
      return
    }
    const messages = Array.isArray(body.messages) ? body.messages : []
    const hasTools = Array.isArray(body.tools) && body.tools.length > 0
    const answered = messages.some((message) => message.role === "tool")
    const toolCalls = hasTools && !answered ? scriptedToolCalls() : []
    if (toolCalls.length) {
      reply(res, body.stream, { content: null, tool_calls: toolCalls }, "tool_calls")
    } else {
      reply(res, body.stream, { content: hasTools ? "done" : "Mock title" }, "stop")
    }
  })
})

server.listen(Number(process.env.MOCK_PORT || 0), "127.0.0.1", () => {
  process.stdout.write(`${server.address().port}\n`)
})
