import {LanguageSwitcher} from "../components/LanguageSwitcher";
import {t} from "../lib/i18n";
import {displayError} from "../lib/i18n/errors";
import {Eye, EyeOff} from "lucide-react";
import {useEffect, useState, type FormEvent} from "react";
import {Brand} from "../components/Brand";
import {useAuth} from "../lib/auth";
import {navigate, useLocation} from "../lib/router";

export function LoginPage({staff=false}: {staff?:boolean}) {
  const {authenticated,login,loginMember,memberGroupNameRequired,loading}=useAuth();
  const {search}=useLocation();
  const discordError=new URLSearchParams(search).get("discord");
  const needsGroup=!staff&&memberGroupNameRequired;
  const [password,setPassword]=useState("");
  const [loginName,setLoginName]=useState("");
  const [visible,setVisible]=useState(false);
  const [submitting,setSubmitting]=useState(false);
  const [error,setError]=useState("");

  useEffect(()=>{
    if(authenticated)navigate("/");
  },[authenticated]);

  const submit=async(event:FormEvent)=>{
    event.preventDefault();
    const name=loginName.trim();
    if(submitting||!password||((staff||needsGroup)&&!name))return;
    setError("");
    setSubmitting(true);
    try {
      if(staff)await login(password,name);
      else await loginMember(password,needsGroup?name:undefined);
      navigate("/");
    } catch (requestError) {
      setError(requestError instanceof Error?requestError.message:"Sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return <main className="login-page login-theme">
    <section className="login-panel" aria-labelledby="login-heading">
      <Brand />
      <LanguageSwitcher />
      <div className="login-panel__rule" />
      <div className="login-panel__copy">
        <h1 id="login-heading">{t(staff?"Administrator sign-in":"Welcome to VZN")}</h1>
        <p>{t(staff?"Use your personal credentials. The owner signs in as admin.":
          needsGroup?"Use the group name and the password provided by an officer.":
            "Enter the member password to view alliance statistics.")}</p>
      </div>
      {!staff&&discordError&&<div className="form-message form-message--error" role="alert">
        {t(discordError==="not_member"?"This Discord account is not a member of the alliance server.":
          discordError==="unavailable"?"Discord sign-in is unavailable. Try again later.":
            "Discord sign-in did not finish. Please try again.")}
      </div>}
      {!loading&&<form onSubmit={submit} className="login-form">
        {(staff||needsGroup)&&<>
          <label htmlFor="login-name">{t(staff?"Username (personal account)":"Group name")}</label>
          <input id="login-name" name={staff?"username":"group-name"} value={loginName} onChange={event=>setLoginName(event.target.value)}
            autoComplete={staff?"username":"off"} maxLength={staff?32:120} required autoFocus />
        </>}
        <label htmlFor="password">{t("Password")}</label>
        <div className="password-field">
          <input id="password" name="password" type={visible?"text":"password"} value={password}
            onChange={event=>setPassword(event.target.value)} autoComplete="current-password"
            maxLength={512} required aria-invalid={Boolean(error)} aria-describedby={error?"login-error":undefined}
            autoFocus={!staff&&!needsGroup} />
          <button type="button" onClick={()=>setVisible(value=>!value)} aria-label={visible?t("Hide password"):t("Show password")}>
            {visible?<EyeOff />:<Eye />}
          </button>
        </div>
        {error&&<div id="login-error" className="form-message form-message--error" role="alert">{displayError(error)}</div>}
        <button className="button button--primary button--large" type="submit"
          disabled={submitting||((staff||needsGroup)&&!loginName.trim())}>
          {submitting?t("Signing in…"):t("Sign in")}
        </button>
      </form>}
      <a data-nav className="back-link" href={staff?"/login":"/login?mode=admin"}>
        {t(staff?"Back to member sign-in":"Administrator sign-in")}
      </a>
    </section>
  </main>;
}
