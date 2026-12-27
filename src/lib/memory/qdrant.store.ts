import { Document } from "@langchain/core/documents";
import { OpenAIEmbeddings } from "@langchain/openai";
import { QdrantVectorStore } from "@langchain/qdrant";
import { envConfig } from "../../config/envConfig.js";
import { decryptPii, encryptPii } from "../pii/index.js";

let storePromise: Promise<QdrantVectorStore> | null = null;

function requireOpenAiKey() {
  if (!envConfig.openaiApiKey) {
    throw new Error("OPENAI_API_KEY is not configured");
  }
  return envConfig.openaiApiKey;
}

function embeddings() {
  return new OpenAIEmbeddings({
    apiKey: requireOpenAiKey(),
    model: envConfig.openaiEmbeddingModel,
  });
}

export async function getMemoryStore(): Promise<QdrantVectorStore> {
  if (!storePromise) {
    storePromise = (async () => {
      const store = new QdrantVectorStore(embeddings(), {
        url: envConfig.qdrantUrl,
        apiKey: envConfig.qdrantApiKey || undefined,
        collectionName: envConfig.qdrantCollection,
      });
      await store.ensureCollection();
      return store;
    })();
  }
  return storePromise;
}

export type MemoryKind =
  | "preference"
  | "constraint"
  | "rhythm"
  | "goal_context"
  | "account_context"
  | "fact";

function userFilter(userId: string) {
  return {
    must: [{ key: "metadata.userId", match: { value: userId } }],
  };
}

/** Embed plaintext; also store textCipher in metadata for PII-aware reads. */
export async function upsertMemories(
  userId: string,
  items: { text: string; kind: MemoryKind; source?: string }[],
) {
  if (items.length === 0) return;
  const store = await getMemoryStore();
  const docs = items.map(
    (item) =>
      new Document({
        pageContent: item.text,
        metadata: {
          userId,
          kind: item.kind,
          source: item.source ?? "chat",
          textCipher: encryptPii(item.text),
          createdAt: new Date().toISOString(),
        },
      }),
  );
  await store.addDocuments(docs);
}

export async function searchMemoriesByPrompt(
  userId: string,
  prompt: string,
  k = 6,
): Promise<{ text: string; kind: string; score?: number }[]> {
  if (!prompt.trim()) return [];
  try {
    const store = await getMemoryStore();
    const hits = await store.similaritySearchWithScore(
      prompt,
      k,
      userFilter(userId),
    );
    return hits.map(([doc, score]) => {
      const cipher = doc.metadata?.textCipher as string | undefined;
      let text = doc.pageContent;
      if (cipher) {
        try {
          text = decryptPii(cipher);
        } catch {
          /* keep pageContent */
        }
      }
      return {
        text,
        kind: String(doc.metadata?.kind ?? "fact"),
        score,
      };
    });
  } catch {
    return [];
  }
}
