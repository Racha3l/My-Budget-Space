/**
 * Category targets, per month:
 *  - set_aside: assign X every month.
 *  - refill:    top the category up to X each month (counts what rolled over).
 *  - by_date:   have X by a date, spread evenly over the months left.
 */
export type TargetType = "set_aside" | "refill" | "by_date";

export interface Target {
  type: TargetType;
  amount: number;
  /** Only for by_date. */
  date?: string | null;
}

export interface TargetStatus {
  /** Total that should be assigned this month. */
  needed: number;
  /** Still to assign this month. */
  underfunded: number;
  met: boolean;
}

/**
 * `periodsLeft` (by_date only) is the number of months from this one up
 * to and including the one containing the target date; 1 if it has passed.
 */
export function targetStatus(
  target: Target,
  cat: { carried: number; assigned: number },
  periodsLeft = 1,
): TargetStatus {
  let needed: number;
  switch (target.type) {
    case "set_aside":
      needed = target.amount;
      break;
    case "refill":
      needed = Math.max(0, target.amount - cat.carried);
      break;
    case "by_date": {
      const stillToSave = Math.max(0, target.amount - cat.carried);
      // Round up to the penny so the target is reached on time.
      needed = Math.ceil(stillToSave / Math.max(1, periodsLeft) / 10) * 10;
      break;
    }
  }
  const underfunded = Math.max(0, needed - cat.assigned);
  return { needed, underfunded, met: underfunded === 0 };
}
