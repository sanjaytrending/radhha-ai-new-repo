// Gemini test using @google/generative-ai (already installed in this project).
// @google/genai is the new SDK name — same models, nearly identical API.
// Run with:  npx tsx scratch/check-conns.ts

import * as dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

// Load .env from the project root
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

import { GoogleGenerativeAI } from "@google/generative-ai";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error("GEMINI_API_KEY is not set in .env");

const ai = new GoogleGenerativeAI(apiKey);

async function main() {
  console.log("🚀 Calling Gemini 2.5 Flash...\n");

  const model = ai.getGenerativeModel({ model: "gemini-2.5-flash" });

  const result = await model.generateContent("Say hello from Gemini!");
  const response = result.response;

  console.log("✅ Response:\n", response.text());

  // Token usage
  const usage = response.usageMetadata;
  if (usage) {
    console.log("\n📊 Token usage:");
    console.log("  Prompt tokens    :", usage.promptTokenCount);
    console.log("  Completion tokens:", usage.candidatesTokenCount);
    console.log("  Total tokens     :", usage.totalTokenCount);
  }
}

main().catch(console.error);
