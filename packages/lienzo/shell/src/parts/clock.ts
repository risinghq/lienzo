// The time of day, as the person's own system writes it.
export const clockOf = (time: number) =>
  new Date(time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
