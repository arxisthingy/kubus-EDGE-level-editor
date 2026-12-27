/**
 * Purpose: answer the editor page's web requests with the editor's service.
 * State: none.
 * Public API: createNodeHandler.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { API_HEADER } from "./editorApi.ts";
import type { EditorApi } from "./editorApi.ts";

const MAX_BODY_BYTES = 64 * 1024 * 1024;

async function readBody(request: IncomingMessage): Promise<Uint8Array<ArrayBuffer> | null> {
  const chunks: Buffer[] = [];
  let byteCount = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    byteCount += chunk.length;
    if (byteCount > MAX_BODY_BYTES) {
      return null;
    }
    chunks.push(chunk);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

async function answer(handle: EditorApi, request: IncomingMessage): Promise<Response> {
  const body = await readBody(request);
  if (!body) {
    return Response.json({ message: "The files are too large" }, { status: 413 });
  }
  const headers: Record<string, string> = { "content-type": request.headers["content-type"] ?? "" };
  const mark = request.headers[API_HEADER];
  if (typeof mark === "string") {
    headers[API_HEADER] = mark;
  }
  const options: RequestInit = { method: request.method ?? "GET", headers };
  if (body.length > 0) {
    options.body = body;
  }
  return handle(new Request(new URL(request.url ?? "/", "http://localhost"), options));
}

export function createNodeHandler(handle: EditorApi) {
  return async (request: IncomingMessage, response: ServerResponse, next: () => void): Promise<void> => {
    if (!request.url?.startsWith("/api/")) {
      return next();
    }
    const result = await answer(handle, request);
    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(new Uint8Array(await result.arrayBuffer()));
  };
}
