import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{js,ts,jsx,tsx}", "./components/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#172033",
        violet: "#7667E8",
        canvas: "#F6F7FB"
      }
    }
  },
  plugins: []
};

export default config;
