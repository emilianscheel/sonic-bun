# sonic-bun

A minimalist, high-performance Sonic TCP client for the Bun runtime.

## Installation

```bash
bun add sonic-bun
```

## Quick Start

```typescript
import { SonicClient } from "sonic-bun";

const sonic = new SonicClient({
    host: "localhost",
    port: 1491,
    auth: "SecretPassword",
});

// Indexing text
await sonic.push("collection", "bucket", "object_id", "The quick brown fox");

// Searching
const results = await sonic.query("collection", "bucket", "brown fox");
console.log(results); // ["object_id"]

await sonic.quit();
```

## API

- `push(collection, bucket, object, text, lang?)`
- `query(collection, bucket, terms, options?)`
- `suggest(collection, bucket, word, limit?)`
- `flush(collection, bucket?, object?)`
- `quit()`
