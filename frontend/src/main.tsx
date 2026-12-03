import {initializeLocale} from "./lib/i18n";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { AuthProvider, useAuth } from "./lib/auth";
import { GroupProvider } from "./lib/group-context";
import "./styles.css";
import "./overview-theme.css";
import "./calendar-theme.css";
import "./players-theme.css";
import "./activity-theme.css";
import "./rankings-theme.css";
import "./events-theme.css";
import "./groups-theme.css";
import "./admin-theme.css";
import "./login-theme.css";
import "./action-dialog.css";
import "./editor-theme.css";
import "./event-records.css";

function SessionWorkspace(){
  const {role}=useAuth();
  return <GroupProvider key={role??"anonymous"}><App/></GroupProvider>;
}

void initializeLocale().then(()=>createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthProvider><SessionWorkspace/></AuthProvider>
  </StrictMode>,
));
