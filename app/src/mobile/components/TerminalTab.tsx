// The Terminal tab: the session's terminal as it is on the Mac, to look at. It has no input and
// never sends anything, not even a resize: the Mac keeps its own size and this draws at the
// size the daemon announces. Lazy-loaded (xterm is not part of the initial load).
import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { terminalUrl, wsProtocols } from "../../api";
import { t } from "../../i18n";
import { cssVar } from "../../theme";

export default function TerminalTab({ sessionId }: { sessionId: string }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const term = new Terminal({
      fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
      fontSize: 12,
      lineHeight: 1.15,
      disableStdin: true,
      cursorBlink: false,
      theme: { background: cssVar("--term-bg"), foreground: cssVar("--term-tx") },
      scrollback: 5000,
    });
    term.open(el);
    const ws = new WebSocket(terminalUrl(sessionId), wsProtocols());
    ws.binaryType = "arraybuffer";
    ws.onmessage = (e) => {
      if (e.data instanceof ArrayBuffer) {
        term.write(new Uint8Array(e.data));
        return;
      }
      try {
        const msg = JSON.parse(e.data as string);
        if (msg.type === "size" && (term.cols !== msg.cols || term.rows !== msg.rows)) term.resize(msg.cols, msg.rows);
      } catch {
        // Not a control message.
      }
    };
    ws.onclose = () => term.write(`\r\n\x1b[2m[${t("la sesión no está en marcha")}]\x1b[0m\r\n`);
    return () => {
      ws.close();
      term.dispose();
    };
  }, [sessionId]);

  return <div className="m-term" ref={host} aria-label={t("Terminal")} role="region" />;
}
