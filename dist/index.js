// src/client.ts
class SonicClient {
  options;
  connections = new Map;
  queues = new Map;
  buffers = new Map;
  pendingEvents = new Map;
  constructor(options) {
    this.options = options;
    this.queues.set("ingest", []);
    this.queues.set("search", []);
    this.buffers.set("ingest", "");
    this.buffers.set("search", "");
  }
  async connect(mode) {
    if (this.connections.has(mode))
      return;
    return new Promise(async (resolve, reject) => {
      try {
        const socket = await Bun.connect({
          hostname: this.options.host,
          port: this.options.port,
          socket: {
            data: (socket2, data) => {
              this.handleData(mode, data);
            },
            error: (socket2, err) => {
              const queue = this.queues.get(mode);
              if (queue && queue.length > 0) {
                queue.shift()?.reject(err);
              }
              this.connections.delete(mode);
            },
            close: (socket2) => {
              this.connections.delete(mode);
            }
          }
        });
        this.connections.set(mode, socket);
        this.queues.get(mode).push({ resolve, reject });
      } catch (e) {
        reject(e);
      }
    });
  }
  handleData(mode, data) {
    let buffer = this.buffers.get(mode) + new TextDecoder().decode(data);
    const lines = buffer.split(`\r
`);
    this.buffers.set(mode, lines.pop() || "");
    for (const line of lines) {
      const parts = line.split(" ");
      const type = parts[0];
      switch (type) {
        case "CONNECTED":
          this.send(mode, `START ${mode} ${this.options.auth}`);
          break;
        case "STARTED":
        case "OK":
          this.queues.get(mode).shift()?.resolve(true);
          break;
        case "RESULT":
          this.queues.get(mode).shift()?.resolve(parseInt(parts[1], 10));
          break;
        case "PENDING":
          const searchId = parts[1];
          const cmd = this.queues.get(mode).shift();
          if (cmd)
            this.pendingEvents.set(searchId, cmd);
          break;
        case "EVENT":
          const eventId = parts[2];
          const results = parts.slice(3);
          this.pendingEvents.get(eventId)?.resolve(results);
          this.pendingEvents.delete(eventId);
          break;
        case "ERR":
          this.queues.get(mode).shift()?.reject(new Error(line));
          break;
      }
    }
  }
  send(mode, cmd) {
    this.connections.get(mode)?.write(cmd + `
`);
  }
  async execute(mode, cmd) {
    await this.connect(mode);
    return new Promise((resolve, reject) => {
      this.queues.get(mode).push({ resolve, reject });
      this.send(mode, cmd);
    });
  }
  async push(collection, bucket, object, text, lang) {
    const escaped = text.replace(/"/g, "\\\"");
    return this.execute("ingest", `PUSH ${collection} ${bucket} ${object} "${escaped}"${lang ? ` LANG(${lang})` : ""}`);
  }
  async query(collection, bucket, terms, options = {}) {
    const escaped = terms.replace(/"/g, "\\\"");
    let cmd = `QUERY ${collection} ${bucket} "${escaped}"`;
    if (options.limit)
      cmd += ` LIMIT(${options.limit})`;
    if (options.offset)
      cmd += ` OFFSET(${options.offset})`;
    if (options.lang)
      cmd += ` LANG(${options.lang})`;
    return this.execute("search", cmd);
  }
  async quit() {
    for (const [mode, socket] of this.connections) {
      this.send(mode, "QUIT");
      socket.end();
    }
  }
}
export {
  SonicClient
};
