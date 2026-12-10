// The design system's sample page: every shared part as the app draws it, with the app's own stylesheet.
import "../styles/main.css";
import "./gallery.css";
import { createRoot } from "react-dom/client";
import { Gallery } from "./Gallery.tsx";

const root = document.getElementById("root");
if (root) createRoot(root).render(<Gallery />);
