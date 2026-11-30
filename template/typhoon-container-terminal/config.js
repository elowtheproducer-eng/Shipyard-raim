/*! Typhoon Container Port: Photoreal Chest Cam 1.1.0 | SkillBay Agent Skill | https://skillbay.dev/skills/typhoon-container-terminal | MIT License */
// The editable brief. Everything here is fictional: the port, the berth, the
// storm and every shipping line are invented for this sample.

export const BRIEF = {
  port: "Kestrel Reach Container Terminal",
  berth: "Berth 7",
  storm: "Typhoon Ondine",
  signal: "Gale warning 9",
  camera: "A small waterproof action cam", // the device the visitor wears
  // Shipping lines painted on the boxes: name, ISO 6346 owner code, paint
  // colour (sRGB) and lettering colour.
  lines: [
    { name: "TORVALE", code: "TVL", paint: "#7a2b24", ink: "#efe8dc" },
    { name: "QUENSEA", code: "QNS", paint: "#2c4a6b", ink: "#f1efe6" },
    { name: "NAVIQ", code: "NVQ", paint: "#b8b7ae", ink: "#1d2a3a" },
    { name: "ASHOREN", code: "ASH", paint: "#9a5a2a", ink: "#f4efe4" },
    { name: "PELLAM", code: "PLM", paint: "#2f5a3e", ink: "#ece9df" },
    { name: "KAIROU", code: "KRU", paint: "#1f5f64", ink: "#f3efe5" },
  ],
  // Weather: 0 is a breezy drizzle, 1 is the eye wall arriving.
  storm_strength: 0.82,
  lightning_every: 14, // seconds, on average
};
