import { SonicOptions, QueryOptions } from "./types";
export declare class SonicClient {
    private options;
    private connections;
    private queues;
    private buffers;
    private pendingEvents;
    constructor(options: SonicOptions);
    private connect;
    private handleData;
    private send;
    private execute;
    push(collection: string, bucket: string, object: string, text: string, lang?: string): Promise<any>;
    query(collection: string, bucket: string, terms: string, options?: QueryOptions): Promise<any>;
    quit(): Promise<void>;
}
