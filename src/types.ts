export interface SonicOptions {
    host: string;
    port: number;
    auth: string;
}

export type SonicMode = "search" | "ingest" | "control";

export interface QueryOptions {
    limit?: number;
    offset?: number;
    lang?: string;
}

export type CommandPromise = {
    resolve: (val: any) => void;
    reject: (err: any) => void;
};
