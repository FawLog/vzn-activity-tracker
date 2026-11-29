import { EmptyState } from "../components/Feedback";
import { navigate } from "../lib/router";

export function NotFoundPage() {
  return <div className="page not-found-page"><section className="data-panel not-found-panel" aria-label="Page not found"><EmptyState title="Page not found" description="The requested operation surface does not exist." action={<button className="button button--primary" onClick={() => navigate("/")}>Return to overview</button>} /></section></div>;
}
