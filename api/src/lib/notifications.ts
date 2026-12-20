import { NotificationEventType, type Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";

export type EmitNotificationInput = {
  organizationId?: string | null;
  schoolId?: string | null;
  recipientUserIds: string[];
  eventType: NotificationEventType;
  title: string;
  body: string;
  actionUrl?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  idempotencyPrefix?: string | null;
  metadata?: Prisma.InputJsonValue;
};

/**
 * Resolve active Parent and Student User IDs for a given Student record.
 */
export async function resolveStudentAndParentUsers(studentId: string): Promise<{
  studentUserIds: string[];
  parentUserIds: string[];
}> {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: {
      permanentId: true,
      guardians: {
        where: { status: "ACTIVE" },
        select: {
          guardian: {
            select: { userId: true },
          },
        },
      },
    },
  });

  if (!student) {
    return { studentUserIds: [], parentUserIds: [] };
  }

  const studentUsers = await prisma.user.findMany({
    where: {
      role: "STUDENT",
      personKey: student.permanentId,
      status: { in: ["ACTIVE", "INVITED"] },
    },
    select: { id: true },
  });

  const parentUserIds = Array.from(
    new Set(
      student.guardians
        .map((g) => g.guardian.userId)
        .filter((id): id is string => Boolean(id)),
    ),
  );

  return {
    studentUserIds: studentUsers.map((u) => u.id),
    parentUserIds,
  };
}

/**
 * Emit in-app notifications safely with user preference filtering and idempotency.
 */
export async function emitNotifications(input: EmitNotificationInput): Promise<{ createdCount: number }> {
  const uniqueRecipients = Array.from(new Set(input.recipientUserIds.filter(Boolean)));
  if (uniqueRecipients.length === 0) {
    return { createdCount: 0 };
  }

  const prefs = await prisma.notificationPreference.findMany({
    where: { userId: { in: uniqueRecipients } },
    select: { userId: true, inAppEnabled: true },
  });
  const prefMap = new Map(prefs.map((p) => [p.userId, p.inAppEnabled]));

  const enabledRecipients = uniqueRecipients.filter((userId) => prefMap.get(userId) !== false);
  if (enabledRecipients.length === 0) {
    return { createdCount: 0 };
  }

  const result = await prisma.notification.createMany({
    data: enabledRecipients.map((recipientUserId) => ({
      organizationId: input.organizationId ?? null,
      schoolId: input.schoolId ?? null,
      recipientUserId,
      eventType: input.eventType,
      title: input.title,
      body: input.body,
      actionUrl: input.actionUrl ?? null,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      idempotencyKey: input.idempotencyPrefix ? `${input.idempotencyPrefix}:${recipientUserId}` : null,
      metadata: input.metadata ?? undefined,
    })),
    skipDuplicates: true,
  });

  return { createdCount: result.count };
}

/**
 * Notify all active Central Accountants in an organization (accountants with no assigned branch).
 */
export async function notifyCentralAccountants(input: {
  organizationId: string;
  schoolId?: string | null;
  title: string;
  body: string;
  actionUrl?: string;
  entityType: string;
  entityId: string;
  idempotencyPrefix: string;
}): Promise<void> {
  const centralAccts = await prisma.accountant.findMany({
    where: {
      organizationId: input.organizationId,
      status: "ACTIVE",
      user: { status: "ACTIVE", schoolId: null },
      branches: { none: { status: "ACTIVE" } },
    },
    select: { userId: true },
  });
  const recipientUserIds = centralAccts.map((a) => a.userId);
  if (recipientUserIds.length === 0) return;

  await emitNotifications({
    organizationId: input.organizationId,
    schoolId: input.schoolId ?? null,
    recipientUserIds,
    eventType: NotificationEventType.GENERAL,
    title: input.title,
    body: input.body,
    actionUrl: input.actionUrl ?? "/accountant/fees",
    entityType: input.entityType,
    entityId: input.entityId,
    idempotencyPrefix: input.idempotencyPrefix,
  }).catch(() => {});
}
