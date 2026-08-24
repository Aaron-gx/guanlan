/** SSE（text/event-stream）客户端解析器：fetch 流式读取 + 事件分派。

后端协议：event: <name>\ndata: <json>\n\n（见 api/kline.py）。
 */

export interface SseEvent {
  event: string;
  data: unknown;
}

export async function postSse(
  path: string,
  body: unknown,
  handlers: {
    onEvent: (e: SseEvent) => void;
    onError?: (err: Error) => void;
  }
): Promise<void> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (err) {
    handlers.onError?.(err instanceof Error ? err : new Error(String(err)));
    return;
  }
  if (res.status === 401 && typeof window !== "undefined") {
    location.href = "/login";
    return;
  }
  if (!res.ok || !res.body) {
    let detail = `请求失败（${res.status}）`;
    try {
      const j = await res.json();
      if (j?.detail) detail = String(j.detail);
    } catch {
      /* ignore */
    }
    handlers.onError?.(new Error(detail));
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      // 按空行切分完整事件块
      let idx: number;
      while ((idx = buffer.indexOf("\n\n")) >= 0) {
        const block = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        const ev = parseBlock(block);
        if (ev) handlers.onEvent(ev);
      }
    }
  } catch (err) {
    handlers.onError?.(err instanceof Error ? err : new Error(String(err)));
  }
}

function parseBlock(block: string): SseEvent | null {
  let event = "message";
  const dataLines: string[] = [];
  for (const line of block.split("\n")) {
    if (line.startsWith(":")) continue; // 心跳注释
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
  }
  if (!dataLines.length) return null;
  const raw = dataLines.join("\n");
  let data: unknown = raw;
  try {
    data = JSON.parse(raw);
  } catch {
    /* 保留原文 */
  }
  return { event, data };
}
