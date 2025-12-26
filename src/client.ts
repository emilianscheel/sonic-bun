import { type Socket } from "bun";
import { SonicOptions, SonicMode, QueryOptions, CommandPromise } from "./types";

export class SonicClient {
    private connections = new Map<SonicMode, Socket<any>>();
    private queues = new Map<SonicMode, CommandPromise[]>();
    private buffers = new Map<SonicMode, string>();
    private pendingEvents = new Map<string, CommandPromise>();

    constructor(private options: SonicOptions) {
        this.queues.set("ingest", []);
        this.queues.set("search", []);
        this.buffers.set("ingest", "");
        this.buffers.set("search", "");
    }

    private async connect(mode: SonicMode): Promise<void> {
        if (this.connections.has(mode)) return;

        return new Promise(async (resolve, reject) => {
            try {
                const socket = await Bun.connect({
                    hostname: this.options.host,
                    port: this.options.port,
                    socket: {
                        data: (socket, data) => {
                            this.handleData(mode, data);
                        },
                        error: (socket, err) => {
                            // If we are still in the connection phase, reject the promise
                            const queue = this.queues.get(mode);
                            if (queue && queue.length > 0) {
                                queue.shift()?.reject(err);
                            }
                            this.connections.delete(mode);
                        },
                        close: (socket) => {
                            this.connections.delete(mode);
                        },
                    },
                });

                this.connections.set(mode, socket);
                this.queues.get(mode)!.push({ resolve, reject });
            } catch (e) {
                reject(e);
            }
        });
    }

    private handleData(mode: SonicMode, data: Uint8Array) {
        let buffer = this.buffers.get(mode) + new TextDecoder().decode(data);
        const lines = buffer.split("\r\n");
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
                    this.queues.get(mode)!.shift()?.resolve(true);
                    break;
                case "RESULT":
                    this.queues
                        .get(mode)!
                        .shift()
                        ?.resolve(parseInt(parts[1], 10));
                    break;
                case "PENDING":
                    const searchId = parts[1];
                    const cmd = this.queues.get(mode)!.shift();
                    if (cmd) this.pendingEvents.set(searchId, cmd);
                    break;
                case "EVENT":
                    const eventId = parts[2];
                    const results = parts.slice(3);
                    this.pendingEvents.get(eventId)?.resolve(results);
                    this.pendingEvents.delete(eventId);
                    break;
                case "ERR":
                    this.queues.get(mode)!.shift()?.reject(new Error(line));
                    break;
            }
        }
    }

    private send(mode: SonicMode, cmd: string) {
        this.connections.get(mode)?.write(cmd + "\n");
    }

    private async execute(mode: SonicMode, cmd: string): Promise<any> {
        await this.connect(mode);
        return new Promise((resolve, reject) => {
            this.queues.get(mode)!.push({ resolve, reject });
            this.send(mode, cmd);
        });
    }

    // --- API Methods ---
    async push(
        collection: string,
        bucket: string,
        object: string,
        text: string,
        lang?: string,
    ) {
        const escaped = text.replace(/"/g, '\\"');
        return this.execute(
            "ingest",
            `PUSH ${collection} ${bucket} ${object} "${escaped}"${lang ? ` LANG(${lang})` : ""}`,
        );
    }

    async query(
        collection: string,
        bucket: string,
        terms: string,
        options: QueryOptions = {},
    ) {
        const escaped = terms.replace(/"/g, '\\"');
        let cmd = `QUERY ${collection} ${bucket} "${escaped}"`;
        if (options.limit) cmd += ` LIMIT(${options.limit})`;
        if (options.offset) cmd += ` OFFSET(${options.offset})`;
        if (options.lang) cmd += ` LANG(${options.lang})`;
        return this.execute("search", cmd);
    }

    async quit() {
        for (const [mode, socket] of this.connections) {
            this.send(mode, "QUIT");
            socket.end();
        }
    }
}
