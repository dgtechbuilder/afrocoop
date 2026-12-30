// Loads the 3D models, then starts the game.
import { loadModels } from "./models.js";

const box = document.getElementById("loading");
const bar = document.getElementById("loading-fill");
const TOTAL = window.matchMedia("(pointer: coarse)").matches ? 2.4e6 : 4e6; // rough size of the model files, for the progress bar
let got = 0;
try {
  await window.Versions?.ready; // first visit: the player chooses a version before anything big downloads
  await loadModels((n) => {
    got += n;
    bar.style.width = Math.min(100, (got / TOTAL) * 100) + "%";
  });
  await import("./main.js");
  await import("./touch.js");
  box.remove();
} catch (e) {
  console.error(e);
  document.getElementById("loading-text").textContent = "The school didn't load. Check your connection and refresh the page.";
}
