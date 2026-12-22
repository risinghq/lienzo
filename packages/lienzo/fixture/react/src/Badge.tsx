import { memo, type ComponentProps } from "react";

const tones = { calm: "text-slate-500", loud: "text-red-600" } as const;

type Props = ComponentProps<"span"> & {
  tone?: keyof typeof tones;
  strong?: boolean;
};

export const Badge = memo(function Badge({ tone = "calm", strong, children, ...rest }: Props) {
  return (
    <span {...rest} className={tones[tone]}>
      {strong ? <b>{children}</b> : children}
    </span>
  );
});
