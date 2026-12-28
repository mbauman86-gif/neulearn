import { and, eq, isNull } from "drizzle-orm";
import { db } from "../../db";
import { users } from "@shared/schema";
import {
  careerCompanies,
  careerMemberships,
  type CareerAccessRole,
  type CareerCompany,
  type CareerMembership,
} from "@shared/careerSchema";

// A separate key from userId and childId, so a parent or child session is
// never treated as a career member, and a career login opens no family data.
declare module "express-session" {
  interface SessionData {
    careerUserId?: string;
  }
}

export interface CareerActor {
  member: CareerMembership;
  company: CareerCompany;
}

export async function findCareerActor(userId: string): Promise<CareerActor | undefined> {
  const [row] = await db
    .select({ member: careerMemberships, company: careerCompanies })
    .from(careerMemberships)
    .innerJoin(careerCompanies, eq(careerMemberships.companyId, careerCompanies.id))
    .innerJoin(users, eq(careerMemberships.userId, users.id))
    .where(and(
      eq(careerMemberships.userId, userId),
      eq(careerMemberships.status, "ACTIVE"),
      isNull(users.deletedAt),
    ))
    .limit(1);
  return row;
}

export function hasRole(member: CareerMembership, ...roles: CareerAccessRole[]): boolean {
  return roles.some((role) => member.accessRoles.includes(role));
}

/**
 * Loads the membership fresh on every request, so removing someone's access
 * takes effect at once. With roles listed, the member needs at least one.
 */
export function requireCareerMember(...roles: CareerAccessRole[]) {
  return async function (req: any, res: any, next: any) {
    try {
      if (!req.session.careerUserId) {
        return res.status(401).json({ error: "Please log in to the career ladder" });
      }
      const actor = await findCareerActor(req.session.careerUserId);
      if (!actor) {
        return res.status(403).json({ error: "You are not a member of a career ladder" });
      }
      if (roles.length > 0 && !hasRole(actor.member, ...roles)) {
        return res.status(403).json({ error: "Your account does not have access to this" });
      }
      req.career = actor;
      next();
    } catch (error) {
      next(error);
    }
  };
}
