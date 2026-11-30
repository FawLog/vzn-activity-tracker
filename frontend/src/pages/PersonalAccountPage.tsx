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
  return <div className="page admin-page personal-account-page"><PageHeader title="My account" description={(username??"Personal account")+" · "+role}/><section className="editor-panel admin-editor"><SectionHeader title="Change password" description="Changing your password revokes all personal sessions. Sign in again with the new password."/><form className="record-form" onSubmit={submit}><label>Current password<input type="password" autoComplete="current-password" required value={current} onChange={e=>setCurrent(e.target.value)} maxLength={512}/></label><label>New password<input type="password" autoComplete="new-password" required minLength={14} maxLength={512} value={next} onChange={e=>setNext(e.target.value)}/></label><label>Confirm new password<input type="password" autoComplete="new-password" required value={confirm} onChange={e=>setConfirm(e.target.value)} minLength={14} maxLength={512}/></label>{error&&<Notice tone="error">{error}</Notice>}<button type="submit" className="button button--primary" disabled={busy}>Change password and sign out</button></form></section></div>;
}
