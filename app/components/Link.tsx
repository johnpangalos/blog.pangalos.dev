import type { ReactNode } from "react";

interface Props {
  to: string;
  className?: string;
  style?: React.CSSProperties;
  children: ReactNode;
}

export default function Link({ to, className = "", style, children }: Props) {
  let classes =
    "-mx-0.5 p-0.5 text-orange-600 transition-all duration-200 hover:bg-orange-600 hover:text-white dark:text-orange-400 dark:hover:bg-orange-400 dark:hover:text-slate-700";
  if (className) classes += ` ${className}`;

  return (
    <a
      className={classes}
      style={style}
      href={to}
      rel="noreferrer"
      target="_blank"
    >
      {children}
    </a>
  );
}
