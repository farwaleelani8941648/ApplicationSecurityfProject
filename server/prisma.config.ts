import { config } from "dotenv";
import path from "path";
import { defineConfig } from "prisma/config";

// Charger le .env depuis la racine du projet
config({ path: path.resolve(__dirname, "../.env") });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env["DATABASE_URL"],
  },
});