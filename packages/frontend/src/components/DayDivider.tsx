/** Above the first train past midnight in a day's list */
export function DayDivider({ day }: { day: string }) {
  return (
    <p className="flex items-center gap-3 px-4 pt-5 pb-2 text-[13px] font-medium text-muted-foreground">
      After midnight, {day}
      <span className="h-px flex-1 bg-border" aria-hidden="true" />
    </p>
  );
}
