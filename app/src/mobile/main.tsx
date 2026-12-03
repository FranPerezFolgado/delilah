import { createRoot } from "react-dom/client";
import "./mobile.css";
import { initAuth } from "./auth";
import { MobileApp } from "./MobileApp";

initAuth();

createRoot(document.getElementById("root")!).render(<MobileApp />);

// Installable and able to receive pushes: the worker lives at /m/sw.js and covers /m/ only.
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/m/sw.js", { scope: "/m/" }).catch(() => {});
  });
}
