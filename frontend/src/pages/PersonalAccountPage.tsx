import {t,translateLabel} from "../lib/i18n";
import {displayError} from "../lib/i18n/errors";
import {useState,type FormEvent} from "react";
import {useAuth} from "../lib/auth";
import {PageHeader,SectionHeader} from "../components/Page";
import {Notice} from "../components/Feedback";
import {navigate} from "../lib/router";

export function PersonalAccountPage(){
  const {username,role,changePassword}=useAuth();
  const [current,setCurrent]=useState("");
  const [next,setNext]=useState("");
  const [confirm,setConfirm]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const submit=async(e:FormEvent)=>{
    e.preventDefault();setError("");
    if(next!==confirm){setError("New passwords do not match.");return}
    setBusy(true);
    try{await changePassword(current,next);navigate("/login")}
    catch(e){setError(e instanceof Error?e.message:"Unable to change password")}
    finally{setBusy(false)}
  };
  return <div className="page admin-page personal-account-page"><PageHeader title={t("My account")} description={(username??t("Personal account"))+" · "+(role===null?"null":translateLabel(role))}/><section className="editor-panel admin-editor"><SectionHeader title={t("Change password")} description={t("Changing your password revokes all personal sessions. Sign in again with the new password.")}/><form className="record-form" onSubmit={submit}><label>{t("Current password")}<input type="password" autoComplete="current-password" required value={current} onChange={e=>setCurrent(e.target.value)} maxLength={512}/></label><label>{t("New password")}<input type="password" autoComplete="new-password" required minLength={14} maxLength={512} value={next} onChange={e=>setNext(e.target.value)}/></label><label>{t("Confirm new password")}<input type="password" autoComplete="new-password" required value={confirm} onChange={e=>setConfirm(e.target.value)} minLength={14} maxLength={512}/></label>{error&&<Notice tone="error">{displayError(error)}</Notice>}<button type="submit" className="button button--primary" disabled={busy}>{t("Change password and sign out")}</button></form></section></div>;
}
