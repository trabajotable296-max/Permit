import HaulmasterApp from "./haulmaster/HaulmasterApp.jsx";
import { OfficerView } from "./haulmaster/permits.jsx";

export default function App() {
  const token = new URLSearchParams(window.location.search).get("permit");
  if (token) return <OfficerView token={token.slice(0, 40)} />;
  return <HaulmasterApp />;
}
