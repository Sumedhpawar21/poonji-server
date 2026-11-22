/** Hinglish templates — no LLM on the cron hot path. */

export function habitNudgeCopy(label: string, amount: number, mask: boolean) {
  const amt = mask ? "₹•••" : `₹${Math.round(amount)}`;
  const clean = label.trim() || "woh cheez";
  return {
    title: clean,
    body: `Bhai ${clean} ho gaya? (~${amt})`,
  };
}

export function commitmentNudgeCopy(
  title: string,
  amount: number,
  mask: boolean,
) {
  const amt = mask ? "₹•••" : `₹${Math.round(amount)}`;
  const clean = title.trim() || "Payment";
  return {
    title: clean,
    body: `${clean} due hai — ${amt}. Mark karna hai?`,
  };
}

export function habitProposeCopy(label: string, localStart: string) {
  return {
    title: `New habit: ${label}`,
    body: `Lagta hai roz ~${localStart} pe ${label} hota hai. Nudge chahiye?`,
  };
}
