import {t} from "../lib/i18n";
import { EmptyState } from "../components/Feedback";
import { navigate } from "../lib/router";

export function NotFoundPage() {
  return <div className="page not-found-page"><section className="data-panel not-found-panel" aria-label={t("Page not found")}><EmptyState title={t("Page not found")} description={t("The requested operation surface does not exist.")} action={<button className="button button--primary" onClick={() => navigate("/")}>{t("Return to overview")}</button>} /></section></div>;
}
