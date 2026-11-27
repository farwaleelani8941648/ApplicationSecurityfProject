import { PrismaClient } from "../generated/prisma/index.js";

const prisma = new PrismaClient();

const adminEmail = process.env.ADMIN_EMAIL ?? "admin@foldersecure.local";
const adminDisplayName = process.env.ADMIN_DISPLAY_NAME ?? "System Admin";

try {
  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      displayName: adminDisplayName,
      role: "ADMIN",
      status: "ACTIVE",
    },
    create: {
      email: adminEmail,
      displayName: adminDisplayName,
      role: "ADMIN",
      status: "ACTIVE",
    },
    select: { uid: true, email: true },
  });

  await prisma.auditLog
    .create({
      data: {
        action: "ADMIN_BOOTSTRAPPED",
        outcome: "SUCCESS",
        fkUser: admin.uid,
        details: { email: admin.email },
      },
    })
    .catch(() => {});

  console.log(`Admin account ready: ${admin.email}`);
} finally {
  await prisma.$disconnect();
}
