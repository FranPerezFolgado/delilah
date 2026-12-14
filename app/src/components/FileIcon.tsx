import "./FileIcon.css";

/** Letters shown in the badge per (lower-case) extension. */
const FI: Record<string, string> = {
  rs: "RS",
  ts: "TS",
  tsx: "TS",
  js: "JS",
  jsx: "JS",
  mjs: "JS",
  json: "{}",
  md: "MD",
  css: "CS",
  html: "<>",
  py: "PY",
  go: "GO",
  sql: "SQ",
  toml: "TM",
  yml: "YM",
  yaml: "YM",
  sh: "SH",
  svg: "SV",
  png: "IM",
  jpg: "IM",
  lock: "LK",
};

/** A small rounded badge with the file type's letters (neutral when unknown). Decorative. */
export function FileIcon({ name }: { name: string }) {
  const dot = name.lastIndexOf(".");
  const letters = dot > 0 ? FI[name.slice(dot + 1).toLowerCase()] : undefined;
  return (
    <span className={`fi ${letters ? "" : "fi-neutral"}`} aria-hidden="true">
      {letters ?? ""}
    </span>
  );
}
