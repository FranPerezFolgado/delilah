import { createRoot } from "react-dom/client";
import "./mobile.css";
import { initAuth } from "./auth";
import { MobileApp } from "./MobileApp";

initAuth();

createRoot(document.getElementById("root")!).render(<MobileApp />);
