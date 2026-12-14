/** Focuses `el`, first making it programmatically focusable (tabindex="-1") if it is not natively. */
export function focusProgrammatically(el: HTMLElement): void {
  if (!el.hasAttribute("tabindex") && !/^(button|a|input|select|textarea)$/i.test(el.tagName)) {
    el.setAttribute("tabindex", "-1");
  }
  el.focus();
}
